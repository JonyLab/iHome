"""Pure time-based smart scheduling logic for iTherm Floor Heating."""

from __future__ import annotations

from dataclasses import asdict, dataclass
from datetime import datetime, timedelta
from typing import Any, Mapping, Sequence

from .const import DEFAULT_MAX_TEMP, DEFAULT_MIN_TEMP
from .parser import clamp_temperature, safe_float

ACTION_HEAT = "heat"
ACTION_OFF = "off"

AWAY_MODE_ECO_TEMP = "eco_temp"
AWAY_MODE_OFF = "off"
DEFAULT_AWAY_TEMP = 16.0
DEFAULT_AWAY_DELAY_MINUTES = 10


SLOT_SOURCE_MANUAL = "manual"
SLOT_SOURCE_LEARNED = "learned"


@dataclass(frozen=True)
class ScheduleSlot:
    """A single time-of-day floor heating schedule point."""

    time: str  # "HH:MM"
    action: str  # "heat" | "off"
    temperature: float | None = None
    label: str = ""
    source: str = SLOT_SOURCE_MANUAL  # "manual" | "learned"

    @property
    def minutes(self) -> int:
        hh, mm = self.time.split(":")
        return int(hh) * 60 + int(mm)

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass(frozen=True)
class ResolvedSlotInfo:
    """Result of evaluating a room's schedule at a specific local datetime."""

    active_slot: ScheduleSlot
    slot_key: str
    day_group: str  # "weekday" | "weekend"
    next_slot: ScheduleSlot | None
    next_change_time: str | None
    next_slot_key: str | None = None
    minutes_until_next: int | None = None

    def to_dict(self) -> dict[str, Any]:
        return {
            "active_slot": self.active_slot.to_dict(),
            "slot_key": self.slot_key,
            "day_group": self.day_group,
            "next_slot": self.next_slot.to_dict() if self.next_slot else None,
            "next_change_time": self.next_change_time,
            "next_slot_key": self.next_slot_key,
            "minutes_until_next": self.minutes_until_next,
        }


def parse_time_str(raw: Any) -> str | None:
    """Normalize time string to 'HH:MM' (24-hour), returning None if invalid."""
    if not isinstance(raw, str):
        return None
    text = raw.strip()
    parts = text.split(":")
    if len(parts) < 2:
        return None
    try:
        hh = int(parts[0])
        mm = int(parts[1])
    except ValueError:
        return None
    if not (0 <= hh <= 23 and 0 <= mm <= 59):
        return None
    return f"{hh:02d}:{mm:02d}"


def normalize_slot(
    raw: Mapping[str, Any],
    *,
    min_temp: float = DEFAULT_MIN_TEMP,
    max_temp: float = DEFAULT_MAX_TEMP,
) -> ScheduleSlot | None:
    """Validate and normalize a raw slot dictionary."""
    if not isinstance(raw, Mapping):
        return None
    time_str = parse_time_str(raw.get("time"))
    if time_str is None:
        return None

    action = str(raw.get("action", ACTION_HEAT)).strip().lower()
    if action not in (ACTION_HEAT, ACTION_OFF):
        action = ACTION_HEAT

    temp: float | None = None
    if action == ACTION_HEAT:
        parsed = safe_float(raw.get("temperature"), precision=1)
        if parsed is None:
            parsed = 21.0
        temp = round(clamp_temperature(parsed, min_temp, max_temp), 1)
    else:
        parsed = safe_float(raw.get("temperature"), precision=1)
        temp = round(clamp_temperature(parsed, min_temp, max_temp), 1) if parsed is not None else None

    label = str(raw.get("label", "") or "").strip()[:24]
    source = str(raw.get("source", SLOT_SOURCE_MANUAL) or SLOT_SOURCE_MANUAL).strip().lower()
    if source not in (SLOT_SOURCE_MANUAL, SLOT_SOURCE_LEARNED):
        source = SLOT_SOURCE_MANUAL
    return ScheduleSlot(
        time=time_str,
        action=action,
        temperature=temp,
        label=label,
        source=source,
    )


def normalize_slots(
    raw_slots: Sequence[Mapping[str, Any]] | None,
    *,
    min_temp: float = DEFAULT_MIN_TEMP,
    max_temp: float = DEFAULT_MAX_TEMP,
) -> list[ScheduleSlot]:
    """Normalize, deduplicate by time, and sort schedule slots chronologically."""
    if not raw_slots:
        return []
    by_time: dict[str, ScheduleSlot] = {}
    for item in raw_slots:
        slot = normalize_slot(item, min_temp=min_temp, max_temp=max_temp)
        if slot is not None:
            by_time[slot.time] = slot
    return sorted(by_time.values(), key=lambda s: s.minutes)


def default_room_schedule(room_name: str = "") -> dict[str, Any]:
    """Return a practical floor-heating starter schedule matched to room type."""
    lower = room_name.lower()
    # Kids / elderly rooms: warm all day for naps + 21:00 bedtime preheat + cooler restful night
    if any(k in lower for k in ("儿童", "老人", "宝宝", "婴儿", "kids", "baby", "elder", "nursery")):
        return {
            "enabled": False,
            "split_weekend": True,
            "weekday": [
                {"time": "06:45", "action": ACTION_HEAT, "temperature": 21.5, "label": "起床预热"},
                {"time": "09:00", "action": ACTION_HEAT, "temperature": 21.0, "label": "白天舒适"},
                {"time": "19:00", "action": ACTION_HEAT, "temperature": 22.0, "label": "睡前升温"},
                {"time": "21:15", "action": ACTION_HEAT, "temperature": 19.5, "label": "夜间安睡"},
            ],
            "weekend": [
                {"time": "07:30", "action": ACTION_HEAT, "temperature": 21.5, "label": "周末舒适"},
                {"time": "19:00", "action": ACTION_HEAT, "temperature": 22.0, "label": "睡前升温"},
                {"time": "21:15", "action": ACTION_HEAT, "temperature": 19.5, "label": "夜间安睡"},
            ],
        }

    # Master / adult bedroom: 08:00 wake-up preheat, daytime eco, 21:00 bedtime preheat, cooler overnight
    if any(k in lower for k in ("主卧", "卧", "床", "bedroom", "master")):
        return {
            "enabled": False,
            "split_weekend": True,
            "weekday": [
                {"time": "06:45", "action": ACTION_HEAT, "temperature": 22.0, "label": "起床预热"},
                {"time": "08:30", "action": ACTION_HEAT, "temperature": 19.0, "label": "上班节能"},
                {"time": "19:30", "action": ACTION_HEAT, "temperature": 22.0, "label": "睡前升温"},
                {"time": "21:15", "action": ACTION_HEAT, "temperature": 19.0, "label": "夜间安睡"},
            ],
            "weekend": [
                {"time": "07:30", "action": ACTION_HEAT, "temperature": 22.0, "label": "起床预热"},
                {"time": "09:30", "action": ACTION_HEAT, "temperature": 20.5, "label": "周末保温"},
                {"time": "19:30", "action": ACTION_HEAT, "temperature": 22.0, "label": "睡前升温"},
                {"time": "21:15", "action": ACTION_HEAT, "temperature": 19.0, "label": "夜间安睡"},
            ],
        }

    if any(k in lower for k in ("书房", "办公", "工作室", "study", "office")):
        return {
            "enabled": False,
            "split_weekend": True,
            "weekday": [
                {"time": "08:30", "action": ACTION_HEAT, "temperature": 21.5, "label": "工作舒适"},
                {"time": "21:00", "action": ACTION_OFF, "temperature": 18.0, "label": "夜间关闭"},
            ],
            "weekend": [
                {"time": "09:30", "action": ACTION_HEAT, "temperature": 21.5, "label": "日间舒适"},
                {"time": "21:00", "action": ACTION_OFF, "temperature": 18.0, "label": "夜间关闭"},
            ],
        }

    # Living room / general family area (elderly/kids home during the day, 21:00 bedtime)
    return {
        "enabled": False,
        "split_weekend": True,
        "weekday": [
            {"time": "06:30", "action": ACTION_HEAT, "temperature": 22.0, "label": "晨起预热"},
            {"time": "09:00", "action": ACTION_HEAT, "temperature": 21.5, "label": "白天舒适"},
            {"time": "17:00", "action": ACTION_HEAT, "temperature": 22.0, "label": "傍晚升温"},
            {"time": "20:30", "action": ACTION_HEAT, "temperature": 18.5, "label": "夜间保温"},
        ],
        "weekend": [
            {"time": "07:30", "action": ACTION_HEAT, "temperature": 22.0, "label": "周末全天"},
            {"time": "20:30", "action": ACTION_HEAT, "temperature": 18.5, "label": "夜间保温"},
        ],
    }


def default_schedule_store(
    entity_ids: Sequence[str],
    room_names: Mapping[str, str] | None = None,
) -> dict[str, Any]:
    """Create initial persistent schedule store structure."""
    names = room_names or {}
    return {
        "enabled": False,
        "away_enabled": False,
        "away_mode": AWAY_MODE_ECO_TEMP,
        "away_temperature": DEFAULT_AWAY_TEMP,
        "away_delay_minutes": DEFAULT_AWAY_DELAY_MINUTES,
        "person_entities": [],
        "rooms": {
            eid: default_room_schedule(names.get(eid, eid)) for eid in entity_ids
        },
    }


def normalize_room_schedule(
    raw: Mapping[str, Any] | None,
    *,
    room_name: str = "",
    min_temp: float = DEFAULT_MIN_TEMP,
    max_temp: float = DEFAULT_MAX_TEMP,
) -> dict[str, Any]:
    """Normalize a single room's schedule configuration."""
    fallback = default_room_schedule(room_name)
    if not isinstance(raw, Mapping):
        return fallback

    weekday_slots = normalize_slots(
        raw.get("weekday"), min_temp=min_temp, max_temp=max_temp
    )
    weekend_slots = normalize_slots(
        raw.get("weekend"), min_temp=min_temp, max_temp=max_temp
    )
    if not weekday_slots:
        weekday_slots = normalize_slots(
            fallback["weekday"], min_temp=min_temp, max_temp=max_temp
        )
    if not weekend_slots:
        weekend_slots = list(weekday_slots)

    return {
        "enabled": bool(raw.get("enabled", False)),
        "split_weekend": bool(raw.get("split_weekend", True)),
        "weekday": [s.to_dict() for s in weekday_slots],
        "weekend": [s.to_dict() for s in weekend_slots],
    }


def _day_group_for_date(dt: datetime, split_weekend: bool) -> str:
    if not split_weekend:
        return "weekday"
    return "weekend" if dt.weekday() >= 5 else "weekday"


def resolve_active_slot(
    room_schedule: Mapping[str, Any],
    now: datetime,
) -> ResolvedSlotInfo | None:
    """Resolve the currently active schedule slot and next upcoming change."""
    split_weekend = bool(room_schedule.get("split_weekend", True))
    today_group = _day_group_for_date(now, split_weekend)

    today_slots = normalize_slots(room_schedule.get(today_group))
    if not today_slots:
        today_slots = normalize_slots(room_schedule.get("weekday"))
    if not today_slots:
        return None

    now_minutes = now.hour * 60 + now.minute
    active: ScheduleSlot | None = None
    active_date = now.date()
    next_slot: ScheduleSlot | None = None
    next_date = now.date()

    for idx, slot in enumerate(today_slots):
        if slot.minutes <= now_minutes:
            active = slot
            next_slot = today_slots[idx + 1] if idx + 1 < len(today_slots) else None
        else:
            if active is None:
                next_slot = slot
            break

    if active is None:
        # Wrap around to the previous day's last slot (handles midnight crossing)
        yesterday = now - timedelta(days=1)
        y_group = _day_group_for_date(yesterday, split_weekend)
        y_slots = normalize_slots(room_schedule.get(y_group)) or today_slots
        active = y_slots[-1]
        active_date = yesterday.date()
        next_slot = today_slots[0]
        next_date = now.date()
    elif next_slot is None:
        # Next change is tomorrow's first slot
        tomorrow = now + timedelta(days=1)
        t_group = _day_group_for_date(tomorrow, split_weekend)
        t_slots = normalize_slots(room_schedule.get(t_group)) or today_slots
        next_slot = t_slots[0]
        next_date = tomorrow.date()

    slot_key = (
        f"{active_date.isoformat()}@{active.time}:{active.action}:"
        f"{'' if active.temperature is None else active.temperature}"
    )
    next_slot_key: str | None = None
    minutes_until_next: int | None = None
    if next_slot is not None:
        next_slot_key = (
            f"{next_date.isoformat()}@{next_slot.time}:{next_slot.action}:"
            f"{'' if next_slot.temperature is None else next_slot.temperature}"
        )
        day_diff = (next_date - now.date()).days
        minutes_until_next = max(1, day_diff * 1440 + next_slot.minutes - now_minutes)

    return ResolvedSlotInfo(
        active_slot=active,
        slot_key=slot_key,
        day_group=today_group,
        next_slot=next_slot,
        next_change_time=next_slot.time if next_slot else None,
        next_slot_key=next_slot_key,
        minutes_until_next=minutes_until_next,
    )


def evaluate_presence_away(
    person_states: Sequence[str],
    zone_home_state: str | None = None,
) -> bool | None:
    """Return True if everyone is away, False if anyone is home, None if unknown."""
    valid = [
        str(s).strip().lower()
        for s in person_states
        if s is not None and str(s).strip().lower() not in ("", "unknown", "unavailable")
    ]
    if valid:
        return all(state != "home" for state in valid)

    if zone_home_state is not None:
        try:
            count = int(float(zone_home_state))
            return count <= 0
        except (TypeError, ValueError):
            return None

    return None
