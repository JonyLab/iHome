"""Automatic room-grouped lighting discovery and state normalization for iHome."""

from __future__ import annotations

from collections import Counter
import re
from typing import Any
from uuid import uuid4

from .const import INDICATOR_LIGHT_KEYWORDS

UNAVAILABLE_STATES = {"unavailable", "unknown", "none", ""}

_LIGHT_SUFFIX_RE = re.compile(r"(?:\s+(?:灯光|灯|light))+\s*$", re.IGNORECASE)
_AC_SUFFIX_RE = re.compile(r"\s*(?:空调|air\s*conditioner|ac)\s*$", re.IGNORECASE)
_FLOOR_HEATING_HINTS = ("地暖", "温控器", "floor", "underfloor", "radiator", "heating_thermostat")
_AC_MODE_HINTS = {"cool", "dry", "fan_only"}
_AC_NAME_HINTS = ("空调", "air_conditioner", "airconditioner", "central_ac", "vrf")


def is_indicator_light(entity_id: str, friendly_name: str = "") -> bool:
    """Return True if a light.* entity is a device status indicator LED rather than room lighting."""
    haystack = f"{entity_id} {friendly_name}".lower()
    return any(kw in haystack for kw in INDICATOR_LIGHT_KEYWORDS)


def clean_light_name(friendly_name: str, area_name: str | None, entity_id: str) -> str:
    """Produce a clean display name without truncating short names like 右侧吊灯 or 咖啡灯."""
    name = (friendly_name or "").strip()
    if area_name and name.startswith(area_name):
        rest = name[len(area_name) :]
        if rest and rest[0] in " -_·":
            stripped = rest.lstrip(" -_·")
            if stripped:
                name = stripped
    cleaned = _LIGHT_SUFFIX_RE.sub("", name).strip()
    return cleaned or name or entity_id.split(".", 1)[-1]


def infer_light_zone(area_name: str | None, friendly_name: str = "", entity_id: str = "") -> str:
    """Infer fine-grained 3D zone (e.g. 主卫, 衣帽间, 餐厅, 厨房, 过道, 次卫) for lights."""
    hay = f"{entity_id} {friendly_name}".lower()
    area = (area_name or "").strip()

    if "主卫" in hay or "zhu_wei" in hay:
        return "主卫"
    if "衣帽间" in hay or "yi_mao_jian" in hay:
        return "衣帽间"
    if "次卫" in hay or "客卫" in hay or "公卫" in hay or "ke_wei" in hay or "ci_wei" in hay or area in {"次卫", "客卫", "公卫", "洗手间"}:
        return "次卫"
    if "厨房" in hay or "chu_fang" in hay or area == "厨房":
        return "厨房"
    if "餐厅" in hay or "餐边" in hay or "岛台" in hay or "咖啡" in hay or "ka_pei" in hay or area == "餐厅":
        return "餐厅"
    if "过道" in hay or "走廊" in hay or "玄关" in hay or "guo_dao" in hay or "xuan_guan" in hay or area in {"过道", "走廊", "玄关"}:
        return "过道"
    if "阳台" in hay or "晾衣" in hay or "阳台" in area:
        return "阳台"
    if area and area != "全屋":
        return area
    if "主卧" in hay or "zhu_wo" in hay:
        return "主卧"
    if "儿童房" in hay or "次卧" in hay or "er_tong" in hay:
        return "儿童房"
    if "书房" in hay or "shu_fang" in hay:
        return "书房"
    if "客厅" in hay or "ke_ting" in hay:
        return "客厅"
    return "全屋"


def _get_registries(hass: Any) -> tuple[dict[str, Any], dict[str, Any], dict[str, str]]:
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
        if ar:
            if hasattr(ar, "async_list_areas"):
                for area in ar.async_list_areas():
                    area_map[area.id] = area.name
            elif hasattr(ar, "areas"):
                for area in ar.areas.values():
                    area_map[area.id] = area.name
    except Exception:  # noqa: BLE001
        pass
    return ent_map, dev_map, area_map


def discover_room_lights(hass: Any) -> list[dict[str, Any]]:
    """Auto-discover room illumination light.* entities, filtering out indicator LEDs."""
    ent_map, dev_map, area_map = _get_registries(hass)
    lights: list[dict[str, Any]] = []

    all_states = list(hass.states.async_all()) if hasattr(hass.states, "async_all") else []
    for st in all_states:
        eid = st.entity_id
        if not eid.startswith("light."):
            continue
        attrs = getattr(st, "attributes", {}) or {}
        fname = str(attrs.get("friendly_name") or "")
        if is_indicator_light(eid, fname):
            continue

        reg_ent = ent_map.get(eid)
        if reg_ent and getattr(reg_ent, "disabled_by", None):
            continue

        dev_id = getattr(reg_ent, "device_id", None) if reg_ent else None
        dev = dev_map.get(dev_id) if dev_id else None
        area_id = (getattr(reg_ent, "area_id", None) if reg_ent else None) or (
            getattr(dev, "area_id", None) if dev else None
        )
        raw_area = area_map.get(area_id) if area_id else "全屋"
        zone = infer_light_zone(raw_area, fname, eid)

        lights.append(
            {
                "entity_id": eid,
                "name": clean_light_name(fname, raw_area if area_id else None, eid),
                "area": zone,
            }
        )

    lights.sort(key=lambda item: (item["area"], item["name"]))
    return lights


def normalize_light_state(hass: Any, cfg: dict[str, Any]) -> dict[str, Any]:
    """Read a configured light entity into a normalized dict for the Bento UI."""
    eid = cfg["entity_id"]
    st = hass.states.get(eid)
    available = st is not None and str(st.state).lower() not in UNAVAILABLE_STATES
    is_on = available and str(st.state).lower() == "on"
    attrs = (getattr(st, "attributes", {}) or {}) if st is not None else {}

    supported_modes = [str(m).lower() for m in (attrs.get("supported_color_modes") or [])]
    supports_rgb = any(m in supported_modes for m in ("rgb", "rgbw", "rgbww", "hs", "xy"))
    supports_color_temp = "color_temp" in supported_modes or attrs.get("min_color_temp_kelvin") is not None
    supports_brightness = (
        supports_rgb
        or supports_color_temp
        or "brightness" in supported_modes
        or attrs.get("brightness") is not None
    )

    raw_bri = attrs.get("brightness")
    brightness_pct = (
        max(1, min(100, round((float(raw_bri) / 255.0) * 100)))
        if (is_on and raw_bri is not None)
        else (100 if is_on and not supports_brightness else 0)
    )

    min_k = int(attrs.get("min_color_temp_kelvin") or 2700)
    max_k = int(attrs.get("max_color_temp_kelvin") or 6500)
    cur_k = attrs.get("color_temp_kelvin")
    color_temp_kelvin = int(cur_k) if cur_k is not None else None

    rgb_raw = attrs.get("rgb_color")
    rgb_color = (
        [int(rgb_raw[0]), int(rgb_raw[1]), int(rgb_raw[2])]
        if isinstance(rgb_raw, (list, tuple)) and len(rgb_raw) == 3
        else None
    )

    effects = [str(e) for e in (attrs.get("effect_list") or []) if e]
    raw_fname = str(attrs.get("friendly_name") or "").strip()
    raw_area = cfg.get("area") or "全屋"
    zone = infer_light_zone(raw_area, raw_fname or str(cfg.get("name") or ""), eid)
    name = (
        clean_light_name(raw_fname, raw_area if raw_area != "全屋" else None, eid)
        if raw_fname
        else (cfg.get("name") or eid.split(".", 1)[-1])
    )

    return {
        "entity_id": eid,
        "name": name,
        "area": zone,
        "available": available,
        "is_on": is_on,
        "brightness_pct": brightness_pct,
        "supports_brightness": supports_brightness,
        "supports_color_temp": supports_color_temp,
        "supports_rgb": supports_rgb,
        "min_kelvin": min_k,
        "max_kelvin": max_k,
        "color_temp_kelvin": color_temp_kelvin,
        "color_mode": attrs.get("color_mode"),
        "rgb_color": rgb_color,
        "effect": attrs.get("effect"),
        "effect_list": effects,
    }


def aggregate_lights(lights: list[dict[str, Any]]) -> dict[str, Any]:
    """Compute whole-home lighting summary across all configured room lights."""
    available = [l for l in lights if l.get("available")]
    on_lights = [l for l in available if l.get("is_on")]

    areas: dict[str, dict[str, Any]] = {}
    for l in lights:
        area = l.get("area") or "全屋"
        grp = areas.setdefault(area, {"area": area, "total": 0, "on": 0})
        grp["total"] += 1
        if l.get("available") and l.get("is_on"):
            grp["on"] += 1

    return {
        "total_lights": len(lights),
        "on_lights": len(on_lights),
        "any_on": len(on_lights) > 0,
        "areas": list(areas.values()),
        "lights": lights,
    }


def normalize_light_group(
    raw: dict[str, Any],
    lights_by_id: dict[str, dict[str, Any]] | None = None,
) -> dict[str, Any] | None:
    """Validate and normalize a custom iHome light group definition."""
    if not isinstance(raw, dict):
        return None
    name = str(raw.get("name") or "").strip()[:24]
    if not name:
        return None

    raw_eids = raw.get("entity_ids")
    if isinstance(raw_eids, str):
        candidates = [part.strip() for part in raw_eids.split(",")]
    elif isinstance(raw_eids, (list, tuple, set)):
        candidates = [str(part or "").strip() for part in raw_eids]
    else:
        return None

    entity_ids: list[str] = []
    seen: set[str] = set()
    for eid in candidates:
        if eid.startswith("light.") and eid not in seen:
            seen.add(eid)
            entity_ids.append(eid)
    if not entity_ids:
        return None

    group_id = str(raw.get("id") or raw.get("group_id") or "").strip() or f"grp_{uuid4().hex[:10]}"
    area = str(raw.get("area") or "").strip()
    if (not area or area == "全屋") and lights_by_id:
        area_counts: Counter[str] = Counter()
        for eid in entity_ids:
            member = lights_by_id.get(eid)
            if member:
                zone = infer_light_zone(member.get("area"), member.get("name", ""), eid)
                if zone and zone != "全屋":
                    area_counts[zone] += 1
        if area_counts:
            area = area_counts.most_common(1)[0][0]
    if not area:
        area = "全屋"

    return {
        "id": group_id,
        "name": name,
        "area": area,
        "entity_ids": entity_ids,
        "show_in_3d": bool(raw.get("show_in_3d", True)),
    }


def is_air_conditioner_entity(entity_id: str, friendly_name: str = "", attributes: dict[str, Any] | None = None) -> bool:
    """Return True if a climate.* entity represents an air conditioner rather than floor heating."""
    if not entity_id.startswith("climate."):
        return False
    attrs = attributes or {}
    hay = f"{entity_id} {friendly_name} {attrs.get('model', '')} {attrs.get('miot_type', '')}".lower()
    if any(k in hay for k in _FLOOR_HEATING_HINTS):
        return False
    hvac_modes = {str(m).lower() for m in (attrs.get("hvac_modes") or [])}
    if hvac_modes & _AC_MODE_HINTS:
        return True
    return any(k in hay for k in _AC_NAME_HINTS)


def discover_room_acs(hass: Any) -> list[dict[str, Any]]:
    """Auto-discover room air conditioner climate.* entities with Area Registry mapping."""
    ent_map, dev_map, area_map = _get_registries(hass)
    acs: list[dict[str, Any]] = []

    all_states = list(hass.states.async_all()) if hasattr(hass.states, "async_all") else []
    for st in all_states:
        eid = st.entity_id
        if not eid.startswith("climate."):
            continue
        attrs = getattr(st, "attributes", {}) or {}
        fname = str(attrs.get("friendly_name") or "")
        if not is_air_conditioner_entity(eid, fname, attrs):
            continue

        reg_ent = ent_map.get(eid)
        if reg_ent and getattr(reg_ent, "disabled_by", None):
            continue

        dev_id = getattr(reg_ent, "device_id", None) if reg_ent else None
        dev = dev_map.get(dev_id) if dev_id else None
        area_id = (getattr(reg_ent, "area_id", None) if reg_ent else None) or (
            getattr(dev, "area_id", None) if dev else None
        )
        area_name = area_map.get(area_id) if area_id else None
        if not area_name:
            cleaned = _AC_SUFFIX_RE.sub("", fname).strip()
            area_name = cleaned or "全屋"

        acs.append(
            {
                "entity_id": eid,
                "name": fname or eid.split(".", 1)[-1],
                "area": area_name,
            }
        )

    acs.sort(key=lambda item: (item["area"], item["name"]))
    return acs


def normalize_ac_state(hass: Any, cfg: dict[str, Any]) -> dict[str, Any]:
    """Read an AC climate entity into a normalized dict for the 3D view & drawer."""
    eid = cfg["entity_id"]
    st = hass.states.get(eid)
    state_str = str(st.state).lower() if st is not None else "unavailable"
    available = st is not None and state_str not in UNAVAILABLE_STATES
    is_on = available and state_str != "off"
    attrs = (getattr(st, "attributes", {}) or {}) if st is not None else {}

    def _flt(val: Any) -> float | None:
        try:
            f = float(val)
            return round(f, 1) if f == f else None
        except (TypeError, ValueError):
            return None

    return {
        "entity_id": eid,
        "name": cfg.get("name") or attrs.get("friendly_name") or eid.split(".", 1)[-1],
        "area": cfg.get("area") or "全屋",
        "available": available,
        "is_on": is_on,
        "hvac_mode": state_str if available else "off",
        "hvac_action": str(attrs.get("hvac_action") or "").lower() or None,
        "current_temperature": _flt(attrs.get("current_temperature")),
        "target_temperature": _flt(attrs.get("temperature")),
        "min_temp": _flt(attrs.get("min_temp")) or 16.0,
        "max_temp": _flt(attrs.get("max_temp")) or 30.0,
        "temp_step": _flt(attrs.get("target_temp_step")) or 1.0,
        "fan_mode": attrs.get("fan_mode"),
        "fan_modes": [str(m) for m in (attrs.get("fan_modes") or [])],
        "swing_mode": attrs.get("swing_mode"),
        "swing_modes": [str(m) for m in (attrs.get("swing_modes") or [])],
        "hvac_modes": [str(m).lower() for m in (attrs.get("hvac_modes") or [])],
    }
