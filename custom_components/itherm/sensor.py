"""Sensor entities for iTherm Floor Heating."""

from __future__ import annotations

from typing import Any

from homeassistant.components.sensor import (
    SensorDeviceClass,
    SensorEntity,
    SensorStateClass,
)
from homeassistant.config_entries import ConfigEntry
from homeassistant.const import UnitOfTemperature
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.device_registry import DeviceInfo
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from .const import (
    ATTR_ITHERM_OVERVIEW,
    DATA_COORDINATORS,
    DATA_LEARNERS,
    DATA_SCHEDULERS,
    DOMAIN,
    VERSION,
)
from .coordinator import IThermCoordinator
from .learning import IThermLearner
from .scheduler import IThermScheduler


async def async_setup_entry(
    hass: HomeAssistant,
    entry: ConfigEntry,
    async_add_entities: AddEntitiesCallback,
) -> None:
    """Set up iTherm sensor entities from a config entry."""
    coordinator: IThermCoordinator = hass.data[DOMAIN][DATA_COORDINATORS][
        entry.entry_id
    ]
    scheduler: IThermScheduler | None = hass.data[DOMAIN].get(DATA_SCHEDULERS, {}).get(
        entry.entry_id
    )
    learner: IThermLearner | None = hass.data[DOMAIN].get(DATA_LEARNERS, {}).get(
        entry.entry_id
    )
    async_add_entities(
        [
            IThermOverviewSensor(coordinator, entry, scheduler, learner),
            IThermAverageTemperatureSensor(coordinator, entry),
            IThermHeatingRoomsSensor(coordinator, entry),
        ]
    )


class _IThermBaseSensor(SensorEntity):
    """Base class for iTherm sensors sharing coordinator updates and device info."""

    _attr_has_entity_name = True
    _attr_should_poll = False

    def __init__(
        self, coordinator: IThermCoordinator, entry: ConfigEntry
    ) -> None:
        self.coordinator = coordinator
        self.entry = entry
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


class IThermOverviewSensor(_IThermBaseSensor):
    """Aggregated overview sensor containing all rooms' floor heating status."""

    _attr_translation_key = "overview"
    _attr_icon = "mdi:heating-coil"
    _attr_state_class = SensorStateClass.MEASUREMENT

    def __init__(
        self,
        coordinator: IThermCoordinator,
        entry: ConfigEntry,
        scheduler: IThermScheduler | None = None,
        learner: IThermLearner | None = None,
    ) -> None:
        super().__init__(coordinator, entry)
        self.scheduler = scheduler
        self.learner = learner
        self._attr_unique_id = f"{entry.entry_id}_overview"

    @property
    def native_value(self) -> int:
        """Return the count of currently turned-on rooms."""
        return int(self.coordinator.data.get("active_rooms", 0))

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        """Expose normalized per-room data, schedule state, learning metrics, and whole-home summary."""
        data = self.coordinator.data
        attrs: dict[str, Any] = {
            ATTR_ITHERM_OVERVIEW: True,
            "entry_id": self.entry.entry_id,
            "title": self.entry.title,
            "total_rooms": data.get("total_rooms", 0),
            "active_rooms": data.get("active_rooms", 0),
            "heating_rooms": data.get("heating_rooms", 0),
            "idle_rooms": data.get("idle_rooms", 0),
            "off_rooms": data.get("off_rooms", 0),
            "unavailable_rooms": data.get("unavailable_rooms", 0),
            "any_active": data.get("any_active", False),
            "any_heating": data.get("any_heating", False),
            "average_current_temperature": data.get("average_current_temperature"),
            "average_target_temperature": data.get("average_target_temperature"),
            "min_current_temperature": data.get("min_current_temperature"),
            "max_current_temperature": data.get("max_current_temperature"),
            "rooms": data.get("rooms", []),
        }
        if self.scheduler is not None:
            attrs["schedule"] = self.scheduler.build_status_payload()
        if self.learner is not None:
            attrs["learning"] = self.learner.build_status_payload(
                room_snapshots=self.coordinator.room_snapshots
            )
        return attrs


class IThermAverageTemperatureSensor(_IThermBaseSensor):
    """Whole-home average floor heating room temperature sensor."""

    _attr_translation_key = "average_temperature"
    _attr_device_class = SensorDeviceClass.TEMPERATURE
    _attr_native_unit_of_measurement = UnitOfTemperature.CELSIUS
    _attr_state_class = SensorStateClass.MEASUREMENT
    _attr_icon = "mdi:home-thermometer-outline"

    def __init__(
        self, coordinator: IThermCoordinator, entry: ConfigEntry
    ) -> None:
        super().__init__(coordinator, entry)
        self._attr_unique_id = f"{entry.entry_id}_average_temperature"

    @property
    def native_value(self) -> float | None:
        return self.coordinator.data.get("average_current_temperature")


class IThermHeatingRoomsSensor(_IThermBaseSensor):
    """Number of rooms actively heating right now."""

    _attr_translation_key = "heating_rooms"
    _attr_icon = "mdi:fire"
    _attr_state_class = SensorStateClass.MEASUREMENT

    def __init__(
        self, coordinator: IThermCoordinator, entry: ConfigEntry
    ) -> None:
        super().__init__(coordinator, entry)
        self._attr_unique_id = f"{entry.entry_id}_heating_rooms"

    @property
    def native_value(self) -> int:
        return int(self.coordinator.data.get("heating_rooms", 0))
