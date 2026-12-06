"""External temperature sensor binding and dynamic offset calibration for iTherm."""

from __future__ import annotations

from collections.abc import Awaitable, Callable
from datetime import datetime
import logging
import time
from typing import Any

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import CALLBACK_TYPE, Event, HomeAssistant, callback
from homeassistant.helpers.event import async_call_later, async_track_state_change_event
from homeassistant.helpers.storage import Store

from .const import (
    CONF_EXTERNAL_SENSORS,
    DEFAULT_CALIBRATION_COOLDOWN_SECONDS,
    DEFAULT_CALIBRATION_GRACE_SECONDS,
    DEFAULT_MAX_TEMP,
    DEFAULT_MAX_TEMP_OFFSET,
    DEFAULT_MIN_TEMP,
    DEFAULT_TEMP_STEP,
    DOMAIN,
    MIOT_CURRENT_TEMP_KEYS,
    MIOT_TARGET_TEMP_KEYS,
)
from .parser import clamp_temperature, safe_float

_LOGGER = logging.getLogger(__name__)

STORAGE_VERSION = 1
_UNAVAILABLE_STATES = frozenset({"unavailable", "unknown", "none", ""})


def align_temperature(
    value: float,
    min_temp: float = DEFAULT_MIN_TEMP,
    max_temp: float = DEFAULT_MAX_TEMP,
    temp_step: float = DEFAULT_TEMP_STEP,
) -> float:
    """Snap a temperature value to temp_step and clamp within [min_temp, max_temp]."""
    step = temp_step if temp_step and temp_step > 0 else DEFAULT_TEMP_STEP
    snapped = min_temp + round((value - min_temp) / step) * step
    clamped = clamp_temperature(snapped, min_temp, max_temp)
    precision = 1 if step < 1 else 0
    rounded = round(clamped, precision)
    return float(rounded)


def compute_calibrated_panel_temperature(
    *,
    desired_target: float,
    external_temp: float | None,
    panel_temp: float | None,
    min_temp: float = DEFAULT_MIN_TEMP,
    max_temp: float = DEFAULT_MAX_TEMP,
    temp_step: float = DEFAULT_TEMP_STEP,
    max_offset: float = DEFAULT_MAX_TEMP_OFFSET,
) -> tuple[float, float | None, bool]:
    """Compute the compensated wall-panel target temperature from external sensor delta.

    Returns (panel_target_temperature, applied_offset, calibration_active).
    When panel_temp > external_temp (e.g., panel exposed to a local heat source), offset is positive
    so the panel target is raised by (panel_temp - external_temp), preserving:
        panel_target - panel_temp == desired_target - external_temp
    """
    if external_temp is None or panel_temp is None:
        return (
            align_temperature(desired_target, min_temp, max_temp, temp_step),
            None,
            False,
        )

    limit = max(0.0, float(max_offset))
    raw_offset = panel_temp - external_temp
    clamped_offset = round(max(-limit, min(limit, raw_offset)), 1)
    compensated = align_temperature(
        desired_target + clamped_offset,
        min_temp=min_temp,
        max_temp=max_temp,
        temp_step=temp_step,
    )
    return compensated, clamped_offset, True


def infer_desired_target_from_panel(
    *,
    panel_target: float,
    external_temp: float | None,
    panel_temp: float | None,
    min_temp: float = DEFAULT_MIN_TEMP,
    max_temp: float = DEFAULT_MAX_TEMP,
    temp_step: float = DEFAULT_TEMP_STEP,
    max_offset: float = DEFAULT_MAX_TEMP_OFFSET,
) -> float:
    """Invert a physical wall-panel target adjustment back to real-room desired target."""
    if external_temp is None or panel_temp is None:
        return align_temperature(panel_target, min_temp, max_temp, temp_step)

    limit = max(0.0, float(max_offset))
    raw_offset = panel_temp - external_temp
    clamped_offset = round(max(-limit, min(limit, raw_offset)), 1)
    return align_temperature(
        panel_target - clamped_offset,
        min_temp=min_temp,
        max_temp=max_temp,
        temp_step=temp_step,
    )


def _extract_attr_float(attributes: dict[str, Any] | Any, keys: tuple[str, ...]) -> float | None:
    if not isinstance(attributes, dict):
        return None
    for key in keys:
        if key in attributes:
            val = safe_float(attributes.get(key), precision=1)
            if val is not None:
                return val
    return None


class IThermCalibrator:
    """Maintains per-room virtual desired targets and compensates wall thermostats."""

    def __init__(
        self,
        hass: HomeAssistant,
        entry: ConfigEntry,
        *,
        get_entity_ids: Callable[[], list[str]],
        get_room_panel_temp: Callable[[str], float | None],
        get_room_limits_and_step: Callable[[str], tuple[float, float, float]],
        apply_power: Callable[[str, bool, str | None], Awaitable[None]],
        apply_temperature: Callable[[str, float, bool], Awaitable[None]],
        on_update: Callable[[], None],
        get_panel_temp_sensors: Callable[[str], list[str]] | None = None,
        on_panel_manual_target: Callable[[str, float], None] | None = None,
        cooldown_seconds: float = DEFAULT_CALIBRATION_COOLDOWN_SECONDS,
        grace_seconds: float = DEFAULT_CALIBRATION_GRACE_SECONDS,
        max_offset: float = DEFAULT_MAX_TEMP_OFFSET,
        monotonic_fn: Callable[[], float] | None = None,
    ) -> None:
        self.hass = hass
        self.entry = entry
        self._get_entity_ids = get_entity_ids
        self._get_room_panel_temp = get_room_panel_temp
        self._get_room_limits_and_step = get_room_limits_and_step
        self._apply_power = apply_power
        self._apply_temperature = apply_temperature
        self._on_update = on_update
        self._get_panel_temp_sensors = get_panel_temp_sensors
        self._on_panel_manual_target = on_panel_manual_target
        self._cooldown_seconds = float(cooldown_seconds)
        self._grace_seconds = float(grace_seconds)
        self._max_offset = float(max_offset)
        self._monotonic = monotonic_fn or time.monotonic

        self._store: Store[dict[str, Any]] = Store(
            hass, STORAGE_VERSION, f"{DOMAIN}_calibration_{entry.entry_id}"
        )
        self._desired_targets: dict[str, float] = {}
        self._last_commanded: dict[str, dict[str, Any]] = {}
        self._last_auto_ts: dict[str, float] = {}
        self._pending_timers: dict[str, CALLBACK_TYPE] = {}
        self._panel_sensor_to_climate: dict[str, list[str]] = {}
        self._unsub_state: CALLBACK_TYPE | None = None

    @property
    def external_sensors(self) -> dict[str, str]:
        """Return mapping of climate_entity_id -> external_temperature_sensor_entity_id."""
        raw = self.entry.options.get(
            CONF_EXTERNAL_SENSORS,
            self.entry.data.get(CONF_EXTERNAL_SENSORS, {}),
        )
        if not isinstance(raw, dict):
            return {}
        tracked = set(self._get_entity_ids())
        return {
            str(cid): str(sid).strip()
            for cid, sid in raw.items()
            if isinstance(cid, str)
            and isinstance(sid, str)
            and sid.strip().startswith("sensor.")
            and (not tracked or cid in tracked)
        }

    def has_external_sensor(self, entity_id: str) -> bool:
        """Return True if a climate room has an external temperature sensor bound."""
        return entity_id in self.external_sensors

    def set_on_panel_manual_target(
        self, callback_fn: Callable[[str, float], None] | None
    ) -> None:
        """Attach listener notified when a physical wall panel is manually adjusted."""
        self._on_panel_manual_target = callback_fn

    def get_external_sensor_id(self, entity_id: str) -> str | None:
        """Return the bound external sensor entity_id for a room, or None."""
        return self.external_sensors.get(entity_id)

    def get_external_temperature(self, entity_id: str) -> float | None:
        """Read the current numeric temperature from the room's external sensor."""
        sensor_id = self.external_sensors.get(entity_id)
        if not sensor_id:
            return None
        st = self.hass.states.get(sensor_id)
        if st is None or str(st.state).strip().lower() in _UNAVAILABLE_STATES:
            return None
        return safe_float(st.state, precision=1)

    def get_desired_target(self, entity_id: str) -> float | None:
        """Return the user's desired real-room target temperature if managed."""
        if not self.has_external_sensor(entity_id):
            return None
        if entity_id in self._desired_targets:
            return self._desired_targets[entity_id]
        state_obj = self.hass.states.get(entity_id)
        if state_obj is None:
            return None
        return _extract_attr_float(state_obj.attributes, MIOT_TARGET_TEMP_KEYS)

    def get_effective_target(self, entity_id: str) -> float | None:
        """Return desired target for calibrated rooms, or live panel target otherwise."""
        if self.has_external_sensor(entity_id):
            return self.get_desired_target(entity_id)
        state_obj = self.hass.states.get(entity_id)
        if state_obj is None:
            return None
        return _extract_attr_float(state_obj.attributes, MIOT_TARGET_TEMP_KEYS)

    def is_in_auto_grace(self, entity_id: str) -> bool:
        """Return True if calibrator just sent an automatic offset adjustment to panel."""
        cmd = self._last_commanded.get(entity_id)
        if not cmd or cmd.get("source") != "auto":
            return False
        return (self._monotonic() - float(cmd.get("ts", 0.0))) < self._grace_seconds

    def is_in_any_grace(self, entity_id: str) -> bool:
        """Return True if calibrator sent any recent temperature command to panel."""
        cmd = self._last_commanded.get(entity_id)
        if not cmd:
            return False
        return (self._monotonic() - float(cmd.get("ts", 0.0))) < self._grace_seconds

    async def async_start(self) -> None:
        """Load persisted desired targets, subscribe to events, and sync active rooms."""
        stored = await self._store.async_load()
        bindings = self.external_sensors
        loaded_targets: dict[str, float] = {}
        if isinstance(stored, dict):
            raw_targets = stored.get("desired_targets")
            if isinstance(raw_targets, dict):
                for cid, val in raw_targets.items():
                    if cid in bindings:
                        parsed = safe_float(val, precision=1)
                        if parsed is not None:
                            loaded_targets[cid] = parsed

        changed = False
        for cid in bindings:
            if cid not in loaded_targets:
                st = self.hass.states.get(cid)
                initial = (
                    _extract_attr_float(st.attributes, MIOT_TARGET_TEMP_KEYS)
                    if st is not None
                    else None
                )
                if initial is not None:
                    loaded_targets[cid] = initial
                    changed = True

        self._desired_targets = loaded_targets
        if changed:
            await self._async_save()

        self._subscribe_listeners()
        self._on_update()

        for cid in bindings:
            await self.async_recalibrate_room(cid, force=True)

    @callback
    def async_stop(self) -> None:
        """Unsubscribe listeners and cancel all pending cooldown timers."""
        if self._unsub_state is not None:
            self._unsub_state()
            self._unsub_state = None
        for unsub in list(self._pending_timers.values()):
            unsub()
        self._pending_timers.clear()

    @callback
    def _subscribe_listeners(self) -> None:
        self.async_stop()
        bindings = self.external_sensors
        self._panel_sensor_to_climate = {}
        if not bindings:
            return
        extra_panel_sensors: list[str] = []
        if self._get_panel_temp_sensors is not None:
            for cid in bindings:
                for sid in self._get_panel_temp_sensors(cid):
                    if sid and sid != bindings.get(cid):
                        extra_panel_sensors.append(sid)
                        self._panel_sensor_to_climate.setdefault(sid, []).append(cid)

        tracked = list(
            dict.fromkeys([*bindings.keys(), *bindings.values(), *extra_panel_sensors])
        )
        self._unsub_state = async_track_state_change_event(
            self.hass,
            tracked,
            self._handle_state_change,
        )

    async def _async_save(self) -> None:
        await self._store.async_save(
            {"desired_targets": dict(self._desired_targets)}
        )

    def _cancel_pending_timer(self, entity_id: str) -> None:
        unsub = self._pending_timers.pop(entity_id, None)
        if unsub is not None:
            unsub()

    async def async_set_room_temperature(
        self,
        entity_id: str,
        temperature: float,
        *,
        turn_on: bool = False,
        source: str = "user",
    ) -> None:
        """Set a room's real desired temperature, compensating panel target if bound."""
        if not self.has_external_sensor(entity_id):
            await self._apply_temperature(entity_id, temperature, turn_on)
            return

        min_t, max_t, step = self._get_room_limits_and_step(entity_id)
        desired = align_temperature(temperature, min_t, max_t, step)
        self._desired_targets[entity_id] = desired
        await self._async_save()
        self._cancel_pending_timer(entity_id)

        ext_temp = self.get_external_temperature(entity_id)
        panel_temp = self._get_room_panel_temp(entity_id)
        panel_target, applied_offset, active = compute_calibrated_panel_temperature(
            desired_target=desired,
            external_temp=ext_temp,
            panel_temp=panel_temp,
            min_temp=min_t,
            max_temp=max_t,
            temp_step=step,
            max_offset=self._max_offset,
        )

        self._last_commanded[entity_id] = {
            "panel_target": panel_target,
            "desired_target": desired,
            "ts": self._monotonic(),
            "source": source,
        }
        _LOGGER.debug(
            "iTherm calibration set %s: desired=%.1f -> panel=%.1f (ext=%s, panel=%s, offset=%s, active=%s)",
            entity_id,
            desired,
            panel_target,
            ext_temp,
            panel_temp,
            applied_offset,
            active,
        )
        await self._apply_temperature(entity_id, panel_target, turn_on)
        self._on_update()

    async def async_set_room_power(
        self,
        entity_id: str,
        turn_on: bool,
        hvac_mode: str | None = None,
    ) -> None:
        """Turn a room on/off, immediately syncing calibrated target when turning on."""
        await self._apply_power(entity_id, turn_on, hvac_mode)
        if turn_on and self.has_external_sensor(entity_id):
            await self.async_recalibrate_room(entity_id, force=True, assume_on=True)

    async def async_recalibrate_room(
        self,
        entity_id: str,
        *,
        force: bool = False,
        assume_on: bool = False,
    ) -> bool:
        """Recalculate and dispatch compensated panel temperature for an active room."""
        if not self.has_external_sensor(entity_id):
            return False

        state_obj = self.hass.states.get(entity_id)
        if state_obj is None:
            return False
        raw_state = str(state_obj.state).strip().lower()
        if raw_state in _UNAVAILABLE_STATES:
            return False
        if not assume_on and raw_state == "off":
            self._cancel_pending_timer(entity_id)
            return False

        desired = self.get_desired_target(entity_id)
        if desired is None:
            return False
        if entity_id not in self._desired_targets:
            self._desired_targets[entity_id] = desired
            await self._async_save()

        min_t, max_t, step = self._get_room_limits_and_step(entity_id)
        ext_temp = self.get_external_temperature(entity_id)
        panel_temp = self._get_room_panel_temp(entity_id)
        new_panel_target, applied_offset, active = compute_calibrated_panel_temperature(
            desired_target=desired,
            external_temp=ext_temp,
            panel_temp=panel_temp,
            min_temp=min_t,
            max_temp=max_t,
            temp_step=step,
            max_offset=self._max_offset,
        )

        current_panel_target = _extract_attr_float(
            state_obj.attributes, MIOT_TARGET_TEMP_KEYS
        )
        if (
            current_panel_target is not None
            and abs(current_panel_target - new_panel_target) < 0.05
        ):
            self._cancel_pending_timer(entity_id)
            return False

        now_ts = self._monotonic()
        if not force and self._cooldown_seconds > 0:
            last_auto = self._last_auto_ts.get(entity_id)
            if last_auto is not None:
                elapsed = now_ts - last_auto
                if elapsed < self._cooldown_seconds:
                    remaining = max(1.0, self._cooldown_seconds - elapsed)
                    if entity_id not in self._pending_timers:
                        self._pending_timers[entity_id] = async_call_later(
                            self.hass,
                            remaining,
                            self._make_deferred_callback(entity_id),
                        )
                    return False

        self._cancel_pending_timer(entity_id)
        self._last_auto_ts[entity_id] = now_ts
        self._last_commanded[entity_id] = {
            "panel_target": new_panel_target,
            "desired_target": desired,
            "ts": now_ts,
            "source": "auto",
        }
        _LOGGER.info(
            "iTherm auto-calibrating %s: desired=%.1f, ext=%s, panel=%s, offset=%s -> panel_target=%.1f (active=%s)",
            entity_id,
            desired,
            ext_temp,
            panel_temp,
            applied_offset,
            new_panel_target,
            active,
        )
        await self._apply_temperature(entity_id, new_panel_target, False)
        self._on_update()
        return True

    def _make_deferred_callback(self, entity_id: str) -> Callable[[datetime], Awaitable[None]]:
        async def _run(_now: datetime) -> None:
            self._pending_timers.pop(entity_id, None)
            await self.async_recalibrate_room(entity_id, force=False)

        return _run

    def _schedule_task(self, coro: Awaitable[Any]) -> None:
        if hasattr(self.hass, "async_create_task"):
            self.hass.async_create_task(coro)
        else:  # pragma: no cover - fallback for minimal test harnesses
            import asyncio

            asyncio.ensure_future(coro)

    @callback
    def _handle_state_change(self, event: Event) -> None:
        """React synchronously to wall-panel adjustments and schedule recalibrations."""
        data = getattr(event, "data", {}) or {}
        changed_entity = data.get("entity_id")
        new_state = data.get("new_state")
        old_state = data.get("old_state")
        if not changed_entity or new_state is None:
            return

        bindings = self.external_sensors

        # Case 1: Bound external sensor changed -> recalibrate all rooms using this sensor
        matched_rooms = [cid for cid, sid in bindings.items() if sid == changed_entity]
        if matched_rooms:
            for cid in matched_rooms:
                self._schedule_task(self.async_recalibrate_room(cid, force=False))
            return

        # Case 1b: Sibling panel temperature sensor changed (e.g. xiaomi_home)
        sibling_rooms = self._panel_sensor_to_climate.get(changed_entity)
        if sibling_rooms:
            for cid in sibling_rooms:
                self._schedule_task(self.async_recalibrate_room(cid, force=False))
            return

        # Case 2: Bound climate thermostat entity changed
        if changed_entity not in bindings:
            return

        new_raw = str(new_state.state).strip().lower()
        old_raw = str(old_state.state).strip().lower() if old_state is not None else ""
        if new_raw in _UNAVAILABLE_STATES:
            return

        # Detect physical wall-panel target temperature change outside grace window
        new_panel_target = _extract_attr_float(
            new_state.attributes, MIOT_TARGET_TEMP_KEYS
        )
        old_panel_target = (
            _extract_attr_float(old_state.attributes, MIOT_TARGET_TEMP_KEYS)
            if old_state is not None
            else None
        )
        if (
            new_panel_target is not None
            and old_panel_target is not None
            and abs(new_panel_target - old_panel_target) >= 0.05
        ):
            cmd = self._last_commanded.get(changed_entity)
            in_grace = (
                cmd is not None
                and (self._monotonic() - float(cmd.get("ts", 0.0))) < self._grace_seconds
                and abs(float(cmd.get("panel_target", -999.0)) - new_panel_target) < 0.05
            )
            if not in_grace:
                min_t, max_t, step = self._get_room_limits_and_step(changed_entity)
                ext_temp = self.get_external_temperature(changed_entity)
                panel_temp = self._get_room_panel_temp(changed_entity)
                inferred = infer_desired_target_from_panel(
                    panel_target=new_panel_target,
                    external_temp=ext_temp,
                    panel_temp=panel_temp,
                    min_temp=min_t,
                    max_temp=max_t,
                    temp_step=step,
                    max_offset=self._max_offset,
                )
                self._desired_targets[changed_entity] = inferred
                self._schedule_task(self._async_save())
                _LOGGER.info(
                    "iTherm detected wall-panel adjustment on %s: panel=%.1f -> desired=%.1f",
                    changed_entity,
                    new_panel_target,
                    inferred,
                )
                if self._on_panel_manual_target is not None:
                    self._on_panel_manual_target(changed_entity, inferred)
                self._on_update()
                return

        # If panel just turned ON from OFF, sync compensation immediately
        if old_raw == "off" and new_raw != "off":
            self._schedule_task(self.async_recalibrate_room(changed_entity, force=True))
            return

        # If panel built-in temperature drifted while ON, recalibrate with cooldown
        new_panel_temp = _extract_attr_float(
            new_state.attributes, MIOT_CURRENT_TEMP_KEYS
        )
        old_panel_temp = (
            _extract_attr_float(old_state.attributes, MIOT_CURRENT_TEMP_KEYS)
            if old_state is not None
            else None
        )
        if (
            new_raw != "off"
            and new_panel_temp is not None
            and (old_panel_temp is None or abs(new_panel_temp - old_panel_temp) >= 0.05)
        ):
            self._schedule_task(self.async_recalibrate_room(changed_entity, force=False))
