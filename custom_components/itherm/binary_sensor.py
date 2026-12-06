"""Binary sensor entity for iTherm Floor Heating."""

from __future__ import annotations

from homeassistant.components.binary_sensor import (
    BinarySensorDeviceClass,
    BinarySensorEntity,
)
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.device_registry import DeviceInfo
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from .const import DATA_COORDINATORS, DOMAIN, VERSION
from .coordinator import IThermCoordinator


async def async_setup_entry(
    hass: HomeAssistant,
    entry: ConfigEntry,
    async_add_entities: AddEntitiesCallback,
) -> None:
    """Set up iTherm binary sensor entities from a config entry."""
    coordinator: IThermCoordinator = hass.data[DOMAIN][DATA_COORDINATORS][
        entry.entry_id
    ]
    async_add_entities([IThermAnyHeatingBinarySensor(coordinator, entry)])


class IThermAnyHeatingBinarySensor(BinarySensorEntity):
    """Indicates whether any room's floor heating is actively heating."""

    _attr_has_entity_name = True
    _attr_should_poll = False
    _attr_translation_key = "any_heating"
    _attr_device_class = BinarySensorDeviceClass.RUNNING
    _attr_icon = "mdi:fire"

    def __init__(
        self, coordinator: IThermCoordinator, entry: ConfigEntry
    ) -> None:
        self.coordinator = coordinator
        self.entry = entry
        self._attr_unique_id = f"{entry.entry_id}_any_heating"
        self._attr_device_info = DeviceInfo(
            identifiers={(DOMAIN, entry.entry_id)},
            name=entry.title,
            manufacturer="iTherm",
            model="Mijia Floor Heating Hub",
            sw_version=VERSION,
        )

    async def async_added_to_hass(self) -> None:
        """Subscribe to real-time coordinator updates."""
        self.async_on_remove(
            self.coordinator.async_add_listener(self._handle_coordinator_update)
        )

    @callback
    def _handle_coordinator_update(self) -> None:
        self.async_write_ha_state()

    @property
    def is_on(self) -> bool:
        return bool(self.coordinator.data.get("any_heating", False))
