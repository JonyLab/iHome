"""Runtime air quality & time-slot automation engine with hysteresis and dual-adapter control."""

from __future__ import annotations

from copy import deepcopy
from dataclasses import dataclass
from datetime import datetime, timedelta
import logging
from typing import Any

from homeassistant.core import HomeAssistant
from homeassistant.helpers.event import async_track_time_change
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

from .automation import (
    compute_next_slot_change,
    effective_slot_thresholds,
    resolve_active_slot,
    validate_automation_config,
    validate_room_rule,
)
from .const import (
    CLEAN_ACTION_SLEEP,
    CONTROL_TYPE_FAN,
    CONTROL_TYPE_SWITCH_SELECT,
    PRESET_SLEEP_CANDIDATES,
    SLOT_STRATEGY_ALWAYS_ON,
    SLOT_STRATEGY_AUTO_QUALITY,
    SLOT_STRATEGY_OFF,
    STORAGE_KEY_PREFIX,
    STORAGE_VERSION,
)
from .parser import resolve_preset_mode, sanitize_sensor_value

_LOGGER = logging.getLogger(__name__)

# Ignore state-change echoes right after iAir issues a command
COMMAND_GRACE_SECONDS = 18


def _as_local(now: datetime | None = None) -> datetime:
    """Always evaluate time-slot schedules in Home Assistant's local timezone."""
    dt = now if now is not None else dt_util.now()
    if dt.tzinfo is not None:
        try:
            return dt_util.as_local(dt)
        except Exception:  # noqa: BLE001
            return dt
    return dt


@dataclass
class RoomRuntimeState:
    above_since: datetime | None = None
    below_since: datetime | None = None
    last_slot_index: int | None = None
    override_until: datetime | None = None
    override_slot_index: int | None = None
    last_command_at: datetime | None = None
    expected_on: bool | None = None
    expected_preset: str | None = None
    in_clean_standby: bool = False
    last_action: str | None = None


async def async_apply_purifier_control(
    hass: HomeAssistant,
    room: dict[str, Any],
    *,
    turn_on: bool | None = None,
    preset_mode: str | None = None,
) -> None:
    """Control either a standard fan.* purifier (5S) or MIoT switch+select purifier (4 Lite)."""
    control_type = room.get("control_type")
    available_modes = room.get("preset_modes") or []
    resolved_preset = (
        resolve_preset_mode(preset_mode, available_modes) if preset_mode else None
    )

    if control_type == CONTROL_TYPE_FAN:
        fan_eid = room.get("fan_entity")
        if not fan_eid:
            return
        if turn_on is False:
            await hass.services.async_call(
                "fan", "turn_off", {"entity_id": fan_eid}, blocking=True
            )
            return
        if turn_on is True or (preset_mode and not room.get("is_on")):
            await hass.services.async_call(
                "fan", "turn_on", {"entity_id": fan_eid}, blocking=True
            )
        if resolved_preset:
            await hass.services.async_call(
                "fan",
                "set_preset_mode",
                {"entity_id": fan_eid, "preset_mode": resolved_preset},
                blocking=True,
            )
        return

    if control_type == CONTROL_TYPE_SWITCH_SELECT:
        switch_eid = room.get("switch_entity")
        mode_eid = room.get("mode_entity")
        if not switch_eid:
            return
        if turn_on is False:
            await hass.services.async_call(
                "switch", "turn_off", {"entity_id": switch_eid}, blocking=True
            )
            return
        if turn_on is True or (preset_mode and not room.get("is_on")):
            await hass.services.async_call(
                "switch", "turn_on", {"entity_id": switch_eid}, blocking=True
            )
        if resolved_preset and mode_eid:
            await hass.services.async_call(
                "select",
                "select_option",
                {"entity_id": mode_eid, "option": resolved_preset},
                blocking=True,
            )


class IAirAutomationEngine:
    """Persistent air quality + time-slot automation engine for iAir."""

    def __init__(
        self,
        hass: HomeAssistant,
        entry_id: str,
        rooms_cfg: list[dict[str, Any]],
        on_update: Any = None,
    ) -> None:
        self.hass = hass
        self.entry_id = entry_id
        self._rooms_cfg = list(rooms_cfg)
        self._on_update = on_update
        self._store = Store(hass, STORAGE_VERSION, f"{STORAGE_KEY_PREFIX}_{entry_id}")
        self._config: dict[str, Any] = validate_automation_config(None, self._rooms_cfg)
        self._runtime: dict[str, RoomRuntimeState] = {}
        self._unsub_tick: Any = None

    @property
    def config(self) -> dict[str, Any]:
        return deepcopy(self._config)

    @property
    def enabled(self) -> bool:
        return bool(self._config.get("enabled", True))

    async def async_load(self) -> None:
        """Load saved rules from HA .storage."""
        stored = await self._store.async_load()
        self._config = validate_automation_config(stored, self._rooms_cfg)

    async def async_save(self) -> None:
        """Persist rules to HA .storage."""
        await self._store.async_save(self._config)

    async def async_start(self) -> None:
        """Start 1-minute local-time periodic evaluation."""
        await self.async_load()
        if self._unsub_tick is None:
            self._unsub_tick = async_track_time_change(
                self.hass,
                self._handle_minute_tick,
                second=5,
            )

    def async_stop(self) -> None:
        """Cancel periodic tick listener."""
        if self._unsub_tick is not None:
            self._unsub_tick()
            self._unsub_tick = None

    async def _handle_minute_tick(self, now: datetime) -> None:
        if self._on_update is not None:
            await self._on_update(now)

    def _state(self, room_id: str) -> RoomRuntimeState:
        st = self._runtime.get(room_id)
        if st is None:
            st = RoomRuntimeState()
            self._runtime[room_id] = st
        return st

    def mark_manual_action(
        self,
        room_id: str,
        *,
        is_on: bool | None = None,
        preset_mode: str | None = None,
        now: datetime | None = None,
    ) -> None:
        """Pause automation for room_id after explicit user control."""
        local_now = _as_local(now)
        rule = self._config.get("rooms", {}).get(room_id)
        if not rule:
            return
        st = self._state(room_id)
        _, slot_idx = resolve_active_slot(rule, local_now)
        hold_minutes = int(self._config.get("override_hold_minutes", 120))
        st.override_until = local_now + timedelta(minutes=hold_minutes)
        st.override_slot_index = slot_idx
        st.above_since = None
        st.below_since = None
        st.in_clean_standby = False
        if is_on is not None:
            st.expected_on = is_on
        if preset_mode is not None:
            st.expected_preset = preset_mode
        st.last_command_at = local_now
        st.last_action = "手动控制 · 已暂停自动托管"

    def clear_manual_override(self, room_id: str) -> None:
        """Resume automatic control immediately for room_id."""
        st = self._state(room_id)
        st.override_until = None
        st.override_slot_index = None
        st.above_since = None
        st.below_since = None
        st.last_action = "已恢复自动托管"

    async def async_set_global_enabled(
        self,
        enabled: bool,
        *,
        override_hold_minutes: int | None = None,
    ) -> None:
        self._config["enabled"] = bool(enabled)
        if override_hold_minutes is not None:
            self._config["override_hold_minutes"] = max(15, min(720, int(override_hold_minutes)))
        await self.async_save()

    async def async_update_room_rule(
        self,
        room_id: str,
        patch: dict[str, Any],
    ) -> dict[str, Any]:
        """Merge partial updates into a room rule, validate, and persist."""
        room_name = ""
        for cfg in self._rooms_cfg:
            if cfg["id"] == room_id:
                room_name = cfg.get("name", "")
                break
        current = deepcopy(self._config.get("rooms", {}).get(room_id) or {})
        current.update({k: v for k, v in patch.items() if v is not None})
        validated = validate_room_rule(current, room_name)
        self._config.setdefault("rooms", {})[room_id] = validated
        # Reset debounce timers & clear manual override when user saves new rule
        st = self._state(room_id)
        st.above_since = None
        st.below_since = None
        st.override_until = None
        st.override_slot_index = None
        await self.async_save()
        return deepcopy(validated)

    def _detect_external_manual_change(
        self,
        room: dict[str, Any],
        st: RoomRuntimeState,
        local_now: datetime,
    ) -> None:
        """Detect changes made via physical button or Mi Home app outside iAir grace period."""
        if st.expected_on is None:
            return
        if st.last_command_at and (local_now - st.last_command_at).total_seconds() < COMMAND_GRACE_SECONDS:
            return
        power_changed = bool(room.get("is_on")) != bool(st.expected_on)
        preset_changed = (
            bool(room.get("is_on"))
            and st.expected_preset is not None
            and room.get("preset_mode") is not None
            and room.get("preset_mode") != st.expected_preset
        )
        if power_changed or preset_changed:
            _LOGGER.debug(
                "iAir detected external manual change on %s (on: %s->%s, mode: %s->%s)",
                room["room_id"],
                st.expected_on,
                room.get("is_on"),
                st.expected_preset,
                room.get("preset_mode"),
            )
            self.mark_manual_action(
                room["room_id"],
                is_on=bool(room.get("is_on")),
                preset_mode=room.get("preset_mode"),
                now=local_now,
            )

    def _is_in_override(self, st: RoomRuntimeState, slot_idx: int | None, local_now: datetime) -> bool:
        if st.override_until is None:
            return False
        # Auto-resume when entering a new time slot OR when override hold expires
        if slot_idx is not None and st.override_slot_index is not None and slot_idx != st.override_slot_index:
            st.override_until = None
            st.override_slot_index = None
            return False
        if local_now >= st.override_until:
            st.override_until = None
            st.override_slot_index = None
            return False
        return True

    async def async_evaluate_rooms(
        self,
        rooms: list[dict[str, Any]],
        *,
        now: datetime | None = None,
        dry_run: bool = False,
    ) -> list[dict[str, Any]]:
        """Evaluate all purifier rooms against air quality & time-slot rules and execute actions."""
        local_now = _as_local(now)
        actions: list[dict[str, Any]] = []

        if not self.enabled:
            return actions

        for room in rooms:
            if not room.get("has_purifier") or not room.get("available"):
                continue
            rid = room["room_id"]
            rule = self._config.get("rooms", {}).get(rid)
            if not rule or not rule.get("enabled", True):
                continue

            st = self._state(rid)
            slot, slot_idx = resolve_active_slot(rule, local_now)

            # Detect external manual changes before evaluating automation
            self._detect_external_manual_change(room, st, local_now)

            # If paused by manual override, skip until next slot boundary or hold timeout
            if self._is_in_override(st, slot_idx, local_now):
                st.last_slot_index = slot_idx
                continue

            if slot is None:
                continue

            strategy = slot.get("strategy", SLOT_STRATEGY_AUTO_QUALITY)
            desired_preset = resolve_preset_mode(
                slot.get("preset"), room.get("preset_modes") or []
            )
            sleep_preset = resolve_preset_mode(
                PRESET_SLEEP_CANDIDATES[0], room.get("preset_modes") or []
            )
            slot_changed = st.last_slot_index is not None and st.last_slot_index != slot_idx
            st.last_slot_index = slot_idx

            is_on = bool(room.get("is_on"))
            cur_preset = room.get("preset_mode")

            # Strategy 1: Time window OFF (keep purifier off during quiet/unoccupied window)
            if strategy == SLOT_STRATEGY_OFF:
                st.above_since = None
                st.below_since = None
                st.in_clean_standby = False
                if is_on:
                    actions.append({"room_id": rid, "turn_on": False, "reason": f"时段「{slot['label']}」自动关机"})
                    if not dry_run:
                        await async_apply_purifier_control(self.hass, room, turn_on=False)
                        st.last_command_at = local_now
                        st.expected_on = False
                        st.last_action = f"时段「{slot['label']}」已关机"
                continue

            # Strategy 2: Time window ALWAYS ON (scheduled purification)
            if strategy == SLOT_STRATEGY_ALWAYS_ON:
                st.above_since = None
                st.below_since = None
                st.in_clean_standby = False
                need_power = not is_on
                need_mode = desired_preset is not None and cur_preset != desired_preset
                if need_power or need_mode:
                    actions.append(
                        {
                            "room_id": rid,
                            "turn_on": True if need_power else None,
                            "preset_mode": desired_preset,
                            "reason": f"时段「{slot['label']}」定时净化",
                        }
                    )
                    if not dry_run:
                        await async_apply_purifier_control(
                            self.hass,
                            room,
                            turn_on=True if need_power else None,
                            preset_mode=desired_preset,
                        )
                        st.last_command_at = local_now
                        st.expected_on = True
                        if desired_preset:
                            st.expected_preset = desired_preset
                        st.last_action = f"时段「{slot['label']}」定时开启"
                continue

            # Strategy 3: Auto by air quality + hysteresis + time-slot preset
            pm25 = sanitize_sensor_value("pm25", room.get("pm25"))
            hcho = sanitize_sensor_value("hcho", room.get("hcho"))
            pm25_on, pm25_off = effective_slot_thresholds(rule, slot)
            hcho_on = float(rule.get("hcho_on", 0.08))
            hcho_off = float(rule.get("hcho_off", 0.04))
            on_delay = int(rule.get("on_delay_minutes", 2))
            off_delay = int(rule.get("off_delay_minutes", 10))
            clean_action = rule.get("clean_action", "off")

            dirty = (pm25 is not None and pm25 >= pm25_on) or (
                hcho is not None and hcho >= hcho_on
            )
            clean = (pm25 is not None and pm25 <= pm25_off) and (
                hcho is None or hcho <= hcho_off
            )

            # Check if air is dirty -> auto turn on or boost out of sleep standby
            if dirty:
                st.below_since = None
                need_power = not is_on
                need_mode = desired_preset is not None and cur_preset != desired_preset
                # If purifier is already running in the exact desired mode, nothing is pending!
                if not need_power and not need_mode and not st.in_clean_standby:
                    st.above_since = None
                    continue

                if st.above_since is None:
                    st.above_since = local_now
                elapsed_min = (local_now - st.above_since).total_seconds() / 60.0
                if elapsed_min >= on_delay:
                    st.in_clean_standby = False
                    st.above_since = None
                    reason = (
                        f"PM2.5 {pm25}≥{pm25_on}"
                        if pm25 is not None and pm25 >= pm25_on
                        else f"甲醛 {hcho}≥{hcho_on}"
                    )
                    actions.append(
                        {
                            "room_id": rid,
                            "turn_on": True if need_power else None,
                            "preset_mode": desired_preset,
                            "reason": f"{reason} 自动开启（{desired_preset or '默认'}）",
                        }
                    )
                    if not dry_run:
                        await async_apply_purifier_control(
                            self.hass,
                            room,
                            turn_on=True if need_power else None,
                            preset_mode=desired_preset,
                        )
                        st.last_command_at = local_now
                        st.expected_on = True
                        if desired_preset:
                            st.expected_preset = desired_preset
                        st.last_action = f"{reason} · 自动净化"
                continue

            # Not dirty -> clear above_since
            st.above_since = None

            # If currently ON and air is clean -> wait off_delay_minutes then apply clean_action
            if clean and is_on:
                if st.below_since is None:
                    st.below_since = local_now
                elapsed_min = (local_now - st.below_since).total_seconds() / 60.0
                if elapsed_min >= off_delay:
                    if clean_action == CLEAN_ACTION_SLEEP and sleep_preset:
                        if cur_preset != sleep_preset:
                            st.in_clean_standby = True
                            actions.append(
                                {
                                    "room_id": rid,
                                    "turn_on": None,
                                    "preset_mode": sleep_preset,
                                    "reason": f"PM2.5 ≤{pm25_off} 达标切睡眠维持",
                                }
                            )
                            if not dry_run:
                                await async_apply_purifier_control(
                                    self.hass, room, preset_mode=sleep_preset
                                )
                                st.last_command_at = local_now
                                st.expected_on = True
                                st.expected_preset = sleep_preset
                                st.last_action = f"空气达标 · 已切{sleep_preset}"
                    else:
                        st.in_clean_standby = False
                        actions.append(
                            {
                                "room_id": rid,
                                "turn_on": False,
                                "reason": f"PM2.5 ≤{pm25_off} 达标自动关机",
                            }
                        )
                        if not dry_run:
                            await async_apply_purifier_control(self.hass, room, turn_on=False)
                            st.last_command_at = local_now
                            st.expected_on = False
                            st.last_action = "空气达标 · 自动关机"
                continue

            # Mid-band hysteresis zone (pm25_off < pm25 < pm25_on): keep current on/off state,
            # but still switch preset mode cleanly if time slot changed (e.g. 22:00 daytime Auto -> night Sleep)
            st.below_since = None
            if is_on and not st.in_clean_standby and desired_preset and cur_preset != desired_preset:
                if slot_changed or st.expected_preset is None or st.expected_preset != desired_preset:
                    actions.append(
                        {
                            "room_id": rid,
                            "turn_on": None,
                            "preset_mode": desired_preset,
                            "reason": f"进入时段「{slot['label']}」切换{desired_preset}",
                        }
                    )
                    if not dry_run:
                        await async_apply_purifier_control(
                            self.hass, room, preset_mode=desired_preset
                        )
                        st.last_command_at = local_now
                        st.expected_on = True
                        st.expected_preset = desired_preset
                        st.last_action = f"时段「{slot['label']}」切{desired_preset}"

        return actions

    def build_status_payload(
        self,
        rooms: list[dict[str, Any]],
        now: datetime | None = None,
    ) -> dict[str, Any]:
        """Build frontend-friendly automation summary & per-room live rule status."""
        local_now = _as_local(now)
        room_statuses: dict[str, dict[str, Any]] = {}
        managed_count = 0
        next_global_event: dict[str, Any] | None = None

        for room in rooms:
            if not room.get("has_purifier"):
                continue
            rid = room["room_id"]
            rule = self._config.get("rooms", {}).get(rid)
            if not rule:
                continue
            st = self._state(rid)
            slot, slot_idx = resolve_active_slot(rule, local_now)
            in_override = self._is_in_override(st, slot_idx, local_now)
            next_change = compute_next_slot_change(rule, local_now)
            pm25_on, pm25_off = effective_slot_thresholds(rule, slot)

            is_managed = bool(self.enabled and rule.get("enabled", True))
            if is_managed and not in_override:
                managed_count += 1

            if is_managed and next_change:
                if (
                    next_global_event is None
                    or next_change["in_minutes"] < next_global_event["in_minutes"]
                ):
                    next_global_event = {
                        **next_change,
                        "room_id": rid,
                        "room_name": room.get("room_name") or rid,
                    }

            pending_state = None
            if is_managed and not in_override:
                if st.above_since is not None and (not room.get("is_on") or st.in_clean_standby):
                    rem = max(
                        1,
                        int(
                            round(
                                rule.get("on_delay_minutes", 2)
                                - (local_now - st.above_since).total_seconds() / 60.0
                            )
                        ),
                    )
                    pending_state = f"超标判定中（约 {rem} 分钟后开启）"
                elif st.below_since is not None and room.get("is_on"):
                    rem = max(
                        1,
                        int(
                            round(
                                rule.get("off_delay_minutes", 10)
                                - (local_now - st.below_since).total_seconds() / 60.0
                            )
                        ),
                    )
                    pending_state = f"达标防抖中（约 {rem} 分钟后{'切睡眠' if rule.get('clean_action') == CLEAN_ACTION_SLEEP else '关机'}）"

            room_statuses[rid] = {
                "enabled": bool(rule.get("enabled", True)),
                "managed": is_managed and not in_override,
                "manual_override": in_override,
                "override_until": st.override_until.strftime("%H:%M") if (in_override and st.override_until) else None,
                "active_slot": slot,
                "effective_pm25_on": pm25_on,
                "effective_pm25_off": pm25_off,
                "next_change": next_change,
                "pending_state": pending_state,
                "last_action": st.last_action,
            }

        return {
            "enabled": self.enabled,
            "managed_rooms": managed_count,
            "override_hold_minutes": self._config.get("override_hold_minutes", 120),
            "next_event": next_global_event,
            "room_statuses": room_statuses,
            "config": self.config,
        }
