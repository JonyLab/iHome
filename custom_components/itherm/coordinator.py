"""Coordinator for real-time floor heating state aggregation across rooms."""

from __future__ import annotations

from collections.abc import Callable
import logging
from typing import Any

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import CALLBACK_TYPE, Event, HomeAssistant, callback
from homeassistant.helpers import (
    area_registry as ar,
    device_registry as dr,
    entity_registry as er,
)
from homeassistant.helpers.event import async_track_state_change_event

from .const import (
    CONF_ENTITIES,
    CONF_HEATING_TOLERANCE,
    CONF_ROOM_NAMES,
    DEFAULT_HEATING_TOLERANCE,
    DOMAIN,
)
from .parser import RoomSnapshot, aggregate_rooms, parse_room_state

_LOGGER = logging.getLogger(__name__)


class IThermCoordinator:
    """Tracks configured climate entities in real time and aggregates room status."""

    def __init__(self, hass: HomeAssistant, entry: ConfigEntry) -> None:
        self.hass = hass
        self.entry = entry
        self._listeners: list[Callable[[], None]] = []
        self._unsub_state: CALLBACK_TYPE | None = None
        self.data: dict[str, Any] = aggregate_rooms([])
        self.room_snapshots: dict[str, RoomSnapshot] = {}

    @property
    def entity_ids(self) -> list[str]:
        """Return ordered list of tracked climate entity IDs."""
        entities = self.entry.options.get(
            CONF_ENTITIES, self.entry.data.get(CONF_ENTITIES, [])
        )
        return [str(e) for e in entities if isinstance(e, str) and e.startswith("climate.")]

    @property
    def room_names(self) -> dict[str, str]:
        """Return user-customized room names mapping."""
        mapping = self.entry.options.get(
            CONF_ROOM_NAMES, self.entry.data.get(CONF_ROOM_NAMES, {})
        )
        return dict(mapping) if isinstance(mapping, dict) else {}

    @property
    def heating_tolerance(self) -> float:
        """Return temperature delta threshold used when hvac_action is absent."""
        val = self.entry.options.get(
            CONF_HEATING_TOLERANCE,
            self.entry.data.get(CONF_HEATING_TOLERANCE, DEFAULT_HEATING_TOLERANCE),
        )
        try:
            return float(val)
        except (TypeError, ValueError):
            return DEFAULT_HEATING_TOLERANCE

    async def async_start(self) -> None:
        """Build initial snapshot and subscribe to state changes."""
        self.refresh()
        tracked = list(dict.fromkeys([*self.entity_ids, *self._sibling_sensor_ids()]))
        if tracked:
            self._unsub_state = async_track_state_change_event(
                self.hass,
                tracked,
                self._handle_state_change,
            )
            _LOGGER.debug(
                "%s (%s) tracking %d entities (including sibling sensors): %s",
                DOMAIN,
                self.entry.title,
                len(tracked),
                tracked,
            )

    @callback
    def async_stop(self) -> None:
        """Unsubscribe from Home Assistant state change events."""
        if self._unsub_state is not None:
            self._unsub_state()
            self._unsub_state = None
        self._listeners.clear()

    @callback
    def async_add_listener(self, update_callback: Callable[[], None]) -> CALLBACK_TYPE:
        """Register an entity listener notified whenever aggregated data updates."""
        self._listeners.append(update_callback)

        @callback
        def _remove() -> None:
            if update_callback in self._listeners:
                self._listeners.remove(update_callback)

        return _remove

    @callback
    def _handle_state_change(self, event: Event) -> None:
        """Handle real-time updates from any tracked climate entity."""
        self.refresh()
        self._notify_listeners()

    @callback
    def _notify_listeners(self) -> None:
        for listener in list(self._listeners):
            try:
                listener()
            except Exception:  # pragma: no cover - defensive logging
                _LOGGER.exception("Error notifying iTherm listener")

    @callback
    def notify_update(self) -> None:
        """Public trigger for sibling components (e.g. scheduler) to push state updates."""
        self._notify_listeners()

    @callback
    def refresh(self) -> dict[str, Any]:
        """Re-read all tracked entities and recompute whole-home summary."""
        entity_reg = er.async_get(self.hass)
        device_reg = dr.async_get(self.hass)
        area_reg = ar.async_get(self.hass)

        custom_names = self.room_names
        tolerance = self.heating_tolerance

        snapshots: list[RoomSnapshot] = []
        snapshot_map: dict[str, RoomSnapshot] = {}

        for entity_id in self.entity_ids:
            state_obj = self.hass.states.get(entity_id)
            ent_entry = entity_reg.async_get(entity_id)

            area_name = _resolve_area_name(ent_entry, device_reg, area_reg)
            platform = ent_entry.platform if ent_entry else None

            if state_obj is None:
                snapshot = parse_room_state(
                    entity_id=entity_id,
                    state="unavailable",
                    attributes={},
                    area_name=area_name,
                    custom_name=custom_names.get(entity_id),
                    platform=platform,
                    last_updated=None,
                    heating_tolerance=tolerance,
                )
            else:
                last_updated = (
                    state_obj.last_updated.isoformat()
                    if getattr(state_obj, "last_updated", None) is not None
                    else None
                )
                merged_attrs = _enrich_with_sibling_sensors(
                    self.hass,
                    ent_entry,
                    entity_reg,
                    state_obj.attributes,
                )
                snapshot = parse_room_state(
                    entity_id=entity_id,
                    state=state_obj.state,
                    attributes=merged_attrs,
                    area_name=area_name,
                    custom_name=custom_names.get(entity_id),
                    platform=platform,
                    last_updated=last_updated,
                    heating_tolerance=tolerance,
                )

            snapshots.append(snapshot)
            snapshot_map[entity_id] = snapshot

        self.room_snapshots = snapshot_map
        self.data = aggregate_rooms(snapshots)
        return self.data

    def _sibling_sensor_ids(self) -> list[str]:
        """Find sibling temperature/humidity sensors sharing a device with tracked climates."""
        entity_reg = er.async_get(self.hass)
        if not hasattr(er, "async_entries_for_device"):
            return []
        found: list[str] = []
        for entity_id in self.entity_ids:
            ent_entry = entity_reg.async_get(entity_id)
            if not ent_entry or not getattr(ent_entry, "device_id", None):
                continue
            for sibling in er.async_entries_for_device(entity_reg, ent_entry.device_id):
                if not sibling.entity_id.startswith("sensor."):
                    continue
                st = self.hass.states.get(sibling.entity_id)
                if not st:
                    continue
                dc = st.attributes.get("device_class")
                if dc in ("temperature", "humidity"):
                    found.append(sibling.entity_id)
        return found


def _enrich_with_sibling_sensors(
    hass: HomeAssistant,
    ent_entry: er.RegistryEntry | None,
    entity_reg: er.EntityRegistry,
    attributes: dict[str, Any] | Any,
) -> dict[str, Any]:
    """Fill missing current_temperature/current_humidity from same-device sensors (e.g. xiaomi_home)."""
    merged = dict(attributes)
    if ent_entry is None or not getattr(ent_entry, "device_id", None):
        return merged
    if not hasattr(er, "async_entries_for_device"):
        return merged

    need_temp = merged.get("current_temperature") is None and merged.get(
        "thermostat.temperature"
    ) is None
    need_hum = merged.get("current_humidity") is None and merged.get(
        "environment.relative_humidity"
    ) is None
    if not need_temp and not need_hum:
        return merged

    for sibling in er.async_entries_for_device(entity_reg, ent_entry.device_id):
        if not sibling.entity_id.startswith("sensor."):
            continue
        st = hass.states.get(sibling.entity_id)
        if st is None or st.state in ("unavailable", "unknown", ""):
            continue
        dc = st.attributes.get("device_class")
        if need_temp and dc == "temperature":
            merged["current_temperature"] = st.state
            need_temp = False
        elif need_hum and dc == "humidity":
            merged["current_humidity"] = st.state
            need_hum = False
        if not need_temp and not need_hum:
            break

    return merged


def _resolve_area_name(
    ent_entry: er.RegistryEntry | None,
    device_reg: dr.DeviceRegistry,
    area_reg: ar.AreaRegistry,
) -> str | None:
    """Resolve the Home Assistant area name from entity or parent device."""
    if ent_entry is None:
        return None

    area_id = ent_entry.area_id
    if not area_id and ent_entry.device_id:
        device = device_reg.async_get(ent_entry.device_id)
        if device:
            area_id = device.area_id

    if not area_id:
        return None

    area = area_reg.async_get_area(area_id)
    return area.name if area else None
