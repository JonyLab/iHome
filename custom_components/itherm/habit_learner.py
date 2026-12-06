"""Pure-Python Auto-Schedule habit clustering and schedule evolution for iTherm."""

from __future__ import annotations

from dataclasses import asdict, dataclass
from datetime import datetime, timedelta
import math
from statistics import median
from typing import Any, Mapping, Sequence
import uuid

from .const import DEFAULT_MAX_TEMP, DEFAULT_MIN_TEMP, DEFAULT_TEMP_STEP
from .parser import clamp_temperature, safe_float
from .schedule import (
    ACTION_HEAT,
    ACTION_OFF,
    SLOT_SOURCE_LEARNED,
    normalize_room_schedule,
    normalize_slots,
)

DEFAULT_COALESCE_MINUTES = 10
DEFAULT_WINDOW_DAYS = 14
DEFAULT_RECENCY_DAYS = 10
DEFAULT_TIME_RADIUS_MINUTES = 45
DEFAULT_TEMP_TOLERANCE = 1.5
DEFAULT_SUPPRESSION_DAYS = 14
DEFAULT_MAX_SLOTS_PER_DAY = 8
MAX_EVENTS_PER_ROOM = 200
MAX_HISTORY_RECORDS = 30


def circular_minute_diff(a: int, b: int) -> int:
    """Shortest distance in minutes on a 24-hour clock (0..720)."""
    diff = abs((a % 1440) - (b % 1440))
    return min(diff, 1440 - diff)


def circular_mean_minutes(minutes_list: Sequence[int]) -> int:
    """Compute circular mean time-of-day in minutes, handling midnight wrap."""
    if not minutes_list:
        return 0
    sin_sum = 0.0
    cos_sum = 0.0
    for m in minutes_list:
        angle = (float(m % 1440) / 1440.0) * 2.0 * math.pi
        sin_sum += math.sin(angle)
        cos_sum += math.cos(angle)
    if abs(sin_sum) < 1e-9 and abs(cos_sum) < 1e-9:
        return int(minutes_list[0]) % 1440
    mean_angle = math.atan2(sin_sum, cos_sum)
    if mean_angle < 0:
        mean_angle += 2.0 * math.pi
    return int(round((mean_angle / (2.0 * math.pi)) * 1440.0)) % 1440


def snap_minutes(minutes: int, step: int = 15) -> int:
    """Snap minutes-of-day to nearest `step`-minute mark (wrapping 1440 -> 0)."""
    snapped = int(round(float(minutes) / float(step))) * step
    return snapped % 1440


def format_minutes_hhmm(minutes: int) -> str:
    m = int(minutes) % 1440
    return f"{m // 60:02d}:{m % 60:02d}"


def snap_temperature(
    value: float,
    min_temp: float = DEFAULT_MIN_TEMP,
    max_temp: float = DEFAULT_MAX_TEMP,
    step: float = DEFAULT_TEMP_STEP,
) -> float:
    s = step if step and step > 0 else DEFAULT_TEMP_STEP
    snapped = min_temp + round((value - min_temp) / s) * s
    return round(clamp_temperature(snapped, min_temp, max_temp), 1)


@dataclass
class ManualHabitEvent:
    """A single coalesced manual user temperature or power adjustment."""

    id: str
    entity_id: str
    timestamp: str
    date_str: str
    day_group: str  # "weekday" | "weekend"
    minutes: int  # 0..1439 local time
    action: str  # "heat" | "off"
    temperature: float | None
    source: str = "service"  # "service" | "panel" | "ha_climate"
    consumed: bool = False

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)

    @classmethod
    def from_dict(cls, raw: Mapping[str, Any]) -> ManualHabitEvent | None:
        if not isinstance(raw, Mapping):
            return None
        entity_id = str(raw.get("entity_id") or "").strip()
        ts = str(raw.get("timestamp") or "").strip()
        date_str = str(raw.get("date_str") or "").strip()
        if not entity_id or not ts or not date_str:
            return None
        day_group = str(raw.get("day_group") or "weekday").strip().lower()
        if day_group not in ("weekday", "weekend"):
            day_group = "weekday"
        action = str(raw.get("action") or ACTION_HEAT).strip().lower()
        if action not in (ACTION_HEAT, ACTION_OFF):
            action = ACTION_HEAT
        try:
            minutes = int(raw.get("minutes", 0)) % 1440
        except (TypeError, ValueError):
            return None
        temp = safe_float(raw.get("temperature"), precision=1)
        if action == ACTION_HEAT and temp is None:
            return None
        return cls(
            id=str(raw.get("id") or uuid.uuid4().hex[:10]),
            entity_id=entity_id,
            timestamp=ts,
            date_str=date_str,
            day_group=day_group,
            minutes=minutes,
            action=action,
            temperature=temp,
            source=str(raw.get("source") or "service"),
            consumed=bool(raw.get("consumed", False)),
        )


@dataclass(frozen=True)
class HabitCluster:
    """A detected recurring manual heating/power pattern."""

    entity_id: str
    day_group: str
    center_minutes: int
    time_str: str
    action: str
    temperature: float | None
    distinct_days: int
    required_days: int
    event_ids: tuple[str, ...]
    latest_timestamp: str
    is_ready: bool

    def to_dict(self) -> dict[str, Any]:
        return {
            "entity_id": self.entity_id,
            "day_group": self.day_group,
            "time": self.time_str,
            "action": self.action,
            "temperature": self.temperature,
            "distinct_days": self.distinct_days,
            "required_days": self.required_days,
            "is_ready": self.is_ready,
            "latest_timestamp": self.latest_timestamp,
        }


@dataclass
class SuppressionRecord:
    """Prevents re-applying a habit cluster the user recently undid."""

    entity_id: str
    day_group: str
    minutes: int
    action: str
    expires_at: str

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)

    @classmethod
    def from_dict(cls, raw: Mapping[str, Any]) -> SuppressionRecord | None:
        if not isinstance(raw, Mapping):
            return None
        eid = str(raw.get("entity_id") or "").strip()
        exp = str(raw.get("expires_at") or "").strip()
        if not eid or not exp:
            return None
        dg = str(raw.get("day_group") or "weekday").strip().lower()
        if dg not in ("weekday", "weekend"):
            dg = "weekday"
        act = str(raw.get("action") or ACTION_HEAT).strip().lower()
        try:
            mins = int(raw.get("minutes", 0)) % 1440
        except (TypeError, ValueError):
            return None
        return cls(
            entity_id=eid,
            day_group=dg,
            minutes=mins,
            action=act,
            expires_at=exp,
        )


@dataclass
class LearnedChangeRecord:
    """Persistent audit & undo record for an auto-applied schedule mutation."""

    id: str
    timestamp: str
    entity_id: str
    room_name: str
    day_group: str
    change_type: str  # "add_slot" | "update_slot"
    summary: str
    before_schedule: dict[str, Any]
    after_slot: dict[str, Any]
    sample_days: int
    undone: bool = False
    event_ids: list[str] | None = None

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)

    @classmethod
    def from_dict(cls, raw: Mapping[str, Any]) -> LearnedChangeRecord | None:
        if not isinstance(raw, Mapping):
            return None
        rid = str(raw.get("id") or "").strip()
        eid = str(raw.get("entity_id") or "").strip()
        if not rid or not eid:
            return None
        before = raw.get("before_schedule")
        after = raw.get("after_slot")
        if not isinstance(before, dict) or not isinstance(after, dict):
            return None
        try:
            sample_days = max(1, int(raw.get("sample_days", 1)))
        except (TypeError, ValueError):
            sample_days = 1
        return cls(
            id=rid,
            timestamp=str(raw.get("timestamp") or ""),
            entity_id=eid,
            room_name=str(raw.get("room_name") or eid),
            day_group=str(raw.get("day_group") or "weekday"),
            change_type=str(raw.get("change_type") or "update_slot"),
            summary=str(raw.get("summary") or ""),
            before_schedule=dict(before),
            after_slot=dict(after),
            sample_days=sample_days,
            undone=bool(raw.get("undone", False)),
            event_ids=list(raw.get("event_ids") or []),
        )


def _parse_iso(ts: str) -> datetime | None:
    try:
        return datetime.fromisoformat(ts)
    except (TypeError, ValueError):
        return None


def _compare_dt_seconds(a: datetime, b: datetime) -> float:
    """Return (a - b) in seconds safely even if one datetime is naive and one aware."""
    if (a.tzinfo is None) != (b.tzinfo is None):
        a = a.replace(tzinfo=None)
        b = b.replace(tzinfo=None)
    return (a - b).total_seconds()


def make_manual_event(
    *,
    entity_id: str,
    now: datetime,
    action: str,
    temperature: float | None,
    source: str = "service",
) -> ManualHabitEvent:
    """Create a ManualHabitEvent from a local datetime and adjustment parameters."""
    act = ACTION_OFF if str(action).lower() == ACTION_OFF else ACTION_HEAT
    day_group = "weekend" if now.weekday() >= 5 else "weekday"
    temp = round(float(temperature), 1) if (act == ACTION_HEAT and temperature is not None) else None
    return ManualHabitEvent(
        id=f"ev_{uuid.uuid4().hex[:10]}",
        entity_id=entity_id,
        timestamp=now.isoformat(),
        date_str=now.date().isoformat(),
        day_group=day_group,
        minutes=(now.hour * 60 + now.minute) % 1440,
        action=act,
        temperature=temp,
        source=source,
        consumed=False,
    )


def coalesce_manual_event(
    events: list[ManualHabitEvent],
    new_event: ManualHabitEvent,
    *,
    coalesce_minutes: int = DEFAULT_COALESCE_MINUTES,
) -> ManualHabitEvent:
    """Merge rapid successive nudges for the same room into a single intent event."""
    new_dt = _parse_iso(new_event.timestamp)
    if new_dt is not None:
        for existing in reversed(events):
            if existing.entity_id != new_event.entity_id or existing.consumed:
                continue
            ex_dt = _parse_iso(existing.timestamp)
            if ex_dt is None:
                continue
            delta_sec = _compare_dt_seconds(new_dt, ex_dt)
            if 0.0 <= delta_sec <= coalesce_minutes * 60:
                existing.timestamp = new_event.timestamp
                existing.date_str = new_event.date_str
                existing.day_group = new_event.day_group
                existing.minutes = new_event.minutes
                existing.action = new_event.action
                existing.temperature = new_event.temperature
                existing.source = new_event.source
                return existing
            if delta_sec > coalesce_minutes * 60:
                break

    events.append(new_event)
    # Trim oldest events for this room if exceeding cap
    room_indices = [i for i, e in enumerate(events) if e.entity_id == new_event.entity_id]
    if len(room_indices) > MAX_EVENTS_PER_ROOM:
        drop_count = len(room_indices) - MAX_EVENTS_PER_ROOM
        drop_set = set(room_indices[:drop_count])
        events[:] = [e for idx, e in enumerate(events) if idx not in drop_set]
    return new_event


def prune_old_events(
    events: list[ManualHabitEvent],
    now: datetime,
    *,
    retain_days: int = 30,
) -> list[ManualHabitEvent]:
    """Keep only events within the retention window."""
    max_sec = retain_days * 86400
    kept: list[ManualHabitEvent] = []
    for ev in events:
        dt = _parse_iso(ev.timestamp)
        if dt is None:
            continue
        if _compare_dt_seconds(now, dt) <= max_sec:
            kept.append(ev)
    return kept


def prune_expired_suppressions(
    suppressions: list[SuppressionRecord],
    now: datetime,
) -> list[SuppressionRecord]:
    kept: list[SuppressionRecord] = []
    for sup in suppressions:
        exp = _parse_iso(sup.expires_at)
        if exp is not None and _compare_dt_seconds(exp, now) > 0:
            kept.append(sup)
    return kept


def is_suppressed(
    suppressions: Sequence[SuppressionRecord],
    *,
    entity_id: str,
    day_group: str,
    minutes: int,
    action: str,
    now: datetime,
    time_radius_min: int = DEFAULT_TIME_RADIUS_MINUTES,
) -> bool:
    """Return True if an active undo suppression blocks learning this time bucket."""
    for sup in suppressions:
        if sup.entity_id != entity_id:
            continue
        if sup.day_group != day_group:
            continue
        if sup.action != action:
            continue
        exp = _parse_iso(sup.expires_at)
        if exp is None or _compare_dt_seconds(exp, now) <= 0:
            continue
        if circular_minute_diff(sup.minutes, minutes) <= time_radius_min:
            return True
    return False


def cluster_habit_events(
    events: Sequence[ManualHabitEvent],
    *,
    entity_id: str,
    split_weekend: bool,
    now: datetime,
    required_days: int = 3,
    window_days: int = DEFAULT_WINDOW_DAYS,
    recency_days: int = DEFAULT_RECENCY_DAYS,
    time_radius_min: int = DEFAULT_TIME_RADIUS_MINUTES,
    temp_tolerance: float = DEFAULT_TEMP_TOLERANCE,
    min_temp: float = DEFAULT_MIN_TEMP,
    max_temp: float = DEFAULT_MAX_TEMP,
    temp_step: float = DEFAULT_TEMP_STEP,
    suppressions: Sequence[SuppressionRecord] = (),
) -> tuple[list[HabitCluster], list[HabitCluster]]:
    """Cluster recent unconsumed manual events into (ready_clusters, forming_clusters)."""
    req_days = max(2, min(7, int(required_days)))
    window_sec = window_days * 86400
    recency_sec = recency_days * 86400

    # Group eligible unconsumed events by effective day_group
    by_group: dict[str, list[tuple[datetime, ManualHabitEvent]]] = {
        "weekday": [],
        "weekend": [],
    }
    for ev in events:
        if ev.entity_id != entity_id or ev.consumed:
            continue
        dt = _parse_iso(ev.timestamp)
        if dt is None:
            continue
        age_sec = _compare_dt_seconds(now, dt)
        if age_sec < -300 or age_sec > window_sec:
            continue
        eff_group = ev.day_group if split_weekend else "weekday"
        by_group[eff_group].append((dt, ev))

    ready: list[HabitCluster] = []
    forming: list[HabitCluster] = []

    for day_group, items in by_group.items():
        if not items:
            continue
        # Anchor clusters on newest events first
        items.sort(key=lambda pair: pair[0], reverse=True)
        used_ids: set[str] = set()

        for seed_dt, seed in items:
            if seed.id in used_ids:
                continue
            members: list[tuple[datetime, ManualHabitEvent]] = []
            for dt, ev in items:
                if ev.id in used_ids:
                    continue
                if ev.action != seed.action:
                    continue
                if circular_minute_diff(ev.minutes, seed.minutes) > time_radius_min:
                    continue
                if seed.action == ACTION_HEAT:
                    if ev.temperature is None or seed.temperature is None:
                        continue
                    if abs(ev.temperature - seed.temperature) > temp_tolerance:
                        continue
                members.append((dt, ev))

            if not members:
                continue

            distinct_dates = {ev.date_str for _, ev in members}
            distinct_count = len(distinct_dates)
            if distinct_count < max(2, req_days - 1) and not (
                req_days == 2 and distinct_count == 1
            ):
                continue

            # Check recency of latest member
            latest_dt, latest_ev = max(members, key=lambda pair: pair[0])
            if _compare_dt_seconds(now, latest_dt) > recency_sec:
                continue

            # Compute snapped center time and median temperature
            center_min = snap_minutes(
                circular_mean_minutes([ev.minutes for _, ev in members]),
                step=15,
            )
            cluster_temp: float | None = None
            if seed.action == ACTION_HEAT:
                temps = [
                    ev.temperature for _, ev in members if ev.temperature is not None
                ]
                if not temps:
                    continue
                if (max(temps) - min(temps)) > temp_tolerance:
                    continue
                cluster_temp = snap_temperature(
                    float(median(temps)),
                    min_temp=min_temp,
                    max_temp=max_temp,
                    step=temp_step,
                )

            if is_suppressed(
                suppressions,
                entity_id=entity_id,
                day_group=day_group,
                minutes=center_min,
                action=seed.action,
                now=now,
                time_radius_min=time_radius_min,
            ):
                for _, ev in members:
                    used_ids.add(ev.id)
                continue

            is_ready = distinct_count >= req_days
            cluster = HabitCluster(
                entity_id=entity_id,
                day_group=day_group,
                center_minutes=center_min,
                time_str=format_minutes_hhmm(center_min),
                action=seed.action,
                temperature=cluster_temp,
                distinct_days=distinct_count,
                required_days=req_days,
                event_ids=tuple(ev.id for _, ev in members),
                latest_timestamp=latest_ev.timestamp,
                is_ready=is_ready,
            )
            for _, ev in members:
                used_ids.add(ev.id)

            if is_ready:
                ready.append(cluster)
            else:
                forming.append(cluster)

    ready.sort(key=lambda c: (c.day_group, c.center_minutes))
    forming.sort(key=lambda c: (-c.distinct_days, c.day_group, c.center_minutes))
    return ready, forming


def _active_slot_at_minutes(slots: Sequence[Any], minutes: int) -> Any | None:
    if not slots:
        return None
    active = None
    for slot in slots:
        if slot.minutes <= minutes:
            active = slot
        else:
            break
    return active if active is not None else slots[-1]


def propose_and_apply_cluster(
    room_schedule: Mapping[str, Any],
    cluster: HabitCluster,
    *,
    room_name: str,
    min_temp: float = DEFAULT_MIN_TEMP,
    max_temp: float = DEFAULT_MAX_TEMP,
    max_slots: int = DEFAULT_MAX_SLOTS_PER_DAY,
    time_radius_min: int = DEFAULT_TIME_RADIUS_MINUTES,
) -> tuple[dict[str, Any], str, dict[str, Any], str] | None:
    """Apply a ready HabitCluster to a room schedule.

    Returns (updated_room_schedule, change_type, after_slot_dict, summary) or None if no change needed.
    """
    normalized = normalize_room_schedule(
        room_schedule,
        room_name=room_name,
        min_temp=min_temp,
        max_temp=max_temp,
    )
    split_weekend = bool(normalized.get("split_weekend", True))
    day_key = cluster.day_group if split_weekend else "weekday"
    slots = normalize_slots(
        normalized.get(day_key), min_temp=min_temp, max_temp=max_temp
    )

    # Check if an existing slot is within ±time_radius_min
    nearest_idx: int | None = None
    nearest_dist = 10_000
    for idx, slot in enumerate(slots):
        dist = circular_minute_diff(slot.minutes, cluster.center_minutes)
        if dist <= time_radius_min and dist < nearest_dist:
            nearest_dist = dist
            nearest_idx = idx

    new_slot_dict: dict[str, Any] = {
        "time": cluster.time_str,
        "action": cluster.action,
        "temperature": cluster.temperature,
        "label": "习惯学习",
        "source": SLOT_SOURCE_LEARNED,
    }
    raw_list = [s.to_dict() for s in slots]
    day_label = (
        "每天"
        if not split_weekend
        else ("周末" if day_key == "weekend" else "工作日")
    )
    target_desc = (
        "自动关机"
        if cluster.action == ACTION_OFF
        else f"{cluster.temperature:.1f}°C"
    )

    if nearest_idx is not None:
        existing = slots[nearest_idx]
        same_action = existing.action == cluster.action
        same_temp = (
            cluster.action == ACTION_OFF
            or (
                existing.temperature is not None
                and cluster.temperature is not None
                and abs(existing.temperature - cluster.temperature) < 0.5
            )
        )
        same_time = nearest_dist < 20
        if same_action and same_temp and same_time:
            return None

        if existing.label and existing.label != "习惯学习":
            new_slot_dict["label"] = existing.label
        raw_list[nearest_idx] = new_slot_dict
        change_type = "update_slot"
        summary = (
            f"{room_name} {day_label} {cluster.time_str} 调整为 {target_desc}"
            f"（连续 {cluster.distinct_days} 天习惯）"
        )
    else:
        active_at_time = _active_slot_at_minutes(slots, cluster.center_minutes)
        if active_at_time is not None:
            same_action = active_at_time.action == cluster.action
            same_temp = (
                cluster.action == ACTION_OFF
                or (
                    active_at_time.temperature is not None
                    and cluster.temperature is not None
                    and abs(active_at_time.temperature - cluster.temperature) < 0.5
                )
            )
            if same_action and same_temp:
                return None

        if len(raw_list) >= max_slots:
            return None

        raw_list.append(new_slot_dict)
        change_type = "add_slot"
        summary = (
            f"{room_name} {day_label} 新增 {cluster.time_str} → {target_desc}"
            f"（连续 {cluster.distinct_days} 天习惯）"
        )

    updated = {
        "enabled": True,  # Auto-Schedule automatically activates scheduling for this room
        "split_weekend": split_weekend,
        "weekday": raw_list if day_key == "weekday" else list(normalized["weekday"]),
        "weekend": (
            raw_list
            if (day_key == "weekend" or not split_weekend)
            else list(normalized["weekend"])
        ),
    }
    final_schedule = normalize_room_schedule(
        updated,
        room_name=room_name,
        min_temp=min_temp,
        max_temp=max_temp,
    )
    return final_schedule, change_type, new_slot_dict, summary


def build_suppression_for_change(
    record: LearnedChangeRecord,
    now: datetime,
    *,
    days: int = DEFAULT_SUPPRESSION_DAYS,
) -> SuppressionRecord:
    """Create a suppression window after the user undoes an auto-learned change."""
    after_time = str(record.after_slot.get("time") or "00:00")
    try:
        hh, mm = after_time.split(":")
        mins = (int(hh) * 60 + int(mm)) % 1440
    except (TypeError, ValueError):
        mins = 0
    action = str(record.after_slot.get("action") or ACTION_HEAT).lower()
    return SuppressionRecord(
        entity_id=record.entity_id,
        day_group=record.day_group,
        minutes=mins,
        action=action,
        expires_at=(now + timedelta(days=days)).isoformat(),
    )
