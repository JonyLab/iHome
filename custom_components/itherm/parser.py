"""Pure parsing and aggregation helpers for xiaomi_miot floor heating entities."""

from __future__ import annotations

from dataclasses import asdict, dataclass
import re
from typing import Any, Mapping, Sequence

from .const import (
    DEFAULT_HEATING_TOLERANCE,
    DEFAULT_MAX_TEMP,
    DEFAULT_MIN_TEMP,
    DEFAULT_TEMP_STEP,
    FLOOR_HEATING_KEYWORDS,
    MIOT_CURRENT_TEMP_KEYS,
    MIOT_HEATING_ATTR_KEYS,
    MIOT_HUMIDITY_KEYS,
    MIOT_TARGET_TEMP_KEYS,
    ROOM_NAME_STRIP_TOKENS,
    STATUS_HEATING,
    STATUS_IDLE,
    STATUS_OFF,
    STATUS_UNAVAILABLE,
    WK168_HEATING_BIT,
    WK168_PRESET_MODES,
    XIAOMI_PLATFORMS,
)

_TRUTHY_HEATING_STRINGS = frozenset(
    {"heating", "preheating", "heat", "on", "open", "opened", "working", "active", "true", "1"}
)
_FALSY_HEATING_STRINGS = frozenset(
    {"idle", "off", "close", "closed", "standby", "stopped", "stop", "inactive", "false", "0"}
)
_COOLING_OR_AC_MODES = frozenset({"cool", "dry", "fan_only"})


@dataclass(frozen=True)
class RoomSnapshot:
    """Normalized floor heating state for a single room."""

    entity_id: str
    room_name: str
    area_name: str | None
    friendly_name: str
    available: bool
    status: str
    hvac_mode: str
    hvac_action: str | None
    is_on: bool
    is_heating: bool
    heating_source: str
    current_temperature: float | None
    target_temperature: float | None
    delta_temperature: float | None
    humidity: float | None
    min_temp: float
    max_temp: float
    temp_step: float
    hvac_modes: list[str]
    preferred_heat_mode: str
    preset_mode: str | None
    is_xiaomi_miot: bool
    last_updated: str | None
    panel_temperature: float | None = None
    external_sensor_entity_id: str | None = None
    external_temperature: float | None = None
    temperature_source: str = "panel"
    temperature_offset: float | None = None
    panel_target_temperature: float | None = None
    calibrated_target_temperature: float | None = None
    calibration_active: bool = False

    def to_dict(self) -> dict[str, Any]:
        """Serialize room snapshot to a JSON-friendly dictionary."""
        return asdict(self)


def safe_float(value: Any, precision: int | None = None) -> float | None:
    """Convert a value to float safely, returning None if invalid."""
    if value is None or isinstance(value, bool):
        return None
    try:
        parsed = float(value)
    except (TypeError, ValueError):
        return None
    if parsed != parsed:  # NaN check
        return None
    return round(parsed, precision) if precision is not None else parsed


def is_xiaomi_miot_entity(
    platform: str | None,
    attributes: Mapping[str, Any],
) -> bool:
    """Detect whether an entity comes from xiaomi_home or xiaomi_miot."""
    if platform and platform.lower() in XIAOMI_PLATFORMS:
        return True
    if any(
        key in attributes
        for key in ("miot_type", "state_updater", "miio_info", "thermostat.on")
    ):
        return True
    return False


def is_floor_heating_candidate(
    entity_id: str,
    friendly_name: str | None,
    attributes: Mapping[str, Any],
    platform: str | None = None,
) -> bool:
    """Determine if a climate entity is likely a floor heating thermostat."""
    if not entity_id.startswith("climate."):
        return False

    searchable = " ".join(
        str(part).lower()
        for part in (
            entity_id,
            friendly_name or "",
            attributes.get("miot_type", ""),
            attributes.get("model", ""),
        )
        if part
    )
    if any(keyword.lower() in searchable for keyword in FLOOR_HEATING_KEYWORDS):
        return True

    hvac_modes = [str(m).lower() for m in attributes.get("hvac_modes", []) or []]
    if hvac_modes:
        has_heat = "heat" in hvac_modes
        has_ac_modes = any(mode in _COOLING_OR_AC_MODES for mode in hvac_modes)
        if has_heat and not has_ac_modes:
            return True

    # If explicitly xiaomi_miot and has thermostat-style miot attributes without cool mode
    if is_xiaomi_miot_entity(platform, attributes):
        miot_type = str(attributes.get("miot_type", "")).lower()
        if "thermostat" in miot_type or "heater" in miot_type:
            return True

    return False


def clean_room_name(
    friendly_name: str | None,
    entity_id: str,
    area_name: str | None = None,
    custom_name: str | None = None,
) -> str:
    """Resolve the cleanest human-readable room name for a thermostat entity."""
    if custom_name and custom_name.strip():
        return custom_name.strip()

    if area_name and area_name.strip():
        return area_name.strip()

    raw = (friendly_name or "").strip()
    if raw:
        cleaned = raw
        for token in ROOM_NAME_STRIP_TOKENS:
            cleaned = re.sub(re.escape(token), "", cleaned, flags=re.IGNORECASE)
        cleaned = re.sub(r"[\s_\-·•:：/]+", " ", cleaned).strip()
        if cleaned:
            return cleaned
        return raw

    object_id = entity_id.split(".", 1)[-1]
    return object_id.replace("_", " ").strip() or entity_id


def _first_float(
    attributes: Mapping[str, Any],
    keys: Sequence[str],
    precision: int | None = 1,
) -> float | None:
    for key in keys:
        if key in attributes:
            val = safe_float(attributes.get(key), precision=precision)
            if val is not None:
                return val
    return None


def _parse_miot_heating_flag(attributes: Mapping[str, Any]) -> bool | None:
    """Check xiaomi_miot specific heating/valve attributes if present."""
    for key in MIOT_HEATING_ATTR_KEYS:
        if key not in attributes:
            continue
        raw = attributes.get(key)
        if raw is None:
            continue
        if isinstance(raw, bool):
            return raw
        if isinstance(raw, (int, float)):
            return raw > 0
        text = str(raw).strip().lower()
        if text in _TRUTHY_HEATING_STRINGS:
            return True
        if text in _FALSY_HEATING_STRINGS:
            return False
    return None


def _contains_wk168(value: Any) -> bool:
    """Return True if a value stringifies to something containing 'wk168'."""
    return value is not None and "wk168" in str(value).lower()


def _parse_wk168_preset_heating(
    entity_id: str | None,
    attributes: Mapping[str, Any],
    device_model: str | None = None,
) -> bool | None:
    """Decode actual relay heating state from suittc.airrtc.wk168 preset_mode bitmask.

    On WK168 thermostats under xiaomi_home, MIoT thermostat.mode (siid=2, piid=3)
    is exposed as preset_mode "1".."16" with preset_modes ["1", ..., "16"].
    Bit 3 (0x08, values 8..15) reflects the real valve/relay heating state.
    """
    is_wk168 = (
        _contains_wk168(device_model)
        or _contains_wk168(attributes.get("model"))
        or _contains_wk168(attributes.get("miot_type"))
        or _contains_wk168(entity_id)
    )
    if not is_wk168:
        preset_modes = attributes.get("preset_modes")
        if (
            isinstance(preset_modes, Sequence)
            and not isinstance(preset_modes, (str, bytes))
            and len(preset_modes) == 16
            and tuple(str(m).strip() for m in preset_modes) == WK168_PRESET_MODES
        ):
            is_wk168 = True

    if not is_wk168:
        return None

    raw_preset = attributes.get("preset_mode")
    if raw_preset is None or isinstance(raw_preset, bool):
        return None

    if isinstance(raw_preset, int):
        mode_int = raw_preset
    elif isinstance(raw_preset, str):
        stripped = raw_preset.strip()
        if not stripped:
            return None
        try:
            mode_int = int(stripped, 10)
        except ValueError:
            return None
    else:
        return None

    if not (0 <= mode_int <= 16):
        return None

    return bool(mode_int & WK168_HEATING_BIT)


def resolve_preferred_heat_mode(hvac_modes: Sequence[str]) -> str:
    """Pick the best HVAC mode to use when turning a floor heating room on."""
    normalized = [str(mode).lower() for mode in hvac_modes if mode]
    if "heat" in normalized:
        return "heat"
    if "auto" in normalized:
        return "auto"
    for mode in normalized:
        if mode != "off":
            return mode
    return "heat"


def determine_heating_state(
    *,
    is_on: bool,
    hvac_action: str | None,
    attributes: Mapping[str, Any],
    current_temp: float | None,
    target_temp: float | None,
    heating_tolerance: float = DEFAULT_HEATING_TOLERANCE,
    entity_id: str | None = None,
    device_model: str | None = None,
) -> tuple[bool, str]:
    """Determine whether a room is actively heating and record the signal source."""
    if not is_on:
        return False, "off"

    if hvac_action:
        action = hvac_action.lower()
        if action in ("heating", "preheating"):
            return True, "hvac_action"
        if action in ("idle", "off", "cooling", "drying", "fan"):
            return False, "hvac_action"

    miot_flag = _parse_miot_heating_flag(attributes)
    if miot_flag is not None:
        return miot_flag, "miot_attr"

    wk168_flag = _parse_wk168_preset_heating(
        entity_id=entity_id,
        attributes=attributes,
        device_model=device_model,
    )
    if wk168_flag is not None:
        return wk168_flag, "preset_bitmask"

    if current_temp is not None and target_temp is not None:
        return (target_temp - current_temp) >= heating_tolerance, "inferred"

    return False, "unknown"


def parse_room_state(
    *,
    entity_id: str,
    state: str | None,
    attributes: Mapping[str, Any],
    area_name: str | None = None,
    custom_name: str | None = None,
    platform: str | None = None,
    device_model: str | None = None,
    last_updated: str | None = None,
    heating_tolerance: float = DEFAULT_HEATING_TOLERANCE,
    external_sensor_entity_id: str | None = None,
    external_temperature: float | None = None,
    desired_target_temperature: float | None = None,
    temperature_offset: float | None = None,
    calibrated_target_temperature: float | None = None,
    calibration_active: bool = False,
) -> RoomSnapshot:
    """Parse a Home Assistant climate state into a normalized RoomSnapshot."""
    raw_state = (state or "unavailable").strip().lower()
    available = raw_state not in ("unavailable", "unknown", "")
    is_on = available and raw_state != "off"

    friendly_name = str(attributes.get("friendly_name") or entity_id)
    room_name = clean_room_name(
        friendly_name=friendly_name,
        entity_id=entity_id,
        area_name=area_name,
        custom_name=custom_name,
    )

    panel_temp = _first_float(attributes, MIOT_CURRENT_TEMP_KEYS, precision=1)
    ext_temp = safe_float(external_temperature, precision=1)
    if ext_temp is not None:
        current_temp = ext_temp
        temperature_source = "external"
    else:
        current_temp = panel_temp
        temperature_source = "panel"

    panel_target = _first_float(attributes, MIOT_TARGET_TEMP_KEYS, precision=1)
    desired_target = safe_float(desired_target_temperature, precision=1)
    target_temp = (
        desired_target
        if external_sensor_entity_id and desired_target is not None
        else panel_target
    )
    humidity = _first_float(attributes, MIOT_HUMIDITY_KEYS, precision=0)

    min_temp = safe_float(attributes.get("min_temp"), precision=1)
    if min_temp is None:
        min_temp = DEFAULT_MIN_TEMP

    max_temp = safe_float(attributes.get("max_temp"), precision=1)
    if max_temp is None:
        max_temp = DEFAULT_MAX_TEMP

    temp_step = safe_float(attributes.get("target_temp_step"), precision=2)
    if temp_step is None or temp_step <= 0:
        temp_step = DEFAULT_TEMP_STEP

    raw_hvac_action = attributes.get("hvac_action")
    hvac_action = str(raw_hvac_action).strip().lower() if raw_hvac_action else None

    hvac_modes_raw = attributes.get("hvac_modes") or []
    hvac_modes = [str(m).lower() for m in hvac_modes_raw if m]
    preferred_heat_mode = resolve_preferred_heat_mode(hvac_modes)

    is_heating, heating_source = determine_heating_state(
        is_on=is_on,
        hvac_action=hvac_action,
        attributes=attributes,
        current_temp=current_temp,
        target_temp=target_temp,
        heating_tolerance=heating_tolerance,
        entity_id=entity_id,
        device_model=device_model,
    )

    if not available:
        status = STATUS_UNAVAILABLE
    elif not is_on:
        status = STATUS_OFF
    elif is_heating:
        status = STATUS_HEATING
    else:
        status = STATUS_IDLE

    delta_temp: float | None = None
    if current_temp is not None and target_temp is not None:
        delta_temp = round(target_temp - current_temp, 1)

    raw_preset = attributes.get("preset_mode")
    preset_mode = str(raw_preset) if raw_preset is not None else None

    return RoomSnapshot(
        entity_id=entity_id,
        room_name=room_name,
        area_name=area_name,
        friendly_name=friendly_name,
        available=available,
        status=status,
        hvac_mode=raw_state if available else STATUS_UNAVAILABLE,
        hvac_action=hvac_action,
        is_on=is_on,
        is_heating=is_heating,
        heating_source=heating_source,
        current_temperature=current_temp,
        target_temperature=target_temp,
        delta_temperature=delta_temp,
        humidity=humidity,
        min_temp=min_temp,
        max_temp=max_temp,
        temp_step=temp_step,
        hvac_modes=hvac_modes,
        preferred_heat_mode=preferred_heat_mode,
        preset_mode=preset_mode,
        is_xiaomi_miot=is_xiaomi_miot_entity(platform, attributes),
        last_updated=last_updated,
        panel_temperature=panel_temp,
        external_sensor_entity_id=external_sensor_entity_id or None,
        external_temperature=ext_temp,
        temperature_source=temperature_source,
        temperature_offset=safe_float(temperature_offset, precision=1),
        panel_target_temperature=panel_target,
        calibrated_target_temperature=safe_float(
            calibrated_target_temperature, precision=1
        ),
        calibration_active=bool(calibration_active),
    )


def aggregate_rooms(rooms: Sequence[RoomSnapshot]) -> dict[str, Any]:
    """Compute whole-home summary metrics from individual room snapshots."""
    total_rooms = len(rooms)
    available_rooms = [r for r in rooms if r.available]
    unavailable_rooms = total_rooms - len(available_rooms)
    active_rooms = sum(1 for r in available_rooms if r.is_on)
    heating_rooms = sum(1 for r in available_rooms if r.is_heating)
    idle_rooms = sum(1 for r in available_rooms if r.is_on and not r.is_heating)
    off_rooms = sum(1 for r in available_rooms if not r.is_on)

    current_temps = [
        r.current_temperature
        for r in available_rooms
        if r.current_temperature is not None
    ]
    target_temps = [
        r.target_temperature
        for r in available_rooms
        if r.is_on and r.target_temperature is not None
    ]

    avg_current = (
        round(sum(current_temps) / len(current_temps), 1) if current_temps else None
    )
    avg_target = (
        round(sum(target_temps) / len(target_temps), 1) if target_temps else None
    )
    min_current = min(current_temps) if current_temps else None
    max_current = max(current_temps) if current_temps else None

    return {
        "total_rooms": total_rooms,
        "active_rooms": active_rooms,
        "heating_rooms": heating_rooms,
        "idle_rooms": idle_rooms,
        "off_rooms": off_rooms,
        "unavailable_rooms": unavailable_rooms,
        "any_active": active_rooms > 0,
        "any_heating": heating_rooms > 0,
        "average_current_temperature": avg_current,
        "average_target_temperature": avg_target,
        "min_current_temperature": min_current,
        "max_current_temperature": max_current,
        "rooms": [room.to_dict() for room in rooms],
    }


def clamp_temperature(
    temperature: float,
    min_temp: float = DEFAULT_MIN_TEMP,
    max_temp: float = DEFAULT_MAX_TEMP,
) -> float:
    """Clamp target temperature into [min_temp, max_temp]."""
    return max(min_temp, min(max_temp, temperature))
