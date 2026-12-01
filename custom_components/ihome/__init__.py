"""Coordinator, overview sensor, config flow, and frontend registration for iHome."""

from __future__ import annotations

from datetime import timedelta
import logging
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
from homeassistant.helpers.event import async_track_state_change_event
from homeassistant.helpers.update_coordinator import CoordinatorEntity, DataUpdateCoordinator

from .const import (
    CONF_LIGHTS,
    CONF_TITLE,
    DEFAULT_TITLE,
    DOMAIN,
    FLOORPLAN_DAY_URL_PATH,
    FLOORPLAN_NIGHT_URL_PATH,
    FRONTEND_RESOURCE_URL,
    FRONTEND_URL_PATH,
    HOME_3D_URL_PATH,
    SERVICE_APPLY_SCENE,
    SERVICE_SET_ALL_LIGHTS,
    THREE_JS_URL_PATH,
)
from .parser import (
    aggregate_lights,
    discover_room_acs,
    discover_room_lights,
    normalize_ac_state,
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
        self._tracked_eids: set[str] = set()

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
        if eids and eids != self._tracked_eids:
            if self._unsub is not None:
                self._unsub()
                self._unsub = None
            self._tracked_eids = eids
            self._unsub = async_track_state_change_event(self.hass, sorted(eids), self._on_state_change)

    async def async_start(self) -> None:
        self._refresh_tracked_entities()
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
        self._tracked_eids.clear()

    @callback
    def _on_state_change(self, _event: Event) -> None:
        self.async_set_updated_data(self._build_data())

    def _build_data(self) -> dict[str, Any]:
        items = [normalize_light_state(self.hass, cfg) for cfg in self.lights_cfg]
        acs = [normalize_ac_state(self.hass, cfg) for cfg in self.acs_cfg]
        summary = aggregate_lights(items)
        summary["acs"] = acs
        summary["on_acs"] = sum(1 for a in acs if a.get("available") and a.get("is_on"))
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
        day_file = frontend_dir / "floorplan-day.jpg"
        night_file = frontend_dir / "floorplan-night.jpg"
        static_specs: list[StaticPathConfig] = []
        if card_file.exists():
            static_specs.append(StaticPathConfig(FRONTEND_URL_PATH, str(card_file), False))
        if three_file.exists():
            static_specs.append(StaticPathConfig(THREE_JS_URL_PATH, str(three_file), True))
        if home3d_file.exists():
            static_specs.append(StaticPathConfig(HOME_3D_URL_PATH, str(home3d_file), False))
        if day_file.exists():
            static_specs.append(StaticPathConfig(FLOORPLAN_DAY_URL_PATH, str(day_file), True))
        if night_file.exists():
            static_specs.append(StaticPathConfig(FLOORPLAN_NIGHT_URL_PATH, str(night_file), True))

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
        domain_data["frontend_registered"] = True
    await _async_register_lovelace_resource(hass)


def _resolve_coordinator(hass: HomeAssistant, entry_id: str | None = None) -> IHomeCoordinator | None:
    entries: dict[str, IHomeCoordinator] = hass.data.get(DOMAIN, {}).get("entries", {})
    if not entries:
        return None
    if entry_id and entry_id in entries:
        return entries[entry_id]
    return next(iter(entries.values()))


def _register_services(hass: HomeAssistant) -> None:
    if hass.services.has_service(DOMAIN, SERVICE_SET_ALL_LIGHTS):
        return

    async def handle_set_all(call: ServiceCall) -> None:
        coord = _resolve_coordinator(hass, call.data.get("entry_id"))
        if coord:
            await coord.async_set_all(bool(call.data["on"]), area=call.data.get("area"))

    async def handle_apply_scene(call: ServiceCall) -> None:
        coord = _resolve_coordinator(hass, call.data.get("entry_id"))
        if coord:
            await coord.async_apply_scene(str(call.data["scene"]), area=call.data.get("area"))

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
