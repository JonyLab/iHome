"""Overview and air quality sensors for iAir."""

from __future__ import annotations

from typing import Any

from homeassistant.components.sensor import SensorDeviceClass, SensorEntity, SensorStateClass
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback
from homeassistant.helpers.update_coordinator import CoordinatorEntity

from .const import DOMAIN
from .coordinator import IAirCoordinator


async def async_setup_entry(
    hass: HomeAssistant,
    entry: ConfigEntry,
    async_add_entities: AddEntitiesCallback,
) -> None:
    coordinator: IAirCoordinator = hass.data[DOMAIN]["entries"][entry.entry_id]
    async_add_entities(
        [
            IAirOverviewSensor(coordinator, entry),
            IAirMaxPm25Sensor(coordinator, entry),
        ]
    )


class IAirOverviewSensor(CoordinatorEntity[IAirCoordinator], SensorEntity):
    """Aggregated overview sensor powering the iAir Lovelace card."""

    _attr_has_entity_name = False
    _attr_icon = "mdi:air-purifier"

    def __init__(self, coordinator: IAirCoordinator, entry: ConfigEntry) -> None:
        super().__init__(coordinator)
        self._attr_unique_id = f"{entry.entry_id}_overview"
        self._attr_name = f"{coordinator.title}概览"
        self.entity_id = f"sensor.{DOMAIN}_overview"

    @property
    def native_value(self) -> str:
        data = self.coordinator.data or {}
        return str(data.get("air_label") or "未知")

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        return {"iair_overview": True, **dict(self.coordinator.data or {})}


class IAirMaxPm25Sensor(CoordinatorEntity[IAirCoordinator], SensorEntity):
    """Whole-home highest indoor PM2.5 sensor."""

    _attr_has_entity_name = False
    _attr_device_class = SensorDeviceClass.PM25
    _attr_state_class = SensorStateClass.MEASUREMENT
    _attr_native_unit_of_measurement = "µg/m³"
    _attr_icon = "mdi:blur"

    def __init__(self, coordinator: IAirCoordinator, entry: ConfigEntry) -> None:
        super().__init__(coordinator)
        self._attr_unique_id = f"{entry.entry_id}_max_pm25"
        self._attr_name = f"{coordinator.title}最高 PM2.5"

    @property
    def native_value(self) -> int | None:
        data = self.coordinator.data or {}
        return data.get("max_pm25")

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        return {"iair_max_pm25": True}
