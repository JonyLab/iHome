"""Unified Nest-style learning runtime controller (True Radiant + Auto-Schedule)."""

from __future__ import annotations

from collections.abc import Awaitable, Callable
import copy
from datetime import datetime
import logging
import time
from typing import Any
import uuid

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

from .const import (
    DEFAULT_LEARNING_SENSITIVITY,
    DEFAULT_MAX_EARLY_OFF_MINUTES,
    DEFAULT_MAX_PREHEAT_MINUTES,
    DOMAIN,
    EVENT_SCHEDULE_LEARNED,
    LEARNING_SENSITIVITY_DAYS,
)
from .habit_learner import (
    MAX_HISTORY_RECORDS,
    LearnedChangeRecord,
    ManualHabitEvent,
    SuppressionRecord,
    build_suppression_for_change,
    cluster_habit_events,
    coalesce_manual_event,
    make_manual_event,
    propose_and_apply_cluster,
    prune_expired_suppressions,
    prune_old_events,
)
from .parser import RoomSnapshot, safe_float
from .schedule import ResolvedSlotInfo, default_room_schedule
from .thermal_model import (
    MODE_COASTING,
    MODE_PREHEATING,
    RoomThermalModel,
    ThermalEpisodeTracker,
    TrueRadiantDecision,
    evaluate_true_radiant,
    predict_cool_rate,
    predict_heat_rate,
)

_LOGGER = logging.getLogger(__name__)

STORAGE_VERSION = 1
_UNAVAILABLE_STATES = frozenset({"unavailable", "unknown", "none", ""})
_RECORD_ECHO_DEDUP_SECONDS = 6.0


def default_learning_config() -> dict[str, Any]:
    """Return conservative initial learning configuration."""
    return {
        "auto_schedule_enabled": False,
        "true_radiant_enabled": False,
        "early_off_enabled": True,
        "max_preheat_minutes": DEFAULT_MAX_PREHEAT_MINUTES,
        "max_early_off_minutes": DEFAULT_MAX_EARLY_OFF_MINUTES,
        "sensitivity": DEFAULT_LEARNING_SENSITIVITY,
        "weather_entity": None,
    }


class IThermLearner:
    """Orchestrates thermal inertia modeling, True Radiant control, and Auto-Schedule."""

    def __init__(
        self,
        hass: HomeAssistant,
        entry: ConfigEntry,
        *,
        get_entity_ids: Callable[[], list[str]],
        get_room_name: Callable[[str], str],
        get_room_limits_and_step: Callable[[str], tuple[float, float, float]],
        get_room_schedule: Callable[[str], dict[str, Any]],
        apply_learned_schedule: Callable[[str, dict[str, Any], bool], Awaitable[None]],
        on_update: Callable[[], None],
        monotonic_fn: Callable[[], float] | None = None,
    ) -> None:
        self.hass = hass
        self.entry = entry
        self._get_entity_ids = get_entity_ids
        self._get_room_name = get_room_name
        self._get_room_limits_and_step = get_room_limits_and_step
        self._get_room_schedule = get_room_schedule
        self._apply_learned_schedule = apply_learned_schedule
        self._on_update = on_update
        self._monotonic = monotonic_fn or time.monotonic

        self._store: Store[dict[str, Any]] = Store(
            hass, STORAGE_VERSION, f"{DOMAIN}_learning_{entry.entry_id}"
        )

        self.config: dict[str, Any] = default_learning_config()
        self._thermal_models: dict[str, RoomThermalModel] = {}
        self._trackers: dict[str, ThermalEpisodeTracker] = {}
        self._events: list[ManualHabitEvent] = []
        self._history: list[LearnedChangeRecord] = []
        self._suppressions: list[SuppressionRecord] = []

        # Runtime True Radiant latch state & echo deduplication
        self._latched_preheat: dict[str, str] = {}
        self._latched_coast: dict[str, str] = {}
        self._active_decisions: dict[str, TrueRadiantDecision] = {}
        self._last_recorded: dict[str, tuple[float, str, float | None]] = {}

    async def async_start(self) -> None:
        """Load persisted thermal models, habit events, and change history."""
        stored = await self._store.async_load()
        if isinstance(stored, dict):
            self._load_state(stored)

        for eid in self._get_entity_ids():
            self._get_or_create_model(eid)
        self._on_update()

    def async_stop(self) -> None:
        """Clear runtime latches on unload."""
        self._latched_preheat.clear()
        self._latched_coast.clear()
        self._active_decisions.clear()
        self._last_recorded.clear()

    def _load_state(self, raw: dict[str, Any]) -> None:
        cfg = raw.get("config")
        if isinstance(cfg, dict):
            self.config = self._normalize_config(cfg)

        raw_models = raw.get("thermal_models")
        if isinstance(raw_models, dict):
            for eid, mdata in raw_models.items():
                if isinstance(eid, str):
                    self._thermal_models[eid] = RoomThermalModel.from_dict(mdata)

        raw_events = raw.get("events")
        if isinstance(raw_events, list):
            loaded_events: list[ManualHabitEvent] = []
            for item in raw_events:
                ev = ManualHabitEvent.from_dict(item)
                if ev is not None:
                    loaded_events.append(ev)
            self._events = loaded_events

        raw_history = raw.get("history")
        if isinstance(raw_history, list):
            loaded_hist: list[LearnedChangeRecord] = []
            for item in raw_history:
                rec = LearnedChangeRecord.from_dict(item)
                if rec is not None:
                    loaded_hist.append(rec)
            self._history = loaded_hist[-MAX_HISTORY_RECORDS:]

        raw_sups = raw.get("suppressions")
        if isinstance(raw_sups, list):
            loaded_sups: list[SuppressionRecord] = []
            for item in raw_sups:
                sup = SuppressionRecord.from_dict(item)
                if sup is not None:
                    loaded_sups.append(sup)
            self._suppressions = loaded_sups

    def _normalize_config(self, raw: dict[str, Any]) -> dict[str, Any]:
        base = default_learning_config()
        base["auto_schedule_enabled"] = bool(raw.get("auto_schedule_enabled", False))
        base["true_radiant_enabled"] = bool(raw.get("true_radiant_enabled", False))
        base["early_off_enabled"] = bool(raw.get("early_off_enabled", True))
        try:
            mp = int(raw.get("max_preheat_minutes", DEFAULT_MAX_PREHEAT_MINUTES))
        except (TypeError, ValueError):
            mp = DEFAULT_MAX_PREHEAT_MINUTES
        base["max_preheat_minutes"] = max(30, min(240, mp))

        try:
            me = int(raw.get("max_early_off_minutes", DEFAULT_MAX_EARLY_OFF_MINUTES))
        except (TypeError, ValueError):
            me = DEFAULT_MAX_EARLY_OFF_MINUTES
        base["max_early_off_minutes"] = max(10, min(60, me))

        sens = str(raw.get("sensitivity", DEFAULT_LEARNING_SENSITIVITY)).strip().lower()
        if sens not in LEARNING_SENSITIVITY_DAYS:
            sens = DEFAULT_LEARNING_SENSITIVITY
        base["sensitivity"] = sens

        we = raw.get("weather_entity")
        if isinstance(we, str) and we.strip().startswith(("weather.", "sensor.")):
            base["weather_entity"] = we.strip()
        else:
            base["weather_entity"] = None
        return base

    async def _async_save(self) -> None:
        payload = {
            "config": dict(self.config),
            "thermal_models": {
                eid: model.to_dict() for eid, model in self._thermal_models.items()
            },
            "events": [ev.to_dict() for ev in self._events],
            "history": [rec.to_dict() for rec in self._history[-MAX_HISTORY_RECORDS:]],
            "suppressions": [sup.to_dict() for sup in self._suppressions],
        }
        await self._store.async_save(payload)

    def _schedule_task(self, coro: Awaitable[Any]) -> None:
        if hasattr(self.hass, "async_create_task"):
            self.hass.async_create_task(coro)
        else:  # pragma: no cover - fallback for minimal test harnesses
            import asyncio

            asyncio.ensure_future(coro)

    def _get_or_create_model(self, entity_id: str) -> RoomThermalModel:
        model = self._thermal_models.get(entity_id)
        if model is None:
            model = RoomThermalModel()
            self._thermal_models[entity_id] = model
        return model

    def _get_or_create_tracker(self, entity_id: str) -> ThermalEpisodeTracker:
        tracker = self._trackers.get(entity_id)
        if tracker is None:
            tracker = ThermalEpisodeTracker()
            self._trackers[entity_id] = tracker
        return tracker

    @property
    def auto_schedule_enabled(self) -> bool:
        return bool(self.config.get("auto_schedule_enabled", False))

    @property
    def true_radiant_enabled(self) -> bool:
        return bool(self.config.get("true_radiant_enabled", False))

    def get_outdoor_temperature(self) -> tuple[float | None, str | None]:
        """Resolve live outdoor temperature from configured or auto-discovered weather entity."""
        configured = self.config.get("weather_entity")
        if isinstance(configured, str) and configured:
            temp = self._read_outdoor_from_entity(configured)
            if temp is not None:
                return temp, configured

        if hasattr(self.hass.states, "async_all"):
            weather_states = sorted(
                self.hass.states.async_all("weather"),
                key=lambda s: s.entity_id,
            )
            for st in weather_states:
                if str(st.state).strip().lower() in _UNAVAILABLE_STATES:
                    continue
                temp = safe_float(st.attributes.get("temperature"), precision=1)
                if temp is not None:
                    return temp, st.entity_id

        return None, configured if isinstance(configured, str) else None

    def _read_outdoor_from_entity(self, entity_id: str) -> float | None:
        st = self.hass.states.get(entity_id)
        if st is None or str(st.state).strip().lower() in _UNAVAILABLE_STATES:
            return None
        if entity_id.startswith("weather."):
            return safe_float(st.attributes.get("temperature"), precision=1)
        return safe_float(st.state, precision=1)

    async def async_observe_minute(
        self,
        now: datetime,
        room_snapshots: dict[str, RoomSnapshot],
    ) -> bool:
        """Silently collect thermal inertia observations across all tracked rooms."""
        local_now = dt_util.as_local(now)
        outdoor_temp, _ = self.get_outdoor_temperature()
        any_updated = False

        for eid in self._get_entity_ids():
            snap = room_snapshots.get(eid)
            if snap is None or not snap.available:
                continue
            model = self._get_or_create_model(eid)
            tracker = self._get_or_create_tracker(eid)
            changed = tracker.observe(
                model,
                now=local_now,
                current_temp=snap.current_temperature,
                target_temp=snap.target_temperature,
                is_on=snap.is_on,
                is_heating=snap.is_heating,
                outdoor_temp=outdoor_temp,
            )
            if changed:
                any_updated = True
                _LOGGER.info(
                    "iTherm thermal model updated for %s: heat_rate=%.2f°C/h, lag=%.0fmin, overshoot=%.2f°C, samples=%d",
                    eid,
                    model.heat_rate_base,
                    model.heat_lag_minutes,
                    model.overshoot_temp,
                    model.heat_samples,
                )

        if any_updated:
            await self._async_save()
            self._on_update()
        return any_updated

    def evaluate_true_radiant_for_room(
        self,
        entity_id: str,
        *,
        resolved: ResolvedSlotInfo | None,
        current_temp: float | None,
        is_heating: bool,
    ) -> TrueRadiantDecision | None:
        """Evaluate True Radiant Early-On / Early-Off decision and update latches."""
        if not self.true_radiant_enabled:
            self.clear_true_radiant_latch(entity_id)
            return None

        model = self._get_or_create_model(entity_id)
        outdoor_temp, _ = self.get_outdoor_temperature()
        decision = evaluate_true_radiant(
            resolved=resolved,
            current_temp=current_temp,
            is_heating=is_heating,
            model=model,
            outdoor_temp=outdoor_temp,
            early_off_enabled=bool(self.config.get("early_off_enabled", True)),
            max_preheat_minutes=int(
                self.config.get("max_preheat_minutes", DEFAULT_MAX_PREHEAT_MINUTES)
            ),
            max_early_off_minutes=int(
                self.config.get("max_early_off_minutes", DEFAULT_MAX_EARLY_OFF_MINUTES)
            ),
            latched_preheat_key=self._latched_preheat.get(entity_id),
            latched_coast_key=self._latched_coast.get(entity_id),
        )

        if decision is None:
            self.clear_true_radiant_latch(entity_id)
            return None

        if decision.mode == MODE_PREHEATING:
            self._latched_preheat[entity_id] = decision.target_slot_key
            self._latched_coast.pop(entity_id, None)
        elif decision.mode == MODE_COASTING:
            self._latched_coast[entity_id] = decision.target_slot_key
            self._latched_preheat.pop(entity_id, None)

        self._active_decisions[entity_id] = decision
        return decision

    def clear_true_radiant_latch(self, entity_id: str | None = None) -> None:
        if entity_id is None:
            self._latched_preheat.clear()
            self._latched_coast.clear()
            self._active_decisions.clear()
        else:
            self._latched_preheat.pop(entity_id, None)
            self._latched_coast.pop(entity_id, None)
            self._active_decisions.pop(entity_id, None)

    def get_active_decision(self, entity_id: str) -> TrueRadiantDecision | None:
        return self._active_decisions.get(entity_id)

    def record_manual_action_bg(
        self,
        entity_id: str,
        *,
        action: str,
        temperature: float | None,
        source: str = "ha_climate",
        now: datetime | None = None,
        is_away: bool = False,
    ) -> None:
        """Schedule manual habit recording from synchronous HA state-change callbacks."""
        self._schedule_task(
            self.async_record_manual_action(
                entity_id,
                action=action,
                temperature=temperature,
                source=source,
                now=now,
                is_away=is_away,
            )
        )

    async def async_record_manual_action(
        self,
        entity_id: str,
        *,
        action: str,
        temperature: float | None,
        source: str = "service",
        now: datetime | None = None,
        is_away: bool = False,
    ) -> list[LearnedChangeRecord]:
        """Record a genuine manual user change and auto-evolve schedule when patterns mature."""
        if entity_id not in set(self._get_entity_ids()):
            return []
        if is_away:
            return []

        norm_action = "off" if str(action).lower() == "off" else "heat"
        norm_temp = (
            round(float(temperature), 1)
            if (norm_action == "heat" and temperature is not None)
            else None
        )
        if norm_action == "heat" and norm_temp is None:
            return []

        # Deduplicate rapid state-echo right after a direct service or panel callback
        now_mono = self._monotonic()
        prev = self._last_recorded.get(entity_id)
        if prev is not None:
            prev_ts, prev_action, prev_temp = prev
            same_temp = (prev_temp is None and norm_temp is None) or (
                prev_temp is not None
                and norm_temp is not None
                and abs(prev_temp - norm_temp) < 0.05
            )
            if (
                (now_mono - prev_ts) < _RECORD_ECHO_DEDUP_SECONDS
                and prev_action == norm_action
                and same_temp
            ):
                return []

        self._last_recorded[entity_id] = (now_mono, norm_action, norm_temp)

        local_now = dt_util.as_local(now) if now is not None else dt_util.now()
        self._events = prune_old_events(self._events, local_now)
        self._suppressions = prune_expired_suppressions(self._suppressions, local_now)

        event = make_manual_event(
            entity_id=entity_id,
            now=local_now,
            action=norm_action,
            temperature=norm_temp,
            source=source,
        )
        coalesce_manual_event(self._events, event)

        applied_records: list[LearnedChangeRecord] = []
        if self.auto_schedule_enabled:
            applied_records = await self._async_evaluate_room_habits(
                entity_id, now=local_now
            )

        await self._async_save()
        self._on_update()
        return applied_records

    async def _async_evaluate_room_habits(
        self,
        entity_id: str,
        *,
        now: datetime,
    ) -> list[LearnedChangeRecord]:
        room_sched = self._get_room_schedule(entity_id)
        if not isinstance(room_sched, dict):
            room_sched = default_room_schedule(self._get_room_name(entity_id))

        min_t, max_t, step = self._get_room_limits_and_step(entity_id)
        sens = str(self.config.get("sensitivity", DEFAULT_LEARNING_SENSITIVITY))
        req_days = LEARNING_SENSITIVITY_DAYS.get(sens, 3)

        ready, _forming = cluster_habit_events(
            self._events,
            entity_id=entity_id,
            split_weekend=bool(room_sched.get("split_weekend", True)),
            now=now,
            required_days=req_days,
            min_temp=min_t,
            max_temp=max_t,
            temp_step=step,
            suppressions=self._suppressions,
        )

        if not ready:
            return []

        applied: list[LearnedChangeRecord] = []
        event_by_id = {ev.id: ev for ev in self._events}
        current_sched = copy.deepcopy(room_sched)
        room_name = self._get_room_name(entity_id)

        for cluster in ready:
            proposal = propose_and_apply_cluster(
                current_sched,
                cluster,
                room_name=room_name,
                min_temp=min_t,
                max_temp=max_t,
            )
            # Mark events consumed whether applied or already satisfied
            for eid_ev in cluster.event_ids:
                if eid_ev in event_by_id:
                    event_by_id[eid_ev].consumed = True

            if proposal is None:
                continue

            updated_sched, change_type, after_slot, summary = proposal
            before_snapshot = copy.deepcopy(current_sched)

            await self._apply_learned_schedule(entity_id, updated_sched, False)
            current_sched = copy.deepcopy(updated_sched)

            record = LearnedChangeRecord(
                id=f"chg_{uuid.uuid4().hex[:10]}",
                timestamp=now.isoformat(),
                entity_id=entity_id,
                room_name=room_name,
                day_group=cluster.day_group,
                change_type=change_type,
                summary=summary,
                before_schedule=before_snapshot,
                after_slot=after_slot,
                sample_days=cluster.distinct_days,
                undone=False,
                event_ids=list(cluster.event_ids),
            )
            self._history.append(record)
            self._history = self._history[-MAX_HISTORY_RECORDS:]
            applied.append(record)

            _LOGGER.info("iTherm Auto-Schedule learned & applied: %s", summary)
            if hasattr(self.hass, "bus") and hasattr(self.hass.bus, "async_fire"):
                self.hass.bus.async_fire(
                    EVENT_SCHEDULE_LEARNED,
                    {
                        "change_id": record.id,
                        "entity_id": entity_id,
                        "room_name": room_name,
                        "summary": summary,
                        "after_slot": after_slot,
                    },
                )

        return applied

    async def async_update_config(
        self,
        *,
        auto_schedule_enabled: bool | None = None,
        true_radiant_enabled: bool | None = None,
        early_off_enabled: bool | None = None,
        max_preheat_minutes: int | None = None,
        max_early_off_minutes: int | None = None,
        sensitivity: str | None = None,
        weather_entity: str | None = None,
        clear_weather_entity: bool = False,
    ) -> dict[str, Any]:
        """Update learning configuration and persist."""
        if auto_schedule_enabled is not None:
            self.config["auto_schedule_enabled"] = bool(auto_schedule_enabled)
        if true_radiant_enabled is not None:
            self.config["true_radiant_enabled"] = bool(true_radiant_enabled)
            if not self.config["true_radiant_enabled"]:
                self.clear_true_radiant_latch()
        if early_off_enabled is not None:
            self.config["early_off_enabled"] = bool(early_off_enabled)
            if not self.config["early_off_enabled"]:
                self._latched_coast.clear()
        if max_preheat_minutes is not None:
            self.config["max_preheat_minutes"] = max(
                30, min(240, int(max_preheat_minutes))
            )
        if max_early_off_minutes is not None:
            self.config["max_early_off_minutes"] = max(
                10, min(60, int(max_early_off_minutes))
            )
        if sensitivity is not None:
            sens = str(sensitivity).strip().lower()
            if sens in LEARNING_SENSITIVITY_DAYS:
                self.config["sensitivity"] = sens
        if clear_weather_entity:
            self.config["weather_entity"] = None
        elif weather_entity is not None:
            cleaned = str(weather_entity).strip()
            self.config["weather_entity"] = (
                cleaned if cleaned.startswith(("weather.", "sensor.")) else None
            )

        # If Auto-Schedule was just enabled, immediately evaluate accumulated habits
        if auto_schedule_enabled is True:
            now = dt_util.now()
            for eid in self._get_entity_ids():
                await self._async_evaluate_room_habits(eid, now=now)

        await self._async_save()
        self._on_update()
        return self.build_status_payload()

    async def async_undo_learned_change(
        self,
        *,
        change_id: str | None = None,
        entity_id: str | None = None,
        now: datetime | None = None,
    ) -> LearnedChangeRecord | None:
        """Undo an auto-learned schedule change and suppress re-learning for 14 days."""
        target: LearnedChangeRecord | None = None
        if change_id:
            for rec in reversed(self._history):
                if rec.id == change_id and not rec.undone:
                    target = rec
                    break
        else:
            for rec in reversed(self._history):
                if rec.undone:
                    continue
                if entity_id and rec.entity_id != entity_id:
                    continue
                target = rec
                break

        if target is None:
            return None

        local_now = dt_util.as_local(now) if now is not None else dt_util.now()
        await self._apply_learned_schedule(
            target.entity_id, copy.deepcopy(target.before_schedule), True
        )
        target.undone = True
        self._suppressions.append(build_suppression_for_change(target, local_now))
        self._suppressions = prune_expired_suppressions(self._suppressions, local_now)
        self.clear_true_radiant_latch(target.entity_id)

        _LOGGER.info("iTherm Auto-Schedule undone: %s (%s)", target.summary, target.id)
        await self._async_save()
        self._on_update()
        return target

    async def async_reset_learning(
        self,
        *,
        scope: str = "all",
        entity_id: str | None = None,
    ) -> dict[str, Any]:
        """Reset thermal inertia models and/or habit learning data."""
        norm_scope = str(scope or "all").strip().lower()
        if norm_scope not in ("thermal", "habits", "all"):
            norm_scope = "all"

        if norm_scope in ("thermal", "all"):
            if entity_id:
                self._thermal_models[entity_id] = RoomThermalModel()
                if entity_id in self._trackers:
                    self._trackers[entity_id].reset()
                self.clear_true_radiant_latch(entity_id)
            else:
                self._thermal_models = {
                    eid: RoomThermalModel() for eid in self._get_entity_ids()
                }
                for tracker in self._trackers.values():
                    tracker.reset()
                self.clear_true_radiant_latch()

        if norm_scope in ("habits", "all"):
            if entity_id:
                self._events = [e for e in self._events if e.entity_id != entity_id]
                self._history = [h for h in self._history if h.entity_id != entity_id]
                self._suppressions = [
                    s for s in self._suppressions if s.entity_id != entity_id
                ]
            else:
                self._events.clear()
                self._history.clear()
                self._suppressions.clear()

        await self._async_save()
        self._on_update()
        return self.build_status_payload()

    def build_status_payload(
        self,
        now: datetime | None = None,
        room_snapshots: dict[str, RoomSnapshot] | None = None,
    ) -> dict[str, Any]:
        """Build JSON-serializable learning status payload for overview sensor & card."""
        local_now = dt_util.as_local(now) if now is not None else dt_util.now()
        outdoor_temp, resolved_weather_entity = self.get_outdoor_temperature()
        sens = str(self.config.get("sensitivity", DEFAULT_LEARNING_SENSITIVITY))
        req_days = LEARNING_SENSITIVITY_DAYS.get(sens, 3)

        available_weather: list[str] = []
        if hasattr(self.hass.states, "async_all"):
            available_weather = sorted(
                s.entity_id for s in self.hass.states.async_all("weather")
            )

        rooms_payload: dict[str, Any] = {}
        forming_all: list[dict[str, Any]] = []

        for eid in self._get_entity_ids():
            model = self._get_or_create_model(eid)
            snap = room_snapshots.get(eid) if room_snapshots else None
            cur_temp = snap.current_temperature if snap else None
            eff_heat = predict_heat_rate(model, cur_temp, outdoor_temp)
            eff_cool = predict_cool_rate(model, cur_temp, outdoor_temp)

            room_sched = self._get_room_schedule(eid)
            split_weekend = bool(
                room_sched.get("split_weekend", True)
                if isinstance(room_sched, dict)
                else True
            )
            min_t, max_t, step = self._get_room_limits_and_step(eid)
            _ready, forming = cluster_habit_events(
                self._events,
                entity_id=eid,
                split_weekend=split_weekend,
                now=local_now,
                required_days=req_days,
                min_temp=min_t,
                max_temp=max_t,
                temp_step=step,
                suppressions=self._suppressions,
            )

            room_name = self._get_room_name(eid)
            forming_dicts = [
                {**c.to_dict(), "room_name": room_name} for c in forming[:3]
            ]
            forming_all.extend(forming_dicts)

            decision = self._active_decisions.get(eid)
            rooms_payload[eid] = {
                "room_name": room_name,
                "thermal": {
                    **model.to_dict(),
                    "effective_heat_rate": eff_heat,
                    "effective_cool_rate": eff_cool,
                },
                "true_radiant": decision.to_dict() if decision else None,
                "forming_habits": forming_dicts,
                "manual_events_count": sum(
                    1 for e in self._events if e.entity_id == eid and not e.consumed
                ),
            }

        recent_changes: list[dict[str, Any]] = []
        for rec in reversed(self._history[-10:]):
            recent_changes.append(
                {
                    "id": rec.id,
                    "timestamp": rec.timestamp,
                    "entity_id": rec.entity_id,
                    "room_name": rec.room_name,
                    "day_group": rec.day_group,
                    "change_type": rec.change_type,
                    "summary": rec.summary,
                    "after_slot": rec.after_slot,
                    "sample_days": rec.sample_days,
                    "undone": rec.undone,
                    "can_undo": not rec.undone,
                }
            )

        return {
            "auto_schedule_enabled": self.auto_schedule_enabled,
            "true_radiant_enabled": self.true_radiant_enabled,
            "early_off_enabled": bool(self.config.get("early_off_enabled", True)),
            "max_preheat_minutes": int(
                self.config.get("max_preheat_minutes", DEFAULT_MAX_PREHEAT_MINUTES)
            ),
            "max_early_off_minutes": int(
                self.config.get("max_early_off_minutes", DEFAULT_MAX_EARLY_OFF_MINUTES)
            ),
            "sensitivity": sens,
            "required_days": req_days,
            "weather_entity": resolved_weather_entity,
            "configured_weather_entity": self.config.get("weather_entity"),
            "available_weather_entities": available_weather,
            "outdoor_temperature": outdoor_temp,
            "forming_habits": forming_all[:6],
            "recent_changes": recent_changes,
            "active_suppressions_count": len(
                prune_expired_suppressions(self._suppressions, local_now)
            ),
            "rooms": rooms_payload,
        }
