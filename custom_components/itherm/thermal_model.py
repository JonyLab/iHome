"""Pure-Python thermal inertia learning and True Radiant control for iTherm."""

from __future__ import annotations

from dataclasses import asdict, dataclass
from datetime import datetime
from typing import Any, Mapping

from .const import (
    DEFAULT_COLD_START_PREHEAT_CAP_MINUTES,
    DEFAULT_MAX_EARLY_OFF_MINUTES,
    DEFAULT_MAX_PREHEAT_MINUTES,
)
from .parser import safe_float
from .schedule import ACTION_HEAT, ACTION_OFF, ResolvedSlotInfo

MODE_PREHEATING = "preheating"
MODE_COASTING = "coasting"

# Physical bounds for hydronic underfloor heating
MIN_HEAT_RATE = 0.15  # °C/h
MAX_HEAT_RATE = 2.50  # °C/h
DEFAULT_HEAT_RATE = 0.65  # °C/h at reference indoor-outdoor delta (15°C)

MIN_OUTDOOR_LOSS_SLOPE = 0.0
MAX_OUTDOOR_LOSS_SLOPE = 0.40  # °C/h rate drop per +10°C colder outdoor delta
DEFAULT_OUTDOOR_LOSS_SLOPE = 0.08
REFERENCE_OUTDOOR_DELTA = 15.0  # e.g. 21°C indoor, 6°C outdoor

MIN_HEAT_LAG_MIN = 0.0
MAX_HEAT_LAG_MIN = 75.0
DEFAULT_HEAT_LAG_MIN = 25.0

MIN_OVERSHOOT_TEMP = 0.0
MAX_OVERSHOOT_TEMP = 1.5
DEFAULT_OVERSHOOT_TEMP = 0.3

MIN_COOL_RATE = 0.05  # °C/h
MAX_COOL_RATE = 1.50  # °C/h
DEFAULT_COOL_RATE = 0.25

# Episode quality filter thresholds
MIN_HEAT_EPISODE_MINUTES = 20.0
MAX_HEAT_EPISODE_MINUTES = 240.0
MIN_HEAT_DELTA_TEMP = 0.4
LAG_RISE_THRESHOLD = 0.2
WINDOW_OPEN_DROP_THRESHOLD = 1.0  # °C drop within 15 min -> discard episode

OVERSHOOT_WINDOW_MINUTES = 45.0
MIN_COOL_EPISODE_MINUTES = 30.0
MAX_COOL_EPISODE_MINUTES = 210.0
MIN_COOL_DELTA_TEMP = 0.4


def _clamp(value: float, low: float, high: float) -> float:
    return max(low, min(high, value))


@dataclass
class RoomThermalModel:
    """Learned hydronic floor-heating thermal characteristics for a single room."""

    heat_rate_base: float = DEFAULT_HEAT_RATE
    outdoor_loss_slope: float = DEFAULT_OUTDOOR_LOSS_SLOPE
    heat_lag_minutes: float = DEFAULT_HEAT_LAG_MIN
    overshoot_temp: float = DEFAULT_OVERSHOOT_TEMP
    cool_rate_base: float = DEFAULT_COOL_RATE
    heat_samples: int = 0
    cool_samples: int = 0
    outdoor_delta_min: float | None = None
    outdoor_delta_max: float | None = None
    last_updated: str | None = None

    @property
    def confidence(self) -> float:
        """Return 0.0..1.0 confidence score based on observed heating & cooling cycles."""
        score = (self.heat_samples + 0.5 * self.cool_samples) / 8.0
        return round(_clamp(score, 0.0, 1.0), 2)

    def to_dict(self) -> dict[str, Any]:
        data = asdict(self)
        data["confidence"] = self.confidence
        return data

    @classmethod
    def from_dict(cls, raw: Mapping[str, Any] | None) -> RoomThermalModel:
        if not isinstance(raw, Mapping):
            return cls()
        hr = safe_float(raw.get("heat_rate_base"), precision=3)
        slope = safe_float(raw.get("outdoor_loss_slope"), precision=3)
        lag = safe_float(raw.get("heat_lag_minutes"), precision=1)
        over = safe_float(raw.get("overshoot_temp"), precision=2)
        cr = safe_float(raw.get("cool_rate_base"), precision=3)
        try:
            hs = max(0, int(raw.get("heat_samples", 0)))
        except (TypeError, ValueError):
            hs = 0
        try:
            cs = max(0, int(raw.get("cool_samples", 0)))
        except (TypeError, ValueError):
            cs = 0
        return cls(
            heat_rate_base=_clamp(
                hr if hr is not None else DEFAULT_HEAT_RATE, MIN_HEAT_RATE, MAX_HEAT_RATE
            ),
            outdoor_loss_slope=_clamp(
                slope if slope is not None else DEFAULT_OUTDOOR_LOSS_SLOPE,
                MIN_OUTDOOR_LOSS_SLOPE,
                MAX_OUTDOOR_LOSS_SLOPE,
            ),
            heat_lag_minutes=_clamp(
                lag if lag is not None else DEFAULT_HEAT_LAG_MIN,
                MIN_HEAT_LAG_MIN,
                MAX_HEAT_LAG_MIN,
            ),
            overshoot_temp=_clamp(
                over if over is not None else DEFAULT_OVERSHOOT_TEMP,
                MIN_OVERSHOOT_TEMP,
                MAX_OVERSHOOT_TEMP,
            ),
            cool_rate_base=_clamp(
                cr if cr is not None else DEFAULT_COOL_RATE, MIN_COOL_RATE, MAX_COOL_RATE
            ),
            heat_samples=hs,
            cool_samples=cs,
            outdoor_delta_min=safe_float(raw.get("outdoor_delta_min"), precision=1),
            outdoor_delta_max=safe_float(raw.get("outdoor_delta_max"), precision=1),
            last_updated=str(raw["last_updated"]) if raw.get("last_updated") else None,
        )


@dataclass(frozen=True)
class TrueRadiantDecision:
    """Actionable True Radiant override ahead of an upcoming schedule transition."""

    mode: str  # "preheating" | "coasting"
    want_on: bool
    want_temp: float | None
    target_slot_key: str
    target_slot_time: str
    target_temperature: float | None
    lead_minutes: int
    eta_minutes: int
    effective_rate: float

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


def predict_heat_rate(
    model: RoomThermalModel,
    current_temp: float | None,
    outdoor_temp: float | None = None,
) -> float:
    """Predict effective heating rate (°C/h), smoothly falling back when outdoor temp is absent."""
    base = _clamp(model.heat_rate_base, MIN_HEAT_RATE, MAX_HEAT_RATE)
    if current_temp is None or outdoor_temp is None:
        return round(base, 3)

    delta_out = max(0.0, current_temp - outdoor_temp)
    adjustment = model.outdoor_loss_slope * (
        (delta_out - REFERENCE_OUTDOOR_DELTA) / 10.0
    )
    return round(_clamp(base - adjustment, MIN_HEAT_RATE, MAX_HEAT_RATE), 3)


def predict_cool_rate(
    model: RoomThermalModel,
    current_temp: float | None,
    outdoor_temp: float | None = None,
) -> float:
    """Predict passive cooling rate (°C/h), scaled gently by indoor-outdoor delta when known."""
    base = _clamp(model.cool_rate_base, MIN_COOL_RATE, MAX_COOL_RATE)
    if current_temp is None or outdoor_temp is None:
        return round(base, 3)

    delta_out = max(0.0, current_temp - outdoor_temp)
    ratio = _clamp(delta_out / REFERENCE_OUTDOOR_DELTA, 0.4, 2.0)
    scaled = base * (0.5 + 0.5 * ratio)
    return round(_clamp(scaled, MIN_COOL_RATE, MAX_COOL_RATE), 3)


@dataclass
class _ActiveHeatEpisode:
    start_time: datetime
    start_temp: float
    target_temp: float
    rise_start_time: datetime | None = None
    peak_temp: float = 0.0
    last_temp: float = 0.0
    last_time: datetime | None = None
    outdoor_deltas: list[float] | None = None
    corrupted: bool = False

    def __post_init__(self) -> None:
        self.peak_temp = self.start_temp
        self.last_temp = self.start_temp
        self.last_time = self.start_time
        if self.outdoor_deltas is None:
            self.outdoor_deltas = []


@dataclass
class _ActiveCoolEpisode:
    stop_time: datetime
    stop_temp: float
    peak_temp: float
    peak_time: datetime
    overshoot_recorded: bool = False
    last_temp: float = 0.0
    last_time: datetime | None = None

    def __post_init__(self) -> None:
        self.last_temp = self.stop_temp
        self.last_time = self.stop_time


class ThermalEpisodeTracker:
    """Tracks real-time room heating/cooling episodes to refine a RoomThermalModel."""

    def __init__(self) -> None:
        self._heat_ep: _ActiveHeatEpisode | None = None
        self._cool_ep: _ActiveCoolEpisode | None = None
        self._prev_heating: bool = False

    def reset(self) -> None:
        self._heat_ep = None
        self._cool_ep = None
        self._prev_heating = False

    def observe(
        self,
        model: RoomThermalModel,
        *,
        now: datetime,
        current_temp: float | None,
        target_temp: float | None,
        is_on: bool,
        is_heating: bool,
        outdoor_temp: float | None = None,
    ) -> bool:
        """Process a room snapshot and return True if the RoomThermalModel was updated."""
        if current_temp is None:
            return False

        updated = False
        actively_heating = bool(is_on and is_heating)

        if actively_heating:
            # Close any ongoing cooling episode when heating resumes
            if self._cool_ep is not None:
                if self._finalize_cooling(model, now, current_temp):
                    updated = True
                self._cool_ep = None

            if self._heat_ep is None:
                # Start new heating episode if there is meaningful room to heat
                if target_temp is not None and (target_temp - current_temp) >= 0.5:
                    ep = _ActiveHeatEpisode(
                        start_time=now,
                        start_temp=current_temp,
                        target_temp=target_temp,
                    )
                    if outdoor_temp is not None:
                        ep.outdoor_deltas.append(max(0.0, current_temp - outdoor_temp))
                    self._heat_ep = ep
            else:
                ep = self._heat_ep
                elapsed_min = (now - ep.start_time).total_seconds() / 60.0
                step_min = (
                    (now - ep.last_time).total_seconds() / 60.0
                    if ep.last_time is not None
                    else 0.0
                )

                # Guard against sudden window-open temperature plunge
                if (
                    0.0 < step_min <= 15.0
                    and (ep.last_temp - current_temp) >= WINDOW_OPEN_DROP_THRESHOLD
                ):
                    ep.corrupted = True

                if outdoor_temp is not None and ep.outdoor_deltas is not None:
                    ep.outdoor_deltas.append(max(0.0, current_temp - outdoor_temp))

                if (
                    ep.rise_start_time is None
                    and current_temp >= ep.start_temp + LAG_RISE_THRESHOLD
                ):
                    ep.rise_start_time = now

                if current_temp > ep.peak_temp:
                    ep.peak_temp = current_temp

                ep.last_temp = current_temp
                ep.last_time = now
                if target_temp is not None and target_temp > ep.target_temp:
                    ep.target_temp = target_temp

                reached_target = (
                    target_temp is not None and current_temp >= target_temp - 0.1
                )
                if elapsed_min >= MAX_HEAT_EPISODE_MINUTES or reached_target:
                    if self._finalize_heating(model, ep, now, current_temp):
                        updated = True
                    self._heat_ep = None
        else:
            # Not heating: finalize active heating episode if any
            if self._heat_ep is not None:
                ep = self._heat_ep
                ep_minutes = (now - ep.start_time).total_seconds() / 60.0
                if self._finalize_heating(model, ep, now, current_temp):
                    updated = True
                self._heat_ep = None
                if not ep.corrupted and ep_minutes >= MIN_HEAT_EPISODE_MINUTES:
                    self._cool_ep = _ActiveCoolEpisode(
                        stop_time=now,
                        stop_temp=current_temp,
                        peak_temp=current_temp,
                        peak_time=now,
                    )
            elif self._cool_ep is not None:
                cool = self._cool_ep
                since_stop = (now - cool.stop_time).total_seconds() / 60.0

                if since_stop <= OVERSHOOT_WINDOW_MINUTES:
                    if current_temp > cool.peak_temp:
                        cool.peak_temp = current_temp
                        cool.peak_time = now
                elif not cool.overshoot_recorded:
                    self._record_overshoot(model, cool, now)
                    cool.overshoot_recorded = True
                    updated = True

                cool.last_temp = current_temp
                cool.last_time = now

                if since_stop >= MAX_COOL_EPISODE_MINUTES:
                    if self._finalize_cooling(model, now, current_temp):
                        updated = True
                    self._cool_ep = None

        self._prev_heating = actively_heating
        return updated

    def _finalize_heating(
        self,
        model: RoomThermalModel,
        ep: _ActiveHeatEpisode,
        now: datetime,
        end_temp: float,
    ) -> bool:
        if ep.corrupted:
            return False

        total_min = (now - ep.start_time).total_seconds() / 60.0
        if total_min < MIN_HEAT_EPISODE_MINUTES:
            return False

        delta_t = end_temp - ep.start_temp
        if delta_t < MIN_HEAT_DELTA_TEMP:
            return False

        # Compute active rise slope after dead-time lag if observed
        lag_min: float | None = None
        if ep.rise_start_time is not None:
            measured_lag = (ep.rise_start_time - ep.start_time).total_seconds() / 60.0
            if MIN_HEAT_LAG_MIN <= measured_lag <= MAX_HEAT_LAG_MIN:
                lag_min = measured_lag

        if ep.rise_start_time is not None:
            active_min = (now - ep.rise_start_time).total_seconds() / 60.0
            active_delta = end_temp - (ep.start_temp + LAG_RISE_THRESHOLD)
            if active_min >= 15.0 and active_delta >= 0.2:
                observed_rate = active_delta / (active_min / 60.0)
            else:
                observed_rate = delta_t / (total_min / 60.0)
        else:
            observed_rate = delta_t / (total_min / 60.0)

        if not (0.10 <= observed_rate <= 3.0):
            return False

        alpha = 0.35 if model.heat_samples < 3 else 0.18
        mean_outdoor_delta: float | None = None
        if ep.outdoor_deltas:
            mean_outdoor_delta = sum(ep.outdoor_deltas) / len(ep.outdoor_deltas)

        if mean_outdoor_delta is not None:
            # Update outdoor loss slope once we have thermal diversity across weather
            prev_min = model.outdoor_delta_min
            prev_max = model.outdoor_delta_max
            model.outdoor_delta_min = (
                round(min(prev_min, mean_outdoor_delta), 1)
                if prev_min is not None
                else round(mean_outdoor_delta, 1)
            )
            model.outdoor_delta_max = (
                round(max(prev_max, mean_outdoor_delta), 1)
                if prev_max is not None
                else round(mean_outdoor_delta, 1)
            )

            predicted = predict_heat_rate(
                model,
                current_temp=mean_outdoor_delta,
                outdoor_temp=0.0,
            )
            error = observed_rate - predicted
            span = (model.outdoor_delta_max or 0.0) - (model.outdoor_delta_min or 0.0)
            x = (mean_outdoor_delta - REFERENCE_OUTDOOR_DELTA) / 10.0
            if span >= 4.0 and abs(x) >= 0.25:
                # Gradient step: predicted = base - slope * x -> dL/dslope = +error * x
                slope_step = _clamp(-0.08 * error * x, -0.04, 0.04)
                model.outdoor_loss_slope = round(
                    _clamp(
                        model.outdoor_loss_slope + slope_step,
                        MIN_OUTDOOR_LOSS_SLOPE,
                        MAX_OUTDOOR_LOSS_SLOPE,
                    ),
                    3,
                )

            normalized_rate = observed_rate + model.outdoor_loss_slope * x
        else:
            normalized_rate = observed_rate

        clamped_norm = _clamp(normalized_rate, MIN_HEAT_RATE, MAX_HEAT_RATE)
        model.heat_rate_base = round(
            _clamp(
                (1.0 - alpha) * model.heat_rate_base + alpha * clamped_norm,
                MIN_HEAT_RATE,
                MAX_HEAT_RATE,
            ),
            3,
        )

        if lag_min is not None:
            model.heat_lag_minutes = round(
                _clamp(
                    (1.0 - alpha) * model.heat_lag_minutes + alpha * lag_min,
                    MIN_HEAT_LAG_MIN,
                    MAX_HEAT_LAG_MIN,
                ),
                1,
            )

        model.heat_samples += 1
        model.last_updated = now.isoformat()
        return True

    def _record_overshoot(
        self, model: RoomThermalModel, cool: _ActiveCoolEpisode, now: datetime
    ) -> None:
        observed_over = _clamp(
            cool.peak_temp - cool.stop_temp, MIN_OVERSHOOT_TEMP, MAX_OVERSHOOT_TEMP
        )
        alpha = 0.30 if model.cool_samples < 3 else 0.18
        model.overshoot_temp = round(
            _clamp(
                (1.0 - alpha) * model.overshoot_temp + alpha * observed_over,
                MIN_OVERSHOOT_TEMP,
                MAX_OVERSHOOT_TEMP,
            ),
            2,
        )
        model.last_updated = now.isoformat()

    def _finalize_cooling(
        self, model: RoomThermalModel, now: datetime, end_temp: float
    ) -> bool:
        cool = self._cool_ep
        if cool is None:
            return False

        updated = False
        since_stop = (now - cool.stop_time).total_seconds() / 60.0
        if not cool.overshoot_recorded and since_stop >= 15.0:
            self._record_overshoot(model, cool, now)
            cool.overshoot_recorded = True
            updated = True

        cool_min = (now - cool.peak_time).total_seconds() / 60.0
        drop = cool.peak_temp - end_temp
        if cool_min >= MIN_COOL_EPISODE_MINUTES and drop >= MIN_COOL_DELTA_TEMP:
            observed_cool = drop / (cool_min / 60.0)
            if 0.03 <= observed_cool <= 2.0:
                alpha = 0.30 if model.cool_samples < 3 else 0.18
                model.cool_rate_base = round(
                    _clamp(
                        (1.0 - alpha) * model.cool_rate_base + alpha * observed_cool,
                        MIN_COOL_RATE,
                        MAX_COOL_RATE,
                    ),
                    3,
                )
                model.cool_samples += 1
                model.last_updated = now.isoformat()
                updated = True

        return updated


def evaluate_true_radiant(
    *,
    resolved: ResolvedSlotInfo | None,
    current_temp: float | None,
    is_heating: bool,
    model: RoomThermalModel,
    outdoor_temp: float | None = None,
    early_off_enabled: bool = True,
    max_preheat_minutes: int = DEFAULT_MAX_PREHEAT_MINUTES,
    cold_start_preheat_cap: int = DEFAULT_COLD_START_PREHEAT_CAP_MINUTES,
    max_early_off_minutes: int = DEFAULT_MAX_EARLY_OFF_MINUTES,
    latched_preheat_key: str | None = None,
    latched_coast_key: str | None = None,
) -> TrueRadiantDecision | None:
    """Evaluate whether True Radiant should trigger Early-On preheating or Early-Off coasting."""
    if (
        resolved is None
        or resolved.next_slot is None
        or resolved.next_slot_key is None
        or resolved.minutes_until_next is None
        or current_temp is None
    ):
        return None

    active = resolved.active_slot
    nxt = resolved.next_slot
    mins_until = resolved.minutes_until_next
    if mins_until <= 0:
        return None

    # 1. Early-On (Dynamic Preheat) for an upcoming warmer heating slot
    is_warmup = nxt.action == ACTION_HEAT and nxt.temperature is not None and (
        active.action == ACTION_OFF
        or (
            active.temperature is not None
            and nxt.temperature > active.temperature + 0.25
        )
    )
    if is_warmup and nxt.temperature is not None:
        eff_rate = predict_heat_rate(model, current_temp, outdoor_temp)
        cap = (
            min(max_preheat_minutes, cold_start_preheat_cap)
            if model.heat_samples == 0
            else max_preheat_minutes
        )
        cap = max(15, min(240, int(cap)))
        temp_gap = nxt.temperature - current_temp

        # Compute estimated lead time
        if temp_gap <= 0.0:
            est_lead = 0
        else:
            effective_gap = max(0.0, temp_gap - 0.5 * model.overshoot_temp)
            raw_lead = model.heat_lag_minutes + (effective_gap / eff_rate) * 60.0
            est_lead = int(round(_clamp(raw_lead, 10.0, float(cap))))

        is_latched = latched_preheat_key == resolved.next_slot_key and mins_until <= cap
        if is_latched or (temp_gap > 0.2 and mins_until <= est_lead):
            eta = min(mins_until, max(1, est_lead)) if est_lead > 0 else mins_until
            return TrueRadiantDecision(
                mode=MODE_PREHEATING,
                want_on=True,
                want_temp=nxt.temperature,
                target_slot_key=resolved.next_slot_key,
                target_slot_time=nxt.time,
                target_temperature=nxt.temperature,
                lead_minutes=max(est_lead, mins_until) if is_latched else est_lead,
                eta_minutes=eta,
                effective_rate=eff_rate,
            )

    # 2. Early-Off / Coasting ahead of a cooler or shut-off slot
    is_cooldown = (
        early_off_enabled
        and active.action == ACTION_HEAT
        and active.temperature is not None
        and (
            nxt.action == ACTION_OFF
            or (
                nxt.action == ACTION_HEAT
                and nxt.temperature is not None
                and nxt.temperature <= active.temperature - 1.0
            )
        )
    )
    if is_cooldown and active.temperature is not None:
        coast_cap = (
            min(max_early_off_minutes, 15)
            if (model.heat_samples == 0 and model.cool_samples == 0)
            else max_early_off_minutes
        )
        coast_cap = max(10, min(60, int(coast_cap)))

        if mins_until <= coast_cap:
            cool_rate = predict_cool_rate(model, current_temp, outdoor_temp)
            next_floor = (
                nxt.temperature
                if (nxt.action == ACTION_HEAT and nxt.temperature is not None)
                else (active.temperature - 0.5)
            )
            comfort_floor = max(next_floor, active.temperature - 0.5)

            # Safety guard: if already below comfort floor, never coast
            if current_temp < comfort_floor:
                return None

            is_latched_coast = latched_coast_key == resolved.next_slot_key
            residual_boost = model.overshoot_temp if is_heating else 0.0
            predicted_at_next = (
                current_temp + residual_boost - cool_rate * (mins_until / 60.0)
            )

            if is_latched_coast or (
                current_temp >= active.temperature - 0.3
                and predicted_at_next >= comfort_floor
            ):
                want_on = nxt.action != ACTION_OFF
                want_temp = nxt.temperature if want_on else None
                return TrueRadiantDecision(
                    mode=MODE_COASTING,
                    want_on=want_on,
                    want_temp=want_temp,
                    target_slot_key=resolved.next_slot_key,
                    target_slot_time=nxt.time,
                    target_temperature=want_temp,
                    lead_minutes=mins_until,
                    eta_minutes=mins_until,
                    effective_rate=cool_rate,
                )

    return None
