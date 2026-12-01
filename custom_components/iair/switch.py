"""Master automation switch entity for iAir."""

from __future__ import annotations

from typing import Any

from homeassistant.components.switch import SwitchEntity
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
    async_add_entities([IAirAutoControlSwitch(coordinator, entry)])


class IAirAutoControlSwitch(CoordinatorEntity[IAirCoordinator], SwitchEntity):
    """Master switch to enable/disable iAir automatic purifier control."""

    _attr_has_entity_name = False
    _attr_icon = "mdi:auto-fix"

    def __init__(self, coordinator: IAirCoordinator, entry: ConfigEntry) -> None:
        super().__init__(coordinator)
        self._attr_unique_id = f"{entry.entry_id}_auto_control"
        self._attr_name = f"{coordinator.title}智能托管"

    @property
    def is_on(self) -> bool:
        return self.coordinator.engine.enabled

    async def async_turn_on(self, **kwargs: Any) -> None:
        await self.coordinator.engine.async_set_global_enabled(True)
        await self.coordinator.async_evaluate_and_refresh()

    async def async_turn_off(self, **kwargs: Any) -> None:
        await self.coordinator.engine.async_set_global_enabled(False)
        self.coordinator.async_set_updated_data(self.coordinator._build_data())
