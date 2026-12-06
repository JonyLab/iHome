"""Persistent smart schedule runner with presence awareness and manual override."""

from __future__ import annotations

from collections.abc import Awaitable, Callable
from datetime import datetime
import logging
import time
from typing import Any

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import CALLBACK_TYPE, Event, HomeAssistant, callback
from homeassistant.helpers.event import (
    async_call_later,
    async_track_state_change_event,
    async_track_time_change,
)
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

from .calibration import align_temperature
from .const import DEFAULT_TEMP_STEP, DOMAIN
from .schedule import (
    ACTION_HEAT,
    ACTION_OFF,
    AWAY_MODE_ECO_TEMP,
    AWAY_MODE_OFF,
    DEFAULT_AWAY_DELAY_MINUTES,
    DEFAULT_AWAY_TEMP,
    default_room_schedule,
    default_schedule_store,
    evaluate_presence_away,
    normalize_room_schedule,
    resolve_active_slot,
)

_LOGGER = logging.getLogger(__name__)

STORAGE_VERSION = 1
COMMAND_GRACE_SECONDS = 25.0


class IThermScheduler:
    """Manages per-room time schedules, away eco mode, and manual override protection."""

    def __init__(
        self,
        hass: HomeAssistant,
        entry: ConfigEntry,
        *,
        get_entity_ids: Callable[[], list[str]],
        get_room_name: Callable[[str], str],
        get_room_limits: Callable[[str], tuple[float, float]],
        apply_power: Callable[[str, bool], Awaitable[None]],
        apply_temperature: Callable[[str, float, bool], Awaitable[None]],
        on_update: Callable[[], None],
        get_effective_target: Callable[[str], float | None] | None = None,
        is_calibration_grace: Callable[[str], bool] | None = None,
        get_all_room_snapshots: Callable[[], dict[str, Any]] | None = None,
        get_room_limits_and_step: (
            Callable[[str], tuple[float, float, float]] | None
        ) = None,
    ) -> None:
        self.hass = hass
        self.entry = entry
        self._get_entity_ids = get_entity_ids
        self._get_room_name = get_room_name
        self._get_room_limits = get_room_limits
        self._apply_power = apply_power
        self._apply_temperature = apply_temperature
        self._on_update = on_update
        self._get_effective_target = get_effective_target
        self._is_calibration_grace = is_calibration_grace
        self._get_all_room_snapshots = get_all_room_snapshots
        self._get_room_limits_and_step = get_room_limits_and_step
        self._learner: Any = None

        self._store: Store[dict[str, Any]] = Store(
            hass, STORAGE_VERSION, f"{DOMAIN}_schedule_{entry.entry_id}"
        )
        self.config: dict[str, Any] = default_schedule_store([])

        # Runtime state
        self._unsub_time: CALLBACK_TYPE | None = None
        self._unsub_presence: CALLBACK_TYPE | None = None
        self._unsub_climate: CALLBACK_TYPE | None = None
        self._unsub_away_timer: CALLBACK_TYPE | None = None

        # Per-entity tracking for manual override & deduplication
        self._last_applied_key: dict[str, str] = {}
        self._last_commanded: dict[str, dict[str, Any]] = {}
        self._manual_overrides: dict[str, str] = {}  # entity_id -> slot_key where paused
        self._is_away_raw: bool = False
        self._is_away: bool = False  # Confirmed away (after debounce delay)
        self._away_pending: bool = False
        self._presence_known: bool = False

    def set_learner(self, learner: Any) -> None:
        """Attach IThermLearner for True Radiant control and Auto-Schedule feedback."""
        self._learner = learner

    @property
    def is_away_active(self) -> bool:
        """Return True if Away Eco Mode is actively engaged."""
        return (
            bool(self.config.get("away_enabled", False))
            and self._presence_known
            and self._is_away
        )

    def is_in_command_grace(self, entity_id: str) -> bool:
        """Return True if scheduler recently dispatched a command to this room."""
        cmd = self._last_commanded.get(entity_id)
        if cmd is None:
            return False
        return (time.monotonic() - cmd["ts"]) < COMMAND_GRACE_SECONDS

    async def async_start(self) -> None:
        """Load persisted schedule, subscribe to minute clock & presence/climate events."""
        stored = await self._store.async_load()
        entity_ids = self._get_entity_ids()
        room_names = {eid: self._get_room_name(eid) for eid in entity_ids}

        if isinstance(stored, dict):
            self.config = self._merge_with_tracked_entities(stored, entity_ids, room_names)
        else:
            self.config = default_schedule_store(entity_ids, room_names)

        self._refresh_presence_flag()
        self._subscribe_listeners()
        self._on_update()

        if self.config.get("enabled"):
            await self.async_evaluate_and_apply(force=False)

    @callback
    def async_stop(self) -> None:
        """Unsubscribe all time, timer, and state listeners."""
        for unsub in (
            self._unsub_time,
            self._unsub_presence,
            self._unsub_climate,
            self._unsub_away_timer,
        ):
            if unsub is not None:
                unsub()
        self._unsub_time = None
        self._unsub_presence = None
        self._unsub_climate = None
        self._unsub_away_timer = None

    def _cancel_away_timer(self) -> None:
        if self._unsub_away_timer is not None:
            self._unsub_away_timer()
            self._unsub_away_timer = None
        self._away_pending = False

    def _merge_with_tracked_entities(
        self,
        raw: dict[str, Any],
        entity_ids: list[str],
        room_names: dict[str, str],
    ) -> dict[str, Any]:
        away_mode = str(raw.get("away_mode", AWAY_MODE_ECO_TEMP)).lower()
        if away_mode not in (AWAY_MODE_ECO_TEMP, AWAY_MODE_OFF):
            away_mode = AWAY_MODE_ECO_TEMP

        try:
            away_temp = round(float(raw.get("away_temperature", DEFAULT_AWAY_TEMP)), 1)
        except (TypeError, ValueError):
            away_temp = DEFAULT_AWAY_TEMP
        away_temp = max(5.0, min(30.0, away_temp))

        try:
            away_delay = int(raw.get("away_delay_minutes", DEFAULT_AWAY_DELAY_MINUTES))
        except (TypeError, ValueError):
            away_delay = DEFAULT_AWAY_DELAY_MINUTES
        away_delay = max(0, min(60, away_delay))

        raw_persons = raw.get("person_entities") or []
        persons = [
            str(p)
            for p in raw_persons
            if isinstance(p, str) and p.startswith(("person.", "device_tracker."))
        ]

        raw_rooms = raw.get("rooms") if isinstance(raw.get("rooms"), dict) else {}
        rooms: dict[str, dict[str, Any]] = {}
        for eid in entity_ids:
            min_t, max_t = self._get_room_limits(eid)
            rooms[eid] = normalize_room_schedule(
                raw_rooms.get(eid),
                room_name=room_names.get(eid, eid),
                min_temp=min_t,
                max_temp=max_t,
            )

        return {
            "enabled": bool(raw.get("enabled", False)),
            "away_enabled": bool(raw.get("away_enabled", False)),
            "away_mode": away_mode,
            "away_temperature": away_temp,
            "away_delay_minutes": away_delay,
            "person_entities": persons,
            "rooms": rooms,
        }

    def _get_tracked_presence_entities(self) -> list[str]:
        configured = self.config.get("person_entities") or []
        if configured:
            return list(configured)
        persons = [s.entity_id for s in self.hass.states.async_all("person")]
        if persons:
            return sorted(persons)
        if self.hass.states.get("zone.home") is not None:
            return ["zone.home"]
        return []

    @callback
    def _subscribe_listeners(self) -> None:
        self.async_stop()

        self._unsub_time = async_track_time_change(
            self.hass,
            self._handle_minute_tick,
            second=0,
        )

        presence_entities = self._get_tracked_presence_entities()
        if presence_entities:
            self._unsub_presence = async_track_state_change_event(
                self.hass,
                presence_entities,
                self._handle_presence_change,
            )

        climate_entities = self._get_entity_ids()
        if climate_entities:
            self._unsub_climate = async_track_state_change_event(
                self.hass,
                climate_entities,
                self._handle_climate_change,
            )

    def _refresh_presence_flag(self, *, immediate_confirm: bool = True) -> bool:
        """Recompute raw away status from person.*/device_tracker.* or zone.home."""
        configured = self.config.get("person_entities") or []
        tracker_ids = (
            list(configured)
            if configured
            else [s.entity_id for s in self.hass.states.async_all("person")]
        )
        tracker_states = [
            st.state
            for pid in tracker_ids
            if (st := self.hass.states.get(pid)) is not None
        ]
        zone_home = self.hass.states.get("zone.home")
        away_result = evaluate_presence_away(
            tracker_states,
            zone_home.state if zone_home is not None else None,
        )
        prev_raw = self._is_away_raw
        if away_result is None:
            self._presence_known = False
            self._is_away_raw = False
            self._is_away = False
            self._cancel_away_timer()
        else:
            self._presence_known = True
            self._is_away_raw = away_result
            if not away_result:
                # Returning home always takes effect immediately
                self._cancel_away_timer()
                self._is_away = False
            elif immediate_confirm:
                self._cancel_away_timer()
                self._is_away = True
        return prev_raw != self._is_away_raw

    async def _handle_minute_tick(self, now: datetime) -> None:
        local_now = dt_util.as_local(now)
        if self._learner is not None and self._get_all_room_snapshots is not None:
            await self._learner.async_observe_minute(
                local_now, self._get_all_room_snapshots()
            )
        if not self.config.get("enabled"):
            self._on_update()
            return
        await self.async_evaluate_and_apply(now=local_now, force=False)

    async def _handle_away_timer_fired(self, _now: datetime) -> None:
        self._unsub_away_timer = None
        self._away_pending = False
        self._refresh_presence_flag(immediate_confirm=True)
        self._on_update()
        if self._is_away and self.config.get("enabled") and self.config.get("away_enabled"):
            self._manual_overrides.clear()
            await self.async_evaluate_and_apply(force=True)

    async def _handle_presence_change(self, event: Event) -> None:
        prev_confirmed_away = self._is_away
        self._refresh_presence_flag(immediate_confirm=False)

        if not self._is_away_raw:
            # Returned home -> cancel pending away timer & restore immediately
            self._cancel_away_timer()
            self._is_away = False
            self._on_update()
            if prev_confirmed_away and self.config.get("enabled") and self.config.get("away_enabled"):
                self._manual_overrides.clear()
                await self.async_evaluate_and_apply(force=True)
            return

        # Everyone appears away -> apply debounce delay to avoid Wi-Fi sleep false triggers
        delay_min = int(self.config.get("away_delay_minutes", DEFAULT_AWAY_DELAY_MINUTES))
        if delay_min <= 0 or not self.config.get("away_enabled"):
            self._cancel_away_timer()
            self._is_away = True
            self._on_update()
            if not prev_confirmed_away and self.config.get("enabled") and self.config.get("away_enabled"):
                self._manual_overrides.clear()
                await self.async_evaluate_and_apply(force=True)
            return

        if not self._is_away and not self._away_pending:
            self._away_pending = True
            self._unsub_away_timer = async_call_later(
                self.hass,
                delay_min * 60,
                self._handle_away_timer_fired,
            )
        self._on_update()

    @callback
    def _handle_climate_change(self, event: Event) -> None:
        """Detect manual user temperature/power changes for habit learning and override pause."""
        data = getattr(event, "data", {}) or {}
        entity_id = data.get("entity_id")
        new_state = data.get("new_state")
        old_state = data.get("old_state")
        if not entity_id or new_state is None:
            return
        if new_state.state in ("unavailable", "unknown"):
            return

        # Ignore state echoes right after scheduler sent a command
        if self.is_in_command_grace(entity_id):
            return

        # Ignore state echoes right after automatic external-sensor recalibration
        if self._is_calibration_grace is not None and self._is_calibration_grace(entity_id):
            return

        live_on = new_state.state != "off"
        live_temp = (
            self._get_effective_target(entity_id)
            if self._get_effective_target is not None
            else new_state.attributes.get("temperature")
        )
        if live_temp is None:
            live_temp = new_state.attributes.get("temperature")

        # Forward genuine external/panel manual changes to Auto-Schedule habit learner
        if (
            self._learner is not None
            and old_state is not None
            and old_state.state not in ("unavailable", "unknown")
        ):
            old_on = old_state.state != "off"
            old_temp = old_state.attributes.get("temperature")
            power_changed = live_on != old_on
            temp_changed = False
            if live_on and live_temp is not None and old_temp is not None:
                try:
                    if abs(float(live_temp) - float(old_temp)) >= 0.4:
                        temp_changed = True
                except (TypeError, ValueError):
                    pass
            if power_changed or temp_changed:
                try:
                    parsed_live_temp = (
                        float(live_temp) if (live_on and live_temp is not None) else None
                    )
                except (TypeError, ValueError):
                    parsed_live_temp = None
                self._learner.record_manual_action_bg(
                    entity_id,
                    action=ACTION_HEAT if live_on else ACTION_OFF,
                    temperature=parsed_live_temp,
                    source="ha_climate",
                    now=dt_util.now(),
                    is_away=self.is_away_active,
                )

        if not self.config.get("enabled"):
            return

        room_cfg = self.config.get("rooms", {}).get(entity_id)
        if not room_cfg or not room_cfg.get("enabled"):
            return

        now = dt_util.now()
        resolved = resolve_active_slot(room_cfg, now)
        if resolved is None:
            return

        active_tr = (
            self._learner.get_active_decision(entity_id)
            if (self._learner is not None and not self.is_away_active)
            else None
        )
        if active_tr is not None:
            expected_on, expected_temp = active_tr.want_on, active_tr.want_temp
        else:
            expected_on, expected_temp = self._compute_expected_target(resolved.active_slot)

        if expected_temp is not None:
            expected_temp = self._align_room_target(entity_id, expected_temp)

        mismatch = False
        if live_on != expected_on:
            mismatch = True
        elif expected_on and expected_temp is not None and live_temp is not None:
            try:
                if abs(float(live_temp) - expected_temp) >= 0.25:
                    mismatch = True
            except (TypeError, ValueError):
                pass

        if mismatch and self._manual_overrides.get(entity_id) != resolved.slot_key:
            self._manual_overrides[entity_id] = resolved.slot_key
            if self._learner is not None:
                self._learner.clear_true_radiant_latch(entity_id)
            _LOGGER.info(
                "iTherm schedule paused for %s due to manual change (auto-resumes at %s)",
                entity_id,
                resolved.next_change_time,
            )
            self._on_update()

    def _align_room_target(self, entity_id: str, temperature: float) -> float:
        """Use the same supported target grid for dispatch and override checks.

        Keep the schedule/True Radiant proposal unchanged; only its executable
        target is aligned. Do not round live feedback or widen the override
        threshold, as that would hide genuine manual changes.
        """
        if self._get_room_limits_and_step is not None:
            min_t, max_t, step = self._get_room_limits_and_step(entity_id)
        else:
            min_t, max_t = self._get_room_limits(entity_id)
            state = self.hass.states.get(entity_id)
            raw_step = state.attributes.get("target_temp_step") if state else None
            try:
                step = float(raw_step) if raw_step is not None else DEFAULT_TEMP_STEP
            except (TypeError, ValueError):
                step = DEFAULT_TEMP_STEP
        return align_temperature(temperature, min_t, max_t, step)

    def _compute_expected_target(self, active_slot: Any) -> tuple[bool, float | None]:
        """Compute expected (is_on, target_temperature) considering Away Eco Mode."""
        if self.config.get("away_enabled") and self._presence_known and self._is_away:
            if self.config.get("away_mode") == AWAY_MODE_OFF:
                return False, None
            return True, float(self.config.get("away_temperature", DEFAULT_AWAY_TEMP))

        if active_slot.action == ACTION_OFF:
            return False, None
        return True, active_slot.temperature

    async def async_evaluate_and_apply(
        self,
        *,
        now: datetime | None = None,
        force: bool = False,
        only_entity_id: str | None = None,
    ) -> list[str]:
        """Evaluate all enabled room schedules and dispatch commands when slots change."""
        if not self.config.get("enabled"):
            return []

        now_dt = dt_util.as_local(now) if now is not None else dt_util.now()
        self._refresh_presence_flag(immediate_confirm=False)
        away_active = (
            bool(self.config.get("away_enabled"))
            and self._presence_known
            and self._is_away
        )

        applied_entities: list[str] = []
        rooms_cfg: dict[str, dict[str, Any]] = self.config.get("rooms", {})
        snapshots = (
            self._get_all_room_snapshots()
            if self._get_all_room_snapshots is not None
            else {}
        )

        for entity_id in self._get_entity_ids():
            if only_entity_id and entity_id != only_entity_id:
                continue
            room_cfg = rooms_cfg.get(entity_id)
            if not room_cfg or not room_cfg.get("enabled"):
                if self._learner is not None:
                    self._learner.clear_true_radiant_latch(entity_id)
                continue

            resolved = resolve_active_slot(room_cfg, now_dt)
            if resolved is None:
                continue

            # Clear stale manual override when a new time slot starts
            override_key = self._manual_overrides.get(entity_id)
            if override_key is not None:
                if override_key == resolved.slot_key and not force:
                    if self._learner is not None:
                        self._learner.clear_true_radiant_latch(entity_id)
                    continue
                self._manual_overrides.pop(entity_id, None)

            if away_active:
                if self._learner is not None:
                    self._learner.clear_true_radiant_latch(entity_id)
                effective_key = f"AWAY:{self.config.get('away_mode')}:{self.config.get('away_temperature')}"
                want_on, want_temp = self._compute_expected_target(resolved.active_slot)
            else:
                tr_decision = None
                if self._learner is not None:
                    snap = snapshots.get(entity_id)
                    cur_temp = snap.current_temperature if snap is not None else None
                    is_heating = bool(snap.is_heating) if snap is not None else False
                    tr_decision = self._learner.evaluate_true_radiant_for_room(
                        entity_id,
                        resolved=resolved,
                        current_temp=cur_temp,
                        is_heating=is_heating,
                    )

                if tr_decision is not None:
                    effective_key = (
                        f"{tr_decision.mode.upper()}:{tr_decision.target_slot_key}"
                    )
                    want_on, want_temp = tr_decision.want_on, tr_decision.want_temp
                else:
                    effective_key = resolved.slot_key
                    want_on, want_temp = self._compute_expected_target(
                        resolved.active_slot
                    )

            if not force and self._last_applied_key.get(entity_id) == effective_key:
                continue

            await self._dispatch_room_target(entity_id, effective_key, want_on, want_temp)
            applied_entities.append(entity_id)

        self._on_update()
        return applied_entities

    async def _dispatch_room_target(
        self,
        entity_id: str,
        effective_key: str,
        want_on: bool,
        want_temp: float | None,
    ) -> None:
        if want_temp is not None:
            want_temp = self._align_room_target(entity_id, want_temp)
        self._last_commanded[entity_id] = {
            "key": effective_key,
            "on": want_on,
            "temp": want_temp,
            "ts": time.monotonic(),
        }
        self._last_applied_key[entity_id] = effective_key

        try:
            _LOGGER.info(
                "iTherm schedule dispatching %s: on=%s temp=%s (%s)",
                entity_id,
                want_on,
                want_temp,
                effective_key,
            )
            if not want_on:
                await self._apply_power(entity_id, False)
            elif want_temp is not None:
                await self._apply_temperature(entity_id, want_temp, True)
            else:
                await self._apply_power(entity_id, True)
        except Exception:  # pragma: no cover - defensive runtime guard
            _LOGGER.exception("Failed applying iTherm schedule for %s", entity_id)

    async def async_update_global_config(
        self,
        *,
        enabled: bool | None = None,
        away_enabled: bool | None = None,
        away_mode: str | None = None,
        away_temperature: float | None = None,
        away_delay_minutes: int | None = None,
        person_entities: list[str] | None = None,
        apply_now: bool = True,
    ) -> dict[str, Any]:
        """Update global schedule settings, persist to storage, and optionally apply."""
        if enabled is not None:
            self.config["enabled"] = bool(enabled)
        if away_enabled is not None:
            self.config["away_enabled"] = bool(away_enabled)
        if away_mode is not None and away_mode in (AWAY_MODE_ECO_TEMP, AWAY_MODE_OFF):
            self.config["away_mode"] = away_mode
        if away_temperature is not None:
            self.config["away_temperature"] = round(
                max(5.0, min(30.0, float(away_temperature))), 1
            )
        if away_delay_minutes is not None:
            self.config["away_delay_minutes"] = max(0, min(60, int(away_delay_minutes)))
        if person_entities is not None:
            self.config["person_entities"] = [
                str(p)
                for p in person_entities
                if isinstance(p, str) and p.startswith(("person.", "device_tracker."))
            ]
            self._subscribe_listeners()

        self._refresh_presence_flag(immediate_confirm=True)
        await self._store.async_save(self.config)
        self._on_update()

        if apply_now and self.config.get("enabled"):
            self._manual_overrides.clear()
            await self.async_evaluate_and_apply(force=True)
        return self.build_status_payload()

    async def async_update_room_schedule(
        self,
        entity_id: str,
        *,
        enabled: bool | None = None,
        split_weekend: bool | None = None,
        weekday: list[dict[str, Any]] | None = None,
        weekend: list[dict[str, Any]] | None = None,
        apply_now: bool = True,
    ) -> dict[str, Any]:
        """Update a single room's schedule, persist, and optionally apply immediately."""
        rooms = self.config.setdefault("rooms", {})
        current = dict(
            rooms.get(entity_id) or default_room_schedule(self._get_room_name(entity_id))
        )
        if enabled is not None:
            current["enabled"] = bool(enabled)
        if split_weekend is not None:
            current["split_weekend"] = bool(split_weekend)
        if weekday is not None:
            current["weekday"] = weekday
        if weekend is not None:
            current["weekend"] = weekend

        min_t, max_t = self._get_room_limits(entity_id)
        normalized = normalize_room_schedule(
            current,
            room_name=self._get_room_name(entity_id),
            min_temp=min_t,
            max_temp=max_t,
        )
        rooms[entity_id] = normalized
        self._manual_overrides.pop(entity_id, None)
        self._last_applied_key.pop(entity_id, None)

        await self._store.async_save(self.config)
        self._on_update()

        if apply_now and self.config.get("enabled") and normalized.get("enabled"):
            await self.async_evaluate_and_apply(force=True, only_entity_id=entity_id)
        return self.build_status_payload()

    async def async_clear_override(self, entity_id: str | None = None) -> None:
        """Clear manual override for one room (or all rooms) and immediately resume."""
        if entity_id:
            self._manual_overrides.pop(entity_id, None)
            self._last_applied_key.pop(entity_id, None)
        else:
            self._manual_overrides.clear()
            self._last_applied_key.clear()
        self._on_update()
        if self.config.get("enabled"):
            await self.async_evaluate_and_apply(force=True, only_entity_id=entity_id)

    def build_status_payload(self, now: datetime | None = None) -> dict[str, Any]:
        """Build JSON-serializable schedule status & config for overview sensor & card."""
        now_dt = dt_util.as_local(now) if now is not None else dt_util.now()
        global_enabled = bool(self.config.get("enabled", False))
        away_enabled = bool(self.config.get("away_enabled", False))
        away_active = global_enabled and away_enabled and self._presence_known and self._is_away

        rooms_payload: dict[str, Any] = {}
        upcoming_candidates: list[tuple[int, dict[str, Any]]] = []
        now_minutes = now_dt.hour * 60 + now_dt.minute

        for entity_id in self._get_entity_ids():
            room_cfg = self.config.get("rooms", {}).get(entity_id)
            if not room_cfg:
                room_cfg = default_room_schedule(self._get_room_name(entity_id))

            resolved = resolve_active_slot(room_cfg, now_dt)
            room_enabled = bool(room_cfg.get("enabled", False))
            override_paused = (
                resolved is not None
                and self._manual_overrides.get(entity_id) == resolved.slot_key
            )

            active_tr = (
                self._learner.get_active_decision(entity_id)
                if (
                    self._learner is not None
                    and global_enabled
                    and room_enabled
                    and not away_active
                    and not override_paused
                )
                else None
            )

            if not global_enabled or not room_enabled:
                effective_mode = "off"
            elif away_active:
                effective_mode = "away"
            elif override_paused:
                effective_mode = "override"
            elif active_tr is not None:
                effective_mode = active_tr.mode
            else:
                effective_mode = "scheduled"

            rooms_payload[entity_id] = {
                "enabled": room_enabled,
                "split_weekend": bool(room_cfg.get("split_weekend", True)),
                "weekday": list(room_cfg.get("weekday", [])),
                "weekend": list(room_cfg.get("weekend", [])),
                "effective_mode": effective_mode,
                "override_paused": override_paused,
                "true_radiant": active_tr.to_dict() if active_tr is not None else None,
                "active_slot": resolved.active_slot.to_dict() if resolved else None,
                "next_slot": (
                    resolved.next_slot.to_dict()
                    if resolved and resolved.next_slot
                    else None
                ),
                "next_change_time": resolved.next_change_time if resolved else None,
            }

            if (
                global_enabled
                and room_enabled
                and not away_active
                and resolved
                and resolved.next_slot
            ):
                delta_min = resolved.next_slot.minutes - now_minutes
                if delta_min <= 0:
                    delta_min += 1440
                upcoming_candidates.append(
                    (
                        delta_min,
                        {
                            "entity_id": entity_id,
                            "room_name": self._get_room_name(entity_id),
                            "time": resolved.next_slot.time,
                            "action": resolved.next_slot.action,
                            "temperature": resolved.next_slot.temperature,
                            "label": resolved.next_slot.label,
                        },
                    )
                )

        upcoming_candidates.sort(key=lambda pair: pair[0])
        next_event = upcoming_candidates[0][1] if upcoming_candidates else None

        all_persons = sorted(s.entity_id for s in self.hass.states.async_all("person"))
        enabled_rooms_count = sum(
            1 for r in rooms_payload.values() if r.get("enabled")
        )

        return {
            "enabled": global_enabled,
            "away_enabled": away_enabled,
            "away_mode": self.config.get("away_mode", AWAY_MODE_ECO_TEMP),
            "away_temperature": self.config.get("away_temperature", DEFAULT_AWAY_TEMP),
            "away_delay_minutes": int(
                self.config.get("away_delay_minutes", DEFAULT_AWAY_DELAY_MINUTES)
            ),
            "away_pending": self._away_pending,
            "person_entities": list(self.config.get("person_entities", [])),
            "available_persons": all_persons,
            "presence_known": self._presence_known,
            "is_away": self._is_away,
            "away_active": away_active,
            "enabled_rooms_count": enabled_rooms_count,
            "is_weekend_today": now_dt.weekday() >= 5,
            "next_event": next_event,
            "rooms": rooms_payload,
        }
