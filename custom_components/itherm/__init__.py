"""The iTherm Floor Heating integration."""

from __future__ import annotations

import logging
from pathlib import Path
from typing import Any

import voluptuous as vol

from homeassistant.components.frontend import add_extra_js_url
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, ServiceCall
from homeassistant.helpers import config_validation as cv

from .const import (
    ATTR_ENTITY_ID,
    ATTR_ENTRY_ID,
    ATTR_HVAC_MODE,
    ATTR_ON,
    ATTR_ONLY_ACTIVE,
    ATTR_TEMPERATURE,
    ATTR_TURN_ON,
    DATA_COORDINATORS,
    DATA_FRONTEND_REGISTERED,
    DATA_SCHEDULERS,
    DATA_SERVICES_REGISTERED,
    DEFAULT_MAX_TEMP,
    DEFAULT_MIN_TEMP,
    DOMAIN,
    FRONTEND_RESOURCE_URL,
    FRONTEND_URL,
    PLATFORMS,
    SERVICE_APPLY_SCHEDULE_NOW,
    SERVICE_CLEAR_ROOM_OVERRIDE,
    SERVICE_SET_ALL_POWER,
    SERVICE_SET_ALL_TEMPERATURE,
    SERVICE_SET_ROOM_POWER,
    SERVICE_SET_ROOM_SCHEDULE,
    SERVICE_SET_ROOM_TEMPERATURE,
    SERVICE_SET_SCHEDULE_CONFIG,
)
from .coordinator import IThermCoordinator
from .parser import clamp_temperature, resolve_preferred_heat_mode
from .scheduler import IThermScheduler

_LOGGER = logging.getLogger(__name__)

SERVICE_SET_ROOM_TEMPERATURE_SCHEMA = vol.Schema(
    {
        vol.Required(ATTR_ENTITY_ID): cv.entity_id,
        vol.Required(ATTR_TEMPERATURE): vol.Coerce(float),
        vol.Optional(ATTR_TURN_ON, default=False): cv.boolean,
    }
)

SERVICE_SET_ROOM_POWER_SCHEMA = vol.Schema(
    {
        vol.Required(ATTR_ENTITY_ID): cv.entity_id,
        vol.Required(ATTR_ON): cv.boolean,
        vol.Optional(ATTR_HVAC_MODE): cv.string,
    }
)

SERVICE_SET_ALL_POWER_SCHEMA = vol.Schema(
    {
        vol.Required(ATTR_ON): cv.boolean,
        vol.Optional(ATTR_ENTRY_ID): cv.string,
        vol.Optional(ATTR_HVAC_MODE): cv.string,
    }
)

SERVICE_SET_ALL_TEMPERATURE_SCHEMA = vol.Schema(
    {
        vol.Required(ATTR_TEMPERATURE): vol.Coerce(float),
        vol.Optional(ATTR_ENTRY_ID): cv.string,
        vol.Optional(ATTR_ONLY_ACTIVE, default=True): cv.boolean,
    }
)

SERVICE_SET_SCHEDULE_CONFIG_SCHEMA = vol.Schema(
    {
        vol.Optional(ATTR_ENTRY_ID): cv.string,
        vol.Optional("enabled"): cv.boolean,
        vol.Optional("away_enabled"): cv.boolean,
        vol.Optional("away_mode"): cv.string,
        vol.Optional("away_temperature"): vol.Coerce(float),
        vol.Optional("away_delay_minutes"): vol.Coerce(int),
        vol.Optional("person_entities"): [cv.entity_id],
        vol.Optional("apply_now", default=True): cv.boolean,
    }
)

SERVICE_SET_ROOM_SCHEDULE_SCHEMA = vol.Schema(
    {
        vol.Required(ATTR_ENTITY_ID): cv.entity_id,
        vol.Optional(ATTR_ENTRY_ID): cv.string,
        vol.Optional("enabled"): cv.boolean,
        vol.Optional("split_weekend"): cv.boolean,
        vol.Optional("weekday"): list,
        vol.Optional("weekend"): list,
        vol.Optional("apply_now", default=True): cv.boolean,
    }
)

SERVICE_CLEAR_ROOM_OVERRIDE_SCHEMA = vol.Schema(
    {
        vol.Optional(ATTR_ENTITY_ID): cv.entity_id,
        vol.Optional(ATTR_ENTRY_ID): cv.string,
    }
)

SERVICE_APPLY_SCHEDULE_NOW_SCHEMA = vol.Schema(
    {
        vol.Optional(ATTR_ENTITY_ID): cv.entity_id,
        vol.Optional(ATTR_ENTRY_ID): cv.string,
    }
)


async def _async_register_lovelace_resource(hass: HomeAssistant) -> None:
    """Register or update the Lovelace storage resource for immediate card availability."""
    lovelace = hass.data.get("lovelace")
    if lovelace is None:
        return

    resources = getattr(lovelace, "resources", None)
    if resources is None and isinstance(lovelace, dict):
        resources = lovelace.get("resources")
    if resources is None:
        return

    try:
        if not getattr(resources, "loaded", True) and hasattr(resources, "async_load"):
            await resources.async_load()

        existing_items = (
            list(resources.async_items()) if hasattr(resources, "async_items") else []
        )
        for item in existing_items:
            url = str(item.get("url", ""))
            if url == FRONTEND_RESOURCE_URL:
                return
            if url.startswith(FRONTEND_URL):
                item_id = item.get("id")
                if item_id is not None and hasattr(resources, "async_update_item"):
                    await resources.async_update_item(
                        item_id,
                        {"res_type": "module", "url": FRONTEND_RESOURCE_URL},
                    )
                    _LOGGER.info(
                        "Updated iTherm Lovelace resource to %s", FRONTEND_RESOURCE_URL
                    )
                return

        if hasattr(resources, "async_create_item"):
            await resources.async_create_item(
                {"res_type": "module", "url": FRONTEND_RESOURCE_URL}
            )
            _LOGGER.info(
                "Created iTherm Lovelace storage resource at %s", FRONTEND_RESOURCE_URL
            )
    except Exception as err:  # pragma: no cover - YAML mode or older HA gracefully skips
        _LOGGER.debug("Skipping Lovelace storage resource registration: %s", err)


async def _async_register_frontend(hass: HomeAssistant) -> None:
    """Serve and register the bundled Lovelace custom card JS once."""
    domain_data = hass.data.setdefault(DOMAIN, {})
    card_path = Path(__file__).parent / "frontend" / "itherm-card.js"
    if not card_path.exists():
        _LOGGER.warning("iTherm frontend card not found at %s", card_path)
        return

    if not domain_data.get(DATA_FRONTEND_REGISTERED):
        if hasattr(hass.http, "async_register_static_paths"):
            from homeassistant.components.http import StaticPathConfig

            await hass.http.async_register_static_paths(
                [StaticPathConfig(FRONTEND_URL, str(card_path), cache_headers=False)]
            )
        else:  # Fallback for Home Assistant < 2024.7
            hass.http.register_static_path(
                FRONTEND_URL, str(card_path), cache_headers=False
            )

        add_extra_js_url(hass, FRONTEND_RESOURCE_URL)
        domain_data[DATA_FRONTEND_REGISTERED] = True
        _LOGGER.info("Registered iTherm Lovelace card at %s", FRONTEND_RESOURCE_URL)

    await _async_register_lovelace_resource(hass)


async def async_setup(hass: HomeAssistant, config: dict[str, Any]) -> bool:
    """Set up static frontend assets early when integration loads."""
    await _async_register_frontend(hass)
    return True


async def _async_set_climate_power(
    hass: HomeAssistant,
    entity_id: str,
    turn_on: bool,
    hvac_mode: str | None = None,
) -> None:
    """Turn a single climate entity on or off with xiaomi_miot compatibility."""
    state_obj = hass.states.get(entity_id)
    hvac_modes: list[str] = []
    if state_obj is not None:
        hvac_modes = [str(m).lower() for m in state_obj.attributes.get("hvac_modes", []) or []]

    if turn_on:
        target_mode = (hvac_mode or "").strip().lower() or resolve_preferred_heat_mode(hvac_modes)
        if not hvac_modes or target_mode in hvac_modes:
            await hass.services.async_call(
                "climate",
                "set_hvac_mode",
                {"entity_id": entity_id, "hvac_mode": target_mode},
                blocking=True,
            )
        else:
            await hass.services.async_call(
                "climate",
                "turn_on",
                {"entity_id": entity_id},
                blocking=True,
            )
    else:
        if not hvac_modes or "off" in hvac_modes:
            await hass.services.async_call(
                "climate",
                "set_hvac_mode",
                {"entity_id": entity_id, "hvac_mode": "off"},
                blocking=True,
            )
        else:
            await hass.services.async_call(
                "climate",
                "turn_off",
                {"entity_id": entity_id},
                blocking=True,
            )


async def _async_set_climate_temperature(
    hass: HomeAssistant,
    entity_id: str,
    temperature: float,
    turn_on: bool = False,
) -> None:
    """Set target temperature for a climate entity, clamping to its supported range."""
    state_obj = hass.states.get(entity_id)
    clamped = temperature

    if state_obj is not None:
        min_t = state_obj.attributes.get("min_temp")
        max_t = state_obj.attributes.get("max_temp")
        if min_t is not None and max_t is not None:
            try:
                clamped = clamp_temperature(temperature, float(min_t), float(max_t))
            except (TypeError, ValueError):
                clamped = temperature

        if turn_on and state_obj.state == "off":
            await _async_set_climate_power(hass, entity_id, turn_on=True)

    await hass.services.async_call(
        "climate",
        "set_temperature",
        {"entity_id": entity_id, "temperature": clamped},
        blocking=True,
    )


def _get_target_coordinators(
    hass: HomeAssistant,
    entry_id: str | None = None,
) -> list[IThermCoordinator]:
    coordinators: dict[str, IThermCoordinator] = hass.data.get(DOMAIN, {}).get(
        DATA_COORDINATORS, {}
    )
    if entry_id:
        coord = coordinators.get(entry_id)
        return [coord] if coord else []
    return list(coordinators.values())


def _get_target_schedulers(
    hass: HomeAssistant,
    entry_id: str | None = None,
    entity_id: str | None = None,
) -> list[IThermScheduler]:
    schedulers: dict[str, IThermScheduler] = hass.data.get(DOMAIN, {}).get(
        DATA_SCHEDULERS, {}
    )
    if entry_id:
        sched = schedulers.get(entry_id)
        return [sched] if sched else []
    if entity_id:
        coordinators: dict[str, IThermCoordinator] = hass.data.get(DOMAIN, {}).get(
            DATA_COORDINATORS, {}
        )
        matched = [
            schedulers[eid]
            for eid, coord in coordinators.items()
            if eid in schedulers and entity_id in coord.entity_ids
        ]
        if matched:
            return matched
    return list(schedulers.values())


def _register_services(hass: HomeAssistant) -> None:
    """Register iTherm control services once."""
    domain_data = hass.data.setdefault(DOMAIN, {})
    if domain_data.get(DATA_SERVICES_REGISTERED):
        return

    async def handle_set_room_temperature(call: ServiceCall) -> None:
        entity_id: str = call.data[ATTR_ENTITY_ID]
        temperature: float = call.data[ATTR_TEMPERATURE]
        turn_on: bool = call.data.get(ATTR_TURN_ON, False)
        await _async_set_climate_temperature(hass, entity_id, temperature, turn_on=turn_on)

    async def handle_set_room_power(call: ServiceCall) -> None:
        entity_id: str = call.data[ATTR_ENTITY_ID]
        turn_on: bool = call.data[ATTR_ON]
        hvac_mode: str | None = call.data.get(ATTR_HVAC_MODE)
        await _async_set_climate_power(hass, entity_id, turn_on=turn_on, hvac_mode=hvac_mode)

    async def handle_set_all_power(call: ServiceCall) -> None:
        turn_on: bool = call.data[ATTR_ON]
        entry_id: str | None = call.data.get(ATTR_ENTRY_ID)
        hvac_mode: str | None = call.data.get(ATTR_HVAC_MODE)
        seen: set[str] = set()
        for coordinator in _get_target_coordinators(hass, entry_id):
            for entity_id in coordinator.entity_ids:
                if entity_id in seen:
                    continue
                seen.add(entity_id)
                await _async_set_climate_power(
                    hass, entity_id, turn_on=turn_on, hvac_mode=hvac_mode
                )

    async def handle_set_all_temperature(call: ServiceCall) -> None:
        temperature: float = call.data[ATTR_TEMPERATURE]
        entry_id: str | None = call.data.get(ATTR_ENTRY_ID)
        only_active: bool = call.data.get(ATTR_ONLY_ACTIVE, True)
        seen: set[str] = set()
        for coordinator in _get_target_coordinators(hass, entry_id):
            for entity_id in coordinator.entity_ids:
                if entity_id in seen:
                    continue
                seen.add(entity_id)
                snapshot = coordinator.room_snapshots.get(entity_id)
                if only_active and snapshot and not snapshot.is_on:
                    continue
                await _async_set_climate_temperature(
                    hass, entity_id, temperature, turn_on=not only_active
                )

    async def handle_set_schedule_config(call: ServiceCall) -> None:
        entry_id: str | None = call.data.get(ATTR_ENTRY_ID)
        for scheduler in _get_target_schedulers(hass, entry_id=entry_id):
            await scheduler.async_update_global_config(
                enabled=call.data.get("enabled"),
                away_enabled=call.data.get("away_enabled"),
                away_mode=call.data.get("away_mode"),
                away_temperature=call.data.get("away_temperature"),
                away_delay_minutes=call.data.get("away_delay_minutes"),
                person_entities=call.data.get("person_entities"),
                apply_now=bool(call.data.get("apply_now", True)),
            )

    async def handle_set_room_schedule(call: ServiceCall) -> None:
        entity_id: str = call.data[ATTR_ENTITY_ID]
        entry_id: str | None = call.data.get(ATTR_ENTRY_ID)
        for scheduler in _get_target_schedulers(
            hass, entry_id=entry_id, entity_id=entity_id
        ):
            await scheduler.async_update_room_schedule(
                entity_id=entity_id,
                enabled=call.data.get("enabled"),
                split_weekend=call.data.get("split_weekend"),
                weekday=call.data.get("weekday"),
                weekend=call.data.get("weekend"),
                apply_now=bool(call.data.get("apply_now", True)),
            )

    async def handle_clear_room_override(call: ServiceCall) -> None:
        entity_id: str | None = call.data.get(ATTR_ENTITY_ID)
        entry_id: str | None = call.data.get(ATTR_ENTRY_ID)
        for scheduler in _get_target_schedulers(
            hass, entry_id=entry_id, entity_id=entity_id
        ):
            await scheduler.async_clear_override(entity_id=entity_id)

    async def handle_apply_schedule_now(call: ServiceCall) -> None:
        entity_id: str | None = call.data.get(ATTR_ENTITY_ID)
        entry_id: str | None = call.data.get(ATTR_ENTRY_ID)
        for scheduler in _get_target_schedulers(
            hass, entry_id=entry_id, entity_id=entity_id
        ):
            await scheduler.async_evaluate_and_apply(
                force=True, only_entity_id=entity_id
            )

    hass.services.async_register(
        DOMAIN,
        SERVICE_SET_ROOM_TEMPERATURE,
        handle_set_room_temperature,
        schema=SERVICE_SET_ROOM_TEMPERATURE_SCHEMA,
    )
    hass.services.async_register(
        DOMAIN,
        SERVICE_SET_ROOM_POWER,
        handle_set_room_power,
        schema=SERVICE_SET_ROOM_POWER_SCHEMA,
    )
    hass.services.async_register(
        DOMAIN,
        SERVICE_SET_ALL_POWER,
        handle_set_all_power,
        schema=SERVICE_SET_ALL_POWER_SCHEMA,
    )
    hass.services.async_register(
        DOMAIN,
        SERVICE_SET_ALL_TEMPERATURE,
        handle_set_all_temperature,
        schema=SERVICE_SET_ALL_TEMPERATURE_SCHEMA,
    )
    hass.services.async_register(
        DOMAIN,
        SERVICE_SET_SCHEDULE_CONFIG,
        handle_set_schedule_config,
        schema=SERVICE_SET_SCHEDULE_CONFIG_SCHEMA,
    )
    hass.services.async_register(
        DOMAIN,
        SERVICE_SET_ROOM_SCHEDULE,
        handle_set_room_schedule,
        schema=SERVICE_SET_ROOM_SCHEDULE_SCHEMA,
    )
    hass.services.async_register(
        DOMAIN,
        SERVICE_CLEAR_ROOM_OVERRIDE,
        handle_clear_room_override,
        schema=SERVICE_CLEAR_ROOM_OVERRIDE_SCHEMA,
    )
    hass.services.async_register(
        DOMAIN,
        SERVICE_APPLY_SCHEDULE_NOW,
        handle_apply_schedule_now,
        schema=SERVICE_APPLY_SCHEDULE_NOW_SCHEMA,
    )
    domain_data[DATA_SERVICES_REGISTERED] = True


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Set up iTherm Floor Heating from a config entry."""
    domain_data: dict[str, Any] = hass.data.setdefault(DOMAIN, {})
    coordinators: dict[str, IThermCoordinator] = domain_data.setdefault(
        DATA_COORDINATORS, {}
    )
    schedulers: dict[str, IThermScheduler] = domain_data.setdefault(
        DATA_SCHEDULERS, {}
    )

    await _async_register_frontend(hass)
    _register_services(hass)

    coordinator = IThermCoordinator(hass, entry)
    await coordinator.async_start()
    coordinators[entry.entry_id] = coordinator

    def _room_name(eid: str) -> str:
        snap = coordinator.room_snapshots.get(eid)
        return snap.room_name if snap else eid

    def _room_limits(eid: str) -> tuple[float, float]:
        snap = coordinator.room_snapshots.get(eid)
        if snap:
            return snap.min_temp, snap.max_temp
        return DEFAULT_MIN_TEMP, DEFAULT_MAX_TEMP

    scheduler = IThermScheduler(
        hass,
        entry,
        get_entity_ids=lambda: coordinator.entity_ids,
        get_room_name=_room_name,
        get_room_limits=_room_limits,
        apply_power=lambda eid, on: _async_set_climate_power(hass, eid, turn_on=on),
        apply_temperature=lambda eid, temp, turn_on: _async_set_climate_temperature(
            hass, eid, temp, turn_on=turn_on
        ),
        on_update=coordinator.notify_update,
    )
    await scheduler.async_start()
    schedulers[entry.entry_id] = scheduler

    entry.async_on_unload(entry.add_update_listener(_async_update_listener))

    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    return True


async def _async_update_listener(hass: HomeAssistant, entry: ConfigEntry) -> None:
    """Reload config entry when options are updated."""
    await hass.config_entries.async_reload(entry.entry_id)


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Unload an iTherm config entry."""
    unload_ok = await hass.config_entries.async_unload_platforms(entry, PLATFORMS)
    if unload_ok:
        domain_data = hass.data.get(DOMAIN, {})
        scheduler = domain_data.get(DATA_SCHEDULERS, {}).pop(entry.entry_id, None)
        if scheduler is not None:
            scheduler.async_stop()
        coordinator = domain_data.get(DATA_COORDINATORS, {}).pop(entry.entry_id, None)
        if coordinator is not None:
            coordinator.async_stop()
    return unload_ok
