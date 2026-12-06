"""Config flow and options flow for iTherm Floor Heating."""

from __future__ import annotations

from typing import Any

import voluptuous as vol

from homeassistant import config_entries
from homeassistant.const import CONF_NAME
from homeassistant.core import HomeAssistant, callback
from homeassistant.data_entry_flow import FlowResult
from homeassistant.helpers import (
    area_registry as ar,
    device_registry as dr,
    entity_registry as er,
    selector,
)

from .const import (
    CONF_ENTITIES,
    CONF_EXTERNAL_SENSORS,
    CONF_HEATING_TOLERANCE,
    CONF_ROOM_NAMES,
    DEFAULT_HEATING_TOLERANCE,
    DEFAULT_NAME,
    DOMAIN,
)
from .parser import (
    clean_room_name,
    is_floor_heating_candidate,
    is_xiaomi_miot_entity,
)


def discover_floor_heating_entities(hass: HomeAssistant) -> list[str]:
    """Auto-discover climate entities that are likely xiaomi_miot floor heating thermostats."""
    entity_reg = er.async_get(hass)
    miot_floor_heating: list[str] = []
    other_floor_heating: list[str] = []
    miot_all_climate: list[str] = []

    for state_obj in hass.states.async_all("climate"):
        entity_id = state_obj.entity_id
        ent_entry = entity_reg.async_get(entity_id)
        platform = ent_entry.platform if ent_entry else None
        attrs = state_obj.attributes
        friendly_name = attrs.get("friendly_name")

        is_miot = is_xiaomi_miot_entity(platform, attrs)
        is_floor = is_floor_heating_candidate(
            entity_id=entity_id,
            friendly_name=friendly_name,
            attributes=attrs,
            platform=platform,
        )

        if is_miot and is_floor:
            miot_floor_heating.append(entity_id)
        elif is_floor:
            other_floor_heating.append(entity_id)
        elif is_miot:
            miot_all_climate.append(entity_id)

    if miot_floor_heating:
        return sorted(miot_floor_heating)
    if miot_all_climate:
        return sorted(miot_all_climate)
    return sorted(other_floor_heating)


def suggest_room_names(
    hass: HomeAssistant,
    entity_ids: list[str],
    existing_names: dict[str, str] | None = None,
) -> dict[str, str]:
    """Build suggested room display names for each selected climate entity."""
    entity_reg = er.async_get(hass)
    device_reg = dr.async_get(hass)
    area_reg = ar.async_get(hass)
    existing = existing_names or {}

    suggestions: dict[str, str] = {}
    for entity_id in entity_ids:
        if entity_id in existing and existing[entity_id].strip():
            suggestions[entity_id] = existing[entity_id].strip()
            continue

        state_obj = hass.states.get(entity_id)
        friendly_name = state_obj.attributes.get("friendly_name") if state_obj else None

        area_name: str | None = None
        ent_entry = entity_reg.async_get(entity_id)
        if ent_entry:
            area_id = ent_entry.area_id
            if not area_id and ent_entry.device_id:
                device = device_reg.async_get(ent_entry.device_id)
                if device:
                    area_id = device.area_id
            if area_id:
                area = area_reg.async_get_area(area_id)
                if area:
                    area_name = area.name

        suggestions[entity_id] = clean_room_name(
            friendly_name=friendly_name,
            entity_id=entity_id,
            area_name=area_name,
        )

    return suggestions


def _build_main_schema(
    *,
    default_name: str,
    default_entities: list[str],
    default_tolerance: float,
    include_name: bool = True,
) -> vol.Schema:
    fields: dict[Any, Any] = {}
    if include_name:
        fields[vol.Required(CONF_NAME, default=default_name)] = selector.TextSelector()

    fields[vol.Required(CONF_ENTITIES, default=default_entities)] = (
        selector.EntitySelector(
            selector.EntitySelectorConfig(domain="climate", multiple=True)
        )
    )
    fields[vol.Optional(CONF_HEATING_TOLERANCE, default=default_tolerance)] = (
        selector.NumberSelector(
            selector.NumberSelectorConfig(
                min=0.0,
                max=3.0,
                step=0.1,
                unit_of_measurement="°C",
                mode=selector.NumberSelectorMode.BOX,
            )
        )
    )
    return vol.Schema(fields)


def _build_room_names_schema(
    entity_ids: list[str],
    suggestions: dict[str, str],
) -> vol.Schema:
    return vol.Schema(
        {
            vol.Optional(
                entity_id,
                default=suggestions.get(entity_id, entity_id),
            ): selector.TextSelector()
            for entity_id in entity_ids
        }
    )


def _build_external_sensor_field_map(
    entity_ids: list[str],
    room_names: dict[str, str],
) -> dict[str, str]:
    """Build unique human-readable form field labels mapping label -> climate_entity_id."""
    counts: dict[str, int] = {}
    base_names: dict[str, str] = {}
    for entity_id in entity_ids:
        name = (room_names.get(entity_id) or "").strip() or entity_id
        base_names[entity_id] = name
        counts[name] = counts.get(name, 0) + 1

    field_map: dict[str, str] = {}
    for entity_id in entity_ids:
        name = base_names[entity_id]
        label = f"{name} ({entity_id})" if counts[name] > 1 else name
        field_map[label] = entity_id
    return field_map


def _build_external_sensors_schema(
    entity_ids: list[str],
    existing_sensors: dict[str, str] | None = None,
    field_map: dict[str, str] | None = None,
) -> vol.Schema:
    existing = existing_sensors or {}
    mapping = field_map or {eid: eid for eid in entity_ids}
    fields: dict[Any, Any] = {}
    for field_label, entity_id in mapping.items():
        bound = existing.get(entity_id)
        if bound:
            key = vol.Optional(field_label, description={"suggested_value": bound})
        else:
            key = vol.Optional(field_label)
        fields[key] = selector.EntitySelector(
            selector.EntitySelectorConfig(
                domain="sensor",
                device_class="temperature",
            )
        )
    return vol.Schema(fields)


def _clean_external_sensors_input(
    entity_ids: list[str],
    user_input: dict[str, Any],
    field_map: dict[str, str] | None = None,
) -> dict[str, str]:
    cleaned: dict[str, str] = {}
    mapping = field_map or {eid: eid for eid in entity_ids}
    valid_eids = set(entity_ids)
    for field_label, entity_id in mapping.items():
        if entity_id not in valid_eids:
            continue
        raw = user_input.get(field_label)
        if raw is None and field_label != entity_id:
            raw = user_input.get(entity_id)
        if isinstance(raw, str) and raw.strip().startswith("sensor."):
            cleaned[entity_id] = raw.strip()
    return cleaned


class IThermConfigFlow(config_entries.ConfigFlow, domain=DOMAIN):
    """Handle a config flow for iTherm Floor Heating."""

    VERSION = 1

    def __init__(self) -> None:
        self._draft_name: str = DEFAULT_NAME
        self._draft_entities: list[str] = []
        self._draft_tolerance: float = DEFAULT_HEATING_TOLERANCE
        self._draft_room_names: dict[str, str] = {}
        self._ext_field_map: dict[str, str] = {}

    async def async_step_user(
        self, user_input: dict[str, Any] | None = None
    ) -> FlowResult:
        """Step 1: Select floor heating climate entities and basic settings."""
        errors: dict[str, str] = {}

        if user_input is not None:
            entities = [
                e for e in user_input.get(CONF_ENTITIES, []) if isinstance(e, str)
            ]
            if not entities:
                errors[CONF_ENTITIES] = "no_entities"
            else:
                self._draft_name = (
                    user_input.get(CONF_NAME, DEFAULT_NAME).strip() or DEFAULT_NAME
                )
                self._draft_entities = entities
                self._draft_tolerance = float(
                    user_input.get(CONF_HEATING_TOLERANCE, DEFAULT_HEATING_TOLERANCE)
                )
                return await self.async_step_room_names()

        discovered = discover_floor_heating_entities(self.hass)
        schema = _build_main_schema(
            default_name=self._draft_name,
            default_entities=discovered,
            default_tolerance=self._draft_tolerance,
            include_name=True,
        )
        return self.async_show_form(
            step_id="user",
            data_schema=schema,
            errors=errors,
            description_placeholders={"discovered_count": str(len(discovered))},
        )

    async def async_step_room_names(
        self, user_input: dict[str, Any] | None = None
    ) -> FlowResult:
        """Step 2: Customize display room names for each selected thermostat."""
        if user_input is not None:
            self._draft_room_names = {
                entity_id: str(user_input.get(entity_id, "")).strip()
                for entity_id in self._draft_entities
                if str(user_input.get(entity_id, "")).strip()
            }
            return await self.async_step_external_sensors()

        suggestions = suggest_room_names(self.hass, self._draft_entities)
        schema = _build_room_names_schema(self._draft_entities, suggestions)
        return self.async_show_form(
            step_id="room_names",
            data_schema=schema,
        )

    async def async_step_external_sensors(
        self, user_input: dict[str, Any] | None = None
    ) -> FlowResult:
        """Step 3: Optionally bind external room temperature sensors for calibration."""
        resolved_names = suggest_room_names(
            self.hass, self._draft_entities, existing_names=self._draft_room_names
        )
        if not self._ext_field_map:
            self._ext_field_map = _build_external_sensor_field_map(
                self._draft_entities, resolved_names
            )

        if user_input is not None:
            external_sensors = _clean_external_sensors_input(
                self._draft_entities, user_input, field_map=self._ext_field_map
            )
            return self.async_create_entry(
                title=self._draft_name,
                data={
                    CONF_NAME: self._draft_name,
                    CONF_ENTITIES: self._draft_entities,
                    CONF_HEATING_TOLERANCE: self._draft_tolerance,
                    CONF_ROOM_NAMES: self._draft_room_names,
                    CONF_EXTERNAL_SENSORS: external_sensors,
                },
            )

        self._ext_field_map = _build_external_sensor_field_map(
            self._draft_entities, resolved_names
        )
        schema = _build_external_sensors_schema(
            self._draft_entities, field_map=self._ext_field_map
        )
        return self.async_show_form(
            step_id="external_sensors",
            data_schema=schema,
        )

    @staticmethod
    @callback
    def async_get_options_flow(
        config_entry: config_entries.ConfigEntry,
    ) -> IThermOptionsFlowHandler:
        """Get the options flow for this handler."""
        return IThermOptionsFlowHandler(config_entry)


class IThermOptionsFlowHandler(config_entries.OptionsFlow):
    """Handle iTherm options updates (entities, tolerance, room names, external sensors)."""

    def __init__(
        self, config_entry: config_entries.ConfigEntry | None = None
    ) -> None:
        self._entry = config_entry
        self._draft_entities: list[str] = []
        self._draft_tolerance: float = DEFAULT_HEATING_TOLERANCE
        self._draft_room_names: dict[str, str] = {}
        self._ext_field_map: dict[str, str] = {}

    @property
    def _current_entry(self) -> config_entries.ConfigEntry:
        return self._entry if self._entry is not None else self.config_entry

    async def async_step_init(
        self, user_input: dict[str, Any] | None = None
    ) -> FlowResult:
        """Step 1 of options: update tracked entities and heating tolerance."""
        errors: dict[str, str] = {}
        entry = self._current_entry

        current_entities = list(
            entry.options.get(CONF_ENTITIES, entry.data.get(CONF_ENTITIES, []))
        )
        current_tolerance = float(
            entry.options.get(
                CONF_HEATING_TOLERANCE,
                entry.data.get(CONF_HEATING_TOLERANCE, DEFAULT_HEATING_TOLERANCE),
            )
        )

        if user_input is not None:
            entities = [
                e for e in user_input.get(CONF_ENTITIES, []) if isinstance(e, str)
            ]
            if not entities:
                errors[CONF_ENTITIES] = "no_entities"
            else:
                self._draft_entities = entities
                self._draft_tolerance = float(
                    user_input.get(CONF_HEATING_TOLERANCE, DEFAULT_HEATING_TOLERANCE)
                )
                return await self.async_step_room_names()

        schema = _build_main_schema(
            default_name=entry.title,
            default_entities=current_entities,
            default_tolerance=current_tolerance,
            include_name=False,
        )
        return self.async_show_form(
            step_id="init",
            data_schema=schema,
            errors=errors,
        )

    async def async_step_room_names(
        self, user_input: dict[str, Any] | None = None
    ) -> FlowResult:
        """Step 2 of options: update custom room names."""
        entry = self._current_entry
        existing_names = dict(
            entry.options.get(CONF_ROOM_NAMES, entry.data.get(CONF_ROOM_NAMES, {}))
        )

        if user_input is not None:
            self._draft_room_names = {
                entity_id: str(user_input.get(entity_id, "")).strip()
                for entity_id in self._draft_entities
                if str(user_input.get(entity_id, "")).strip()
            }
            return await self.async_step_external_sensors()

        suggestions = suggest_room_names(
            self.hass, self._draft_entities, existing_names=existing_names
        )
        schema = _build_room_names_schema(self._draft_entities, suggestions)
        return self.async_show_form(
            step_id="room_names",
            data_schema=schema,
        )

    async def async_step_external_sensors(
        self, user_input: dict[str, Any] | None = None
    ) -> FlowResult:
        """Step 3 of options: bind or clear per-room external temperature sensors."""
        entry = self._current_entry
        existing_sensors = dict(
            entry.options.get(
                CONF_EXTERNAL_SENSORS, entry.data.get(CONF_EXTERNAL_SENSORS, {})
            )
            or {}
        )
        resolved_names = suggest_room_names(
            self.hass, self._draft_entities, existing_names=self._draft_room_names
        )
        if not self._ext_field_map:
            self._ext_field_map = _build_external_sensor_field_map(
                self._draft_entities, resolved_names
            )

        if user_input is not None:
            external_sensors = _clean_external_sensors_input(
                self._draft_entities, user_input, field_map=self._ext_field_map
            )
            return self.async_create_entry(
                title="",
                data={
                    CONF_ENTITIES: self._draft_entities,
                    CONF_HEATING_TOLERANCE: self._draft_tolerance,
                    CONF_ROOM_NAMES: self._draft_room_names,
                    CONF_EXTERNAL_SENSORS: external_sensors,
                },
            )

        self._ext_field_map = _build_external_sensor_field_map(
            self._draft_entities, resolved_names
        )
        schema = _build_external_sensors_schema(
            self._draft_entities,
            existing_sensors=existing_sensors,
            field_map=self._ext_field_map,
        )
        return self.async_show_form(
            step_id="external_sensors",
            data_schema=schema,
        )
