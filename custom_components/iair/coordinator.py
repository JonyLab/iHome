"""DataUpdateCoordinator for iAir with real-time state subscriptions and automation."""

from __future__ import annotations

from datetime import datetime, timedelta
import logging
from typing import Any

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import Event, HomeAssistant, callback
from homeassistant.helpers.event import async_track_state_change_event
from homeassistant.helpers.update_coordinator import DataUpdateCoordinator

from .const import CONF_POLL_INTERVAL, CONF_ROOMS, CONF_TITLE, DEFAULT_POLL_INTERVAL, DEFAULT_TITLE, DOMAIN
from .engine import IAirAutomationEngine, async_apply_purifier_control
from .parser import (
    aggregate_air_rooms,
    build_room_snapshot,
    collect_watched_entity_ids,
    filter_valid_rooms,
)

_LOGGER = logging.getLogger(__name__)


class IAirCoordinator(DataUpdateCoordinator[dict[str, Any]]):
    """Coordinate real-time air quality snapshots and smart purifier automation."""

    def __init__(self, hass: HomeAssistant, entry: ConfigEntry) -> None:
        self.entry = entry
        merged = {**entry.data, **entry.options}
        self.title: str = merged.get(CONF_TITLE, DEFAULT_TITLE)
        raw_rooms = list(merged.get(CONF_ROOMS, []))
        self.rooms_cfg: list[dict[str, Any]] = filter_valid_rooms(hass, raw_rooms)
        if len(self.rooms_cfg) != len(raw_rooms):
            _LOGGER.info(
                "iAir filtered %d self-referential room(s) from configuration",
                len(raw_rooms) - len(self.rooms_cfg),
            )
        poll_interval = int(merged.get(CONF_POLL_INTERVAL, DEFAULT_POLL_INTERVAL))

        super().__init__(
            hass,
            _LOGGER,
            name=f"{DOMAIN}_{entry.entry_id}",
            update_interval=timedelta(seconds=max(10, poll_interval)),
        )

        self.engine = IAirAutomationEngine(
            hass,
            entry.entry_id,
            self.rooms_cfg,
            on_update=self.async_evaluate_and_refresh,
        )
        self._unsub_state_listener: Any = None

    async def async_start(self) -> None:
        """Load persisted rules, subscribe to entity state changes, and run initial refresh."""
        await self.engine.async_start()
        watched = collect_watched_entity_ids(self.rooms_cfg)
        if watched:
            self._unsub_state_listener = async_track_state_change_event(
                self.hass,
                watched,
                self._handle_watched_state_change,
            )
        await self.async_config_entry_first_refresh()

    def async_stop(self) -> None:
        """Unsubscribe all listeners."""
        self.engine.async_stop()
        if self._unsub_state_listener is not None:
            self._unsub_state_listener()
            self._unsub_state_listener = None

    @callback
    def _handle_watched_state_change(self, _event: Event) -> None:
        """Immediately refresh snapshot and evaluate hysteresis timers on sensor/purifier changes."""
        self.hass.async_create_task(self.async_evaluate_and_refresh())

    def _build_data(self, now: datetime | None = None) -> dict[str, Any]:
        snapshots = [build_room_snapshot(self.hass, cfg) for cfg in self.rooms_cfg]
        summary = aggregate_air_rooms(snapshots)
        automation = self.engine.build_status_payload(snapshots, now=now)
        # Attach per-room automation status directly onto each room dict for crisp UI rendering
        room_statuses = automation.get("room_statuses", {})
        for room in summary["rooms"]:
            room["automation"] = room_statuses.get(room["room_id"])
        summary["entry_id"] = self.entry.entry_id
        summary["title"] = self.title
        summary["automation"] = automation
        return summary

    async def _async_update_data(self) -> dict[str, Any]:
        return self._build_data()

    async def async_evaluate_and_refresh(self, now: datetime | None = None) -> None:
        """Evaluate rules against live room snapshots and push refreshed coordinator data."""
        snapshots = [build_room_snapshot(self.hass, cfg) for cfg in self.rooms_cfg]
        try:
            await self.engine.async_evaluate_rooms(snapshots, now=now)
        except Exception as err:  # noqa: BLE001
            _LOGGER.warning("iAir automation evaluation failed: %s", err)
        self.async_set_updated_data(self._build_data(now=now))

    def _find_room(self, room_id: str) -> dict[str, Any] | None:
        rooms = (self.data or {}).get("rooms") or [
            build_room_snapshot(self.hass, cfg) for cfg in self.rooms_cfg
        ]
        for room in rooms:
            if room["room_id"] == room_id:
                return room
        return None

    async def async_set_room_power(self, room_id: str, turn_on: bool) -> None:
        room = self._find_room(room_id)
        if not room or not room.get("has_purifier"):
            return
        self.engine.mark_manual_action(room_id, is_on=turn_on)
        await async_apply_purifier_control(self.hass, room, turn_on=turn_on)
        self.async_set_updated_data(self._build_data())

    async def async_set_room_mode(self, room_id: str, preset_mode: str) -> None:
        room = self._find_room(room_id)
        if not room or not room.get("has_purifier"):
            return
        self.engine.mark_manual_action(room_id, is_on=True, preset_mode=preset_mode)
        await async_apply_purifier_control(
            self.hass, room, turn_on=True, preset_mode=preset_mode
        )
        self.async_set_updated_data(self._build_data())

    async def async_set_all_power(self, turn_on: bool) -> None:
        rooms = (self.data or {}).get("rooms") or []
        for room in rooms:
            if room.get("has_purifier") and room.get("available"):
                self.engine.mark_manual_action(room["room_id"], is_on=turn_on)
                await async_apply_purifier_control(self.hass, room, turn_on=turn_on)
        self.async_set_updated_data(self._build_data())
