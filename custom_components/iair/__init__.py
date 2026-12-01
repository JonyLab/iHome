"""The iAir air quality & smart purifier Home Assistant integration."""

from __future__ import annotations

import logging
from pathlib import Path
from typing import Any

import voluptuous as vol

from homeassistant.components.frontend import add_extra_js_url
from homeassistant.components.http import StaticPathConfig
from homeassistant.config_entries import ConfigEntry
from homeassistant.const import Platform
from homeassistant.core import HomeAssistant, ServiceCall
from homeassistant.helpers import config_validation as cv

from .const import (
    DOMAIN,
    FRONTEND_RESOURCE_URL,
    FRONTEND_URL_PATH,
    SERVICE_CLEAR_ROOM_OVERRIDE,
    SERVICE_EVALUATE_NOW,
    SERVICE_SET_ALL_POWER,
    SERVICE_SET_AUTOMATION_CONFIG,
    SERVICE_SET_ROOM_MODE,
    SERVICE_SET_ROOM_POWER,
    SERVICE_SET_ROOM_RULE,
)
from .coordinator import IAirCoordinator

_LOGGER = logging.getLogger(__name__)

PLATFORMS: list[Platform] = [
    Platform.SENSOR,
    Platform.BINARY_SENSOR,
    Platform.SWITCH,
]


async def _async_register_lovelace_resource(hass: HomeAssistant) -> None:
    """Ensure /iair/iair-card.js?v=<VERSION> exists in Lovelace storage resources."""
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
        existing = next(
            (item for item in items if FRONTEND_URL_PATH in str(item.get("url", ""))),
            None,
        )
        if existing is None:
            if hasattr(resources, "async_create_item"):
                await resources.async_create_item(
                    {"res_type": "module", "url": FRONTEND_RESOURCE_URL}
                )
        elif existing.get("url") != FRONTEND_RESOURCE_URL:
            if hasattr(resources, "async_update_item"):
                await resources.async_update_item(
                    existing["id"],
                    {"res_type": "module", "url": FRONTEND_RESOURCE_URL},
                )
    except Exception as err:  # noqa: BLE001
        _LOGGER.debug("Skipping Lovelace resource sync for iAir: %s", err)


async def _async_register_frontend(hass: HomeAssistant) -> None:
    """Register static path and frontend JS module once per HA lifecycle."""
    domain_data = hass.data.setdefault(DOMAIN, {"entries": {}, "frontend_registered": False})
    if not domain_data.get("frontend_registered"):
        card_file = Path(__file__).parent / "frontend" / "iair-card.js"
        if card_file.exists():
            try:
                await hass.http.async_register_static_paths(
                    [StaticPathConfig(FRONTEND_URL_PATH, str(card_file), False)]
                )
            except Exception:  # noqa: BLE001
                if hasattr(hass.http, "register_static_path"):
                    hass.http.register_static_path(
                        FRONTEND_URL_PATH, str(card_file), cache_headers=False
                    )
            add_extra_js_url(hass, FRONTEND_RESOURCE_URL)
        domain_data["frontend_registered"] = True

    await _async_register_lovelace_resource(hass)


def _resolve_coordinator(hass: HomeAssistant, entry_id: str | None = None) -> IAirCoordinator | None:
    entries: dict[str, IAirCoordinator] = hass.data.get(DOMAIN, {}).get("entries", {})
    if not entries:
        return None
    if entry_id and entry_id in entries:
        return entries[entry_id]
    return next(iter(entries.values()))


def _register_services(hass: HomeAssistant) -> None:
    """Register iAir control and automation services once."""
    if hass.services.has_service(DOMAIN, SERVICE_SET_ROOM_POWER):
        return

    async def handle_set_room_power(call: ServiceCall) -> None:
        coord = _resolve_coordinator(hass, call.data.get("entry_id"))
        if coord:
            await coord.async_set_room_power(call.data["room_id"], bool(call.data["on"]))

    async def handle_set_room_mode(call: ServiceCall) -> None:
        coord = _resolve_coordinator(hass, call.data.get("entry_id"))
        if coord:
            await coord.async_set_room_mode(call.data["room_id"], str(call.data["preset_mode"]))

    async def handle_set_all_power(call: ServiceCall) -> None:
        coord = _resolve_coordinator(hass, call.data.get("entry_id"))
        if coord:
            await coord.async_set_all_power(bool(call.data["on"]))

    async def handle_set_automation_config(call: ServiceCall) -> None:
        coord = _resolve_coordinator(hass, call.data.get("entry_id"))
        if not coord:
            return
        enabled = call.data.get("enabled")
        if enabled is None:
            enabled = coord.engine.enabled
        await coord.engine.async_set_global_enabled(
            bool(enabled),
            override_hold_minutes=call.data.get("override_hold_minutes"),
        )
        if bool(enabled):
            await coord.async_evaluate_and_refresh()
        else:
            coord.async_set_updated_data(coord._build_data())

    async def handle_set_room_rule(call: ServiceCall) -> None:
        coord = _resolve_coordinator(hass, call.data.get("entry_id"))
        if not coord:
            return
        room_id = str(call.data["room_id"])
        patch = {
            k: call.data[k]
            for k in (
                "enabled",
                "pm25_on",
                "pm25_off",
                "hcho_on",
                "hcho_off",
                "on_delay_minutes",
                "off_delay_minutes",
                "clean_action",
                "slots",
            )
            if k in call.data
        }
        await coord.engine.async_update_room_rule(room_id, patch)
        await coord.async_evaluate_and_refresh()

    async def handle_clear_room_override(call: ServiceCall) -> None:
        coord = _resolve_coordinator(hass, call.data.get("entry_id"))
        if not coord:
            return
        coord.engine.clear_manual_override(str(call.data["room_id"]))
        await coord.async_evaluate_and_refresh()

    async def handle_evaluate_now(call: ServiceCall) -> None:
        coord = _resolve_coordinator(hass, call.data.get("entry_id"))
        if coord:
            await coord.async_evaluate_and_refresh()

    hass.services.async_register(
        DOMAIN,
        SERVICE_SET_ROOM_POWER,
        handle_set_room_power,
        schema=vol.Schema(
            {
                vol.Required("room_id"): cv.string,
                vol.Required("on"): cv.boolean,
                vol.Optional("entry_id"): cv.string,
            }
        ),
    )
    hass.services.async_register(
        DOMAIN,
        SERVICE_SET_ROOM_MODE,
        handle_set_room_mode,
        schema=vol.Schema(
            {
                vol.Required("room_id"): cv.string,
                vol.Required("preset_mode"): cv.string,
                vol.Optional("entry_id"): cv.string,
            }
        ),
    )
    hass.services.async_register(
        DOMAIN,
        SERVICE_SET_ALL_POWER,
        handle_set_all_power,
        schema=vol.Schema(
            {
                vol.Required("on"): cv.boolean,
                vol.Optional("entry_id"): cv.string,
            }
        ),
    )
    hass.services.async_register(
        DOMAIN,
        SERVICE_SET_AUTOMATION_CONFIG,
        handle_set_automation_config,
        schema=vol.Schema(
            {
                vol.Optional("enabled"): cv.boolean,
                vol.Optional("override_hold_minutes"): vol.Coerce(int),
                vol.Optional("entry_id"): cv.string,
            }
        ),
    )
    hass.services.async_register(
        DOMAIN,
        SERVICE_SET_ROOM_RULE,
        handle_set_room_rule,
        schema=vol.Schema(
            {
                vol.Required("room_id"): cv.string,
                vol.Optional("enabled"): cv.boolean,
                vol.Optional("pm25_on"): vol.Coerce(int),
                vol.Optional("pm25_off"): vol.Coerce(int),
                vol.Optional("hcho_on"): vol.Coerce(float),
                vol.Optional("hcho_off"): vol.Coerce(float),
                vol.Optional("on_delay_minutes"): vol.Coerce(int),
                vol.Optional("off_delay_minutes"): vol.Coerce(int),
                vol.Optional("clean_action"): cv.string,
                vol.Optional("slots"): list,
                vol.Optional("entry_id"): cv.string,
            }
        ),
    )
    hass.services.async_register(
        DOMAIN,
        SERVICE_CLEAR_ROOM_OVERRIDE,
        handle_clear_room_override,
        schema=vol.Schema(
            {
                vol.Required("room_id"): cv.string,
                vol.Optional("entry_id"): cv.string,
            }
        ),
    )
    hass.services.async_register(
        DOMAIN,
        SERVICE_EVALUATE_NOW,
        handle_evaluate_now,
        schema=vol.Schema({vol.Optional("entry_id"): cv.string}),
    )


async def async_setup(hass: HomeAssistant, _config: dict[str, Any]) -> bool:
    await _async_register_frontend(hass)
    return True


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    await _async_register_frontend(hass)
    coordinator = IAirCoordinator(hass, entry)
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
    entries: dict[str, IAirCoordinator] = hass.data.get(DOMAIN, {}).get("entries", {})
    coordinator = entries.pop(entry.entry_id, None)
    if coordinator is not None:
        coordinator.async_stop()
    return unload_ok
