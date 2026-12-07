"""Coordinator, overview sensor, config flow, and frontend registration for iHome."""

from __future__ import annotations

import asyncio
from datetime import datetime, timedelta
import logging
import math
from pathlib import Path
from typing import Any

import voluptuous as vol

from homeassistant.components.frontend import add_extra_js_url
from homeassistant.components.http import StaticPathConfig
from homeassistant.components.sensor import SensorEntity
from homeassistant.config_entries import ConfigEntry
from homeassistant.const import Platform
from homeassistant.core import Event, HomeAssistant, ServiceCall, callback
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.entity_platform import AddEntitiesCallback
from homeassistant.helpers.event import async_track_state_change_event, async_track_time_change
from homeassistant.helpers.storage import Store
from homeassistant.helpers.update_coordinator import CoordinatorEntity, DataUpdateCoordinator
from homeassistant.util import dt as dt_util

from .ac_schedule import (
    default_ac_schedule,
    find_due_ac_slot,
    normalize_ac_schedule,
)
from .const import (
    CONF_LIGHTS,
    CONF_TITLE,
    DEFAULT_TITLE,
    DOMAIN,
    FRONTEND_RESOURCE_URL,
    FRONTEND_URL_PATH,
    HOME_3D_URL_PATH,
    SERVICE_APPLY_SCENE,
    SERVICE_CONTROL_LIGHT_GROUP,
    SERVICE_DELETE_LIGHT_GROUP,
    SERVICE_SAVE_LIGHT_GROUP,
    SERVICE_SET_AC_SCHEDULE,
    SERVICE_SET_ALL_LIGHTS,
    SERVICE_SET_3D_CONTROL,
    STORAGE_KEY_AC_SCHEDULES,
    STORAGE_KEY_CONTROL_PREFERENCES,
    STORAGE_KEY_GROUPS,
    STORAGE_VERSION,
    THREE_JS_URL_PATH,
    VERSION,
)
from .parser import (
    aggregate_lights,
    discover_room_acs,
    discover_room_lights,
    normalize_ac_state,
    normalize_light_group,
    normalize_light_state,
)

_LOGGER = logging.getLogger(__name__)

PLATFORMS: list[Platform] = [Platform.SENSOR]

BUILTIN_SCENES: dict[str, dict[str, Any]] = {
    "bright": {"label": "明亮日光", "brightness_pct": 100, "kelvin": 5000},
    "cozy": {"label": "温馨放松", "brightness_pct": 65, "kelvin": 3200},
    "cinema": {"label": "观影氛围", "brightness_pct": 25, "kelvin": 2200, "rgb": [255, 148, 66], "ambient_only": True},
    "sleep": {"label": "晚安关灯", "turn_off": True},
}


def _get_domain_data(hass: HomeAssistant) -> dict[str, Any]:
    return hass.data.setdefault(DOMAIN, {"entries": {}, "frontend_registered": False})


def _get_group_store(hass: HomeAssistant) -> Store[dict[str, Any]]:
    domain_data = _get_domain_data(hass)
    store = domain_data.get("group_store")
    if store is None:
        store = Store(hass, STORAGE_VERSION, STORAGE_KEY_GROUPS)
        domain_data["group_store"] = store
    return store


async def async_load_light_groups(hass: HomeAssistant) -> list[dict[str, Any]]:
    """Load persisted custom light groups once per Home Assistant instance."""
    domain_data = _get_domain_data(hass)
    if domain_data.get("groups_loaded"):
        return list(domain_data.get("groups", []))
    raw = await _get_group_store(hass).async_load()
    items = raw.get("groups", []) if isinstance(raw, dict) else (raw if isinstance(raw, list) else [])
    groups: list[dict[str, Any]] = []
    seen: set[str] = set()
    for item in items:
        norm = normalize_light_group(item)
        if norm and norm["id"] not in seen:
            seen.add(norm["id"])
            groups.append(norm)
    domain_data["groups"] = groups
    domain_data["groups_loaded"] = True
    return list(groups)


async def async_save_light_groups(hass: HomeAssistant, groups: list[dict[str, Any]]) -> None:
    """Persist updated light groups and push instant coordinator updates across entries."""
    domain_data = _get_domain_data(hass)
    domain_data["groups"] = list(groups)
    domain_data["groups_loaded"] = True
    await _get_group_store(hass).async_save({"groups": list(groups)})
    for coord in list(domain_data.get("entries", {}).values()):
        if hasattr(coord, "_refresh_tracked_entities"):
            coord._refresh_tracked_entities()
        coord.async_set_updated_data(coord._build_data())


def _get_ac_schedule_store(hass: HomeAssistant) -> Store[dict[str, Any]]:
    domain_data = _get_domain_data(hass)
    store = domain_data.get("ac_schedule_store")
    if store is None:
        store = Store(hass, STORAGE_VERSION, STORAGE_KEY_AC_SCHEDULES)
        domain_data["ac_schedule_store"] = store
    return store


async def async_load_ac_schedules(hass: HomeAssistant) -> dict[str, dict[str, Any]]:
    """Load persisted per-room AC schedules once per Home Assistant instance."""
    domain_data = _get_domain_data(hass)
    if domain_data.get("ac_schedules_loaded"):
        return {k: dict(v) for k, v in domain_data.get("ac_schedules", {}).items()}
    raw = await _get_ac_schedule_store(hass).async_load()
    raw_map = raw.get("schedules", {}) if isinstance(raw, dict) and "schedules" in raw else (raw if isinstance(raw, dict) else {})
    schedules: dict[str, dict[str, Any]] = {}
    if isinstance(raw_map, dict):
        for eid, sched in raw_map.items():
            if isinstance(eid, str) and eid.startswith("climate.") and isinstance(sched, dict):
                schedules[eid] = normalize_ac_schedule(sched)
    domain_data["ac_schedules"] = schedules
    domain_data["ac_schedules_loaded"] = True
    return {k: dict(v) for k, v in schedules.items()}


async def async_save_ac_schedules(hass: HomeAssistant, schedules: dict[str, dict[str, Any]]) -> None:
    """Persist updated per-room AC schedules and refresh overview sensors."""
    domain_data = _get_domain_data(hass)
    clean = {k: dict(v) for k, v in schedules.items()}
    domain_data["ac_schedules"] = clean
    domain_data["ac_schedules_loaded"] = True
    await _get_ac_schedule_store(hass).async_save({"schedules": clean})
    for coord in list(domain_data.get("entries", {}).values()):
        coord.async_set_updated_data(coord._build_data())


# These IDs are also used by the built-in 3D floorplan, including rooms whose
# controls are temporarily unavailable while their integrations start up.
_FLOORPLAN_ROOM_IDS = frozenset({"主卧", "儿童房", "书房", "客厅"})
_CONTROL_KINDS = frozenset({"light", "group", "room", "ac", "heating", "air"})
_UNSET = object()


def _validate_control_id(value: Any) -> str:
    if not isinstance(value, str) or len(value) > 255 or value.count(":") != 1:
        raise ValueError("control_id must be a supported kind followed by a target ID")
    kind, target = value.split(":", 1)
    if kind not in _CONTROL_KINDS or not target or any(c.isspace() or ord(c) < 32 for c in target):
        raise ValueError("Invalid 3D control ID")
    if kind == "light" and (not target.startswith("light.") or len(target) <= 6):
        raise ValueError("Light controls require a light entity ID")
    return value


def _validate_control_offset(value: Any) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ValueError("Control offsets must be numbers")
    try:
        offset = float(value)
    except OverflowError as err:
        raise ValueError("Control offsets must be between -80 and 80") from err
    if not math.isfinite(offset) or not -80 <= offset <= 80:
        raise ValueError("Control offsets must be finite and between -80 and 80")
    return offset


def _get_control_preferences_lock(hass: HomeAssistant) -> asyncio.Lock:
    return _get_domain_data(hass).setdefault("control_preferences_lock", asyncio.Lock())


def _get_control_preferences_store(hass: HomeAssistant) -> Store[dict[str, Any]]:
    domain_data = _get_domain_data(hass)
    if "control_preferences_store" not in domain_data:
        domain_data["control_preferences_store"] = Store(hass, STORAGE_VERSION, STORAGE_KEY_CONTROL_PREFERENCES)
    return domain_data["control_preferences_store"]


async def _async_load_control_preferences_locked(hass: HomeAssistant) -> dict[str, dict[str, Any]]:
    """Load preferences while the caller holds the shared mutation lock."""
    domain_data = _get_domain_data(hass)
    if not domain_data.get("control_preferences_loaded"):
        raw = await _get_control_preferences_store(hass).async_load()
        raw_map = raw.get("control_preferences", {}) if isinstance(raw, dict) else {}
        preferences: dict[str, dict[str, Any]] = {}
        if isinstance(raw_map, dict):
            for control_id, pref in raw_map.items():
                try:
                    _validate_control_id(control_id)
                    if not isinstance(pref, dict):
                        continue
                    clean: dict[str, Any] = {}
                    if "hidden" in pref:
                        if not isinstance(pref["hidden"], bool):
                            continue
                        clean["hidden"] = pref["hidden"]
                    for field in ("offset_x", "offset_y"):
                        if field in pref:
                            clean[field] = _validate_control_offset(pref[field])
                    if clean:
                        preferences[control_id] = clean
                except (TypeError, ValueError, OverflowError):
                    continue
        domain_data["control_preferences"] = preferences
        domain_data["control_preferences_loaded"] = True
    return {key: dict(pref) for key, pref in domain_data["control_preferences"].items()}


async def async_load_control_preferences(hass: HomeAssistant) -> dict[str, dict[str, Any]]:
    """Load persisted per-control 3D preferences once across all config entries."""
    async with _get_control_preferences_lock(hass):
        return await _async_load_control_preferences_locked(hass)


def _validate_known_control(hass: HomeAssistant, control_id: str) -> None:
    kind, target = control_id.split(":", 1)
    domain_data = _get_domain_data(hass)
    groups = domain_data.get("groups", [])
    lights: set[str] = set()
    rooms = set(_FLOORPLAN_ROOM_IDS)
    for coord in domain_data.get("entries", {}).values():
        for item in (*coord.lights_cfg, *coord.acs_cfg):
            if item.get("entity_id", "").startswith("light."):
                lights.add(item["entity_id"])
            if item.get("area"):
                rooms.add(item["area"])
    for group in groups:
        lights.update(group.get("entity_ids", []))
        if group.get("area"):
            rooms.add(group["area"])
    # iTherm/iAir expose their own room identifiers and names on overview sensors.
    for state in hass.states.async_all():
        if not state.entity_id.startswith("sensor."):
            continue
        attrs = getattr(state, "attributes", {}) or {}
        if not (attrs.get("itherm_overview") or attrs.get("iair_overview")):
            continue
        for room in attrs.get("rooms", []):
            if isinstance(room, dict):
                rooms.update(str(room[key]) for key in ("id", "room_id", "room_name", "name") if room.get(key))
    known = target in lights if kind == "light" else (
        any(g.get("id") == target for g in groups) if kind == "group" else target in rooms
    )
    if not known:
        raise ValueError(f"Unknown 3D control target: {control_id}")


async def async_set_3d_control(
    hass: HomeAssistant,
    control_id: str,
    *,
    hidden: Any = _UNSET,
    offset_x: Any = _UNSET,
    offset_y: Any = _UNSET,
    reset: bool = False,
) -> dict[str, Any]:
    """Atomically patch one control; reset removes its entire preference."""
    _validate_control_id(control_id)
    if not isinstance(reset, bool) or (hidden is not _UNSET and not isinstance(hidden, bool)):
        raise ValueError("hidden and reset must be booleans")
    patch: dict[str, Any] = {}
    if hidden is not _UNSET:
        patch["hidden"] = hidden
    for field, value in (("offset_x", offset_x), ("offset_y", offset_y)):
        if value is not _UNSET:
            patch[field] = _validate_control_offset(value)
    async with _get_control_preferences_lock(hass):
        preferences = await _async_load_control_preferences_locked(hass)
        _validate_known_control(hass, control_id)
        if reset:
            preferences.pop(control_id, None)
        elif patch:
            preferences[control_id] = {**preferences.get(control_id, {}), **patch}
        else:
            raise ValueError("Provide hidden, offset_x, offset_y, or reset=true")
        # Save before changing shared state or publishing. Failed writes leave the
        # previous sensor state intact; the lock prevents concurrent lost patches.
        await _get_control_preferences_store(hass).async_save({"control_preferences": preferences})
        domain_data = _get_domain_data(hass)
        domain_data["control_preferences"] = preferences
        for coord in list(domain_data.get("entries", {}).values()):
            coord.async_set_updated_data(coord._build_data())
        return dict(preferences.get(control_id, {}))


class IHomeCoordinator(DataUpdateCoordinator[dict[str, Any]]):
    """Real-time lighting overview coordinator."""

    def __init__(self, hass: HomeAssistant, entry: ConfigEntry) -> None:
        self.entry = entry
        merged = {**entry.data, **entry.options}
        self.title: str = merged.get(CONF_TITLE, DEFAULT_TITLE)
        self.lights_cfg: list[dict[str, Any]] = list(merged.get(CONF_LIGHTS, []))
        self.acs_cfg: list[dict[str, Any]] = []
        super().__init__(
            hass,
            _LOGGER,
            name=f"{DOMAIN}_{entry.entry_id}",
            update_interval=timedelta(seconds=60),
        )
        self._unsub: Any = None
        self._unsub_started: Any = None
        self._unsub_time: Any = None
        self._tracked_eids: set[str] = set()
        self._last_ac_sched_fired: dict[str, str] = {}

    def _refresh_tracked_entities(self) -> None:
        if not self.lights_cfg:
            self.lights_cfg = discover_room_lights(self.hass)
        discovered_acs = discover_room_acs(self.hass)
        if discovered_acs:
            self.acs_cfg = discovered_acs
        eids = {
            item["entity_id"]
            for item in (*self.lights_cfg, *self.acs_cfg)
            if item.get("entity_id")
        }
        for grp in self.hass.data.get(DOMAIN, {}).get("groups", []):
            for eid in grp.get("entity_ids", []):
                if eid:
                    eids.add(eid)
        if eids and eids != self._tracked_eids:
            if self._unsub is not None:
                self._unsub()
                self._unsub = None
            self._tracked_eids = eids
            self._unsub = async_track_state_change_event(self.hass, sorted(eids), self._on_state_change)

    async def async_start(self) -> None:
        await async_load_light_groups(self.hass)
        await async_load_ac_schedules(self.hass)
        await async_load_control_preferences(self.hass)
        self._refresh_tracked_entities()
        if self._unsub_time is None:
            self._unsub_time = async_track_time_change(self.hass, self._on_minute_tick, second=3)
        bus = getattr(self.hass, "bus", None)
        if bus is not None and hasattr(bus, "async_listen_once") and not getattr(self.hass, "is_running", False):
            @callback
            def _on_ha_started(_event: Event) -> None:
                self._unsub_started = None
                self._refresh_tracked_entities()
                self.async_set_updated_data(self._build_data())

            self._unsub_started = bus.async_listen_once("homeassistant_started", _on_ha_started)
        await self.async_config_entry_first_refresh()

    def async_stop(self) -> None:
        if self._unsub is not None:
            self._unsub()
            self._unsub = None
        if self._unsub_started is not None:
            self._unsub_started()
            self._unsub_started = None
        if self._unsub_time is not None:
            self._unsub_time()
            self._unsub_time = None
        self._tracked_eids.clear()

    @callback
    def _on_state_change(self, _event: Event) -> None:
        self.async_set_updated_data(self._build_data())

    async def _on_minute_tick(self, now: datetime) -> None:
        local_now = dt_util.as_local(now)
        schedules = await async_load_ac_schedules(self.hass)
        if not schedules:
            return
        fire_stamp = local_now.strftime("%Y-%m-%d:%H:%M")
        target_eids = {a["entity_id"] for a in self.acs_cfg if a.get("entity_id")} | set(schedules.keys())
        for eid in sorted(target_eids):
            sched = schedules.get(eid)
            due = find_due_ac_slot(sched, local_now)
            if due is None or self._last_ac_sched_fired.get(eid) == fire_stamp:
                continue
            st = self.hass.states.get(eid)
            if st is None or str(st.state).lower() in ("unavailable", "unknown", ""):
                continue
            self._last_ac_sched_fired[eid] = fire_stamp
            attrs = getattr(st, "attributes", {}) or {}
            modes = [str(m).lower() for m in (attrs.get("hvac_modes") or [])]
            action = str(due.get("action") or "cool").lower()
            try:
                if action == "off":
                    if not modes or "off" in modes:
                        await self.hass.services.async_call(
                            "climate", "set_hvac_mode", {"entity_id": eid, "hvac_mode": "off"}, blocking=True
                        )
                    else:
                        await self.hass.services.async_call("climate", "turn_off", {"entity_id": eid}, blocking=True)
                else:
                    target_mode = action
                    if modes and target_mode not in modes:
                        non_off = [m for m in modes if m != "off"]
                        target_mode = non_off[0] if non_off else action
                    await self.hass.services.async_call(
                        "climate", "set_hvac_mode", {"entity_id": eid, "hvac_mode": target_mode}, blocking=True
                    )
                    temp = due.get("temperature")
                    if target_mode != "fan_only" and temp is not None:
                        await self.hass.services.async_call(
                            "climate", "set_temperature", {"entity_id": eid, "temperature": float(temp)}, blocking=True
                        )
            except Exception:  # noqa: BLE001 - defensive runtime guard per AC entity
                _LOGGER.exception("Failed applying iHome AC schedule for %s", eid)

    def _build_data(self) -> dict[str, Any]:
        items = [normalize_light_state(self.hass, cfg) for cfg in self.lights_cfg]
        ac_schedules = self.hass.data.get(DOMAIN, {}).get("ac_schedules", {})
        acs = []
        for cfg in self.acs_cfg:
            item = normalize_ac_state(self.hass, cfg)
            eid = item["entity_id"]
            item["schedule"] = dict(ac_schedules.get(eid) or default_ac_schedule(item.get("area", "")))
            acs.append(item)
        summary = aggregate_lights(items)
        summary["ihome_overview"] = True
        summary["acs"] = acs
        summary["ac_schedules"] = {k: dict(v) for k, v in ac_schedules.items()}
        summary["on_acs"] = sum(1 for a in acs if a.get("available") and a.get("is_on"))
        summary["groups"] = list(self.hass.data.get(DOMAIN, {}).get("groups", []))
        summary["control_preferences"] = {
            key: dict(pref)
            for key, pref in self.hass.data.get(DOMAIN, {}).get("control_preferences", {}).items()
        }
        summary["entry_id"] = self.entry.entry_id
        summary["title"] = self.title
        return summary

    async def _async_update_data(self) -> dict[str, Any]:
        self._refresh_tracked_entities()
        return self._build_data()

    async def async_set_all(self, turn_on: bool, area: str | None = None) -> None:
        data = self.data or self._build_data()
        targets = [
            l["entity_id"]
            for l in data.get("lights", [])
            if l.get("available") and (not area or l.get("area") == area)
        ]
        if not targets:
            return
        await self.hass.services.async_call(
            "light",
            "turn_on" if turn_on else "turn_off",
            {"entity_id": targets},
            blocking=True,
        )

    async def async_apply_scene(self, scene_id: str, area: str | None = None) -> None:
        scene = BUILTIN_SCENES.get(scene_id)
        if not scene:
            return
        data = self.data or self._build_data()
        lights = [
            l for l in data.get("lights", [])
            if l.get("available") and (not area or l.get("area") == area)
        ]
        if scene.get("turn_off"):
            eids = [l["entity_id"] for l in lights]
            if eids:
                await self.hass.services.async_call("light", "turn_off", {"entity_id": eids}, blocking=True)
            return

        ambient_only = bool(scene.get("ambient_only"))
        has_ambient = any(l.get("supports_rgb") for l in lights)

        for l in lights:
            eid = l["entity_id"]
            if ambient_only and has_ambient and not l.get("supports_rgb"):
                if l.get("is_on"):
                    await self.hass.services.async_call("light", "turn_off", {"entity_id": eid}, blocking=True)
                continue

            svc_data: dict[str, Any] = {"entity_id": eid}
            if l.get("supports_brightness") and scene.get("brightness_pct") is not None:
                svc_data["brightness_pct"] = int(scene["brightness_pct"])
            if scene.get("rgb") and l.get("supports_rgb"):
                svc_data["rgb_color"] = scene["rgb"]
            elif scene.get("kelvin") and l.get("supports_color_temp"):
                min_k = int(l.get("min_kelvin") or 2700)
                max_k = int(l.get("max_kelvin") or 6500)
                svc_data["color_temp_kelvin"] = max(min_k, min(max_k, int(scene["kelvin"])))
            await self.hass.services.async_call("light", "turn_on", svc_data, blocking=True)

    async def async_save_light_group(
        self,
        *,
        name: str,
        entity_ids: list[str],
        area: str | None = None,
        group_id: str | None = None,
        show_in_3d: bool = True,
    ) -> dict[str, Any] | None:
        groups = await async_load_light_groups(self.hass)
        data = self.data or self._build_data()
        lights_by_id = {l["entity_id"]: l for l in data.get("lights", []) if l.get("entity_id")}
        norm = normalize_light_group(
            {
                "id": group_id,
                "name": name,
                "area": area,
                "entity_ids": entity_ids,
                "show_in_3d": show_in_3d,
            },
            lights_by_id=lights_by_id,
        )
        if not norm:
            return None
        updated = False
        next_groups: list[dict[str, Any]] = []
        for item in groups:
            if item["id"] == norm["id"]:
                next_groups.append(norm)
                updated = True
            else:
                next_groups.append(item)
        if not updated:
            next_groups.append(norm)
        await async_save_light_groups(self.hass, next_groups)
        return norm

    async def async_delete_light_group(self, group_id: str) -> bool:
        gid = str(group_id or "").strip()
        if not gid:
            return False
        groups = await async_load_light_groups(self.hass)
        next_groups = [g for g in groups if g["id"] != gid]
        if len(next_groups) == len(groups):
            return False
        await async_save_light_groups(self.hass, next_groups)
        return True

    async def async_control_light_group(
        self,
        group_id: str,
        *,
        on: bool | None = None,
        brightness_pct: int | None = None,
        color_temp_kelvin: int | None = None,
        rgb_color: list[int] | None = None,
        effect: str | None = None,
    ) -> None:
        gid = str(group_id or "").strip()
        if not gid:
            return
        groups = await async_load_light_groups(self.hass)
        group = next((g for g in groups if g["id"] == gid), None)
        if not group:
            return
        data = self._build_data()
        by_id = {l["entity_id"]: l for l in data.get("lights", []) if l.get("entity_id")}
        members = [
            by_id.get(eid) or normalize_light_state(self.hass, {"entity_id": eid})
            for eid in group.get("entity_ids", [])
        ]
        avail = [m for m in members if m.get("available")]
        if not avail:
            return

        has_params = any(v is not None for v in (brightness_pct, color_temp_kelvin, rgb_color, effect))
        if on is False and not has_params:
            await self.hass.services.async_call(
                "light",
                "turn_off",
                {"entity_id": [m["entity_id"] for m in avail]},
                blocking=True,
            )
            return

        if on is None and not has_params:
            turn_off = any(m.get("is_on") for m in avail)
            await self.hass.services.async_call(
                "light",
                "turn_off" if turn_off else "turn_on",
                {"entity_id": [m["entity_id"] for m in avail]},
                blocking=True,
            )
            return

        if on is True and not has_params:
            await self.hass.services.async_call(
                "light",
                "turn_on",
                {"entity_id": [m["entity_id"] for m in avail]},
                blocking=True,
            )
            return

        payloads: list[dict[str, Any]] = []
        for m in avail:
            svc_data: dict[str, Any] = {"entity_id": m["entity_id"]}
            if brightness_pct is not None and m.get("supports_brightness"):
                svc_data["brightness_pct"] = max(1, min(100, int(brightness_pct)))
            if rgb_color is not None and m.get("supports_rgb"):
                svc_data["rgb_color"] = [max(0, min(255, int(c))) for c in rgb_color[:3]]
            elif color_temp_kelvin is not None and m.get("supports_color_temp"):
                min_k = int(m.get("min_kelvin") or 2700)
                max_k = int(m.get("max_kelvin") or 6500)
                svc_data["color_temp_kelvin"] = max(min_k, min(max_k, int(color_temp_kelvin)))
            if effect is not None and effect in (m.get("effect_list") or []):
                svc_data["effect"] = str(effect)
            payloads.append(svc_data)

        if payloads:
            await asyncio.gather(
                *(
                    self.hass.services.async_call("light", "turn_on", d, blocking=True)
                    for d in payloads
                )
            )

    async def async_set_ac_schedule(
        self,
        entity_id: str,
        *,
        enabled: bool | None = None,
        split_weekend: bool | None = None,
        weekday: list[dict[str, Any]] | None = None,
        weekend: list[dict[str, Any]] | None = None,
    ) -> dict[str, Any]:
        eid = str(entity_id or "").strip()
        schedules = await async_load_ac_schedules(self.hass)
        st = self.hass.states.get(eid)
        attrs = (getattr(st, "attributes", {}) or {}) if st is not None else {}
        ac_cfg = next((a for a in self.acs_cfg if a.get("entity_id") == eid), None)
        area_name = (ac_cfg or {}).get("area") or str(attrs.get("friendly_name") or "")
        try:
            min_t = float(attrs.get("min_temp")) if attrs.get("min_temp") is not None else 16.0
        except (TypeError, ValueError):
            min_t = 16.0
        try:
            max_t = float(attrs.get("max_temp")) if attrs.get("max_temp") is not None else 30.0
        except (TypeError, ValueError):
            max_t = 30.0

        current = dict(schedules.get(eid) or default_ac_schedule(area_name))
        if enabled is not None:
            current["enabled"] = bool(enabled)
        if split_weekend is not None:
            current["split_weekend"] = bool(split_weekend)
        if weekday is not None:
            current["weekday"] = weekday
        if weekend is not None:
            current["weekend"] = weekend

        normalized = normalize_ac_schedule(
            current,
            room_name=area_name,
            min_temp=min_t,
            max_temp=max_t,
        )
        schedules[eid] = normalized
        await async_save_ac_schedules(self.hass, schedules)
        return normalized


async def _async_register_lovelace_resource(hass: HomeAssistant) -> None:
    lovelace = hass.data.get("lovelace")
    if not lovelace:
        return
    resources = getattr(lovelace, "resources", None)
    if resources is None and isinstance(lovelace, dict):
        resources = lovelace.get("resources")
    if resources is None:
        return
    try:
        if hasattr(resources, "async_load") and not getattr(resources, "loaded", True):
            await resources.async_load()
        items = list(resources.async_items()) if hasattr(resources, "async_items") else []
        existing = next((i for i in items if FRONTEND_URL_PATH in str(i.get("url", ""))), None)
        if existing is None:
            if hasattr(resources, "async_create_item"):
                await resources.async_create_item({"res_type": "module", "url": FRONTEND_RESOURCE_URL})
        elif existing.get("url") != FRONTEND_RESOURCE_URL:
            if hasattr(resources, "async_update_item"):
                await resources.async_update_item(existing["id"], {"res_type": "module", "url": FRONTEND_RESOURCE_URL})
    except Exception as err:  # noqa: BLE001
        _LOGGER.debug("Skipping Lovelace resource sync for iHome: %s", err)


async def _async_register_frontend(hass: HomeAssistant) -> None:
    domain_data = hass.data.setdefault(DOMAIN, {"entries": {}, "frontend_registered": False})
    if not domain_data.get("frontend_registered"):
        frontend_dir = Path(__file__).parent / "frontend"
        card_file = frontend_dir / "ihome-cards.js"
        three_file = frontend_dir / "three.module.min.js"
        home3d_file = frontend_dir / "ihome-3d.js"
        static_specs: list[StaticPathConfig] = []
        if card_file.exists():
            static_specs.append(StaticPathConfig(FRONTEND_URL_PATH, str(card_file), False))
        if three_file.exists():
            static_specs.append(StaticPathConfig(THREE_JS_URL_PATH, str(three_file), True))
        if home3d_file.exists():
            static_specs.append(StaticPathConfig(HOME_3D_URL_PATH, str(home3d_file), False))
        # Explicit allowlist: never expose arbitrary files or user configuration.
        for name in (
            "floorplan-model.js", "floorplan-document.js", "floorplan-scene.js",
            "floorplan-editor.js", "floorplan.schema.json", "floorplan-example.json",
        ):
            resource = frontend_dir / name
            if resource.exists():
                static_specs.append(StaticPathConfig(f"/ihome/{name}", str(resource), False))

        if static_specs:
            try:
                await hass.http.async_register_static_paths(static_specs)
            except Exception:  # noqa: BLE001
                if hasattr(hass.http, "register_static_path"):
                    for spec in static_specs:
                        hass.http.register_static_path(
                            spec.url_path, spec.path, cache_headers=spec.cache_headers
                        )
            if card_file.exists():
                add_extra_js_url(hass, FRONTEND_RESOURCE_URL)
            if (frontend_dir / "floorplan-editor.js").exists():
                add_extra_js_url(hass, f"/ihome/floorplan-editor.js?v={VERSION}")
        domain_data["frontend_registered"] = True
    await _async_register_lovelace_resource(hass)


def _resolve_coordinator(hass: HomeAssistant, entry_id: str | None = None) -> IHomeCoordinator | None:
    entries: dict[str, IHomeCoordinator] = hass.data.get(DOMAIN, {}).get("entries", {})
    if not entries:
        return None
    if entry_id and entry_id in entries:
        return entries[entry_id]
    return max(entries.values(), key=lambda c: len(c.lights_cfg))


def _register_services(hass: HomeAssistant) -> None:
    async def handle_set_all(call: ServiceCall) -> None:
        coord = _resolve_coordinator(hass, call.data.get("entry_id"))
        if coord:
            await coord.async_set_all(bool(call.data["on"]), area=call.data.get("area"))

    async def handle_apply_scene(call: ServiceCall) -> None:
        coord = _resolve_coordinator(hass, call.data.get("entry_id"))
        if coord:
            await coord.async_apply_scene(str(call.data["scene"]), area=call.data.get("area"))

    async def handle_save_light_group(call: ServiceCall) -> None:
        coord = _resolve_coordinator(hass, call.data.get("entry_id"))
        if coord:
            await coord.async_save_light_group(
                name=str(call.data["name"]),
                entity_ids=list(call.data["entity_ids"]),
                area=call.data.get("area"),
                group_id=call.data.get("group_id"),
                show_in_3d=bool(call.data.get("show_in_3d", True)),
            )

    async def handle_delete_light_group(call: ServiceCall) -> None:
        coord = _resolve_coordinator(hass, call.data.get("entry_id"))
        if coord:
            await coord.async_delete_light_group(str(call.data["group_id"]))

    async def handle_control_light_group(call: ServiceCall) -> None:
        coord = _resolve_coordinator(hass, call.data.get("entry_id"))
        if coord:
            raw_rgb = call.data.get("rgb_color")
            rgb_list = [int(c) for c in raw_rgb] if isinstance(raw_rgb, (list, tuple)) and len(raw_rgb) >= 3 else None
            await coord.async_control_light_group(
                str(call.data["group_id"]),
                on=call.data.get("on"),
                brightness_pct=call.data.get("brightness_pct"),
                color_temp_kelvin=call.data.get("color_temp_kelvin"),
                rgb_color=rgb_list,
                effect=call.data.get("effect"),
            )

    async def handle_set_ac_schedule(call: ServiceCall) -> None:
        coord = _resolve_coordinator(hass, call.data.get("entry_id"))
        if coord:
            await coord.async_set_ac_schedule(
                str(call.data["entity_id"]),
                enabled=call.data.get("enabled"),
                split_weekend=call.data.get("split_weekend"),
                weekday=call.data.get("weekday"),
                weekend=call.data.get("weekend"),
            )

    async def handle_set_3d_control(call: ServiceCall) -> None:
        await async_set_3d_control(
            hass,
            call.data["control_id"],
            **{key: call.data[key] for key in ("hidden", "offset_x", "offset_y", "reset") if key in call.data},
        )

    if not hass.services.has_service(DOMAIN, SERVICE_SET_3D_CONTROL):
        hass.services.async_register(
            DOMAIN,
            SERVICE_SET_3D_CONTROL,
            handle_set_3d_control,
            schema=vol.Schema(
                {
                    vol.Required("control_id"): _validate_control_id,
                    vol.Optional("hidden"): bool,
                    vol.Optional("offset_x"): _validate_control_offset,
                    vol.Optional("offset_y"): _validate_control_offset,
                    vol.Optional("reset"): bool,
                    vol.Optional("entry_id"): cv.string,
                }
            ),
        )
    if not hass.services.has_service(DOMAIN, SERVICE_SET_ALL_LIGHTS):
        hass.services.async_register(
            DOMAIN,
            SERVICE_SET_ALL_LIGHTS,
            handle_set_all,
            schema=vol.Schema(
                {
                    vol.Required("on"): cv.boolean,
                    vol.Optional("area"): cv.string,
                    vol.Optional("entry_id"): cv.string,
                }
            ),
        )
    if not hass.services.has_service(DOMAIN, SERVICE_APPLY_SCENE):
        hass.services.async_register(
            DOMAIN,
            SERVICE_APPLY_SCENE,
            handle_apply_scene,
            schema=vol.Schema(
                {
                    vol.Required("scene"): cv.string,
                    vol.Optional("area"): cv.string,
                    vol.Optional("entry_id"): cv.string,
                }
            ),
        )
    if not hass.services.has_service(DOMAIN, SERVICE_SAVE_LIGHT_GROUP):
        hass.services.async_register(
            DOMAIN,
            SERVICE_SAVE_LIGHT_GROUP,
            handle_save_light_group,
            schema=vol.Schema(
                {
                    vol.Optional("group_id"): cv.string,
                    vol.Required("name"): cv.string,
                    vol.Required("entity_ids"): [cv.string],
                    vol.Optional("area"): cv.string,
                    vol.Optional("show_in_3d", default=True): cv.boolean,
                    vol.Optional("entry_id"): cv.string,
                }
            ),
        )
    if not hass.services.has_service(DOMAIN, SERVICE_DELETE_LIGHT_GROUP):
        hass.services.async_register(
            DOMAIN,
            SERVICE_DELETE_LIGHT_GROUP,
            handle_delete_light_group,
            schema=vol.Schema(
                {
                    vol.Required("group_id"): cv.string,
                    vol.Optional("entry_id"): cv.string,
                }
            ),
        )
    if not hass.services.has_service(DOMAIN, SERVICE_CONTROL_LIGHT_GROUP):
        hass.services.async_register(
            DOMAIN,
            SERVICE_CONTROL_LIGHT_GROUP,
            handle_control_light_group,
            schema=vol.Schema(
                {
                    vol.Required("group_id"): cv.string,
                    vol.Optional("on"): cv.boolean,
                    vol.Optional("brightness_pct"): vol.Coerce(int),
                    vol.Optional("color_temp_kelvin"): vol.Coerce(int),
                    vol.Optional("rgb_color"): list,
                    vol.Optional("effect"): cv.string,
                    vol.Optional("entry_id"): cv.string,
                }
            ),
        )
    if not hass.services.has_service(DOMAIN, SERVICE_SET_AC_SCHEDULE):
        hass.services.async_register(
            DOMAIN,
            SERVICE_SET_AC_SCHEDULE,
            handle_set_ac_schedule,
            schema=vol.Schema(
                {
                    vol.Required("entity_id"): cv.string,
                    vol.Optional("enabled"): cv.boolean,
                    vol.Optional("split_weekend"): cv.boolean,
                    vol.Optional("weekday"): list,
                    vol.Optional("weekend"): list,
                    vol.Optional("entry_id"): cv.string,
                }
            ),
        )


async def async_setup(hass: HomeAssistant, _config: dict[str, Any]) -> bool:
    await _async_register_frontend(hass)
    return True


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    await _async_register_frontend(hass)
    coordinator = IHomeCoordinator(hass, entry)
    await coordinator.async_start()

    domain_data = hass.data.setdefault(DOMAIN, {"entries": {}, "frontend_registered": True})
    domain_data["entries"][entry.entry_id] = coordinator

    _register_services(hass)
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    entry.async_on_unload(entry.add_update_listener(_async_reload_entry))
    return True


async def _async_reload_entry(hass: HomeAssistant, entry: ConfigEntry) -> None:
    await hass.config_entries.async_reload(entry.entry_id)


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    unload_ok = await hass.config_entries.async_unload_platforms(entry, PLATFORMS)
    entries: dict[str, IHomeCoordinator] = hass.data.get(DOMAIN, {}).get("entries", {})
    coord = entries.pop(entry.entry_id, None)
    if coord is not None:
        coord.async_stop()
    return unload_ok
