"""Persistent per-room air conditioner schedule helpers for iHome."""

from __future__ import annotations

from collections.abc import Mapping
from datetime import datetime
from typing import Any

VALID_AC_ACTIONS = ("cool", "heat", "dry", "fan_only", "auto", "off")


def _parse_hhmm(raw: Any) -> tuple[int, str] | None:
    """Parse HH:MM 24h time string into (minutes_since_midnight, 'HH:MM')."""
    if not isinstance(raw, str):
        return None
    parts = raw.strip().split(":")
    if len(parts) < 2:
        return None
    try:
        hh = int(parts[0])
        mm = int(parts[1])
    except ValueError:
        return None
    if not (0 <= hh <= 23 and 0 <= mm <= 59):
        return None
    return hh * 60 + mm, f"{hh:02d}:{mm:02d}"


def _clamp_temp(raw: Any, min_temp: float, max_temp: float, default: float | None = 25.0) -> float | None:
    if raw is None or isinstance(raw, bool):
        val = default
    else:
        try:
            val = float(raw)
        except (TypeError, ValueError):
            val = default
    if val is None or val != val:
        return None
    lo = min(float(min_temp), float(max_temp))
    hi = max(float(min_temp), float(max_temp))
    return round(max(lo, min(hi, val)), 1)


def default_ac_schedule(room_name: str = "") -> dict[str, Any]:
    """Return sensible default weekday/weekend AC sleep schedule (disabled by default)."""
    _ = room_name
    return {
        "enabled": False,
        "split_weekend": True,
        "weekday": [
            {"time": "22:00", "action": "cool", "temperature": 25.0},
            {"time": "07:00", "action": "off", "temperature": 25.0},
        ],
        "weekend": [
            {"time": "22:30", "action": "cool", "temperature": 25.0},
            {"time": "08:00", "action": "off", "temperature": 25.0},
        ],
    }


def normalize_ac_slot(
    raw: Any,
    *,
    min_temp: float = 16.0,
    max_temp: float = 30.0,
) -> dict[str, Any] | None:
    """Validate and normalize a single AC schedule time point."""
    if not isinstance(raw, Mapping):
        return None
    parsed = _parse_hhmm(raw.get("time"))
    if parsed is None:
        return None
    _, time_str = parsed
    action = str(raw.get("action") or "cool").strip().lower()
    if action not in VALID_AC_ACTIONS:
        action = "cool"
    temp = _clamp_temp(
        raw.get("temperature"),
        min_temp,
        max_temp,
        default=None if action in ("off", "fan_only") else 25.0,
    )
    return {
        "time": time_str,
        "action": action,
        "temperature": temp,
    }


def _normalize_slot_list(
    raw_slots: Any,
    *,
    min_temp: float,
    max_temp: float,
) -> list[dict[str, Any]]:
    if not isinstance(raw_slots, list):
        return []
    by_min: dict[int, dict[str, Any]] = {}
    for item in raw_slots:
        norm = normalize_ac_slot(item, min_temp=min_temp, max_temp=max_temp)
        if norm is None:
            continue
        parsed = _parse_hhmm(norm["time"])
        if parsed is None:
            continue
        by_min[parsed[0]] = norm
    return [by_min[m] for m in sorted(by_min)]


def normalize_ac_schedule(
    raw: Any,
    *,
    room_name: str = "",
    min_temp: float = 16.0,
    max_temp: float = 30.0,
) -> dict[str, Any]:
    """Validate and normalize a per-room AC schedule payload."""
    fallback = default_ac_schedule(room_name)
    if not isinstance(raw, Mapping):
        return fallback

    weekday = _normalize_slot_list(raw.get("weekday"), min_temp=min_temp, max_temp=max_temp)
    if not weekday:
        weekday = _normalize_slot_list(fallback["weekday"], min_temp=min_temp, max_temp=max_temp)

    weekend = _normalize_slot_list(raw.get("weekend"), min_temp=min_temp, max_temp=max_temp)
    if not weekend:
        weekend = _normalize_slot_list(fallback["weekend"], min_temp=min_temp, max_temp=max_temp)

    return {
        "enabled": bool(raw.get("enabled", False)),
        "split_weekend": bool(raw.get("split_weekend", True)),
        "weekday": weekday,
        "weekend": weekend,
    }


def find_due_ac_slot(schedule: Mapping[str, Any] | None, local_now: datetime) -> dict[str, Any] | None:
    """Return the due AC schedule slot matching local_now's HH:MM when enabled."""
    if not isinstance(schedule, Mapping) or not schedule.get("enabled"):
        return None
    split_weekend = bool(schedule.get("split_weekend", True))
    day_key = "weekend" if (split_weekend and local_now.weekday() >= 5) else "weekday"
    slots = schedule.get(day_key)
    if not isinstance(slots, list):
        return None
    target_hhmm = f"{local_now.hour:02d}:{local_now.minute:02d}"
    for slot in slots:
        if isinstance(slot, Mapping) and str(slot.get("time") or "") == target_hhmm:
            return dict(slot)
    return None
