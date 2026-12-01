"""Config flow for iHome (auto-discovers room illumination lights, excludes indicator LEDs)."""

from __future__ import annotations

from typing import Any

import voluptuous as vol

from homeassistant import config_entries
from homeassistant.core import callback
from homeassistant.data_entry_flow import FlowResult
from homeassistant.helpers import config_validation as cv

from .const import CONF_LIGHTS, CONF_TITLE, DEFAULT_TITLE, DOMAIN
from .parser import discover_room_lights


class IHomeConfigFlow(config_entries.ConfigFlow, domain=DOMAIN):
    """Single-step UI config flow for iHome."""

    VERSION = 1

    async def async_step_user(self, user_input: dict[str, Any] | None = None) -> FlowResult:
        discovered = discover_room_lights(self.hass)
        choices = {item["entity_id"]: f"{item['area']} · {item['name']}" for item in discovered}

        if user_input is not None:
            selected_ids = list(user_input.get("selected_lights") or [])
            selected = [d for d in discovered if d["entity_id"] in selected_ids]
            title = str(user_input.get(CONF_TITLE) or DEFAULT_TITLE).strip() or DEFAULT_TITLE
            return self.async_create_entry(
                title=title,
                data={CONF_TITLE: title, CONF_LIGHTS: selected},
            )

        schema = vol.Schema(
            {
                vol.Required(CONF_TITLE, default=DEFAULT_TITLE): str,
                vol.Optional("selected_lights", default=list(choices.keys())): cv.multi_select(
                    choices
                ),
            }
        )
        return self.async_show_form(step_id="user", data_schema=schema)

    @staticmethod
    @callback
    def async_get_options_flow(config_entry: config_entries.ConfigEntry) -> IHomeOptionsFlow:
        return IHomeOptionsFlow(config_entry)


class IHomeOptionsFlow(config_entries.OptionsFlow):
    def __init__(self, config_entry: config_entries.ConfigEntry) -> None:
        self._entry = config_entry

    async def async_step_init(self, user_input: dict[str, Any] | None = None) -> FlowResult:
        merged = {**self._entry.data, **self._entry.options}
        discovered = discover_room_lights(self.hass)
        choices = {item["entity_id"]: f"{item['area']} · {item['name']}" for item in discovered}
        existing_ids = [l["entity_id"] for l in merged.get(CONF_LIGHTS, []) if l["entity_id"] in choices]

        if user_input is not None:
            selected_ids = list(user_input.get("selected_lights") or [])
            selected = [d for d in discovered if d["entity_id"] in selected_ids]
            title = str(user_input.get(CONF_TITLE) or DEFAULT_TITLE).strip() or DEFAULT_TITLE
            return self.async_create_entry(title="", data={CONF_TITLE: title, CONF_LIGHTS: selected})

        schema = vol.Schema(
            {
                vol.Required(CONF_TITLE, default=merged.get(CONF_TITLE, DEFAULT_TITLE)): str,
                vol.Optional("selected_lights", default=existing_ids or list(choices.keys())): vol.All(
                    list, [vol.In(choices)]
                ),
            }
        )
        return self.async_show_form(step_id="init", data_schema=schema)
