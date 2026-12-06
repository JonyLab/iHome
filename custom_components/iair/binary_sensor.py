"""Binary sensors for iAir (purifier running & air quality alert)."""

from __future__ import annotations

from homeassistant.components.binary_sensor import BinarySensorDeviceClass, BinarySensorEntity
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
            IAirAnyRunningBinarySensor(coordinator, entry),
            IAirAirAlertBinarySensor(coordinator, entry),
        ]
    )


class IAirAnyRunningBinarySensor(CoordinatorEntity[IAirCoordinator], BinarySensorEntity):
    """Indicates whether any purifier is currently running."""

    _attr_has_entity_name = False
    _attr_device_class = BinarySensorDeviceClass.RUNNING
    _attr_icon = "mdi:air-purifier"

    def __init__(self, coordinator: IAirCoordinator, entry: ConfigEntry) -> None:
        super().__init__(coordinator)
        self._attr_unique_id = f"{entry.entry_id}_any_running"
        self._attr_name = f"{coordinator.title}运行中"

    @property
    def is_on(self) -> bool:
        return bool((self.coordinator.data or {}).get("any_running"))


class IAirAirAlertBinarySensor(CoordinatorEntity[IAirCoordinator], BinarySensorEntity):
    """Indicates whether any room has elevated PM2.5, HCHO, or CO2."""

    _attr_has_entity_name = False
    _attr_device_class = BinarySensorDeviceClass.PROBLEM
    _attr_icon = "mdi:alert-circle-outline"

    def __init__(self, coordinator: IAirCoordinator, entry: ConfigEntry) -> None:
        super().__init__(coordinator)
        self._attr_unique_id = f"{entry.entry_id}_air_alert"
        self._attr_name = f"{coordinator.title}空气提醒"

    @property
    def is_on(self) -> bool:
        return bool((self.coordinator.data or {}).get("any_alert"))
