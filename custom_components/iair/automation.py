"""Pure-Python air quality + time-slot rule model, presets, and validation for iAir."""

from __future__ import annotations

from copy import deepcopy
from datetime import datetime, timedelta
import re
from typing import Any

from .const import (
    CLEAN_ACTION_OFF,
    CLEAN_ACTION_SLEEP,
    DEFAULT_HCHO_OFF,
    DEFAULT_HCHO_ON,
    DEFAULT_OFF_DELAY_MINUTES,
    DEFAULT_ON_DELAY_MINUTES,
    DEFAULT_OVERRIDE_HOLD_MINUTES,
    DEFAULT_PM25_OFF,
    DEFAULT_PM25_ON,
    SLOT_STRATEGY_ALWAYS_ON,
    SLOT_STRATEGY_AUTO_QUALITY,
    SLOT_STRATEGY_OFF,
    VALID_CLEAN_ACTIONS,
    VALID_SLOT_STRATEGIES,
)

_TIME_RE = re.compile(r"^([01]?\d|2[0-3]):([0-5]\d)$")


def parse_hhmm(value: Any, fallback: str = "08:00") -> str:
    """Normalize HH:MM string."""
    text = str(value or "").strip()
    match = _TIME_RE.match(text)
    if not match:
        return fallback
    return f"{int(match.group(1)):02d}:{int(match.group(2)):02d}"


def hhmm_to_minutes(hhmm: str) -> int:
    """Convert HH:MM to minutes since 00:00."""
    norm = parse_hhmm(hhmm)
    h, m = norm.split(":")
    return int(h) * 60 + int(m)


def minutes_in_slot(minute_of_day: int, start_min: int, end_min: int) -> bool:
    """Check whether minute_of_day falls inside [start_min, end_min), handling midnight wrap."""
    if start_min == end_min:
        return True
    if start_min < end_min:
        return start_min <= minute_of_day < end_min
    return minute_of_day >= start_min or minute_of_day < end_min


def validate_slot(raw: dict[str, Any], index: int = 0) -> dict[str, Any]:
    """Sanitize a single time-slot rule dict."""
    start = parse_hhmm(raw.get("start"), "07:30")
    end = parse_hhmm(raw.get("end"), "22:00")
    strategy = str(raw.get("strategy") or SLOT_STRATEGY_AUTO_QUALITY).strip()
    if strategy not in VALID_SLOT_STRATEGIES:
        strategy = SLOT_STRATEGY_AUTO_QUALITY

    preset = str(raw.get("preset") or ("睡眠" if strategy != SLOT_STRATEGY_OFF and hhmm_to_minutes(start) >= 21 * 60 else "自动")).strip()
    if not preset:
        preset = "自动"

    label = str(raw.get("label") or "").strip()
    if not label:
        if strategy == SLOT_STRATEGY_OFF:
            label = "夜间休眠"
        elif "睡眠" in preset or "sleep" in preset.lower():
            label = "夜间静音"
        elif strategy == SLOT_STRATEGY_ALWAYS_ON:
            label = "定时净化"
        else:
            label = f"时段 {index + 1}"

    slot: dict[str, Any] = {
        "label": label,
        "start": start,
        "end": end,
        "strategy": strategy,
        "preset": preset,
    }
    if raw.get("pm25_on") is not None:
        try:
            slot["pm25_on"] = max(5, min(300, int(round(float(raw["pm25_on"])))))
        except (TypeError, ValueError):
            pass
    if raw.get("pm25_off") is not None:
        try:
            slot["pm25_off"] = max(0, min(250, int(round(float(raw["pm25_off"])))))
        except (TypeError, ValueError):
            pass
    return slot


def default_slots_for_room(room_name: str) -> list[dict[str, Any]]:
    """Return tailored 24h default slots based on room type."""
    name = (room_name or "").strip()
    if any(k in name for k in ("书房", "办公", "study", "office")):
        return [
            {
                "label": "白天自动",
                "start": "08:00",
                "end": "23:00",
                "strategy": SLOT_STRATEGY_AUTO_QUALITY,
                "preset": "自动",
            },
            {
                "label": "深夜休眠",
                "start": "23:00",
                "end": "08:00",
                "strategy": SLOT_STRATEGY_OFF,
                "preset": "睡眠",
            },
        ]
    # Bedrooms & living rooms: daytime Auto, nighttime Silent/Sleep
    return [
        {
            "label": "白天自动",
            "start": "07:30",
            "end": "22:00",
            "strategy": SLOT_STRATEGY_AUTO_QUALITY,
            "preset": "自动",
        },
        {
            "label": "夜间睡眠",
            "start": "22:00",
            "end": "07:30",
            "strategy": SLOT_STRATEGY_AUTO_QUALITY,
            "preset": "睡眠",
        },
    ]


def default_room_rule(room_name: str = "") -> dict[str, Any]:
    """Create a sensible default automation rule for a purifier room."""
    return {
        "enabled": True,
        "pm25_on": DEFAULT_PM25_ON,
        "pm25_off": DEFAULT_PM25_OFF,
        "hcho_on": DEFAULT_HCHO_ON,
        "hcho_off": DEFAULT_HCHO_OFF,
        "on_delay_minutes": DEFAULT_ON_DELAY_MINUTES,
        "off_delay_minutes": DEFAULT_OFF_DELAY_MINUTES,
        "clean_action": CLEAN_ACTION_OFF,
        "slots": default_slots_for_room(room_name),
    }


def validate_room_rule(raw: dict[str, Any] | None, room_name: str = "") -> dict[str, Any]:
    """Validate and normalize a per-room automation rule."""
    base = default_room_rule(room_name)
    if not isinstance(raw, dict):
        return base

    enabled = bool(raw.get("enabled", base["enabled"]))

    try:
        pm25_on = max(10, min(300, int(round(float(raw.get("pm25_on", base["pm25_on"]))))))
    except (TypeError, ValueError):
        pm25_on = base["pm25_on"]

    try:
        pm25_off = max(0, min(250, int(round(float(raw.get("pm25_off", base["pm25_off"]))))))
    except (TypeError, ValueError):
        pm25_off = base["pm25_off"]

    # Ensure meaningful hysteresis gap (at least 5 µg/m³ below pm25_on)
    if pm25_off >= pm25_on:
        pm25_off = max(0, pm25_on - 10)

    try:
        hcho_on = round(max(0.03, min(0.5, float(raw.get("hcho_on", base["hcho_on"])))), 3)
    except (TypeError, ValueError):
        hcho_on = base["hcho_on"]

    try:
        hcho_off = round(max(0.01, min(0.4, float(raw.get("hcho_off", base["hcho_off"])))), 3)
    except (TypeError, ValueError):
        hcho_off = base["hcho_off"]

    if hcho_off >= hcho_on:
        hcho_off = round(max(0.01, hcho_on - 0.02), 3)

    try:
        on_delay = max(0, min(60, int(round(float(raw.get("on_delay_minutes", base["on_delay_minutes"]))))))
    except (TypeError, ValueError):
        on_delay = base["on_delay_minutes"]

    try:
        off_delay = max(0, min(120, int(round(float(raw.get("off_delay_minutes", base["off_delay_minutes"]))))))
    except (TypeError, ValueError):
        off_delay = base["off_delay_minutes"]

    clean_action = str(raw.get("clean_action") or base["clean_action"]).strip()
    if clean_action not in VALID_CLEAN_ACTIONS:
        clean_action = CLEAN_ACTION_OFF

    raw_slots = raw.get("slots")
    if isinstance(raw_slots, list) and raw_slots:
        slots = [validate_slot(s, idx) for idx, s in enumerate(raw_slots) if isinstance(s, dict)]
    else:
        slots = base["slots"]

    if not slots:
        slots = base["slots"]

    return {
        "enabled": enabled,
        "pm25_on": pm25_on,
        "pm25_off": pm25_off,
        "hcho_on": hcho_on,
        "hcho_off": hcho_off,
        "on_delay_minutes": on_delay,
        "off_delay_minutes": off_delay,
        "clean_action": clean_action,
        "slots": slots,
    }


def default_automation_config(rooms_cfg: list[dict[str, Any]]) -> dict[str, Any]:
    """Create initial full automation config for all configured purifier rooms."""
    room_rules: dict[str, dict[str, Any]] = {}
    for room in rooms_cfg:
        if room.get("control_type") in ("fan", "switch_select"):
            room_rules[room["id"]] = default_room_rule(room.get("name", ""))
    return {
        "enabled": True,
        "override_hold_minutes": DEFAULT_OVERRIDE_HOLD_MINUTES,
        "rooms": room_rules,
    }


def validate_automation_config(
    raw: dict[str, Any] | None,
    rooms_cfg: list[dict[str, Any]],
) -> dict[str, Any]:
    """Ensure every purifier room has a valid rule and prune stale rooms."""
    base = default_automation_config(rooms_cfg)
    if not isinstance(raw, dict):
        return base

    enabled = bool(raw.get("enabled", True))
    try:
        hold = max(
            15,
            min(720, int(round(float(raw.get("override_hold_minutes", DEFAULT_OVERRIDE_HOLD_MINUTES))))),
        )
    except (TypeError, ValueError):
        hold = DEFAULT_OVERRIDE_HOLD_MINUTES

    raw_rooms = raw.get("rooms") if isinstance(raw.get("rooms"), dict) else {}
    validated_rooms: dict[str, dict[str, Any]] = {}
    for room in rooms_cfg:
        if room.get("control_type") not in ("fan", "switch_select"):
            continue
        rid = room["id"]
        validated_rooms[rid] = validate_room_rule(raw_rooms.get(rid), room.get("name", ""))

    return {
        "enabled": enabled,
        "override_hold_minutes": hold,
        "rooms": validated_rooms,
    }


def resolve_active_slot(
    rule: dict[str, Any],
    local_now: datetime,
) -> tuple[dict[str, Any] | None, int | None]:
    """Return (active_slot, slot_index) for local_now."""
    slots = rule.get("slots") or []
    minute_of_day = local_now.hour * 60 + local_now.minute
    for idx, slot in enumerate(slots):
        start_min = hhmm_to_minutes(slot.get("start", "00:00"))
        end_min = hhmm_to_minutes(slot.get("end", "23:59"))
        if minutes_in_slot(minute_of_day, start_min, end_min):
            return deepcopy(slot), idx
    return None, None


def compute_next_slot_change(
    rule: dict[str, Any],
    local_now: datetime,
) -> dict[str, Any] | None:
    """Find the soonest upcoming slot start boundary within the next 24h."""
    slots = rule.get("slots") or []
    if len(slots) <= 1:
        return None
    now_min = local_now.hour * 60 + local_now.minute
    best_delta = 24 * 60 + 1
    best_slot: dict[str, Any] | None = None

    for slot in slots:
        start_min = hhmm_to_minutes(slot.get("start", "00:00"))
        delta = (start_min - now_min) % (24 * 60)
        if delta == 0:
            delta = 24 * 60
        if delta < best_delta:
            best_delta = delta
            best_slot = slot

    if best_slot is None:
        return None
    change_dt = local_now.replace(second=0, microsecond=0) + timedelta(minutes=best_delta)
    return {
        "time": best_slot.get("start"),
        "label": best_slot.get("label"),
        "strategy": best_slot.get("strategy"),
        "preset": best_slot.get("preset"),
        "in_minutes": best_delta,
        "at": change_dt.isoformat(),
    }


def effective_slot_thresholds(
    rule: dict[str, Any],
    slot: dict[str, Any] | None,
) -> tuple[int, int]:
    """Return (pm25_on, pm25_off) taking optional per-slot override into account."""
    pm25_on = rule.get("pm25_on", DEFAULT_PM25_ON)
    pm25_off = rule.get("pm25_off", DEFAULT_PM25_OFF)
    if slot:
        if slot.get("pm25_on") is not None:
            pm25_on = int(slot["pm25_on"])
        if slot.get("pm25_off") is not None:
            pm25_off = int(slot["pm25_off"])
    if pm25_off >= pm25_on:
        pm25_off = max(0, pm25_on - 5)
    return pm25_on, pm25_off
