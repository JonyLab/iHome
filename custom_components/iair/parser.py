"""Discovery, device-to-room pairing, and air quality normalization for iAir."""

from __future__ import annotations

from dataclasses import dataclass, field
import math
import re
from typing import Any

from .const import (
    CO2_VENTILATION_HIGH,
    CO2_VENTILATION_WARN,
    CONTROL_TYPE_FAN,
    CONTROL_TYPE_MONITOR_ONLY,
    CONTROL_TYPE_SWITCH_SELECT,
    DEDICATED_MONITOR_KEYWORDS,
    DOMAIN,
    HCHO_WARN,
    PRESET_AUTO_CANDIDATES,
    PRESET_FAVORITE_CANDIDATES,
    PRESET_MANUAL_CANDIDATES,
    PRESET_SLEEP_CANDIDATES,
    PURIFIER_KEYWORDS,
    ROOM_AQI_TEXT_ENTITY,
    ROOM_CO2_ENTITY,
    ROOM_CONTROL_TYPE,
    ROOM_FAN_ENTITY,
    ROOM_FAN_LEVEL_ENTITY,
    ROOM_FILTER_DAYS_ENTITY,
    ROOM_FILTER_LIFE_ENTITY,
    ROOM_HCHO_ENTITY,
    ROOM_HUMIDITY_ENTITY,
    ROOM_ID,
    ROOM_MODE_ENTITY,
    ROOM_NAME,
    ROOM_PM10_ENTITY,
    ROOM_PM25_ENTITY,
    ROOM_PURIFIER_PM25_ENTITY,
    ROOM_RPM_ENTITY,
    ROOM_SWITCH_ENTITY,
    ROOM_TEMP_ENTITY,
)

UNAVAILABLE_STATES = {"unavailable", "unknown", "none", ""}

# Known 16-bit unsigned sentinel values reported by Midea/MIoT sensors when powered off / standby
INVALID_SENTINEL_VALUES = frozenset({65534, 65535})

# Valid physical bounds per sensor metric: (min_val, max_val, max_inclusive)
_SENSOR_BOUNDS: dict[str, tuple[float, float, bool]] = {
    "pm25": (0.0, 2000.0, False),
    "purifier_pm25": (0.0, 2000.0, False),
    "pm10": (0.0, 2000.0, False),
    "co2": (0.0, 50000.0, False),
    "hcho": (0.0, 100.0, False),
    "temperature": (-50.0, 100.0, True),
    "humidity": (0.0, 100.0, True),
    "filter_life": (0.0, 100.0, True),
    "filter_days": (0.0, 10000.0, False),
    "rpm": (0.0, 50000.0, False),
}

_IAIR_OBJECT_ID_PREFIXES = (
    f"{DOMAIN}_",
    "quan_wu_kong_qi_",
)

_IAIR_OBJECT_ID_SUFFIXES = (
    "_zui_gao_pm2_5",
    "_max_pm25",
    "_iair_overview",
)

_ROOM_SENSOR_KEYS = (
    ROOM_PM25_ENTITY,
    ROOM_PURIFIER_PM25_ENTITY,
    ROOM_PM10_ENTITY,
    ROOM_CO2_ENTITY,
    ROOM_HCHO_ENTITY,
    ROOM_AQI_TEXT_ENTITY,
    ROOM_TEMP_ENTITY,
    ROOM_HUMIDITY_ENTITY,
    ROOM_FILTER_LIFE_ENTITY,
    ROOM_FILTER_DAYS_ENTITY,
    ROOM_RPM_ENTITY,
)

_ROOM_MONITOR_SENSOR_KEYS = (
    ROOM_PM25_ENTITY,
    ROOM_PM10_ENTITY,
    ROOM_CO2_ENTITY,
    ROOM_HCHO_ENTITY,
    ROOM_AQI_TEXT_ENTITY,
    ROOM_TEMP_ENTITY,
    ROOM_HUMIDITY_ENTITY,
)

_PREFIX_RE = re.compile(
    r"^(?:fan|switch|select|sensor|button|number)\.([a-z0-9]+_[a-z0-9]+_[0-9]+_[a-z0-9]+)_",
    re.IGNORECASE,
)

_ROOM_PREFIX_CLEAN_RE = re.compile(
    r"\s*(?:米家|小米|智米|青萍)?(?:空气净化器|空气检测仪|空净|新风机|检测仪).*$",
    re.IGNORECASE,
)


def safe_float(value: Any) -> float | None:
    """Safely coerce a state or attribute value to float."""
    if value is None or isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        if not math.isfinite(value):
            return None
        return float(value)
    text = str(value).strip()
    if text.lower() in UNAVAILABLE_STATES:
        return None
    try:
        num = float(text)
    except ValueError:
        return None
    if not math.isfinite(num):
        return None
    return num


def sanitize_sensor_value(
    metric: str,
    value: Any,
    *,
    digits: int | None = None,
) -> float | None:
    """Parse and validate a numeric air sensor reading, rejecting sentinels and out-of-range spikes."""
    val = safe_float(value)
    if val is None:
        return None
    if val in INVALID_SENTINEL_VALUES:
        return None

    bounds = _SENSOR_BOUNDS.get(metric)
    if bounds is not None:
        lo, hi, hi_inclusive = bounds
        if val < lo:
            return None
        if hi_inclusive:
            if val > hi:
                return None
        elif val >= hi:
            return None

    if digits is None:
        return val

    rounded = round(val, digits)
    if rounded in INVALID_SENTINEL_VALUES:
        return None
    if bounds is not None:
        lo, hi, hi_inclusive = bounds
        if rounded < lo:
            return None
        if hi_inclusive:
            if rounded > hi:
                return None
        elif rounded >= hi:
            return None
    return rounded


def is_iair_entity(
    entity_id: str | None,
    state_obj: Any = None,
    reg_ent: Any = None,
) -> bool:
    """Return True if an entity belongs to the iAir integration itself."""
    if reg_ent is not None:
        platform = str(getattr(reg_ent, "platform", "") or "").strip().lower()
        if platform == DOMAIN:
            return True
        unique_id = str(getattr(reg_ent, "unique_id", "") or "").strip().lower()
        if unique_id and (
            unique_id.startswith(f"{DOMAIN}_")
            or unique_id.endswith(("_max_pm25", "_iair_overview"))
        ):
            return True

    if state_obj is not None:
        attrs = getattr(state_obj, "attributes", {}) or {}
        if (
            attrs.get("iair_overview")
            or attrs.get("iair_max_pm25")
            or attrs.get("iair_entity")
            or str(attrs.get("integration") or "").strip().lower() == DOMAIN
        ):
            return True
        if (
            isinstance(attrs.get("rooms"), list)
            and isinstance(attrs.get("automation"), dict)
            and "max_pm25" in attrs
        ):
            return True

    eid = str(entity_id or "").strip().lower()
    if "." in eid:
        _, obj_id = eid.split(".", 1)
    else:
        obj_id = eid
    if not obj_id:
        return False
    if obj_id == DOMAIN or any(obj_id.startswith(p) for p in _IAIR_OBJECT_ID_PREFIXES):
        return True
    if any(obj_id.endswith(s) for s in _IAIR_OBJECT_ID_SUFFIXES):
        return True
    return False


def filter_valid_rooms(hass: Any, rooms_cfg: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Filter out self-referential iAir rooms and strip any iAir-owned sensor references."""
    ent_map, _, _ = _get_registry_context(hass)

    def _is_self(eid: str | None) -> bool:
        if not eid:
            return False
        st = hass.states.get(eid) if hasattr(hass, "states") and hasattr(hass.states, "get") else None
        return is_iair_entity(eid, st, ent_map.get(eid))

    valid_rooms: list[dict[str, Any]] = []
    for raw_room in rooms_cfg:
        if not isinstance(raw_room, dict):
            continue
        fan_eid = raw_room.get(ROOM_FAN_ENTITY)
        switch_eid = raw_room.get(ROOM_SWITCH_ENTITY)

        # Never treat iAir's own switch/fan entity as a purifier room
        if _is_self(fan_eid) or _is_self(switch_eid):
            continue

        has_purifier_control = bool(fan_eid or switch_eid)
        pm25_eid = raw_room.get(ROOM_PM25_ENTITY)

        # Drop monitor-only rooms whose primary PM2.5 entity resolves to iAir itself
        if not has_purifier_control and _is_self(pm25_eid):
            continue

        cleaned = dict(raw_room)
        removed_pm25 = False
        for key in _ROOM_SENSOR_KEYS:
            eid = cleaned.get(key)
            if _is_self(eid):
                cleaned.pop(key, None)
                if key == ROOM_PM25_ENTITY:
                    removed_pm25 = True

        if removed_pm25 and cleaned.get(ROOM_PURIFIER_PM25_ENTITY):
            cleaned[ROOM_PM25_ENTITY] = cleaned.pop(ROOM_PURIFIER_PM25_ENTITY)

        if not has_purifier_control and not any(cleaned.get(k) for k in _ROOM_MONITOR_SENSOR_KEYS):
            continue

        valid_rooms.append(cleaned)

    return valid_rooms


def safe_int(value: Any) -> int | None:
    """Safely coerce a numeric value to int."""
    num = safe_float(value)
    return int(round(num)) if num is not None else None


def extract_miot_prefix(entity_id: str) -> str | None:
    """Extract canonical xiaomi_home / miot device prefix like zhimi_cn_10000005_rma3."""
    match = _PREFIX_RE.match(entity_id or "")
    if match:
        return match.group(1).lower()
    return None


def _is_dedicated_monitor_entity(entity_id: str, friendly_name: str = "") -> bool:
    haystack = f"{entity_id} {friendly_name}".lower()
    return any(kw in haystack for kw in DEDICATED_MONITOR_KEYWORDS)


def _is_purifier_text(text: str) -> bool:
    low = (text or "").lower()
    return any(kw in low for kw in PURIFIER_KEYWORDS)


def _clean_room_name(raw_name: str, fallback: str) -> str:
    text = (raw_name or "").strip()
    if not text:
        return fallback
    cleaned = _ROOM_PREFIX_CLEAN_RE.sub("", text).strip(" -_·")
    return cleaned or text or fallback


def _slugify_id(name: str, fallback: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "_", (name or "").lower()).strip("_")
    if slug:
        return slug
    # Deterministic fallback for non-ASCII names (e.g. Chinese room names)
    return re.sub(r"[^a-z0-9]+", "_", (fallback or "room").lower()).strip("_") or "room"


def resolve_preset_mode(
    requested: str | None,
    available_modes: list[str],
) -> str | None:
    """Map a logical or localized mode name onto the purifier's actual supported preset list."""
    if not requested or not available_modes:
        return None
    if requested in available_modes:
        return requested

    req_low = requested.strip().lower()
    for mode in available_modes:
        if mode.strip().lower() == req_low:
            return mode

    groups = (
        PRESET_SLEEP_CANDIDATES,
        PRESET_AUTO_CANDIDATES,
        PRESET_FAVORITE_CANDIDATES,
        PRESET_MANUAL_CANDIDATES,
    )
    for group in groups:
        group_low = {item.lower() for item in group}
        if req_low in group_low:
            for candidate in group:
                for mode in available_modes:
                    if mode.strip().lower() == candidate.lower():
                        return mode
            for mode in available_modes:
                if any(c in mode.lower() for c in group_low):
                    return mode
    return None


def compute_air_quality_grade(
    pm25: float | None,
    hcho: float | None = None,
    aqi_text: str | None = None,
) -> dict[str, Any]:
    """Compute unified air quality level (0..4), label, and normalized severity ratio (0..1)."""
    pm25 = sanitize_sensor_value("pm25", pm25)
    hcho = sanitize_sensor_value("hcho", hcho)

    # Practical indoor PM2.5 scale:
    # 0..15  -> 极佳 / 空气优 (level 0)
    # 16..35 -> 空气优       (level 1)
    # 36..75 -> 空气良       (level 2)
    # 76..115 -> 轻度污染    (level 3)
    # > 115  -> 中重度污染   (level 4)
    level = None
    label = "未知"
    ratio = 0.0

    if pm25 is not None:
        ratio = max(0.0, min(1.0, pm25 / 120.0))
        if pm25 <= 15:
            level = 0
            label = "空气极佳"
        elif pm25 <= 35:
            level = 1
            label = "空气优"
        elif pm25 <= 75:
            level = 2
            label = "空气良"
        elif pm25 <= 115:
            level = 3
            label = "轻度污染"
        else:
            level = 4
            label = "空气污染"
    elif aqi_text and aqi_text.lower() not in UNAVAILABLE_STATES:
        label = aqi_text
        if "优" in aqi_text:
            level, ratio = 1, 0.15
        elif "良" in aqi_text:
            level, ratio = 2, 0.42
        elif "轻" in aqi_text:
            level, ratio = 3, 0.68
        elif "中" in aqi_text or "重" in aqi_text or "严" in aqi_text:
            level, ratio = 4, 0.92

    hcho_high = hcho is not None and hcho >= HCHO_WARN
    if hcho_high:
        level = max(level or 0, 3)
        ratio = max(ratio, 0.72)
        if label in ("未知", "空气极佳", "空气优"):
            label = "甲醛偏高"

    return {
        "level": level if level is not None else 0,
        "label": label,
        "ratio": round(ratio, 3),
        "hcho_high": hcho_high,
    }


def compute_co2_status(co2: float | None) -> dict[str, Any]:
    """Compute CO2 comfort level and ventilation advice (purifiers do not remove CO2)."""
    co2 = sanitize_sensor_value("co2", co2)
    if co2 is None:
        return {"level": None, "label": None, "needs_ventilation": False}
    if co2 >= CO2_VENTILATION_HIGH:
        return {"level": "high", "label": "闷浊 · 急需通风", "needs_ventilation": True}
    if co2 >= CO2_VENTILATION_WARN:
        return {"level": "warn", "label": "偏高 · 建议通风", "needs_ventilation": True}
    if co2 >= 800:
        return {"level": "moderate", "label": "空气适中", "needs_ventilation": False}
    return {"level": "fresh", "label": "空气清新", "needs_ventilation": False}


def _classify_sensor_role(entity_id: str, state_obj: Any) -> str | None:
    """Classify a sensor.* entity into an iAir metric role."""
    eid = entity_id.lower()
    attrs = getattr(state_obj, "attributes", {}) or {}
    dc = str(attrs.get("device_class") or "").lower()
    unit = str(attrs.get("unit_of_measurement") or "").lower()
    fname = str(attrs.get("friendly_name") or "").lower()

    if dc == "pm25" or "pm2_5" in eid or "pm25" in eid or "pm2.5" in fname:
        return "pm25"
    if dc == "pm10" or "pm10" in eid or "pm10" in fname:
        return "pm10"
    if dc == "carbon_dioxide" or "co2" in eid or "二氧化碳" in fname:
        return "co2"
    if "hcho" in eid or "formaldehyde" in eid or "甲醛" in fname:
        return "hcho"
    if "filter_life" in eid or ("滤芯" in fname and ("寿命" in fname or unit == "%")):
        return "filter_life"
    if "filter_left_time" in eid or ("滤芯" in fname and ("天" in fname or unit in ("d", "days", "天"))):
        return "filter_days"
    if "moto_speed" in eid or "motor_speed" in eid or unit == "rpm":
        return "rpm"
    if "air_quality" in eid or "空气质量" in fname:
        return "aqi_text"
    if dc == "temperature" or ("temperature" in eid and "target" not in eid):
        return "temp"
    if dc == "humidity" or "relative_humidity" in eid or "humidity" in eid:
        return "humidity"
    return None


@dataclass
class _DeviceBundle:
    device_key: str
    area_id: str | None = None
    area_name: str | None = None
    device_name: str | None = None
    model: str | None = None
    is_dedicated_monitor: bool = False
    control_type: str = CONTROL_TYPE_MONITOR_ONLY
    fan_entity: str | None = None
    switch_entity: str | None = None
    mode_entity: str | None = None
    fan_level_entity: str | None = None
    sensors: dict[str, str] = field(default_factory=dict)


def _get_registry_context(hass: Any) -> tuple[dict[str, Any], dict[str, Any], dict[str, str]]:
    """Safely load HA entity/device/area registries when running inside Home Assistant."""
    ent_map: dict[str, Any] = {}
    dev_map: dict[str, Any] = {}
    area_map: dict[str, str] = {}
    try:
        from homeassistant.helpers import area_registry, device_registry, entity_registry

        er = entity_registry.async_get(hass)
        dr = device_registry.async_get(hass)
        ar = area_registry.async_get(hass)
        if er and hasattr(er, "entities"):
            for ent in er.entities.values():
                ent_map[ent.entity_id] = ent
        if dr and hasattr(dr, "devices"):
            for dev in dr.devices.values():
                dev_map[dev.id] = dev
        if ar and hasattr(ar, "areas"):
            for area in ar.areas.values():
                area_map[area.id] = area.name
    except Exception:  # noqa: BLE001
        pass
    return ent_map, dev_map, area_map


def discover_air_rooms(hass: Any) -> list[dict[str, Any]]:
    """Auto-discover air purifiers (fan.* and MIoT switch+select) & pair room air monitors.

    Returns a list of room configuration dicts ready for ConfigFlow or Coordinator.
    """
    ent_map, dev_map, area_map = _get_registry_context(hass)
    bundles: dict[str, _DeviceBundle] = {}

    all_states = list(hass.states.async_all()) if hasattr(hass.states, "async_all") else []

    def get_bundle(entity_id: str, state_obj: Any) -> _DeviceBundle:
        reg_ent = ent_map.get(entity_id)
        dev_id = getattr(reg_ent, "device_id", None) if reg_ent else None
        dev = dev_map.get(dev_id) if dev_id else None
        prefix = extract_miot_prefix(entity_id)
        key = f"dev:{dev_id}" if dev_id else (f"miot:{prefix}" if prefix else f"ent:{entity_id}")

        bundle = bundles.get(key)
        if bundle is None:
            area_id = getattr(reg_ent, "area_id", None) or (getattr(dev, "area_id", None) if dev else None)
            area_name = area_map.get(area_id) if area_id else None
            dev_name = (
                (getattr(dev, "name_by_user", None) or getattr(dev, "name", None))
                if dev
                else None
            )
            model = getattr(dev, "model", None) if dev else None
            bundle = _DeviceBundle(
                device_key=key,
                area_id=area_id,
                area_name=area_name,
                device_name=dev_name,
                model=model,
            )
            bundles[key] = bundle
        else:
            if not bundle.area_id and reg_ent:
                area_id = getattr(reg_ent, "area_id", None)
                if area_id:
                    bundle.area_id = area_id
                    bundle.area_name = area_map.get(area_id)
        return bundle

    # Pass 1: bucket relevant entities into device bundles
    for state_obj in all_states:
        eid = state_obj.entity_id
        if is_iair_entity(eid, state_obj, ent_map.get(eid)):
            continue
        domain = eid.split(".", 1)[0]
        attrs = getattr(state_obj, "attributes", {}) or {}
        fname = str(attrs.get("friendly_name") or "")

        if domain == "fan":
            presets = attrs.get("preset_modes") or []
            if _is_purifier_text(f"{eid} {fname}") or any(
                m in presets for m in ("自动", "睡眠", "最爱", "Auto", "Silent", "Favorite")
            ):
                b = get_bundle(eid, state_obj)
                b.fan_entity = eid
                b.control_type = CONTROL_TYPE_FAN
                if not b.device_name:
                    b.device_name = fname

        elif domain == "switch":
            # MIoT 4 Lite power switch: switch.*_on_p_2_1 (avoid alarm/anion/uv/screen/lock switches)
            low = eid.lower()
            is_power_switch = (
                low.endswith("_on_p_2_1")
                or (
                    _is_purifier_text(f"{eid} {fname}")
                    and not any(
                        skip in low
                        for skip in ("alarm", "anion", "uv", "p_7_1", "locked", "buzzer", "screen", "led")
                    )
                    and ("开关" in fname or "电源" in fname or low.endswith("_on"))
                )
            )
            if is_power_switch:
                b = get_bundle(eid, state_obj)
                b.switch_entity = eid
                if not b.device_name:
                    b.device_name = fname

        elif domain == "select":
            low = eid.lower()
            options = attrs.get("options") or []
            if low.endswith("_mode_p_2_4") or (
                _is_purifier_text(f"{eid} {fname}")
                and any(m in options for m in ("自动", "睡眠", "最爱", "Auto", "Sleep", "Silent"))
            ):
                b = get_bundle(eid, state_obj)
                b.mode_entity = eid
            elif "fan_level" in low and _is_purifier_text(f"{eid} {fname}"):
                b = get_bundle(eid, state_obj)
                b.fan_level_entity = eid

        elif domain == "sensor":
            role = _classify_sensor_role(eid, state_obj)
            if role:
                b = get_bundle(eid, state_obj)
                # Keep first/best sensor per role per device
                if role not in b.sensors:
                    b.sensors[role] = eid
                if _is_dedicated_monitor_entity(eid, f"{fname} {b.model or ''}"):
                    b.is_dedicated_monitor = True
                if not b.device_name:
                    b.device_name = fname

    # Pass 2: finalize control_type and keep only bundles that are purifiers or air quality monitors
    purifier_bundles: list[_DeviceBundle] = []
    monitor_bundles: list[_DeviceBundle] = []

    for b in bundles.values():
        if b.fan_entity:
            b.control_type = CONTROL_TYPE_FAN
            purifier_bundles.append(b)
        elif b.switch_entity and (b.mode_entity or "pm25" in b.sensors):
            b.control_type = CONTROL_TYPE_SWITCH_SELECT
            purifier_bundles.append(b)
        elif any(k in b.sensors for k in ("pm25", "co2", "hcho", "pm10")):
            b.control_type = CONTROL_TYPE_MONITOR_ONLY
            b.is_dedicated_monitor = True
            monitor_bundles.append(b)

    # Pass 3: pair dedicated air monitors into purifier rooms that share the same area (or room name)
    paired_monitors: set[str] = set()
    rooms: list[dict[str, Any]] = []
    used_ids: set[str] = set()

    def make_room_id(name: str, fallback: str) -> str:
        base = _slugify_id(name, fallback)
        rid = base
        idx = 2
        while rid in used_ids:
            rid = f"{base}_{idx}"
            idx += 1
        used_ids.add(rid)
        return rid

    for pb in purifier_bundles:
        room_label = pb.area_name or _clean_room_name(pb.device_name or "", "空气净化器")
        matched_monitor: _DeviceBundle | None = None

        for mb in monitor_bundles:
            if mb.device_key in paired_monitors:
                continue
            if pb.area_id and mb.area_id and pb.area_id == mb.area_id:
                matched_monitor = mb
                break
            if pb.area_name and mb.area_name and pb.area_name == mb.area_name:
                matched_monitor = mb
                break
            m_label = _clean_room_name(mb.device_name or "", "")
            if m_label and m_label == room_label:
                matched_monitor = mb
                break

        if matched_monitor:
            paired_monitors.add(matched_monitor.device_key)

        # Merge sensors: dedicated air monitor takes priority for CO2 / PM2.5 / PM10 / temp / humidity
        # while keeping purifier_pm25_entity so both can be inspected if desired.
        purifier_pm25 = pb.sensors.get("pm25")
        monitor_pm25 = matched_monitor.sensors.get("pm25") if matched_monitor else None
        primary_pm25 = monitor_pm25 or purifier_pm25

        def pick_sensor(role: str, prefer_monitor: bool = True) -> str | None:
            if prefer_monitor and matched_monitor and matched_monitor.sensors.get(role):
                return matched_monitor.sensors[role]
            if pb.sensors.get(role):
                return pb.sensors[role]
            if matched_monitor and matched_monitor.sensors.get(role):
                return matched_monitor.sensors[role]
            return None

        rid = make_room_id(room_label, pb.fan_entity or pb.switch_entity or pb.device_key)
        room_cfg: dict[str, Any] = {
            ROOM_ID: rid,
            ROOM_NAME: room_label,
            ROOM_CONTROL_TYPE: pb.control_type,
            ROOM_FAN_ENTITY: pb.fan_entity,
            ROOM_SWITCH_ENTITY: pb.switch_entity,
            ROOM_MODE_ENTITY: pb.mode_entity,
            ROOM_FAN_LEVEL_ENTITY: pb.fan_level_entity,
            ROOM_PM25_ENTITY: primary_pm25,
            ROOM_PURIFIER_PM25_ENTITY: purifier_pm25 if monitor_pm25 and purifier_pm25 != monitor_pm25 else None,
            ROOM_PM10_ENTITY: pick_sensor("pm10", prefer_monitor=True),
            ROOM_CO2_ENTITY: pick_sensor("co2", prefer_monitor=True),
            ROOM_HCHO_ENTITY: pick_sensor("hcho", prefer_monitor=False),
            ROOM_AQI_TEXT_ENTITY: pick_sensor("aqi_text", prefer_monitor=False),
            ROOM_TEMP_ENTITY: pick_sensor("temp", prefer_monitor=True),
            ROOM_HUMIDITY_ENTITY: pick_sensor("humidity", prefer_monitor=True),
            ROOM_FILTER_LIFE_ENTITY: pb.sensors.get("filter_life"),
            ROOM_FILTER_DAYS_ENTITY: pb.sensors.get("filter_days"),
            ROOM_RPM_ENTITY: pb.sensors.get("rpm"),
        }
        rooms.append({k: v for k, v in room_cfg.items() if v is not None})

    # Include any unpaired dedicated air monitors as monitor-only rooms
    for mb in monitor_bundles:
        if mb.device_key in paired_monitors:
            continue
        room_label = mb.area_name or _clean_room_name(mb.device_name or "", "空气检测仪")
        rid = make_room_id(room_label, mb.sensors.get("pm25") or mb.sensors.get("co2") or mb.device_key)
        room_cfg = {
            ROOM_ID: rid,
            ROOM_NAME: room_label,
            ROOM_CONTROL_TYPE: CONTROL_TYPE_MONITOR_ONLY,
            ROOM_PM25_ENTITY: mb.sensors.get("pm25"),
            ROOM_PM10_ENTITY: mb.sensors.get("pm10"),
            ROOM_CO2_ENTITY: mb.sensors.get("co2"),
            ROOM_HCHO_ENTITY: mb.sensors.get("hcho"),
            ROOM_TEMP_ENTITY: mb.sensors.get("temp"),
            ROOM_HUMIDITY_ENTITY: mb.sensors.get("humidity"),
        }
        rooms.append({k: v for k, v in room_cfg.items() if v is not None})

    return rooms


def build_room_snapshot(hass: Any, room_cfg: dict[str, Any]) -> dict[str, Any]:
    """Read live HA states for a single configured room into a normalized snapshot dict."""

    def read_state(entity_id: str | None) -> Any:
        return hass.states.get(entity_id) if entity_id else None

    def read_num(
        entity_id: str | None,
        metric: str,
        digits: int | None = None,
    ) -> float | None:
        st = read_state(entity_id)
        if st is None:
            return None
        return sanitize_sensor_value(metric, st.state, digits=digits)

    control_type = room_cfg.get(ROOM_CONTROL_TYPE, CONTROL_TYPE_MONITOR_ONLY)
    fan_eid = room_cfg.get(ROOM_FAN_ENTITY)
    switch_eid = room_cfg.get(ROOM_SWITCH_ENTITY)
    mode_eid = room_cfg.get(ROOM_MODE_ENTITY)
    fan_level_eid = room_cfg.get(ROOM_FAN_LEVEL_ENTITY)

    available = False
    is_on = False
    preset_mode: str | None = None
    preset_modes: list[str] = []
    percentage: int | None = None
    fan_level: str | None = None
    fan_levels: list[str] = []
    primary_control_entity: str | None = None

    if control_type == CONTROL_TYPE_FAN and fan_eid:
        primary_control_entity = fan_eid
        st = read_state(fan_eid)
        if st is not None and str(st.state).lower() not in UNAVAILABLE_STATES:
            available = True
            is_on = str(st.state).lower() == "on"
            attrs = getattr(st, "attributes", {}) or {}
            preset_mode = attrs.get("preset_mode")
            raw_modes = attrs.get("preset_modes") or []
            preset_modes = [str(m) for m in raw_modes if m is not None]
            percentage = safe_int(attrs.get("percentage"))
    elif control_type == CONTROL_TYPE_SWITCH_SELECT and switch_eid:
        primary_control_entity = switch_eid
        sw_st = read_state(switch_eid)
        if sw_st is not None and str(sw_st.state).lower() not in UNAVAILABLE_STATES:
            available = True
            is_on = str(sw_st.state).lower() == "on"
        mode_st = read_state(mode_eid)
        if mode_st is not None:
            if str(mode_st.state).lower() not in UNAVAILABLE_STATES:
                preset_mode = str(mode_st.state)
            attrs = getattr(mode_st, "attributes", {}) or {}
            raw_opts = attrs.get("options") or []
            preset_modes = [str(m) for m in raw_opts if m is not None]

    fl_st = read_state(fan_level_eid)
    if fl_st is not None:
        if str(fl_st.state).lower() not in UNAVAILABLE_STATES:
            fan_level = str(fl_st.state)
        attrs = getattr(fl_st, "attributes", {}) or {}
        fan_levels = [str(o) for o in (attrs.get("options") or []) if o is not None]

    pm25 = read_num(room_cfg.get(ROOM_PM25_ENTITY), "pm25", 0)
    purifier_pm25 = read_num(room_cfg.get(ROOM_PURIFIER_PM25_ENTITY), "purifier_pm25", 0)
    pm10 = read_num(room_cfg.get(ROOM_PM10_ENTITY), "pm10", 0)
    co2 = read_num(room_cfg.get(ROOM_CO2_ENTITY), "co2", 0)
    hcho = read_num(room_cfg.get(ROOM_HCHO_ENTITY), "hcho", 3)
    temp = read_num(room_cfg.get(ROOM_TEMP_ENTITY), "temperature", 1)
    humidity = read_num(room_cfg.get(ROOM_HUMIDITY_ENTITY), "humidity", 0)
    filter_life = safe_int(read_num(room_cfg.get(ROOM_FILTER_LIFE_ENTITY), "filter_life"))
    filter_days = safe_int(read_num(room_cfg.get(ROOM_FILTER_DAYS_ENTITY), "filter_days"))
    rpm = safe_int(read_num(room_cfg.get(ROOM_RPM_ENTITY), "rpm"))

    aqi_st = read_state(room_cfg.get(ROOM_AQI_TEXT_ENTITY))
    aqi_text = (
        str(aqi_st.state)
        if aqi_st is not None and str(aqi_st.state).lower() not in UNAVAILABLE_STATES
        else None
    )

    # For monitor-only rooms, availability comes from having at least one sensor reading
    if control_type == CONTROL_TYPE_MONITOR_ONLY:
        available = any(v is not None for v in (pm25, pm10, co2, hcho, temp, humidity))

    grade = compute_air_quality_grade(pm25=pm25, hcho=hcho, aqi_text=aqi_text)
    co2_info = compute_co2_status(co2)

    return {
        "room_id": room_cfg[ROOM_ID],
        "room_name": room_cfg.get(ROOM_NAME) or room_cfg[ROOM_ID],
        "control_type": control_type,
        "has_purifier": control_type in (CONTROL_TYPE_FAN, CONTROL_TYPE_SWITCH_SELECT),
        "primary_control_entity": primary_control_entity,
        "fan_entity": fan_eid,
        "switch_entity": switch_eid,
        "mode_entity": mode_eid,
        "fan_level_entity": fan_level_eid,
        "pm25_entity": room_cfg.get(ROOM_PM25_ENTITY),
        "purifier_pm25_entity": room_cfg.get(ROOM_PURIFIER_PM25_ENTITY),
        "pm10_entity": room_cfg.get(ROOM_PM10_ENTITY),
        "co2_entity": room_cfg.get(ROOM_CO2_ENTITY),
        "hcho_entity": room_cfg.get(ROOM_HCHO_ENTITY),
        "available": available,
        "is_on": is_on,
        "preset_mode": preset_mode,
        "preset_modes": preset_modes,
        "percentage": percentage,
        "fan_level": fan_level,
        "fan_levels": fan_levels,
        "pm25": int(pm25) if pm25 is not None else None,
        "purifier_pm25": int(purifier_pm25) if purifier_pm25 is not None else None,
        "pm10": int(pm10) if pm10 is not None else None,
        "co2": int(co2) if co2 is not None else None,
        "hcho": hcho,
        "temperature": temp,
        "humidity": int(humidity) if humidity is not None else None,
        "filter_life": filter_life,
        "filter_days": filter_days,
        "rpm": rpm,
        "aqi_text": aqi_text,
        "air_level": grade["level"],
        "air_label": grade["label"],
        "air_ratio": grade["ratio"],
        "hcho_high": grade["hcho_high"],
        "co2_level": co2_info["level"],
        "co2_label": co2_info["label"],
        "needs_ventilation": co2_info["needs_ventilation"],
    }


def aggregate_air_rooms(rooms: list[dict[str, Any]]) -> dict[str, Any]:
    """Compute whole-home summary metrics across all configured rooms."""
    purifier_rooms = [r for r in rooms if r.get("has_purifier")]
    running_count = sum(1 for r in purifier_rooms if r.get("available") and r.get("is_on"))
    pm25_values = [
        val
        for r in rooms
        if (val := sanitize_sensor_value("pm25", r.get("pm25"))) is not None
    ]
    co2_values = [
        val
        for r in rooms
        if (val := sanitize_sensor_value("co2", r.get("co2"))) is not None
    ]
    hcho_values = [
        val
        for r in rooms
        if (val := sanitize_sensor_value("hcho", r.get("hcho"))) is not None
    ]

    avg_pm25 = round(sum(pm25_values) / len(pm25_values)) if pm25_values else None
    max_pm25 = int(round(max(pm25_values))) if pm25_values else None
    max_co2 = int(round(max(co2_values))) if co2_values else None
    max_hcho = max(hcho_values) if hcho_values else None

    overall_grade = compute_air_quality_grade(pm25=max_pm25, hcho=max_hcho)
    any_alert = any(
        (r.get("air_level", 0) >= 3) or r.get("needs_ventilation") or r.get("hcho_high")
        for r in rooms
    )

    return {
        "total_rooms": len(rooms),
        "total_purifiers": len(purifier_rooms),
        "running_purifiers": running_count,
        "any_running": running_count > 0,
        "average_pm25": avg_pm25,
        "max_pm25": max_pm25,
        "max_co2": max_co2,
        "max_hcho": max_hcho,
        "air_level": overall_grade["level"],
        "air_label": overall_grade["label"],
        "air_ratio": overall_grade["ratio"],
        "any_alert": any_alert,
        "rooms": rooms,
    }


def collect_watched_entity_ids(rooms_cfg: list[dict[str, Any]]) -> list[str]:
    """Return a deduplicated list of all entity IDs referenced by configured rooms."""
    keys = (
        ROOM_FAN_ENTITY,
        ROOM_SWITCH_ENTITY,
        ROOM_MODE_ENTITY,
        ROOM_FAN_LEVEL_ENTITY,
        ROOM_PM25_ENTITY,
        ROOM_PURIFIER_PM25_ENTITY,
        ROOM_PM10_ENTITY,
        ROOM_CO2_ENTITY,
        ROOM_HCHO_ENTITY,
        ROOM_AQI_TEXT_ENTITY,
        ROOM_TEMP_ENTITY,
        ROOM_HUMIDITY_ENTITY,
        ROOM_FILTER_LIFE_ENTITY,
        ROOM_FILTER_DAYS_ENTITY,
        ROOM_RPM_ENTITY,
    )
    seen: list[str] = []
    for room in rooms_cfg:
        for key in keys:
            eid = room.get(key)
            if eid and eid not in seen:
                seen.append(eid)
    return seen
