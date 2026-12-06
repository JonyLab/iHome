"""Switch entities for iTherm Smart Schedule and Away Eco Mode."""

from __future__ import annotations

from typing import Any

from homeassistant.components.switch import SwitchEntity
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.device_registry import DeviceInfo
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from .const import (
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
    """Set up iTherm schedule and learning switch entities from a config entry."""
    coordinator: IThermCoordinator = hass.data[DOMAIN][DATA_COORDINATORS][
        entry.entry_id
    ]
    scheduler: IThermScheduler = hass.data[DOMAIN][DATA_SCHEDULERS][entry.entry_id]
    learner: IThermLearner | None = hass.data[DOMAIN].get(DATA_LEARNERS, {}).get(
        entry.entry_id
    )
    entities: list[SwitchEntity] = [
        IThermSmartScheduleSwitch(coordinator, scheduler, entry),
        IThermAwayEcoSwitch(coordinator, scheduler, entry),
    ]
    if learner is not None:
        entities.extend(
            [
                IThermAutoScheduleSwitch(coordinator, scheduler, learner, entry),
                IThermTrueRadiantSwitch(coordinator, scheduler, learner, entry),
            ]
        )
    async_add_entities(entities)


class _IThermBaseSwitch(SwitchEntity):
    """Base switch entity bound to coordinator updates."""

    _attr_has_entity_name = True
    _attr_should_poll = False

    def __init__(
        self,
        coordinator: IThermCoordinator,
        scheduler: IThermScheduler,
        entry: ConfigEntry,
    ) -> None:
        self.coordinator = coordinator
        self.scheduler = scheduler
        self.entry = entry
        self._attr_device_info = DeviceInfo(
            identifiers={(DOMAIN, entry.entry_id)},
            name=entry.title,
            manufacturer="iTherm",
            model="Mijia Floor Heating Hub",
            sw_version=VERSION,
        )

    async def async_added_to_hass(self) -> None:
        self.async_on_remove(
            self.coordinator.async_add_listener(self._handle_update)
        )

    @callback
    def _handle_update(self) -> None:
        self.async_write_ha_state()


class IThermSmartScheduleSwitch(_IThermBaseSwitch):
    """Master toggle for time-based smart floor heating scheduling."""

    _attr_translation_key = "smart_schedule"
    _attr_icon = "mdi:calendar-clock"

    def __init__(
        self,
        coordinator: IThermCoordinator,
        scheduler: IThermScheduler,
        entry: ConfigEntry,
    ) -> None:
        super().__init__(coordinator, scheduler, entry)
        self._attr_unique_id = f"{entry.entry_id}_smart_schedule"

    @property
    def is_on(self) -> bool:
        return bool(self.scheduler.config.get("enabled", False))

    async def async_turn_on(self, **kwargs: Any) -> None:
        await self.scheduler.async_update_global_config(enabled=True, apply_now=True)

    async def async_turn_off(self, **kwargs: Any) -> None:
        await self.scheduler.async_update_global_config(enabled=False, apply_now=False)


class IThermAwayEcoSwitch(_IThermBaseSwitch):
    """Toggle for automatic away-from-home eco temperature protection."""

    _attr_translation_key = "away_eco"
    _attr_icon = "mdi:home-export-outline"

    def __init__(
        self,
        coordinator: IThermCoordinator,
        scheduler: IThermScheduler,
        entry: ConfigEntry,
    ) -> None:
        super().__init__(coordinator, scheduler, entry)
        self._attr_unique_id = f"{entry.entry_id}_away_eco"

    @property
    def is_on(self) -> bool:
        return bool(self.scheduler.config.get("away_enabled", False))

    async def async_turn_on(self, **kwargs: Any) -> None:
        await self.scheduler.async_update_global_config(away_enabled=True, apply_now=True)

    async def async_turn_off(self, **kwargs: Any) -> None:
        await self.scheduler.async_update_global_config(away_enabled=False, apply_now=True)


class IThermAutoScheduleSwitch(_IThermBaseSwitch):
    """Toggle for Nest-style Auto-Schedule habit learning."""

    _attr_translation_key = "auto_schedule"
    _attr_icon = "mdi:brain"

    def __init__(
        self,
        coordinator: IThermCoordinator,
        scheduler: IThermScheduler,
        learner: IThermLearner,
        entry: ConfigEntry,
    ) -> None:
        super().__init__(coordinator, scheduler, entry)
        self.learner = learner
        self._attr_unique_id = f"{entry.entry_id}_auto_schedule"

    @property
    def is_on(self) -> bool:
        return self.learner.auto_schedule_enabled

    async def async_turn_on(self, **kwargs: Any) -> None:
        await self.learner.async_update_config(auto_schedule_enabled=True)

    async def async_turn_off(self, **kwargs: Any) -> None:
        await self.learner.async_update_config(auto_schedule_enabled=False)


class IThermTrueRadiantSwitch(_IThermBaseSwitch):
    """Toggle for True Radiant thermal inertia preheating & early-off coasting."""

    _attr_translation_key = "true_radiant"
    _attr_icon = "mdi:thermometer-chevron-up"

    def __init__(
        self,
        coordinator: IThermCoordinator,
        scheduler: IThermScheduler,
        learner: IThermLearner,
        entry: ConfigEntry,
    ) -> None:
        super().__init__(coordinator, scheduler, entry)
        self.learner = learner
        self._attr_unique_id = f"{entry.entry_id}_true_radiant"

    @property
    def is_on(self) -> bool:
        return self.learner.true_radiant_enabled

    async def async_turn_on(self, **kwargs: Any) -> None:
        await self.learner.async_update_config(true_radiant_enabled=True)
        if self.scheduler.config.get("enabled"):
            await self.scheduler.async_evaluate_and_apply(force=False)

    async def async_turn_off(self, **kwargs: Any) -> None:
        await self.learner.async_update_config(true_radiant_enabled=False)
        if self.scheduler.config.get("enabled"):
            await self.scheduler.async_evaluate_and_apply(force=True)
