"""Lights overview sensor for iHome."""

from __future__ import annotations

from typing import Any

from homeassistant.components.sensor import SensorEntity
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback
from homeassistant.helpers.update_coordinator import CoordinatorEntity

from . import IHomeCoordinator
from .const import DOMAIN


async def async_setup_entry(
    hass: HomeAssistant,
    entry: ConfigEntry,
    async_add_entities: AddEntitiesCallback,
) -> None:
    coord: IHomeCoordinator = hass.data[DOMAIN]["entries"][entry.entry_id]
    async_add_entities([IHomeLightsOverviewSensor(coord, entry)])


class IHomeLightsOverviewSensor(CoordinatorEntity[IHomeCoordinator], SensorEntity):
    """Aggregated room-grouped lighting sensor powering ihome-light-card & ihome-navbar."""

    _attr_has_entity_name = False
    _attr_icon = "mdi:lightbulb-group"

    def __init__(self, coordinator: IHomeCoordinator, entry: ConfigEntry) -> None:
        super().__init__(coordinator)
        self._attr_unique_id = f"{entry.entry_id}_lights_overview"
        self._attr_name = f"{coordinator.title}概览"
        self.entity_id = f"sensor.{DOMAIN}_lights_overview"

    @property
    def native_value(self) -> int:
        return int((self.coordinator.data or {}).get("on_lights") or 0)

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        return dict(self.coordinator.data or {})
