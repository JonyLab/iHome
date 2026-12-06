"""Config flow and options flow for iAir with automatic purifier & monitor discovery."""

from __future__ import annotations

from typing import Any

import voluptuous as vol

from homeassistant import config_entries
from homeassistant.core import callback
from homeassistant.data_entry_flow import FlowResult
from homeassistant.helpers import config_validation as cv

from .const import CONF_POLL_INTERVAL, CONF_ROOMS, CONF_TITLE, DEFAULT_POLL_INTERVAL, DEFAULT_TITLE, DOMAIN, ROOM_ID, ROOM_NAME
from .parser import discover_air_rooms, filter_valid_rooms


class IAirConfigFlow(config_entries.ConfigFlow, domain=DOMAIN):
    """Handle a 2-step UI config flow for iAir."""

    VERSION = 1

    def __init__(self) -> None:
        self._discovered_rooms: list[dict[str, Any]] = []
        self._selected_ids: list[str] = []
        self._title: str = DEFAULT_TITLE
        self._poll_interval: int = DEFAULT_POLL_INTERVAL

    async def async_step_user(
        self, user_input: dict[str, Any] | None = None
    ) -> FlowResult:
        errors: dict[str, str] = {}
        self._discovered_rooms = discover_air_rooms(self.hass)

        if not self._discovered_rooms:
            return self.async_abort(reason="no_devices_found")

        room_choices = {
            r[ROOM_ID]: f"{r[ROOM_NAME]}（{'可控制净化器' if r.get('control_type') != 'monitor_only' else '仅监测'}）"
            for r in self._discovered_rooms
        }

        if user_input is not None:
            selected = list(user_input.get("selected_rooms") or [])
            if not selected:
                errors["base"] = "no_rooms_selected"
            else:
                self._title = str(user_input.get(CONF_TITLE) or DEFAULT_TITLE).strip()
                self._poll_interval = int(user_input.get(CONF_POLL_INTERVAL, DEFAULT_POLL_INTERVAL))
                self._selected_ids = selected
                return await self.async_step_room_names()

        default_ids = list(room_choices.keys())
        schema = vol.Schema(
            {
                vol.Required(CONF_TITLE, default=DEFAULT_TITLE): str,
                vol.Required("selected_rooms", default=default_ids): cv.multi_select(
                    room_choices
                ),
                vol.Optional(CONF_POLL_INTERVAL, default=DEFAULT_POLL_INTERVAL): vol.All(
                    vol.Coerce(int), vol.Range(min=10, max=300)
                ),
            }
        )
        return self.async_show_form(step_id="user", data_schema=schema, errors=errors)

    async def async_step_room_names(
        self, user_input: dict[str, Any] | None = None
    ) -> FlowResult:
        selected_rooms = [
            dict(r) for r in self._discovered_rooms if r[ROOM_ID] in self._selected_ids
        ]

        if user_input is not None:
            final_rooms: list[dict[str, Any]] = []
            for room in selected_rooms:
                rid = room[ROOM_ID]
                custom_name = str(user_input.get(f"name_{rid}") or room[ROOM_NAME]).strip()
                room[ROOM_NAME] = custom_name or room[ROOM_NAME]
                final_rooms.append(room)

            return self.async_create_entry(
                title=self._title,
                data={
                    CONF_TITLE: self._title,
                    CONF_POLL_INTERVAL: self._poll_interval,
                    CONF_ROOMS: final_rooms,
                },
            )

        fields = {
            vol.Required(f"name_{r[ROOM_ID]}", default=r[ROOM_NAME]): str
            for r in selected_rooms
        }
        return self.async_show_form(step_id="room_names", data_schema=vol.Schema(fields))

    @staticmethod
    @callback
    def async_get_options_flow(
        config_entry: config_entries.ConfigEntry,
    ) -> IAirOptionsFlow:
        return IAirOptionsFlow(config_entry)


class IAirOptionsFlow(config_entries.OptionsFlow):
    """Allow re-scanning rooms or renaming rooms from HA UI."""

    def __init__(self, config_entry: config_entries.ConfigEntry) -> None:
        self._entry = config_entry

    async def async_step_init(
        self, user_input: dict[str, Any] | None = None
    ) -> FlowResult:
        merged = {**self._entry.data, **self._entry.options}
        discovered = discover_air_rooms(self.hass)
        existing_rooms: list[dict[str, Any]] = filter_valid_rooms(
            self.hass, list(merged.get(CONF_ROOMS, []))
        )
        by_id = {r[ROOM_ID]: r for r in discovered}
        for r in existing_rooms:
            by_id.setdefault(r[ROOM_ID], r)

        if user_input is not None:
            rescan = bool(user_input.get("rescan_devices", False))
            base_rooms = discovered if (rescan and discovered) else existing_rooms
            updated_rooms: list[dict[str, Any]] = []
            for room in base_rooms:
                item = dict(room)
                rid = item[ROOM_ID]
                if f"name_{rid}" in user_input:
                    item[ROOM_NAME] = str(user_input[f"name_{rid}"]).strip() or item[ROOM_NAME]
                updated_rooms.append(item)

            return self.async_create_entry(
                title="",
                data={
                    CONF_TITLE: str(user_input.get(CONF_TITLE) or DEFAULT_TITLE).strip(),
                    CONF_POLL_INTERVAL: int(user_input.get(CONF_POLL_INTERVAL, DEFAULT_POLL_INTERVAL)),
                    CONF_ROOMS: updated_rooms,
                },
            )

        fields: dict[Any, Any] = {
            vol.Required(CONF_TITLE, default=merged.get(CONF_TITLE, DEFAULT_TITLE)): str,
            vol.Optional(
                CONF_POLL_INTERVAL,
                default=merged.get(CONF_POLL_INTERVAL, DEFAULT_POLL_INTERVAL),
            ): vol.All(vol.Coerce(int), vol.Range(min=10, max=300)),
            vol.Optional("rescan_devices", default=False): bool,
        }
        for r in existing_rooms:
            fields[vol.Required(f"name_{r[ROOM_ID]}", default=r[ROOM_NAME])] = str

        return self.async_show_form(step_id="init", data_schema=vol.Schema(fields))
