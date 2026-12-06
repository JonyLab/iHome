/**
 * iTherm Floor Heating Lovelace Card & Visual Editor
 * Neo-Modern Bento UI with interactive semicircular radial tick thermostat dial,
 * multi-room controls, micro sparklines, and temperature history curves.
 * Self-contained ES/classic-compatible Web Component for Home Assistant.
 */
(() => {
  const CARD_TAG = "itherm-card";
  const EDITOR_TAG = "itherm-card-editor";
  const CARD_VERSION = "1.4.9";
  const DEBOUNCE_MS = 450;
  const OPTIMISTIC_TTL_MS = 6000;
  const HISTORY_CACHE_TTL_MS = 5 * 60 * 1000;

  const CHART_TIME_RANGES = [
    { hours: 6, label: "6小时" },
    { hours: 24, label: "24小时" },
    { hours: 72, label: "3天" },
  ];

  // Crisp bento palette inspired by cobalt-periwinkle, acid-lime, emerald & violet
  const ROOM_CHART_PALETTE = [
    "#5b6ef5",
    "#10b981",
    "#8b5cf6",
    "#0ea5e9",
    "#eab308",
    "#ec4899",
    "#14b8a6",
    "#6366f1",
  ];

  const STATUS_META = {
    heating: { label: "加热中", className: "is-heating" },
    idle: { label: "保温中", className: "is-idle" },
    off: { label: "已关闭", className: "is-off" },
    unavailable: { label: "离线", className: "is-unavailable" },
  };

  function safeNumber(value) {
    if (value === null || value === undefined || typeof value === "boolean") {
      return null;
    }
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }

  function roundTemp(value, step = 0.5) {
    const decimals = step < 1 ? 1 : 0;
    const factor = Math.pow(10, decimals);
    return Math.round(value * factor) / factor;
  }

  function snapTemp(value, minTemp = 5, maxTemp = 35, step = 0.5) {
    const s = step > 0 ? step : 0.5;
    const snapped = minTemp + Math.round((value - minTemp) / s) * s;
    return clampTemp(snapped, minTemp, maxTemp, s);
  }

  function clampTemp(value, minTemp = 5, maxTemp = 35, step = 0.5) {
    const clamped = Math.max(minTemp, Math.min(maxTemp, value));
    return roundTemp(clamped, step);
  }

  function formatTemp(value, fallback = "--") {
    const num = safeNumber(value);
    if (num === null) return fallback;
    return Number.isInteger(num) ? `${num}.0` : num.toFixed(1);
  }

  function escapeHtml(text) {
    return String(text ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;");
  }

  function findOverviewEntityId(hass) {
    if (!hass || !hass.states) return null;
    for (const [entityId, stateObj] of Object.entries(hass.states)) {
      if (
        entityId.startsWith("sensor.") &&
        stateObj &&
        stateObj.attributes &&
        stateObj.attributes.itherm_overview === true
      ) {
        return entityId;
      }
    }
    return null;
  }

  function listOverviewEntities(hass) {
    if (!hass || !hass.states) return [];
    return Object.entries(hass.states)
      .filter(
        ([entityId, stateObj]) =>
          entityId.startsWith("sensor.") &&
          stateObj?.attributes?.itherm_overview === true
      )
      .map(([entityId, stateObj]) => ({
        entity_id: entityId,
        name:
          stateObj.attributes.title ||
          stateObj.attributes.friendly_name ||
          entityId,
      }));
  }

  const WK168_PRESET_MODES = Array.from({ length: 16 }, (_, i) =>
    String(i + 1)
  );

  function parseWk168PresetHeating(entityId, attrs) {
    if (!attrs || typeof attrs !== "object") return null;

    const containsWk168 = (val) =>
      val !== null &&
      val !== undefined &&
      String(val).toLowerCase().includes("wk168");

    let isWk168 =
      containsWk168(entityId) ||
      containsWk168(attrs.model) ||
      containsWk168(attrs.miot_type);

    if (
      !isWk168 &&
      Array.isArray(attrs.preset_modes) &&
      attrs.preset_modes.length === 16
    ) {
      isWk168 = attrs.preset_modes.every(
        (m, idx) => String(m).trim() === WK168_PRESET_MODES[idx]
      );
    }

    if (!isWk168) return null;

    const rawPreset = attrs.preset_mode;
    if (
      rawPreset === null ||
      rawPreset === undefined ||
      typeof rawPreset === "boolean"
    ) {
      return null;
    }

    let modeInt;
    if (typeof rawPreset === "number") {
      if (!Number.isInteger(rawPreset)) return null;
      modeInt = rawPreset;
    } else if (typeof rawPreset === "string") {
      const trimmed = rawPreset.trim();
      if (!/^\d+$/.test(trimmed)) return null;
      modeInt = Number.parseInt(trimmed, 10);
    } else {
      return null;
    }

    if (modeInt < 0 || modeInt > 16) return null;
    return (modeInt & 8) !== 0;
  }

  function normalizeClimateState(entityId, stateObj, customName) {
    if (!stateObj) {
      return {
        entity_id: entityId,
        room_name: customName || entityId.split(".").pop(),
        available: false,
        status: "unavailable",
        hvac_mode: "unavailable",
        hvac_action: null,
        is_on: false,
        is_heating: false,
        current_temperature: null,
        target_temperature: null,
        delta_temperature: null,
        humidity: null,
        min_temp: 5,
        max_temp: 35,
        temp_step: 0.5,
        hvac_modes: [],
        preferred_heat_mode: "heat",
      };
    }

    const attrs = stateObj.attributes || {};
    const state = String(stateObj.state || "unavailable").toLowerCase();
    const available = state !== "unavailable" && state !== "unknown";
    const isOn = available && state !== "off";

    const currentTemp = safeNumber(
      attrs.current_temperature ??
        attrs["thermostat.temperature"] ??
        attrs["environment.temperature"]
    );
    const targetTemp = safeNumber(
      attrs.temperature ?? attrs["thermostat.target_temperature"]
    );
    const humidity = safeNumber(
      attrs.current_humidity ??
        attrs["environment.relative_humidity"] ??
        attrs.relative_humidity ??
        attrs.humidity
    );
    const minTemp = safeNumber(attrs.min_temp) ?? 5;
    const maxTemp = safeNumber(attrs.max_temp) ?? 35;
    const tempStep = safeNumber(attrs.target_temp_step) || 0.5;
    const hvacAction = attrs.hvac_action
      ? String(attrs.hvac_action).toLowerCase()
      : null;
    const hvacModes = Array.isArray(attrs.hvac_modes)
      ? attrs.hvac_modes.map((m) => String(m).toLowerCase())
      : [];

    let isHeating = false;
    if (isOn) {
      if (hvacAction === "heating" || hvacAction === "preheating") {
        isHeating = true;
      } else if (
        hvacAction === "idle" ||
        hvacAction === "off" ||
        hvacAction === "cooling" ||
        hvacAction === "drying" ||
        hvacAction === "fan"
      ) {
        isHeating = false;
      } else {
        const wk168Heating = parseWk168PresetHeating(entityId, attrs);
        if (wk168Heating !== null) {
          isHeating = wk168Heating;
        } else if (currentTemp !== null && targetTemp !== null) {
          isHeating = targetTemp - currentTemp >= 0.5;
        }
      }
    }

    let status = "off";
    if (!available) status = "unavailable";
    else if (!isOn) status = "off";
    else if (isHeating) status = "heating";
    else status = "idle";

    const preferredHeatMode = hvacModes.includes("heat")
      ? "heat"
      : hvacModes.includes("auto")
      ? "auto"
      : hvacModes.find((m) => m !== "off") || "heat";

    const deltaTemperature =
      currentTemp !== null && targetTemp !== null
        ? Math.round((targetTemp - currentTemp) * 10) / 10
        : null;

    return {
      entity_id: entityId,
      room_name:
        customName ||
        attrs.friendly_name ||
        entityId.split(".").pop(),
      available,
      status,
      hvac_mode: available ? state : "unavailable",
      hvac_action: hvacAction,
      is_on: isOn,
      is_heating: isHeating,
      current_temperature: currentTemp,
      target_temperature: targetTemp,
      delta_temperature: deltaTemperature,
      humidity,
      min_temp: minTemp,
      max_temp: maxTemp,
      temp_step: tempStep,
      hvac_modes: hvacModes,
      preferred_heat_mode: preferredHeatMode,
    };
  }

  function resolveViewModel(hass, config, optimisticMap = new Map()) {
    const now = Date.now();
    let title = config.title || "";
    let entryId = null;
    let rawRooms = [];
    let sourceEntityId = config.entity || null;
    let schedule = null;
    let learning = null;

    if (Array.isArray(config.entities) && config.entities.length > 0) {
      rawRooms = config.entities
        .map((item) => {
          if (typeof item === "string") {
            return normalizeClimateState(item, hass?.states?.[item], null);
          }
          if (item && typeof item === "object" && item.entity) {
            return normalizeClimateState(
              item.entity,
              hass?.states?.[item.entity],
              item.name || null
            );
          }
          return null;
        })
        .filter(Boolean);
      if (!title) title = "全屋地暖";
    } else {
      if (!sourceEntityId) {
        sourceEntityId = findOverviewEntityId(hass);
      }
      const overview = sourceEntityId ? hass?.states?.[sourceEntityId] : null;
      if (overview && overview.attributes) {
        entryId = overview.attributes.entry_id || null;
        if (!title) {
          title =
            overview.attributes.title ||
            overview.attributes.friendly_name ||
            "全屋地暖";
        }
        if (Array.isArray(overview.attributes.rooms)) {
          rawRooms = overview.attributes.rooms.map((r) => ({ ...r }));
        }
        if (overview.attributes.schedule && typeof overview.attributes.schedule === "object") {
          schedule = overview.attributes.schedule;
        }
        if (overview.attributes.learning && typeof overview.attributes.learning === "object") {
          learning = overview.attributes.learning;
        }
      } else if (!title) {
        title = "全屋地暖";
      }
    }

    const rooms = rawRooms.map((room) => {
      const opt = optimisticMap.get(room.entity_id);
      if (!opt || now > opt.expiresAt) {
        return room;
      }

      const next = { ...room };
      if (typeof opt.is_on === "boolean" && next.available) {
        next.is_on = opt.is_on;
        if (!next.is_on) {
          next.is_heating = false;
          next.status = "off";
        } else if (next.status === "off") {
          const cur = safeNumber(next.current_temperature);
          const tgt = safeNumber(
            opt.target_temperature ?? next.target_temperature
          );
          next.is_heating =
            cur !== null && tgt !== null ? tgt - cur >= 0.5 : true;
          next.status = next.is_heating ? "heating" : "idle";
        }
      }
      if (typeof opt.target_temperature === "number") {
        next.target_temperature = opt.target_temperature;
        const cur = safeNumber(next.current_temperature);
        if (cur !== null) {
          next.delta_temperature =
            Math.round((opt.target_temperature - cur) * 10) / 10;
          if (next.is_on) {
            next.is_heating = opt.target_temperature - cur >= 0.5;
            next.status = next.is_heating ? "heating" : "idle";
          }
        }
      }
      next._pending = Boolean(opt.pending);
      return next;
    });

    const availableRooms = rooms.filter((r) => r.available);
    const activeRooms = availableRooms.filter((r) => r.is_on).length;
    const heatingRooms = availableRooms.filter((r) => r.is_heating).length;
    const currentTemps = availableRooms
      .map((r) => safeNumber(r.current_temperature))
      .filter((v) => v !== null);
    const averageTemp =
      currentTemps.length > 0
        ? Math.round(
            (currentTemps.reduce((acc, v) => acc + v, 0) / currentTemps.length) *
              10
          ) / 10
        : null;

    return {
      title,
      entryId,
      sourceEntityId,
      totalRooms: rooms.length,
      activeRooms,
      heatingRooms,
      anyHeating: heatingRooms > 0,
      anyActive: activeRooms > 0,
      averageTemp,
      schedule,
      learning,
      rooms,
    };
  }

  /* ---------- Radial Tick Thermostat Dial Geometry ---------- */

  function lerpChannel(a, b, t) {
    return Math.round(a + (b - a) * t);
  }

  function oklchToRgb(L, C, hDeg) {
    const h = (hDeg * Math.PI) / 180;
    const a = C * Math.cos(h);
    const b = C * Math.sin(h);
    const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
    const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
    const s_ = L - 0.0894841775 * a - 1.2914855480 * b;
    const l = l_ * l_ * l_;
    const m = m_ * m_ * m_;
    const s = s_ * s_ * s_;
    const toSrgb = (u) => {
      const clamped = Math.max(0, Math.min(1, u));
      const v =
        clamped <= 0.0031308
          ? 12.92 * clamped
          : 1.055 * Math.pow(clamped, 1 / 2.4) - 0.055;
      return Math.round(v * 255);
    };
    return [
      toSrgb(+4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
      toSrgb(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
      toSrgb(-0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s),
    ];
  }

  function thermalRgb(t) {
    // Perceptually uniform OKLCH thermal spectrum (Apple Weather style):
    // Cobalt Blue -> Sky Cyan -> Fresh Mint -> Sunlit Gold -> Honey Amber -> Cozy Orange
    // Avoids the muddy gray/olive midpoint of linear sRGB and avoids neon acid-lime.
    const clamped = Math.max(0, Math.min(1, t));
    const stops = [
      { pos: 0.0, lch: [0.62, 0.18, 255] },  // #2885ef cool blue
      { pos: 0.28, lch: [0.73, 0.145, 226] }, // #00b8ec bright sky cyan
      { pos: 0.48, lch: [0.77, 0.135, 174] }, // #25cfb1 fresh comfort mint
      { pos: 0.68, lch: [0.83, 0.16, 86] },   // #f5c324 sunlit warm gold
      { pos: 0.85, lch: [0.76, 0.175, 62] },  // #fd9700 warm honey amber
      { pos: 1.0, lch: [0.69, 0.195, 44] },   // #f96813 cozy flame orange
    ];
    for (let i = 0; i < stops.length - 1; i++) {
      const a = stops[i];
      const b = stops[i + 1];
      if (clamped <= b.pos) {
        const localT = (clamped - a.pos) / Math.max(0.0001, b.pos - a.pos);
        const L = a.lch[0] + (b.lch[0] - a.lch[0]) * localT;
        const C = a.lch[1] + (b.lch[1] - a.lch[1]) * localT;
        const H = a.lch[2] + (b.lch[2] - a.lch[2]) * localT;
        return oklchToRgb(L, C, H);
      }
    }
    return oklchToRgb(0.69, 0.195, 44);
  }

  function dialTickColor(t) {
    const [r, g, b] = thermalRgb(t);
    return `rgb(${r}, ${g}, ${b})`;
  }

  function getTemperatureThermalStyle(temp, minComfort = 16, maxComfort = 26) {
    const val = safeNumber(temp);
    if (val === null) return null;
    const ratio = Math.max(
      0,
      Math.min(1, (val - minComfort) / Math.max(1, maxComfort - minComfort))
    );
    const [r, g, b] = thermalRgb(ratio);
    return {
      ratio,
      rgb: [r, g, b],
      color: `rgb(${r}, ${g}, ${b})`,
      softBg: `rgba(${r}, ${g}, ${b}, 0.13)`,
      focusedBg: `rgba(${r}, ${g}, ${b}, 0.24)`,
      offBg: `rgba(${r}, ${g}, ${b}, 0.09)`,
      badgeBg: `rgba(${r}, ${g}, ${b}, 0.22)`,
    };
  }

  function resolveDialBounds(minTemp, maxTemp, targetTemp) {
    const rawMin = safeNumber(minTemp) ?? 5;
    const rawMax = Math.max(rawMin + 1, safeNumber(maxTemp) ?? 35);
    const tgt = safeNumber(targetTemp);
    // Clamp extreme boiler/sensor spec bounds (e.g. 2°–85°) to comfortable floor-heating dial span [5°, 35°]
    let dialMin = Math.max(5, rawMin);
    let dialMax = Math.min(35, rawMax);
    if (dialMax - dialMin < 6) {
      dialMin = rawMin;
      dialMax = rawMax;
    }
    if (tgt !== null) {
      if (tgt < dialMin) dialMin = Math.floor(tgt);
      if (tgt > dialMax) dialMax = Math.ceil(tgt);
    }
    return { min: dialMin, max: dialMax };
  }

  function buildDialGeometry({
    targetTemp,
    currentTemp,
    minTemp = 5,
    maxTemp = 35,
    isOn = true,
    tickCount = 45,
  }) {
    const cx = 160;
    const cy = 152;
    const rInner = 94;
    const rOuter = 118;
    const rDots = 80;
    const rKnob = 132;

    const bounds = resolveDialBounds(minTemp, maxTemp, targetTemp);
    const safeMin = bounds.min;
    const safeMax = Math.max(safeMin + 1, bounds.max);
    const span = safeMax - safeMin;

    const tgt = safeNumber(targetTemp);
    const clampedTarget =
      tgt !== null ? Math.max(safeMin, Math.min(safeMax, tgt)) : safeMin;
    const targetRatio = (clampedTarget - safeMin) / span;

    const cur = safeNumber(currentTemp);
    const currentRatio =
      cur !== null
        ? Math.max(0, Math.min(1, (cur - safeMin) / span))
        : null;

    const ticks = [];
    for (let i = 0; i < tickCount; i++) {
      const ratio = i / (tickCount - 1);
      const angleDeg = 180 - ratio * 180;
      const rad = (angleDeg * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      const active = isOn && ratio <= targetRatio + 0.008;
      ticks.push({
        x1: cx + rInner * cos,
        y1: cy - rInner * sin,
        x2: cx + rOuter * cos,
        y2: cy - rOuter * sin,
        active,
        color: active ? dialTickColor(ratio) : null,
      });
    }

    const pointerDeg = 180 - targetRatio * 180;
    const pointerRad = (pointerDeg * Math.PI) / 180;
    const pointer = {
      x1: cx + (rInner - 4) * Math.cos(pointerRad),
      y1: cy - (rInner - 4) * Math.sin(pointerRad),
      x2: cx + rKnob * Math.cos(pointerRad),
      y2: cy - rKnob * Math.sin(pointerRad),
      knobX: cx + rKnob * Math.cos(pointerRad),
      knobY: cy - rKnob * Math.sin(pointerRad),
      ratio: targetRatio,
      color: dialTickColor(targetRatio),
    };

    const innerArcPath = `M ${(cx - rDots).toFixed(1)} ${cy.toFixed(1)} A ${rDots} ${rDots} 0 0 1 ${(cx + rDots).toFixed(1)} ${cy.toFixed(1)}`;

    let currentMarker = null;
    if (currentRatio !== null) {
      const cRad = ((180 - currentRatio * 180) * Math.PI) / 180;
      currentMarker = {
        x: cx + rDots * Math.cos(cRad),
        y: cy - rDots * Math.sin(cRad),
      };
    }

    return {
      width: 320,
      height: 174,
      cx,
      cy,
      rInner,
      rOuter,
      rKnob,
      minTemp: safeMin,
      maxTemp: safeMax,
      targetRatio,
      ticks,
      pointer,
      innerArcPath,
      currentMarker,
    };
  }

  /** Format compact temperature string without trailing .0 (e.g. 22.5 -> "22.5", 24.0 -> "24"). */
  function formatNestCompactTemp(value) {
    const num = safeNumber(value);
    if (num === null) return null;
    const rounded = Math.round(num * 10) / 10;
    return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
  }

  /** Split center readout temperature into integer part and optional .x decimal suffix. */
  function splitNestHeroTemp(value) {
    const num = safeNumber(value);
    if (num === null) return { intPart: "--", decPart: "" };
    const rounded = Math.round(num * 10) / 10;
    const sign = rounded < 0 ? "-" : "";
    const absVal = Math.abs(rounded);
    const whole = Math.floor(absVal + 1e-9);
    const tenths = Math.round((absVal - whole) * 10);
    if (tenths === 10) {
      return { intPart: `${sign}${whole + 1}`, decPart: "" };
    }
    return {
      intPart: `${sign}${whole}`,
      decPart: tenths === 0 ? "" : `.${tenths}`,
    };
  }

  /** Build clockwise SVG circular arc path between two screen-degree angles. */
  function buildSvgArcPath(cx, cy, r, fromDeg, toDeg) {
    const a1 = Math.min(fromDeg, toDeg);
    const a2 = Math.max(fromDeg, toDeg);
    const span = a2 - a1;
    if (span <= 0.05) return "";
    const rad1 = (a1 * Math.PI) / 180;
    const rad2 = (a2 * Math.PI) / 180;
    const x1 = cx + r * Math.cos(rad1);
    const y1 = cy + r * Math.sin(rad1);
    const x2 = cx + r * Math.cos(rad2);
    const y2 = cy + r * Math.sin(rad2);
    const largeArc = span > 180 ? 1 : 0;
    return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
  }

  /** Build directed SVG circular arc path starting at `fromDeg` and ending at `toDeg`. */
  function buildDirectedSvgArcPath(cx, cy, r, fromDeg, toDeg) {
    const span = Math.abs(toDeg - fromDeg);
    if (span <= 0.05) return "";
    const rad1 = (fromDeg * Math.PI) / 180;
    const rad2 = (toDeg * Math.PI) / 180;
    const x1 = cx + r * Math.cos(rad1);
    const y1 = cy + r * Math.sin(rad1);
    const x2 = cx + r * Math.cos(rad2);
    const y2 = cy + r * Math.sin(rad2);
    const largeArc = span > 180 ? 1 : 0;
    const sweep = toDeg >= fromDeg ? 1 : 0;
    return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${largeArc} ${sweep} ${x2.toFixed(2)} ${y2.toFixed(2)}`;
  }

  /** Compute 180° semicircular dual-dot temperature delta dial geometry for flat Bento card. */
  function buildArcDialGeometry({
    targetTemp,
    currentTemp,
    minTemp = 5,
    maxTemp = 35,
    isOn = true,
    isHeating = false,
  }) {
    const width = 320;
    const height = 178;
    const cx = 160;
    const cy = 152;
    const rTrack = 112;
    const rInner = 86;
    const startDeg = 180;
    const sweepDeg = 180;
    const endDeg = startDeg + sweepDeg;
    const minInnerDeg = startDeg + 6;
    const maxInnerDeg = endDeg - 6;

    const bounds = resolveDialBounds(minTemp, maxTemp, targetTemp);
    const safeMin = bounds.min;
    const safeMax = Math.max(safeMin + 1, bounds.max);
    const span = safeMax - safeMin;

    const tgt = safeNumber(targetTemp);
    const clampedTarget =
      tgt !== null ? Math.max(safeMin, Math.min(safeMax, tgt)) : safeMin;
    const targetRatio = (clampedTarget - safeMin) / span;
    const targetDeg = startDeg + targetRatio * sweepDeg;

    const cur = safeNumber(currentTemp);
    const currentRatio =
      cur !== null
        ? Math.max(0, Math.min(1, (cur - safeMin) / span))
        : null;
    const currentDeg =
      currentRatio !== null ? startDeg + currentRatio * sweepDeg : null;

    const trackPath = buildSvgArcPath(cx, cy, rTrack, startDeg, endDeg);
    const deltaArcPath =
      currentDeg !== null && Math.abs(targetDeg - currentDeg) > 0.6
        ? buildDirectedSvgArcPath(cx, cy, rTrack, currentDeg, targetDeg)
        : "";

    const showHeatWaves = Boolean(isOn && isHeating);
    let currentLabelDeg =
      currentDeg !== null
        ? Math.max(minInnerDeg, Math.min(maxInnerDeg, currentDeg))
        : null;
    let targetIconDeg = Math.max(minInnerDeg, Math.min(maxInnerDeg, targetDeg));

    if (currentDeg !== null && showHeatWaves) {
      const diff = targetDeg - currentDeg;
      const absDiff = Math.abs(diff);
      const minSep = 22;
      if (absDiff < minSep) {
        const dir = diff >= 0 ? 1 : -1;
        const push = (minSep - absDiff) / 2 + 1.5;
        currentLabelDeg = Math.max(
          minInnerDeg,
          Math.min(maxInnerDeg, currentDeg - dir * push)
        );
        targetIconDeg = Math.max(
          minInnerDeg,
          Math.min(maxInnerDeg, targetDeg + dir * push)
        );
        const postSep = Math.abs(targetIconDeg - currentLabelDeg);
        if (postSep < minSep - 2) {
          const remain = minSep - postSep;
          if (dir >= 0) {
            if (currentLabelDeg <= minInnerDeg + 0.5) {
              targetIconDeg = Math.min(maxInnerDeg, targetIconDeg + remain);
            } else {
              currentLabelDeg = Math.max(minInnerDeg, currentLabelDeg - remain);
            }
          } else if (targetIconDeg <= minInnerDeg + 0.5) {
            currentLabelDeg = Math.min(maxInnerDeg, currentLabelDeg + remain);
          } else {
            targetIconDeg = Math.max(minInnerDeg, targetIconDeg - remain);
          }
        }
      }
    }

    const targetRad = (targetDeg * Math.PI) / 180;
    const iconRad = (targetIconDeg * Math.PI) / 180;
    const targetDot = {
      x: cx + rTrack * Math.cos(targetRad),
      y: cy + rTrack * Math.sin(targetRad),
      deg: targetDeg,
      ratio: targetRatio,
      iconX: cx + rInner * Math.cos(iconRad),
      iconY: cy + rInner * Math.sin(iconRad),
      showHeatWaves,
    };

    let currentDot = null;
    if (currentDeg !== null) {
      const currentRad = (currentDeg * Math.PI) / 180;
      const labelRad = (currentLabelDeg * Math.PI) / 180;
      const compactCur = formatNestCompactTemp(cur);
      currentDot = {
        x: cx + rTrack * Math.cos(currentRad),
        y: cy + rTrack * Math.sin(currentRad),
        deg: currentDeg,
        ratio: currentRatio,
        labelX: cx + rInner * Math.cos(labelRad),
        labelY: cy + rInner * Math.sin(labelRad),
        label: compactCur !== null ? `${compactCur}°` : "",
      };
    }

    const deltaTemp =
      cur !== null && tgt !== null ? Math.round((tgt - cur) * 10) / 10 : null;

    return {
      width,
      height,
      cx,
      cy,
      rTrack,
      rInner,
      startDeg,
      endDeg,
      sweepDeg,
      minTemp: safeMin,
      maxTemp: safeMax,
      targetRatio,
      currentRatio,
      trackPath,
      deltaArcPath,
      targetDot,
      currentDot,
      deltaTemp,
    };
  }

  /* ---------- History & Temperature Curve Helpers ---------- */

  function parseTimestampMs(raw) {
    if (raw === null || raw === undefined) return null;
    if (typeof raw === "number" && Number.isFinite(raw)) {
      return raw < 1e12 ? Math.round(raw * 1000) : Math.round(raw);
    }
    const parsed = Date.parse(String(raw));
    return Number.isFinite(parsed) ? parsed : null;
  }

  function extractHistoryPoint(entry, entityId = "") {
    if (!entry || typeof entry !== "object") return null;
    const attrs = entry.attributes || entry.a || {};
    const rawState = entry.state ?? entry.s ?? "";
    const state = String(rawState).toLowerCase();
    const ts = parseTimestampMs(
      entry.last_updated ?? entry.lu ?? entry.last_changed ?? entry.lc
    );
    if (ts === null) return null;

    let temp = safeNumber(
      attrs.current_temperature ??
        attrs["thermostat.temperature"] ??
        attrs["environment.temperature"]
    );
    const isSensorEntity =
      String(entityId || entry.entity_id || "").startsWith("sensor.");
    if (
      temp === null &&
      (isSensorEntity ||
        (state !== "" &&
          state !== "off" &&
          state !== "heat" &&
          state !== "auto" &&
          state !== "unavailable" &&
          state !== "unknown"))
    ) {
      temp = safeNumber(rawState);
    }
    const target = safeNumber(
      attrs.temperature ?? attrs["thermostat.target_temperature"]
    );
    if (temp === null) return null;

    return {
      ts,
      temp,
      target,
      isOn: isSensorEntity
        ? true
        : state !== "off" && state !== "unavailable" && state !== "unknown",
    };
  }

  function parseHistoryResponse(raw, entityIds = []) {
    const result = {};
    for (const eid of entityIds) {
      result[eid] = [];
    }
    if (!raw) return result;

    if (Array.isArray(raw)) {
      for (const list of raw) {
        if (!Array.isArray(list) || list.length === 0) continue;
        const entityId = list[0]?.entity_id;
        if (!entityId) continue;
        const points = [];
        for (const item of list) {
          const pt = extractHistoryPoint(item, entityId);
          if (pt) points.push(pt);
        }
        result[entityId] = _dedupeAndSortPoints(points);
      }
      return result;
    }

    if (typeof raw === "object") {
      for (const [entityId, list] of Object.entries(raw)) {
        if (!Array.isArray(list)) continue;
        const points = [];
        for (const item of list) {
          const pt = extractHistoryPoint(item, entityId);
          if (pt) points.push(pt);
        }
        result[entityId] = _dedupeAndSortPoints(points);
      }
    }
    return result;
  }

  function _dedupeAndSortPoints(points) {
    if (points.length <= 1) return points;
    const sorted = [...points].sort((a, b) => a.ts - b.ts);
    const out = [sorted[0]];
    for (let i = 1; i < sorted.length; i++) {
      const prev = out[out.length - 1];
      const cur = sorted[i];
      if (cur.ts === prev.ts) {
        out[out.length - 1] = cur;
      } else {
        out.push(cur);
      }
    }
    return out;
  }

  function downsampleSeries(points, maxPoints = 72) {
    if (!Array.isArray(points) || points.length <= maxPoints) {
      return points || [];
    }
    const first = points[0];
    const last = points[points.length - 1];
    const span = last.ts - first.ts;
    if (span <= 0) return [first, last];

    const buckets = maxPoints - 2;
    const step = span / buckets;
    const sampled = [first];

    let idx = 1;
    for (let b = 0; b < buckets; b++) {
      const bucketEnd = first.ts + (b + 1) * step;
      let sumTemp = 0;
      let count = 0;
      let lastPt = null;
      while (idx < points.length - 1 && points[idx].ts <= bucketEnd) {
        sumTemp += points[idx].temp;
        count += 1;
        lastPt = points[idx];
        idx += 1;
      }
      if (count > 0 && lastPt) {
        sampled.push({
          ts: lastPt.ts,
          temp: Math.round((sumTemp / count) * 10) / 10,
          target: lastPt.target,
          isOn: lastPt.isOn,
        });
      }
    }
    sampled.push(last);
    return sampled;
  }

  function buildSmoothPath(coords) {
    if (!coords || coords.length === 0) return "";
    if (coords.length === 1) {
      return `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`;
    }
    let d = `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`;
    for (let i = 0; i < coords.length - 1; i++) {
      const p0 = coords[Math.max(0, i - 1)];
      const p1 = coords[i];
      const p2 = coords[i + 1];
      const p3 = coords[Math.min(coords.length - 1, i + 2)];

      const dx = p2.x - p1.x;
      if (dx <= 0) continue;

      const cp1x = p1.x + dx / 3;
      const cp2x = p2.x - dx / 3;

      const minY = Math.min(p1.y, p2.y);
      const maxY = Math.max(p1.y, p2.y);
      const cp1y = Math.max(minY, Math.min(maxY, p1.y + (p2.y - p0.y) / 6));
      const cp2y = Math.max(minY, Math.min(maxY, p2.y - (p3.y - p1.y) / 6));

      d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
    }
    return d;
  }

  function buildStepPath(coords) {
    if (!coords || coords.length === 0) return "";
    let d = `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`;
    for (let i = 1; i < coords.length; i++) {
      const prev = coords[i - 1];
      const cur = coords[i];
      d += ` L ${cur.x.toFixed(1)} ${prev.y.toFixed(1)} L ${cur.x.toFixed(1)} ${cur.y.toFixed(1)}`;
    }
    return d;
  }

  function formatAxisTime(ts, hours) {
    const dt = new Date(ts);
    const hh = String(dt.getHours()).padStart(2, "0");
    const mm = String(dt.getMinutes()).padStart(2, "0");
    if (hours > 24) {
      const mon = dt.getMonth() + 1;
      const day = dt.getDate();
      return `${mon}/${day} ${hh}:00`;
    }
    return `${hh}:${mm}`;
  }

  function findNearestPoint(points, targetTs) {
    if (!points || points.length === 0) return null;
    let best = points[0];
    let bestDiff = Math.abs(points[0].ts - targetTs);
    for (let i = 1; i < points.length; i++) {
      const diff = Math.abs(points[i].ts - targetTs);
      if (diff < bestDiff) {
        best = points[i];
        bestDiff = diff;
      }
    }
    return best;
  }

  function getRoomColor(index) {
    return ROOM_CHART_PALETTE[index % ROOM_CHART_PALETTE.length];
  }

  function buildChartGeometry({
    rooms,
    historyByEntity,
    selectedEntityId = null,
    hours = 24,
    nowMs = Date.now(),
    width = 640,
    height = 176,
  }) {
    const pad = { top: 14, right: 14, bottom: 26, left: 36 };
    const plotW = Math.max(100, width - pad.left - pad.right);
    const plotH = Math.max(60, height - pad.top - pad.bottom);
    const startTs = nowMs - hours * 3600 * 1000;
    const endTs = nowMs;

    const targetRooms = selectedEntityId
      ? rooms.filter((r) => r.entity_id === selectedEntityId)
      : rooms;

    const rawSeries = [];
    for (const room of targetRooms) {
      const idx = rooms.findIndex((r) => r.entity_id === room.entity_id);
      const color = getRoomColor(idx >= 0 ? idx : 0);
      const hist = (historyByEntity?.[room.entity_id] || []).filter(
        (p) => p.ts >= startTs && p.ts <= endTs + 60000
      );
      const merged = [...hist];
      const liveTemp = safeNumber(room.current_temperature);
      if (liveTemp !== null) {
        const last = merged[merged.length - 1];
        if (!last || nowMs - last.ts > 60000) {
          merged.push({
            ts: nowMs,
            temp: liveTemp,
            target: safeNumber(room.target_temperature),
            isOn: room.is_on,
          });
        }
      }
      if (merged.length > 0) {
        rawSeries.push({
          entity_id: room.entity_id,
          room_name: room.room_name,
          color,
          is_heating: room.is_heating,
          points: downsampleSeries(merged, 64),
        });
      }
    }

    const allVals = [];
    const showTargetLine = Boolean(selectedEntityId) && rawSeries.length === 1;
    for (const s of rawSeries) {
      for (const p of s.points) {
        allVals.push(p.temp);
        if (showTargetLine && p.target !== null) {
          allVals.push(p.target);
        }
      }
    }

    if (allVals.length === 0) {
      return {
        width,
        height,
        pad,
        plotW,
        plotH,
        startTs,
        endTs,
        yMin: 16,
        yMax: 26,
        yTicks: [],
        xTicks: [],
        series: [],
        showTargetLine: false,
      };
    }

    const rawMin = Math.min(...allVals);
    const rawMax = Math.max(...allVals);
    let yMin = Math.floor(rawMin - 1);
    let yMax = Math.ceil(rawMax + 1);
    if (yMax - yMin < 4) {
      const mid = Math.round((yMin + yMax) / 2);
      yMin = mid - 2;
      yMax = mid + 2;
    }

    const span = yMax - yMin;
    const yStep = span <= 5 ? 1 : span <= 10 ? 2 : span <= 16 ? 3 : 5;
    yMin = Math.floor(yMin / yStep) * yStep;
    yMax = Math.ceil(yMax / yStep) * yStep;

    const xOf = (ts) =>
      pad.left +
      ((Math.max(startTs, Math.min(endTs, ts)) - startTs) /
        Math.max(1, endTs - startTs)) *
        plotW;
    const yOf = (val) =>
      pad.top + (1 - (val - yMin) / Math.max(0.1, yMax - yMin)) * plotH;

    const yTicks = [];
    for (let val = yMin; val <= yMax + 0.001; val += yStep) {
      yTicks.push({
        value: val,
        label: `${val}°`,
        y: yOf(val),
      });
    }

    const xTickCount = 4;
    const xTicks = [];
    for (let i = 0; i <= xTickCount; i++) {
      const ts = startTs + ((endTs - startTs) * i) / xTickCount;
      xTicks.push({
        ts,
        label: formatAxisTime(ts, hours),
        x: xOf(ts),
      });
    }

    const series = rawSeries.map((s) => {
      const coords = s.points.map((p) => ({
        x: xOf(p.ts),
        y: yOf(p.temp),
        ts: p.ts,
        temp: p.temp,
        target: p.target,
      }));
      const linePath = buildSmoothPath(coords);
      const last = coords[coords.length - 1];
      const first = coords[0];
      const baseY = pad.top + plotH;
      const areaPath =
        coords.length >= 2
          ? `${linePath} L ${last.x.toFixed(1)} ${baseY.toFixed(1)} L ${first.x.toFixed(1)} ${baseY.toFixed(1)} Z`
          : "";

      let targetStepPath = "";
      if (showTargetLine) {
        const targetCoords = s.points
          .filter((p) => p.target !== null)
          .map((p) => ({ x: xOf(p.ts), y: yOf(p.target) }));
        if (targetCoords.length >= 1) {
          if (targetCoords.length === 1) {
            targetStepPath = `M ${pad.left.toFixed(1)} ${targetCoords[0].y.toFixed(1)} L ${(pad.left + plotW).toFixed(1)} ${targetCoords[0].y.toFixed(1)}`;
          } else {
            targetStepPath = buildStepPath(targetCoords);
          }
        }
      }

      return {
        ...s,
        coords,
        linePath,
        areaPath,
        targetStepPath,
        lastCoord: last,
      };
    });

    return {
      width,
      height,
      pad,
      plotW,
      plotH,
      startTs,
      endTs,
      yMin,
      yMax,
      yTicks,
      xTicks,
      series,
      showTargetLine,
    };
  }

  function renderSparklineSvg(points, targetTemp, color, uid) {
    if (!Array.isArray(points) || points.length < 2) return "";
    const sampled = downsampleSeries(points, 28);
    const w = 140;
    const h = 24;
    const padX = 3;
    const padY = 4;

    const vals = sampled.map((p) => p.temp);
    const tgt = safeNumber(targetTemp);
    if (tgt !== null) vals.push(tgt);

    const minV = Math.min(...vals);
    const maxV = Math.max(...vals);
    const range = Math.max(1.5, maxV - minV);
    const yMin = minV - range * 0.14;
    const yMax = maxV + range * 0.14;

    const startTs = sampled[0].ts;
    const endTs = sampled[sampled.length - 1].ts;
    const span = Math.max(1, endTs - startTs);

    const coords = sampled.map((p) => ({
      x: padX + ((p.ts - startTs) / span) * (w - padX * 2),
      y: padY + (1 - (p.temp - yMin) / (yMax - yMin)) * (h - padY * 2),
    }));

    const linePath = buildSmoothPath(coords);
    const last = coords[coords.length - 1];
    const first = coords[0];
    const areaPath = `${linePath} L ${last.x.toFixed(1)} ${h} L ${first.x.toFixed(1)} ${h} Z`;

    const dotLeftPct = ((last.x / w) * 100).toFixed(2);
    const dotTopPct = ((last.y / h) * 100).toFixed(2);

    const gradId = `sp-${uid}`;
    return `
      <div class="sparkline-wrap" aria-hidden="true">
        <svg class="sparkline-svg" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">
          <defs>
            <linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="${color}" stop-opacity="0.22" />
              <stop offset="100%" stop-color="${color}" stop-opacity="0.01" />
            </linearGradient>
          </defs>
          <path d="${areaPath}" fill="url(#${gradId})" />
          <path d="${linePath}" fill="none" stroke="${color}" stroke-width="1.8" vector-effect="non-scaling-stroke" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
        <span class="spark-dot" style="left:${dotLeftPct}%;top:${dotTopPct}%;background:${color};"></span>
      </div>
    `;
  }

  function resolveDialMode(config) {
    if (config.dial_mode === "single" || config.dial_mode === "per_room" || config.dial_mode === "off") {
      return config.dial_mode;
    }
    return config.show_dial === false ? "off" : "single";
  }

  const SCHEDULE_PRESETS = {
    living: {
      weekday: [
        { time: "06:30", action: "heat", temperature: 22.0, label: "晨起预热" },
        { time: "09:00", action: "heat", temperature: 21.5, label: "白天舒适" },
        { time: "17:00", action: "heat", temperature: 22.0, label: "傍晚升温" },
        { time: "20:30", action: "heat", temperature: 18.5, label: "夜间保温" },
      ],
      weekend: [
        { time: "07:30", action: "heat", temperature: 22.0, label: "周末全天" },
        { time: "20:30", action: "heat", temperature: 18.5, label: "夜间保温" },
      ],
    },
    master: {
      weekday: [
        { time: "06:45", action: "heat", temperature: 22.0, label: "起床预热" },
        { time: "08:30", action: "heat", temperature: 19.0, label: "上班节能" },
        { time: "19:30", action: "heat", temperature: 22.0, label: "睡前升温" },
        { time: "21:15", action: "heat", temperature: 19.0, label: "夜间安睡" },
      ],
      weekend: [
        { time: "07:30", action: "heat", temperature: 22.0, label: "起床预热" },
        { time: "09:30", action: "heat", temperature: 20.5, label: "周末保温" },
        { time: "19:30", action: "heat", temperature: 22.0, label: "睡前升温" },
        { time: "21:15", action: "heat", temperature: 19.0, label: "夜间安睡" },
      ],
    },
    kids: {
      weekday: [
        { time: "06:45", action: "heat", temperature: 21.5, label: "起床预热" },
        { time: "09:00", action: "heat", temperature: 21.0, label: "白天舒适" },
        { time: "19:00", action: "heat", temperature: 22.0, label: "睡前升温" },
        { time: "21:15", action: "heat", temperature: 19.5, label: "夜间安睡" },
      ],
      weekend: [
        { time: "07:30", action: "heat", temperature: 21.5, label: "周末舒适" },
        { time: "19:00", action: "heat", temperature: 22.0, label: "睡前升温" },
        { time: "21:15", action: "heat", temperature: 19.5, label: "夜间安睡" },
      ],
    },
    study: {
      weekday: [
        { time: "08:30", action: "heat", temperature: 21.5, label: "工作舒适" },
        { time: "21:00", action: "off", temperature: 18.0, label: "夜间关闭" },
      ],
      weekend: [
        { time: "09:30", action: "heat", temperature: 21.5, label: "日间舒适" },
        { time: "21:00", action: "off", temperature: 18.0, label: "夜间关闭" },
      ],
    },
  };

  function timeToMinutes(timeStr) {
    if (typeof timeStr !== "string") return 0;
    const parts = timeStr.split(":");
    const hh = Number(parts[0] || 0);
    const mm = Number(parts[1] || 0);
    if (!Number.isFinite(hh) || !Number.isFinite(mm)) return 0;
    return Math.max(0, Math.min(1439, hh * 60 + mm));
  }

  function buildTimelineSegments(slots) {
    if (!Array.isArray(slots) || slots.length === 0) return [];
    const sorted = [...slots]
      .map((s) => ({ ...s, _min: timeToMinutes(s.time) }))
      .sort((a, b) => a._min - b._min);

    const segs = [];
    // Leading wrap-around segment from 00:00 until first slot inherits last slot
    if (sorted[0]._min > 0) {
      const carry = sorted[sorted.length - 1];
      const st = carry.action === "off" ? null : getTemperatureThermalStyle(carry.temperature);
      segs.push({
        startMin: 0,
        endMin: sorted[0]._min,
        startPct: 0,
        widthPct: (sorted[0]._min / 1440) * 100,
        action: carry.action,
        temperature: carry.temperature,
        color: st ? st.color : "rgba(148, 163, 184, 0.35)",
      });
    }

    for (let i = 0; i < sorted.length; i++) {
      const cur = sorted[i];
      const endMin = i + 1 < sorted.length ? sorted[i + 1]._min : 1440;
      if (endMin <= cur._min) continue;
      const st = cur.action === "off" ? null : getTemperatureThermalStyle(cur.temperature);
      segs.push({
        startMin: cur._min,
        endMin,
        startPct: (cur._min / 1440) * 100,
        widthPct: ((endMin - cur._min) / 1440) * 100,
        action: cur.action,
        temperature: cur.temperature,
        color: st ? st.color : "rgba(148, 163, 184, 0.35)",
      });
    }
    return segs;
  }

  function findLatestUndoableChange(learning, nowMs = Date.now()) {
    if (!learning || !Array.isArray(learning.recent_changes)) return null;
    for (const item of learning.recent_changes) {
      if (!item || item.undone || !item.can_undo) continue;
      const ts = parseTimestampMs(item.timestamp);
      if (ts !== null && nowMs - ts > 48 * 3600 * 1000) continue;
      return item;
    }
    return null;
  }

  function formatConfidenceLabel(confidence, heatSamples = 0) {
    const pct = Math.round(Math.max(0, Math.min(1, Number(confidence) || 0)) * 100);
    if (heatSamples <= 0) return "后台采集中";
    if (pct >= 75) return `模型成熟 ${pct}%`;
    return `学习中 ${pct}%`;
  }

  function buildFingerprint(vm, config, uiState = {}) {
    return JSON.stringify({
      title: vm.title,
      layout: config.layout || "grid",
      columns: config.columns || "auto",
      show_header: Boolean(config.show_header),
      show_schedule: config.show_schedule !== false,
      dial_mode: resolveDialMode(config),
      show_humidity: config.show_humidity !== false,
      show_global_controls: Boolean(config.show_global_controls),
      show_chart: config.show_chart !== false,
      show_sparkline: config.show_sparkline !== false,
      buttons_only_temp: Boolean(config.buttons_only_temp),
      chart_hours: uiState.hours || config.chart_hours || 24,
      chart_w: uiState.chartW || 560,
      active_room: uiState.activeRoomId || null,
      chart_selected: uiState.selectedChartEntity || null,
      chart_rev: uiState.historyRev || 0,
      chart_loading: Boolean(uiState.loading),
      sched_open: Boolean(uiState.schedOpen),
      sched_panel: uiState.schedPanelKey || null,
      sched_drawer_tab: uiState.schedDrawerTab || "schedule",
      sched_room: uiState.schedRoom || null,
      sched_day: uiState.schedDay || "weekday",
      sched_draft_rev: uiState.schedDraftRev || 0,
      sched_saved: Boolean(uiState.schedSaved),
      opt_sched_rev: uiState.optSchedRev || 0,
      sched_live: vm.schedule || null,
      learning_live: vm.learning || null,
      learn_reset_confirm: Boolean(uiState.learnResetConfirm),
      learn_dismissed_id: uiState.dismissedBannerId || null,
      ext_tip: uiState.extTipEntity || null,
      step: config.temp_step || "auto",
      rooms: vm.rooms.map((r) => [
        r.entity_id,
        r.room_name,
        r.status,
        r.is_on,
        r.current_temperature,
        r.target_temperature,
        r.humidity,
        r.temperature_source || "panel",
        r.panel_temperature ?? null,
        r.panel_target_temperature ?? null,
        r.calibration_active ? 1 : 0,
        r._pending ? 1 : 0,
      ]),
    });
  }

  const CARD_STYLES = `
    :host {
      display: block;
      --itherm-lime: #d8ff1f;
      --itherm-lime-ink: #111318;
      --itherm-blue: #5b6ef5;
      --itherm-periwinkle: #8eb0ff;
      --itherm-periwinkle-soft: rgba(142, 176, 255, 0.22);
      --itherm-periwinkle-border: rgba(91, 110, 245, 0.34);
      --itherm-mint: #10b981;
      --itherm-heat: #f97316;
      --itherm-heat-light: #fb923c;
      --itherm-heat-deep: #ea580c;
      --itherm-heat-soft: rgba(249, 115, 22, 0.16);
      --itherm-ink: #111318;
      --itherm-card-bg: var(--ha-card-background, var(--card-background-color, #ffffff));
      --itherm-pill-bg: var(--secondary-background-color, #f4f5f7);
      --itherm-border: var(--divider-color, rgba(17, 24, 39, 0.08));
      --itherm-tick-off: rgba(138, 148, 166, 0.28);
      --itherm-radius-xl: 26px;
      --itherm-radius-lg: 22px;
      --itherm-radius-pill: 999px;
    }

    ha-card {
      display: block;
      padding: 16px;
      border-radius: var(--ha-card-border-radius, var(--itherm-radius-xl));
      background: var(--itherm-card-bg);
      border: none;
      box-shadow: none;
      color: var(--primary-text-color, #111318);
      box-sizing: border-box;
      overflow: hidden;
    }

    /* Top Soft Thermal Pill Header Banner */
    .header-bar {
      display: flex;
      align-items: center;
      gap: 10px;
      margin-bottom: 14px;
    }

    .hub-avatar {
      width: 46px;
      height: 46px;
      border-radius: 50%;
      background: var(--itherm-pill-bg);
      border: none;
      color: var(--primary-text-color, #111318);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    .hub-avatar svg {
      width: 22px;
      height: 22px;
    }

    .summary-banner {
      flex: 1;
      min-width: 0;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 10px 14px 10px 18px;
      border-radius: var(--itherm-radius-pill);
      background: linear-gradient(
        105deg,
        rgba(40, 133, 239, 0.12) 0%,
        rgba(56, 189, 248, 0.09) 28%,
        rgba(125, 211, 252, 0.03) 48%,
        rgba(253, 200, 74, 0.10) 74%,
        rgba(249, 104, 19, 0.14) 100%
      );
      color: var(--primary-text-color, #111318);
    }

    .banner-text {
      min-width: 0;
    }

    .banner-title {
      font-size: 15px;
      font-weight: 700;
      line-height: 1.2;
      letter-spacing: -0.01em;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .banner-sub {
      margin-top: 2px;
      font-size: 12px;
      font-weight: 550;
      color: var(--secondary-text-color, #6b7280);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      display: flex;
      align-items: center;
      gap: 6px;
    }

    .banner-heating-tag {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      color: var(--itherm-heat);
      font-weight: 650;
    }

    .heat-live-dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: var(--itherm-heat);
      flex-shrink: 0;
      box-shadow: 0 0 0 0 rgba(249, 115, 22, 0.55);
      animation: itherm-dot-pulse 2s ease-out infinite;
    }

    @keyframes itherm-dot-pulse {
      0% {
        box-shadow: 0 0 0 0 rgba(249, 115, 22, 0.55);
      }
      70% {
        box-shadow: 0 0 0 5px rgba(249, 115, 22, 0);
      }
      100% {
        box-shadow: 0 0 0 0 rgba(249, 115, 22, 0);
      }
    }

    @keyframes itherm-heat-halo {
      0%, 100% {
        box-shadow: 0 0 0 0 rgba(249, 115, 22, 0.36);
      }
      50% {
        box-shadow: 0 0 0 5px rgba(249, 115, 22, 0.08);
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .heat-live-dot,
      .room-tile.is-heating .room-icon-badge,
      .dial-card.is-heating .dial-emblem,
      .arc-delta-glow,
      .arc-delta-highlight,
      .arc-delta-pulse,
      .arc-target-halo {
        animation: none !important;
      }
      .arc-delta-pulse {
        opacity: 0 !important;
      }
    }

    .banner-avg-pill {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 6px 12px;
      border-radius: var(--itherm-radius-pill);
      background: var(--itherm-card-bg);
      color: var(--primary-text-color, #111318);
      font-size: 13px;
      font-weight: 700;
      font-variant-numeric: tabular-nums;
      flex-shrink: 0;
    }

    .banner-avg-dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      flex-shrink: 0;
    }

    .banner-actions {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-shrink: 0;
    }

    .black-pill-btn {
      border: none;
      background: var(--itherm-ink);
      color: #ffffff;
      border-radius: var(--itherm-radius-pill);
      padding: 6px 13px;
      font-size: 12px;
      font-weight: 600;
      white-space: nowrap;
      cursor: pointer;
      font-family: inherit;
      transition: transform 0.12s ease, opacity 0.15s ease;
    }

    .black-pill-btn:hover {
      opacity: 0.88;
    }

    .black-pill-btn:active {
      transform: scale(0.95);
    }

    .black-pill-btn.ghost {
      background: var(--itherm-card-bg);
      color: var(--primary-text-color, #111318);
    }

    /* Top Compact Room Selector Strip (1x4 single row) */
    .room-selector-strip {
      display: grid;
      grid-template-columns: repeat(var(--itherm-selector-cols, 4), minmax(0, 1fr));
      gap: 8px;
      margin-bottom: 14px;
    }

    .room-mini-card {
      position: relative;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 4px;
      min-width: 0;
      padding: 10px 6px 9px;
      border-radius: 18px;
      border: none;
      background: var(--itherm-pill-bg);
      color: var(--primary-text-color, #111318);
      font-family: inherit;
      text-align: center;
      cursor: pointer;
      -webkit-tap-highlight-color: transparent;
      box-shadow: inset 0 0 0 1px var(--itherm-border);
      transition: transform 0.14s ease, box-shadow 0.18s ease, background 0.2s ease, opacity 0.16s ease;
    }

    .room-mini-card:active {
      transform: scale(0.96);
    }

    .room-mini-card.is-heating {
      background:
        radial-gradient(circle at 50% 0%, rgba(249, 115, 22, 0.22) 0%, transparent 72%),
        var(--itherm-pill-bg);
      box-shadow: inset 0 0 0 1px rgba(249, 115, 22, 0.32);
    }

    .room-mini-card.is-idle {
      background:
        radial-gradient(circle at 50% 0%, rgba(16, 185, 129, 0.14) 0%, transparent 72%),
        var(--itherm-pill-bg);
      box-shadow: inset 0 0 0 1px rgba(16, 185, 129, 0.22);
    }

    .room-mini-card.is-off {
      opacity: 0.78;
    }

    .room-mini-card.is-unavailable {
      opacity: 0.56;
    }

    .room-mini-card.is-selected {
      opacity: 1;
      transform: translateY(-1px);
      box-shadow:
        0 0 0 2px var(--primary-text-color, #111318),
        0 6px 14px rgba(15, 23, 42, 0.10);
    }

    .room-mini-card.is-heating.is-selected {
      box-shadow:
        0 0 0 2px var(--itherm-heat, #f97316),
        0 6px 16px rgba(249, 115, 22, 0.22);
    }

    .room-mini-card.is-idle.is-selected {
      box-shadow:
        0 0 0 2px var(--itherm-mint, #10b981),
        0 6px 14px rgba(16, 185, 129, 0.16);
    }

    .room-mini-heading {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 4px;
      width: 100%;
      min-width: 0;
    }

    .room-mini-name {
      min-width: 0;
      font-size: 12px;
      font-weight: 700;
      line-height: 1.2;
      color: var(--primary-text-color, #111318);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .room-mini-temp {
      font-size: 19px;
      font-weight: 800;
      line-height: 1.1;
      letter-spacing: -0.02em;
      font-variant-numeric: tabular-nums;
      color: var(--primary-text-color, #111318);
    }

    .room-mini-card.is-heating .room-mini-temp {
      color: var(--itherm-heat, #f97316);
    }

    .room-mini-state {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 14px;
      height: 14px;
      flex: 0 0 14px;
      color: var(--secondary-text-color, #6b7280);
    }

    .room-mini-state svg {
      display: block;
      width: 100%;
      height: 100%;
    }

    .room-mini-card.is-heating .room-mini-state {
      color: var(--itherm-heat, #f97316);
    }

    @media (max-width: 390px) {
      .room-selector-strip {
        gap: 6px;
      }

      .room-mini-card {
        padding: 9px 4px 8px;
        border-radius: 15px;
      }

      .room-mini-temp {
        font-size: 17px;
      }

      .room-mini-heading {
        gap: 3px;
      }
    }

    /* Hero Radial Tick Thermostat Dial Card */
    .dial-card {
      padding: 16px 18px 16px;
      border-radius: var(--itherm-radius-lg);
      background: var(--itherm-pill-bg);
      border: none;
      margin-bottom: 12px;
      transition: background 0.25s ease, box-shadow 0.25s ease;
    }

    .dial-card.is-heating {
      background:
        radial-gradient(circle at 12% 0%, rgba(249, 115, 22, 0.16) 0%, transparent 56%),
        var(--itherm-pill-bg);
      box-shadow: inset 0 0 0 1px rgba(251, 146, 60, 0.24);
    }

    .dial-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }

    .dial-title-group {
      display: flex;
      align-items: center;
      gap: 11px;
      min-width: 0;
    }

    .dial-emblem {
      width: 36px;
      height: 36px;
      border-radius: 50%;
      background: var(--itherm-card-bg);
      border: none;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      color: var(--primary-text-color, #111318);
      flex-shrink: 0;
      transition: background 0.2s ease, color 0.2s ease, box-shadow 0.2s ease;
    }

    .dial-card.is-heating .dial-emblem {
      background: linear-gradient(135deg, var(--itherm-heat-light) 0%, var(--itherm-heat-deep) 100%);
      color: #ffffff;
      animation: itherm-heat-halo 2.4s ease-in-out infinite;
    }

    .dial-emblem svg {
      width: 19px;
      height: 19px;
    }

    .dial-room-btn {
      all: unset;
      cursor: pointer;
      min-width: 0;
    }

    .dial-room-name {
      font-size: 16px;
      font-weight: 700;
      line-height: 1.2;
      color: var(--primary-text-color, #111318);
    }

    .dial-room-sub {
      margin-top: 2px;
      font-size: 12px;
      color: var(--secondary-text-color, #6b7280);
      font-variant-numeric: tabular-nums;
    }

    /* Iconic "On • (⏻)" pill toggle straight from reference */
    .power-pill {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 4px 4px 4px 12px;
      border-radius: var(--itherm-radius-pill);
      border: none;
      background: var(--itherm-card-bg);
      color: var(--primary-text-color, #111318);
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      font-family: inherit;
      flex-shrink: 0;
      transition: transform 0.12s ease;
    }

    .power-pill:active:not(:disabled) {
      transform: scale(0.96);
    }

    .power-pill:disabled {
      opacity: 0.45;
      cursor: not-allowed;
    }

    .power-pill .p-dot {
      width: 4px;
      height: 4px;
      border-radius: 50%;
      background: var(--secondary-text-color, #6b7280);
      opacity: 0.6;
    }

    .power-pill[aria-checked="true"] .p-dot {
      background: var(--itherm-blue);
      opacity: 1;
    }

    .power-pill .p-circle {
      width: 28px;
      height: 28px;
      border-radius: 50%;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      background: rgba(127, 127, 127, 0.2);
      color: var(--primary-text-color, #111318);
      transition: background 0.2s ease, color 0.2s ease;
    }

    .power-pill[aria-checked="true"] .p-circle {
      background: var(--itherm-ink);
      color: #ffffff;
      box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.12);
    }

    .power-pill .p-circle svg {
      width: 14px;
      height: 14px;
    }

    .dial-meta-row {
      margin-top: 10px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }

    .status-chip {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 4px 11px;
      border-radius: var(--itherm-radius-pill);
      font-size: 11px;
      font-weight: 650;
      background: var(--itherm-periwinkle-soft);
      color: var(--itherm-blue);
    }

    .status-chip.is-heating {
      background: var(--itherm-heat-soft);
      color: var(--itherm-heat);
    }

    .status-chip.is-idle {
      background: rgba(16, 185, 129, 0.14);
      color: var(--itherm-mint);
    }

    .status-chip.is-off,
    .status-chip.is-unavailable {
      background: rgba(127, 127, 127, 0.12);
      color: var(--secondary-text-color, #6b7280);
    }

    .status-chip.is-ext {
      background: rgba(14, 165, 233, 0.14);
      color: #0284c7;
    }

    .status-chip.is-ext-fallback {
      background: rgba(245, 158, 11, 0.15);
      color: #d97706;
    }

    .status-chip.is-ext-btn {
      border: none;
      font-family: inherit;
      cursor: pointer;
      -webkit-tap-highlight-color: transparent;
      transition: transform 0.12s ease, box-shadow 0.15s ease;
    }

    .status-chip.is-ext-btn:active {
      transform: scale(0.96);
    }

    .status-chip.is-ext-btn.is-open {
      box-shadow: 0 0 0 1.5px currentColor;
    }

    .ext-tip-caret {
      font-size: 9px;
      opacity: 0.78;
      transition: transform 0.15s ease;
      display: inline-block;
    }

    .status-chip.is-ext-btn.is-open .ext-tip-caret {
      transform: rotate(180deg);
    }

    .ext-calib-tip {
      margin-top: 8px;
      padding: 11px 13px;
      border-radius: 16px;
      background: var(--itherm-card-bg, #ffffff);
      border: 1px solid rgba(14, 165, 233, 0.22);
      box-shadow: 0 8px 22px rgba(15, 23, 42, 0.08);
      font-size: 12px;
      color: var(--primary-text-color, #111318);
    }

    .ext-calib-tip.is-fallback {
      border-color: rgba(245, 158, 11, 0.3);
    }

    .ext-calib-tip-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin-bottom: 8px;
    }

    .ext-calib-tip-title {
      font-size: 12px;
      font-weight: 700;
      color: #0284c7;
    }

    .ext-calib-tip.is-fallback .ext-calib-tip-title {
      color: #d97706;
    }

    .ext-calib-tip-close {
      border: none;
      background: rgba(148, 163, 184, 0.16);
      color: var(--secondary-text-color, #6b7280);
      width: 20px;
      height: 20px;
      border-radius: 50%;
      font-size: 13px;
      line-height: 1;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      padding: 0;
    }

    .ext-calib-tip-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 6px 12px;
    }

    .ext-calib-metric {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 6px;
      padding: 5px 8px;
      border-radius: 10px;
      background: var(--itherm-pill-bg, #f4f5f7);
    }

    .ext-calib-label {
      font-size: 11px;
      color: var(--secondary-text-color, #6b7280);
    }

    .ext-calib-val {
      font-size: 12px;
      font-weight: 700;
      font-variant-numeric: tabular-nums;
    }

    .ext-calib-source {
      margin-top: 7px;
      font-size: 11px;
      color: var(--secondary-text-color, #6b7280);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .ext-calib-fallback-msg {
      margin: 0;
      font-size: 11.5px;
      line-height: 1.45;
      color: var(--secondary-text-color, #6b7280);
    }

    .dial-more-btn {
      width: 30px;
      height: 30px;
      border-radius: 50%;
      border: none;
      background: var(--itherm-ink);
      color: #ffffff;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.12);
      transition: transform 0.12s ease;
    }

    .dial-more-btn:active {
      transform: scale(0.92);
    }

    .dial-more-btn svg {
      width: 14px;
      height: 14px;
    }

    .dial-stage {
      position: relative;
      max-width: 340px;
      margin: 4px auto 0;
      user-select: none;
    }

    .dial-svg {
      display: block;
      width: 100%;
      height: auto;
      cursor: pointer;
      touch-action: pan-y;
      overflow: visible;
    }

    .dial-svg.is-buttons-only,
    .mini-dial-svg.is-buttons-only {
      cursor: default;
    }

    .dial-knob-hit {
      cursor: grab;
      touch-action: none;
    }

    .dial-knob-hit:active {
      cursor: grabbing;
    }

    .arc-delta-glow {
      pointer-events: none;
      opacity: 0.18;
      animation: itherm-delta-glow-breathe 2.1s ease-in-out infinite;
    }

    .arc-delta-glow.is-cool {
      animation-duration: 2.6s;
    }

    .arc-delta-highlight {
      pointer-events: none;
      animation: itherm-delta-core-pulse 2.1s ease-in-out infinite;
    }

    .arc-delta-highlight.is-cool {
      animation-duration: 2.6s;
    }

    .arc-delta-pulse {
      pointer-events: none;
      stroke-dasharray: 28 140;
      stroke-dashoffset: 28;
      opacity: 0;
      animation: itherm-delta-travel 2.1s cubic-bezier(0.36, 0, 0.24, 1) infinite;
    }

    .arc-delta-pulse.is-cool {
      animation-duration: 2.6s;
    }

    .arc-target-halo {
      pointer-events: none;
    }

    .arc-target-halo.is-pulsing {
      animation: itherm-target-arrival 2.1s ease-out infinite;
    }

    .arc-target-halo.is-pulsing.is-cool {
      animation-duration: 2.6s;
    }

    @keyframes itherm-delta-glow-breathe {
      0%, 100% {
        opacity: 0.12;
        stroke-width: 10;
      }
      50% {
        opacity: 0.32;
        stroke-width: 13.5;
      }
    }

    @keyframes itherm-delta-core-pulse {
      0%, 100% {
        opacity: 0.82;
      }
      50% {
        opacity: 1;
      }
    }

    @keyframes itherm-delta-travel {
      0% {
        stroke-dashoffset: 28;
        opacity: 0;
      }
      14% {
        opacity: 0.95;
      }
      78% {
        opacity: 0.95;
      }
      95%, 100% {
        stroke-dashoffset: -102;
        opacity: 0;
      }
    }

    @keyframes itherm-target-arrival {
      0%, 68%, 100% {
        opacity: 0.65;
      }
      84% {
        opacity: 1;
      }
    }

    .arc-cur-label {
      font-size: 12px;
      font-weight: 650;
      fill: var(--primary-text-color, #1e293b);
      opacity: 0.78;
      font-variant-numeric: tabular-nums;
      pointer-events: none;
    }

    .dial-center-readout {
      position: absolute;
      left: 50%;
      bottom: 12px;
      transform: translateX(-50%);
      text-align: center;
      pointer-events: none;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }

    .dial-cur-mini {
      font-size: 11px;
      font-weight: 600;
      color: var(--secondary-text-color, #6b7280);
      margin-bottom: 3px;
    }

    .dial-big-temp {
      display: inline-flex;
      align-items: baseline;
      justify-content: center;
      font-size: 44px;
      font-weight: 700;
      line-height: 1;
      letter-spacing: -0.03em;
      color: var(--primary-text-color, #111318);
    }

    .dial-big-temp.is-dim {
      opacity: 0.48;
    }

    .dial-big-dec {
      font-size: 28px;
      font-weight: 650;
      letter-spacing: -0.02em;
    }

    .dial-big-unit {
      font-size: 24px;
      font-weight: 600;
      margin-left: 1px;
      opacity: 0.85;
    }

    .dial-temp-caption {
      margin-top: 5px;
      font-size: 11.5px;
      font-weight: 550;
      color: var(--secondary-text-color, #6b7280);
    }

    .dial-temp-caption.is-heating {
      color: var(--itherm-heat, #f97316);
      font-weight: 650;
    }

    .dial-controls-row {
      margin-top: 6px;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 14px;
    }

    .dial-step-btn {
      width: 38px;
      height: 38px;
      border-radius: 50%;
      border: none;
      background: var(--itherm-card-bg);
      color: var(--primary-text-color, #111318);
      font-size: 20px;
      font-weight: 500;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      font-family: inherit;
      transition: transform 0.1s ease, background 0.15s ease;
    }

    .dial-step-btn:hover:not(:disabled) {
      background: var(--itherm-periwinkle-soft);
    }

    .dial-step-btn:active:not(:disabled) {
      transform: scale(0.92);
    }

    .dial-step-btn:disabled {
      opacity: 0.35;
      cursor: not-allowed;
    }

    .dial-range-hint {
      font-size: 11px;
      color: var(--secondary-text-color, #6b7280);
      font-variant-numeric: tabular-nums;
    }

    /* Room Bento Grid & Pill List */
    .rooms {
      display: grid;
      gap: 10px;
      grid-template-columns: repeat(auto-fill, minmax(175px, 1fr));
    }

    .rooms.layout-list {
      grid-template-columns: 1fr;
    }

    .rooms.cols-1 { grid-template-columns: 1fr; }
    .rooms.cols-2 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .rooms.cols-3 { grid-template-columns: repeat(3, minmax(0, 1fr)); }

    @media (max-width: 440px) {
      .rooms.cols-2,
      .rooms.cols-3 {
        grid-template-columns: 1fr;
      }
    }

    .room-tile {
      position: relative;
      display: flex;
      flex-direction: column;
      gap: 10px;
      padding: 13px;
      border-radius: var(--itherm-radius-lg);
      background: var(--itherm-pill-bg);
      border: none;
      transition: background 0.2s ease, transform 0.14s ease, opacity 0.2s ease;
      box-sizing: border-box;
      min-width: 0;
      cursor: pointer;
    }

    /* Selected room intensifies its thermal surface softly without borders */
    .room-tile.is-focused {
      background: var(--itherm-periwinkle-soft);
    }

    /* Active heating room stands out with warm flame-amber surface & subtle rim */
    .room-tile.is-heating {
      background: linear-gradient(
        140deg,
        rgba(249, 115, 22, 0.22) 0%,
        rgba(251, 146, 60, 0.11) 55%,
        rgba(245, 158, 11, 0.15) 100%
      );
      box-shadow: inset 0 0 0 1px rgba(251, 146, 60, 0.34);
    }

    .room-tile.is-heating.is-focused {
      background: linear-gradient(
        140deg,
        rgba(249, 115, 22, 0.30) 0%,
        rgba(251, 146, 60, 0.17) 55%,
        rgba(245, 158, 11, 0.22) 100%
      );
      box-shadow: inset 0 0 0 1.5px rgba(251, 146, 60, 0.50);
    }

    .room-tile.is-unavailable {
      opacity: 0.5;
      cursor: default;
    }

    .room-tile.is-pending {
      opacity: 0.92;
    }

    .room-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }

    .room-icon-badge {
      width: 34px;
      height: 34px;
      border-radius: 50%;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      background: var(--itherm-card-bg);
      color: var(--secondary-text-color, #6b7280);
      border: none;
      transition: background 0.2s ease, color 0.2s ease;
    }

    .room-tile.is-heating .room-icon-badge {
      background: linear-gradient(135deg, var(--itherm-heat-light) 0%, var(--itherm-heat-deep) 100%);
      color: #ffffff;
      animation: itherm-heat-halo 2.4s ease-in-out infinite;
    }

    .room-tile.is-idle .room-icon-badge {
      color: #ffffff;
    }

    .room-icon-badge svg {
      width: 16px;
      height: 16px;
    }

    .mini-power-btn {
      width: 30px;
      height: 30px;
      border-radius: 50%;
      border: none;
      background: var(--itherm-card-bg);
      color: var(--secondary-text-color, #6b7280);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      flex-shrink: 0;
      transition: background 0.2s ease, color 0.2s ease, transform 0.1s ease;
    }

    .mini-power-btn[aria-checked="true"] {
      background: var(--itherm-ink);
      color: #ffffff;
    }

    .mini-power-btn:active:not(:disabled) {
      transform: scale(0.9);
    }

    .mini-power-btn:disabled {
      opacity: 0.4;
      cursor: not-allowed;
    }

    .mini-power-btn svg {
      width: 14px;
      height: 14px;
    }

    .room-info {
      display: flex;
      align-items: flex-end;
      justify-content: space-between;
      gap: 6px;
    }

    .room-name-group {
      min-width: 0;
    }

    .room-name {
      font-size: 14px;
      font-weight: 700;
      line-height: 1.25;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .room-status-line {
      margin-top: 2px;
      font-size: 11px;
      font-weight: 550;
      color: var(--secondary-text-color, #6b7280);
      display: flex;
      align-items: center;
      gap: 4px;
    }

    .room-tile.is-heating .room-status-line {
      color: var(--itherm-heat);
      font-weight: 650;
    }

    .room-tile.is-idle .room-status-line {
      color: var(--itherm-mint);
    }

    .current-temp {
      font-size: 24px;
      font-weight: 750;
      line-height: 1;
      letter-spacing: -0.03em;
      font-variant-numeric: tabular-nums;
      flex-shrink: 0;
    }

    .current-unit {
      font-size: 12px;
      font-weight: 600;
      opacity: 0.65;
      margin-left: 1px;
    }

    .dial-nav-group {
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }

    .dial-nav-btn {
      width: 26px;
      height: 26px;
      border-radius: 50%;
      border: none;
      background: var(--itherm-card-bg);
      color: var(--primary-text-color, #111318);
      font-size: 14px;
      font-weight: 700;
      line-height: 1;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      font-family: inherit;
      transition: transform 0.1s ease, opacity 0.15s ease;
    }

    .dial-nav-btn:active {
      transform: scale(0.9);
    }

    .room-focus-tag {
      font-size: 10px;
      font-weight: 650;
      padding: 2px 7px;
      border-radius: var(--itherm-radius-pill);
      background: var(--itherm-card-bg);
      color: var(--primary-text-color, #111318);
      opacity: 0.85;
    }

    .room-top-right {
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }

    .mini-dial-wrap {
      position: relative;
      width: 100%;
      max-width: 170px;
      margin: -2px auto 0;
    }

    .mini-dial-svg {
      display: block;
      width: 100%;
      height: auto;
      cursor: pointer;
      touch-action: pan-y;
    }

    .mini-dial-center {
      position: absolute;
      left: 50%;
      bottom: 4px;
      transform: translateX(-50%);
      text-align: center;
      pointer-events: none;
      font-variant-numeric: tabular-nums;
    }

    .mini-dial-temp {
      font-size: 21px;
      font-weight: 750;
      line-height: 1;
      letter-spacing: -0.02em;
    }

    .mini-dial-sub {
      font-size: 10px;
      color: var(--secondary-text-color, #6b7280);
      margin-top: 2px;
    }

    /* Inline micro sparkline */
    .room-sparkline {
      height: 24px;
      margin: -2px 0 0;
    }

    .sparkline-wrap {
      position: relative;
      width: 100%;
      height: 24px;
    }

    .sparkline-svg {
      display: block;
      width: 100%;
      height: 24px;
      overflow: visible;
    }

    .spark-dot {
      position: absolute;
      width: 6px;
      height: 6px;
      border-radius: 50%;
      transform: translate(-50%, -50%);
      pointer-events: none;
    }

    /* Pill target temperature stepper */
    .stepper {
      margin-top: auto;
      display: grid;
      grid-template-columns: 30px 1fr 30px;
      align-items: center;
      gap: 4px;
      padding: 3px;
      border-radius: var(--itherm-radius-pill);
      background: var(--itherm-card-bg);
      border: none;
    }

    .room-tile.is-off .stepper {
      opacity: 0.7;
    }

    .step-btn {
      width: 30px;
      height: 28px;
      border-radius: 50%;
      border: none;
      background: transparent;
      color: var(--primary-text-color, #111318);
      font-size: 17px;
      font-weight: 500;
      line-height: 1;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      font-family: inherit;
      transition: background 0.14s ease, transform 0.1s ease;
    }

    .step-btn:hover:not(:disabled) {
      background: var(--itherm-pill-bg);
    }

    .step-btn:active:not(:disabled) {
      transform: scale(0.9);
    }

    .step-btn:disabled {
      opacity: 0.3;
      cursor: not-allowed;
    }

    .target-display {
      text-align: center;
      font-size: 13px;
      font-weight: 700;
      font-variant-numeric: tabular-nums;
      user-select: none;
      white-space: nowrap;
    }

    .target-prefix {
      font-size: 10px;
      font-weight: 550;
      color: var(--secondary-text-color, #6b7280);
      margin-right: 3px;
    }

    /* List layout: rounded pill rows like "AI Power Analytics" */
    .rooms.layout-list .room-tile {
      display: grid;
      grid-template-columns: 36px minmax(88px, 1fr) auto 128px 34px;
      align-items: center;
      gap: 10px;
      padding: 10px 14px;
      border-radius: var(--itherm-radius-pill);
    }

    .rooms.layout-list .room-top {
      display: contents;
    }

    .rooms.layout-list .room-icon-badge {
      order: 1;
    }

    .rooms.layout-list .room-info {
      display: contents;
    }

    .rooms.layout-list .room-name-group {
      order: 2;
    }

    .rooms.layout-list .current-temp {
      order: 3;
      font-size: 18px;
    }

    .rooms.layout-list .stepper {
      order: 4;
      margin-top: 0;
    }

    .rooms.layout-list .mini-power-btn {
      order: 5;
    }

    .rooms.layout-list .room-sparkline {
      display: none;
    }

    /* Temperature Curve Bento Panel */
    .chart-panel {
      margin-top: 12px;
      padding: 14px 16px 12px;
      border-radius: var(--itherm-radius-lg);
      background: var(--itherm-pill-bg);
      border: none;
    }

    .chart-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
    }

    .chart-title-wrap {
      display: flex;
      align-items: baseline;
      gap: 8px;
    }

    .chart-title {
      font-size: 14px;
      font-weight: 700;
    }

    .chart-subtitle {
      font-size: 11px;
      color: var(--secondary-text-color, #6b7280);
    }

    .range-pills {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      padding: 3px;
      border-radius: var(--itherm-radius-pill);
      background: var(--itherm-card-bg);
      border: none;
    }

    .range-btn {
      border: none;
      background: transparent;
      color: var(--secondary-text-color, #6b7280);
      font-size: 11px;
      font-weight: 600;
      padding: 4px 10px;
      border-radius: var(--itherm-radius-pill);
      cursor: pointer;
      font-family: inherit;
      transition: background 0.15s ease, color 0.15s ease;
    }

    .range-btn.is-selected {
      background: var(--itherm-ink);
      color: #ffffff;
    }

    .chart-legend {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
      margin-top: 10px;
      margin-bottom: 8px;
    }

    .legend-chip {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 4px 10px;
      border-radius: var(--itherm-radius-pill);
      border: none;
      background: var(--itherm-card-bg);
      color: var(--primary-text-color, #111318);
      font-size: 11px;
      font-weight: 600;
      cursor: pointer;
      font-family: inherit;
      font-variant-numeric: tabular-nums;
      transition: background 0.15s ease, opacity 0.15s ease;
    }

    .legend-chip.is-dimmed {
      opacity: 0.42;
    }

    .legend-chip.is-selected {
      background: var(--itherm-ink);
      color: #ffffff;
    }

    .legend-chip.is-selected .legend-temp {
      color: rgba(255, 255, 255, 0.72);
    }

    .legend-dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      flex-shrink: 0;
    }

    .legend-temp {
      color: var(--secondary-text-color, #6b7280);
      font-weight: 500;
    }

    .legend-target-hint {
      margin-left: auto;
      display: inline-flex;
      align-items: center;
      gap: 5px;
      font-size: 11px;
      color: var(--secondary-text-color, #6b7280);
    }

    .dashed-sample {
      width: 14px;
      height: 0;
      border-top: 1.5px dashed var(--itherm-blue);
    }

    .chart-svg-wrap {
      position: relative;
      width: 100%;
      touch-action: pan-y;
    }

    .chart-svg {
      display: block;
      width: 100%;
      height: auto;
      overflow: visible;
    }

    .chart-grid-line {
      stroke: var(--divider-color, rgba(127, 127, 127, 0.18));
      stroke-width: 1;
      stroke-dasharray: 3 3;
    }

    .chart-axis-text {
      fill: var(--secondary-text-color, #6b7280);
      font-size: 10px;
      font-variant-numeric: tabular-nums;
    }

    .chart-crosshair {
      stroke: var(--itherm-blue);
      stroke-width: 1.2;
      stroke-dasharray: 3 3;
      opacity: 0;
      pointer-events: none;
    }

    .chart-tooltip {
      position: absolute;
      top: 8px;
      left: 10px;
      z-index: 4;
      pointer-events: none;
      opacity: 0;
      transition: opacity 0.12s ease;
      padding: 8px 11px;
      border-radius: 14px;
      background: var(--itherm-card-bg);
      border: 1px solid var(--itherm-border);
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.14);
      font-size: 11px;
      line-height: 1.45;
      min-width: 118px;
      font-variant-numeric: tabular-nums;
    }

    .chart-tooltip.is-visible {
      opacity: 1;
    }

    .tooltip-time {
      font-weight: 700;
      margin-bottom: 4px;
    }

    .tooltip-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      color: var(--secondary-text-color, #6b7280);
    }

    .tooltip-name {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      color: var(--primary-text-color, #111318);
    }

    .tooltip-val {
      font-weight: 700;
      color: var(--primary-text-color, #111318);
    }

    .chart-empty {
      height: 104px;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 12px;
      color: var(--secondary-text-color, #6b7280);
    }

    .empty-state {
      padding: 24px 16px;
      text-align: center;
      border-radius: var(--itherm-radius-lg);
      border: 1px dashed var(--itherm-border);
      color: var(--secondary-text-color, #6b7280);
      font-size: 13px;
      line-height: 1.6;
    }

    .empty-state strong {
      display: block;
      color: var(--primary-text-color, #111318);
      margin-bottom: 4px;
      font-size: 14px;
    }

    /* Smart Schedule Bento Card, Strip & Visual Editor */
    .schedule-card {
      margin-bottom: 12px;
      border-radius: var(--itherm-radius-lg);
      background: var(--itherm-pill-bg);
      overflow: hidden;
      container-type: inline-size;
      transition: background 0.25s ease, box-shadow 0.25s ease;
    }

    .schedule-card.is-on {
      background:
        radial-gradient(circle at 10% 0%, rgba(59, 130, 246, 0.09) 0%, transparent 58%),
        var(--itherm-pill-bg);
    }

    .schedule-card.is-preheating {
      background:
        radial-gradient(circle at 10% 0%, rgba(249, 115, 22, 0.14) 0%, transparent 58%),
        var(--itherm-pill-bg);
      box-shadow: inset 0 0 0 1px rgba(251, 146, 60, 0.22);
    }

    .schedule-card.is-away,
    .schedule-card.is-coasting {
      background:
        radial-gradient(circle at 10% 0%, rgba(16, 185, 129, 0.12) 0%, transparent 58%),
        var(--itherm-pill-bg);
    }

    .schedule-card.is-learning {
      background:
        radial-gradient(circle at 10% 0%, rgba(139, 92, 246, 0.1) 0%, transparent 58%),
        var(--itherm-pill-bg);
    }

    .schedule-strip {
      padding: 12px 12px 11px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .schedule-strip-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }

    .schedule-strip-left {
      display: flex;
      align-items: center;
      gap: 9px;
      min-width: 0;
      flex: 1;
      cursor: pointer;
      -webkit-tap-highlight-color: transparent;
    }

    .schedule-strip-master {
      display: flex;
      align-items: center;
      flex-shrink: 0;
    }

    .sched-icon-circle {
      width: 34px;
      height: 34px;
      border-radius: 50%;
      background: var(--itherm-card-bg);
      color: var(--secondary-text-color, #6b7280);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    .sched-icon-circle.is-on {
      background: rgba(59, 130, 246, 0.16);
      color: #3b82f6;
    }

    .sched-icon-circle.is-preheating {
      background: rgba(249, 115, 22, 0.16);
      color: #ea580c;
    }

    .sched-icon-circle.is-coasting,
    .sched-icon-circle.is-away {
      background: rgba(16, 185, 129, 0.16);
      color: #10b981;
    }

    .sched-icon-circle.is-learning {
      background: rgba(139, 92, 246, 0.16);
      color: #7c3aed;
    }

    .sched-icon-circle svg {
      width: 17px;
      height: 17px;
    }

    .sched-strip-title {
      display: flex;
      align-items: center;
      gap: 6px;
      min-width: 0;
      flex-wrap: nowrap;
      overflow: hidden;
    }

    .sched-title-text {
      font-size: 14.5px;
      font-weight: 700;
      line-height: 1.2;
      letter-spacing: -0.01em;
      white-space: nowrap;
      flex-shrink: 0;
    }

    .sched-badge {
      font-size: 10.5px;
      font-weight: 650;
      line-height: 1.2;
      padding: 2.5px 8px;
      border-radius: var(--itherm-radius-pill);
      background: var(--itherm-card-bg);
      color: var(--secondary-text-color, #6b7280);
      white-space: nowrap;
      flex-shrink: 0;
    }

    .sched-badge.is-on {
      background: rgba(59, 130, 246, 0.16);
      color: #3b82f6;
    }

    .sched-badge.is-away {
      background: rgba(16, 185, 129, 0.16);
      color: #10b981;
    }

    .sched-badge.is-learning {
      background: rgba(139, 92, 246, 0.14);
      color: #7c3aed;
    }

    .sched-badge.is-override {
      background: rgba(245, 158, 11, 0.16);
      color: #d97706;
    }

    .schedule-strip-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 5px;
      padding: 5px 5px 5px 9px;
      border-radius: 14px;
      background: var(--itherm-card-bg);
      cursor: pointer;
      -webkit-tap-highlight-color: transparent;
    }

    .schedule-strip-bar:active .sched-edit-btn {
      transform: scale(0.95);
    }

    .sched-strip-sub {
      flex: 1;
      min-width: 0;
      display: flex;
      align-items: center;
      gap: 3.5px;
      font-size: 11.5px;
      color: var(--secondary-text-color, #6b7280);
      white-space: nowrap;
      overflow: hidden;
      font-variant-numeric: tabular-nums;
    }

    .sched-sub-dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      flex-shrink: 0;
    }

    .sched-sub-dot.is-on {
      background: #3b82f6;
    }

    .sched-sub-dot.is-preheating {
      background: #f97316;
    }

    .sched-sub-dot.is-coasting,
    .sched-sub-dot.is-away {
      background: #10b981;
    }

    .sched-sub-dot.is-learning {
      background: #8b5cf6;
    }

    .sched-ev-prefix,
    .sched-ev-sep,
    .sched-ev-arrow {
      flex-shrink: 0;
    }

    .sched-ev-time {
      flex-shrink: 0;
      font-weight: 700;
      color: var(--primary-text-color, #111318);
    }

    .sched-ev-room,
    .sched-ev-text {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .sched-ev-room {
      color: var(--primary-text-color, #111318);
      font-weight: 600;
    }

    .sched-ev-target {
      flex-shrink: 0;
      font-weight: 700;
      color: #3b82f6;
    }

    .sched-ev-target.is-heat {
      color: var(--itherm-heat, #f97316);
    }

    .sched-ev-target.is-off {
      color: var(--secondary-text-color, #6b7280);
      font-weight: 600;
    }

    @media (max-width: 360px) {
      .sched-ev-prefix {
        display: none;
      }
    }

    @container (max-width: 285px) {
      .sched-next-prefix {
        display: none;
      }
    }

    .sched-edit-btn {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      border: none;
      background: var(--itherm-pill-bg);
      color: var(--primary-text-color, #111318);
      border-radius: var(--itherm-radius-pill);
      padding: 5px 9px;
      font-size: 11px;
      font-weight: 650;
      cursor: pointer;
      font-family: inherit;
      white-space: nowrap;
      flex-shrink: 0;
      transition: transform 0.1s ease, background 0.15s ease, color 0.15s ease;
    }

    .sched-edit-btn.is-open {
      background: var(--itherm-ink);
      color: #ffffff;
    }

    .sched-edit-btn:active {
      transform: scale(0.95);
    }

    .sched-btn-dot {
      width: 5px;
      height: 5px;
      border-radius: 50%;
      background: #8b5cf6;
      flex-shrink: 0;
    }

    .sched-chevron {
      font-size: 10px;
      line-height: 1;
      opacity: 0.72;
      transition: transform 0.18s ease;
    }

    .sched-edit-btn.is-open .sched-chevron {
      transform: rotate(180deg);
      opacity: 0.9;
    }

    .bento-switch {
      position: relative;
      width: 40px;
      height: 24px;
      border-radius: var(--itherm-radius-pill);
      border: none;
      padding: 0;
      background: rgba(148, 163, 184, 0.38);
      cursor: pointer;
      flex-shrink: 0;
      transition: background 0.2s ease, box-shadow 0.2s ease;
    }

    .bento-switch[aria-checked="true"] {
      background: var(--itherm-ink);
      box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.14);
    }

    .bento-switch-thumb {
      position: absolute;
      top: 3px;
      left: 3px;
      width: 18px;
      height: 18px;
      border-radius: 50%;
      background: #ffffff;
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.2);
      transition: transform 0.2s cubic-bezier(0.22, 1, 0.36, 1);
    }

    .bento-switch[aria-checked="true"] .bento-switch-thumb {
      transform: translateX(16px);
    }

    .override-pill {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      font-size: 10px;
      font-weight: 650;
      padding: 3px 8px;
      border-radius: var(--itherm-radius-pill);
      background: rgba(245, 179, 66, 0.2);
      color: #d97706;
    }

    .resume-mini-btn {
      border: none;
      background: var(--itherm-ink);
      color: #ffffff;
      border-radius: var(--itherm-radius-pill);
      padding: 2px 8px;
      font-size: 10px;
      font-weight: 650;
      cursor: pointer;
      font-family: inherit;
    }

    /* Expandable Visual Schedule Editor Panel */
    .schedule-drawer {
      margin: 0;
      padding: 12px 12px 14px;
      border-top: 1px solid var(--itherm-border);
      border-radius: 0;
      background: transparent;
      display: flex;
      flex-direction: column;
      gap: 11px;
    }

    .sched-global-box {
      padding: 12px 13px;
      border-radius: 18px;
      background: var(--itherm-card-bg);
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .sched-row-between {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
    }

    .sched-switch-row {
      flex-wrap: nowrap;
      align-items: center;
      gap: 12px;
    }

    .sched-row-copy {
      flex: 1;
      min-width: 0;
    }

    .sched-label-main {
      font-size: 13px;
      font-weight: 700;
    }

    .sched-label-sub {
      font-size: 11px;
      color: var(--secondary-text-color, #6b7280);
      margin-top: 2px;
    }

    .away-controls {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
      padding-top: 6px;
      border-top: 1px solid var(--itherm-border);
    }

    .seg-pills {
      display: inline-flex;
      gap: 3px;
      padding: 3px;
      border-radius: var(--itherm-radius-pill);
      background: var(--itherm-pill-bg);
    }

    .seg-btn {
      border: none;
      background: transparent;
      color: var(--secondary-text-color, #6b7280);
      font-size: 11px;
      font-weight: 650;
      padding: 5px 11px;
      border-radius: var(--itherm-radius-pill);
      white-space: nowrap;
      cursor: pointer;
      font-family: inherit;
    }

    .seg-btn.is-active {
      background: var(--itherm-ink);
      color: #ffffff;
    }

    .inline-stepper {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 3px 4px;
      border-radius: var(--itherm-radius-pill);
      background: var(--itherm-pill-bg);
      font-size: 12px;
      font-weight: 700;
      font-variant-numeric: tabular-nums;
    }

    .inline-step-btn {
      width: 26px;
      height: 26px;
      border-radius: 50%;
      border: none;
      background: var(--itherm-card-bg);
      color: var(--primary-text-color, #111318);
      font-size: 15px;
      font-weight: 600;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-family: inherit;
    }

    .sched-room-tabs {
      display: flex;
      flex-wrap: nowrap;
      gap: 6px;
      overflow-x: auto;
      scrollbar-width: none;
      -webkit-overflow-scrolling: touch;
      padding-bottom: 1px;
    }

    .sched-room-tabs::-webkit-scrollbar {
      display: none;
    }

    .sched-room-tab {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 6px 12px;
      border-radius: var(--itherm-radius-pill);
      border: none;
      background: var(--itherm-card-bg);
      color: var(--primary-text-color, #111318);
      font-size: 12px;
      font-weight: 650;
      white-space: nowrap;
      flex-shrink: 0;
      cursor: pointer;
      font-family: inherit;
    }

    .sched-room-tab.is-active {
      background: var(--itherm-ink);
      color: #ffffff;
    }

    .sched-room-dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: rgba(148, 163, 184, 0.45);
    }

    .sched-room-dot.is-on {
      background: #10b981;
    }

    .sched-room-box {
      padding: 12px 13px;
      border-radius: 18px;
      background: var(--itherm-card-bg);
      display: flex;
      flex-direction: column;
      gap: 11px;
    }

    /* 24-hour thermal timeline preview bar */
    .timeline-block {
      display: flex;
      flex-direction: column;
      gap: 5px;
    }

    .timeline-bar {
      position: relative;
      height: 12px;
      border-radius: var(--itherm-radius-pill);
      overflow: hidden;
      background: var(--itherm-pill-bg);
    }

    .timeline-seg {
      position: absolute;
      top: 0;
      bottom: 0;
    }

    .timeline-now {
      position: absolute;
      top: -2px;
      bottom: -2px;
      width: 2.5px;
      background: var(--primary-text-color, #111318);
      border-radius: 2px;
      z-index: 2;
    }

    .timeline-ticks {
      display: flex;
      justify-content: space-between;
      font-size: 10px;
      color: var(--secondary-text-color, #6b7280);
      font-variant-numeric: tabular-nums;
    }

    .slots-list {
      display: flex;
      flex-direction: column;
      gap: 7px;
    }

    .slot-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 5px;
      padding: 6px 8px;
      border-radius: 14px;
      background: var(--itherm-pill-bg);
      flex-wrap: wrap;
    }

    .slot-left {
      display: flex;
      align-items: center;
      gap: 5px;
    }

    .slot-time-input {
      border: none;
      border-radius: 10px;
      padding: 4px 6px;
      background: var(--itherm-card-bg);
      color: var(--primary-text-color, #111318);
      font-size: 12px;
      font-weight: 700;
      font-family: inherit;
      font-variant-numeric: tabular-nums;
    }

    .slot-time-input::-webkit-calendar-picker-indicator {
      margin-left: 2px;
      padding: 0;
      width: 13px;
      height: 13px;
      opacity: 0.55;
      cursor: pointer;
    }

    .slot-action-btn {
      border: none;
      border-radius: var(--itherm-radius-pill);
      padding: 4px 8px;
      font-size: 11px;
      font-weight: 650;
      white-space: nowrap;
      cursor: pointer;
      font-family: inherit;
      background: rgba(59, 130, 246, 0.16);
      color: #3b82f6;
    }

    .slot-action-btn.is-off {
      background: rgba(148, 163, 184, 0.22);
      color: var(--secondary-text-color, #6b7280);
    }

    .slot-right {
      display: flex;
      align-items: center;
      gap: 4px;
      margin-left: auto;
    }

    .slot-row .inline-stepper {
      gap: 2px;
      padding: 2px 3px;
      font-size: 11.5px;
    }

    .slot-row .inline-step-btn {
      width: 22px;
      height: 22px;
      font-size: 13px;
    }

    .slot-del-btn {
      width: 20px;
      height: 20px;
      border-radius: 50%;
      border: none;
      background: transparent;
      color: var(--secondary-text-color, #6b7280);
      font-size: 16px;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }

    .slot-del-btn:disabled {
      opacity: 0.25;
      cursor: not-allowed;
    }

    .sched-tools-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
    }

    .sched-preset-group {
      display: flex;
      align-items: center;
      gap: 5px;
      flex-wrap: wrap;
    }

    .soft-pill-btn {
      border: none;
      background: var(--itherm-pill-bg);
      color: var(--primary-text-color, #111318);
      border-radius: var(--itherm-radius-pill);
      padding: 5px 11px;
      font-size: 11px;
      font-weight: 650;
      white-space: nowrap;
      cursor: pointer;
      font-family: inherit;
    }

    .sched-footer {
      display: flex;
      align-items: center;
      justify-content: flex-end;
      gap: 8px;
      padding-top: 4px;
    }

    .sched-saved-msg {
      margin-right: auto;
      font-size: 12px;
      font-weight: 650;
      color: #10b981;
    }

    /* Nest Learning UI (True Radiant & Auto-Schedule) */
    .status-chip.is-preheating {
      background: rgba(249, 115, 22, 0.16);
      color: #ea580c;
    }

    .status-chip.is-coasting {
      background: rgba(16, 185, 129, 0.16);
      color: #059669;
    }

    .sched-badge.is-preheating {
      background: rgba(249, 115, 22, 0.16);
      color: #ea580c;
    }

    .sched-badge.is-coasting {
      background: rgba(16, 185, 129, 0.16);
      color: #059669;
    }

    .learn-toast {
      margin: 0 12px 11px;
      padding: 9px 12px;
      border-radius: 16px;
      background: rgba(139, 92, 246, 0.1);
      border: 1px solid rgba(139, 92, 246, 0.22);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      font-size: 12px;
      color: var(--primary-text-color, #111318);
    }

    .learn-toast-main {
      display: flex;
      align-items: center;
      gap: 7px;
      min-width: 0;
      line-height: 1.35;
    }

    .learn-toast-actions {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-shrink: 0;
    }

    .learn-undo-btn {
      border: none;
      background: rgba(139, 92, 246, 0.18);
      color: #7c3aed;
      border-radius: 999px;
      padding: 4px 10px;
      font-size: 11px;
      font-weight: 700;
      white-space: nowrap;
      cursor: pointer;
      font-family: inherit;
    }

    .learn-undo-btn:hover {
      background: rgba(139, 92, 246, 0.28);
    }

    .learn-dismiss-btn {
      border: none;
      background: transparent;
      color: var(--secondary-text-color, #6b7280);
      font-size: 15px;
      line-height: 1;
      cursor: pointer;
      padding: 2px 4px;
    }

    .drawer-mode-tabs {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 6px;
      background: rgba(148, 163, 184, 0.16);
      padding: 4px;
      border-radius: 14px;
    }

    .drawer-mode-btn {
      border: none;
      background: transparent;
      color: var(--secondary-text-color, #6b7280);
      border-radius: 10px;
      padding: 7px 10px;
      font-size: 12.5px;
      font-weight: 700;
      cursor: pointer;
      font-family: inherit;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      transition: background 0.18s ease, color 0.18s ease;
    }

    .drawer-mode-btn.is-active {
      background: var(--itherm-card-bg, #ffffff);
      color: var(--primary-text-color, #111318);
      box-shadow: 0 2px 6px rgba(15, 23, 42, 0.08);
    }

    .drawer-tab-dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: #8b5cf6;
      display: inline-block;
    }

    .slot-learned-badge {
      display: inline-flex;
      align-items: center;
      gap: 2px;
      padding: 2px 7px;
      border-radius: 999px;
      background: rgba(139, 92, 246, 0.14);
      color: #7c3aed;
      font-size: 10px;
      font-weight: 700;
      white-space: nowrap;
    }

    .learn-panel {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .learn-card {
      background: var(--itherm-card-bg);
      border-radius: 18px;
      padding: 12px 14px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .learn-card-title {
      font-size: 12.5px;
      font-weight: 750;
      color: var(--primary-text-color, #111318);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }

    .learn-weather-pill {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 3px 9px;
      border-radius: 999px;
      background: rgba(14, 165, 233, 0.14);
      color: #0284c7;
      font-size: 11px;
      font-weight: 650;
      white-space: nowrap;
      flex-shrink: 0;
    }

    .learn-weather-pill.is-fallback {
      background: rgba(148, 163, 184, 0.16);
      color: var(--secondary-text-color, #6b7280);
    }

    .thermal-room-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
      gap: 8px;
    }

    .thermal-room-card {
      background: var(--itherm-pill-bg);
      border-radius: 13px;
      padding: 10px 11px;
      display: flex;
      flex-direction: column;
      gap: 6px;
      border: none;
    }

    .thermal-room-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      font-size: 12px;
      font-weight: 700;
    }

    .thermal-conf-tag {
      font-size: 10px;
      font-weight: 650;
      color: var(--secondary-text-color, #6b7280);
    }

    .thermal-metrics {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 4px 8px;
      font-size: 11px;
      color: var(--secondary-text-color, #6b7280);
    }

    .thermal-metrics strong {
      color: var(--primary-text-color, #111318);
      font-weight: 700;
    }

    .thermal-conf-bar {
      height: 4px;
      border-radius: 999px;
      background: rgba(148, 163, 184, 0.22);
      overflow: hidden;
    }

    .thermal-conf-fill {
      height: 100%;
      border-radius: 999px;
      background: linear-gradient(90deg, #f97316, #10b981);
    }

    .learn-forming-list,
    .learn-history-list {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .learn-forming-row,
    .learn-history-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 8px 10px;
      border-radius: 12px;
      background: var(--itherm-pill-bg);
      border: none;
      font-size: 11.5px;
    }

    .learn-history-row.is-undone {
      opacity: 0.55;
      text-decoration: line-through;
    }

    .learn-progress-pill {
      padding: 2px 8px;
      border-radius: 999px;
      background: rgba(249, 115, 22, 0.14);
      color: #ea580c;
      font-size: 10.5px;
      font-weight: 700;
      white-space: nowrap;
    }

    .learn-empty-hint {
      font-size: 11.5px;
      color: var(--secondary-text-color, #6b7280);
      line-height: 1.45;
    }

    .danger-pill-btn {
      border: 1px solid rgba(239, 68, 68, 0.35);
      background: rgba(239, 68, 68, 0.1);
      color: #dc2626;
      border-radius: var(--itherm-radius-pill);
      padding: 5px 12px;
      font-size: 11px;
      font-weight: 700;
      cursor: pointer;
      font-family: inherit;
    }

    /* Per-room embedded Smart Schedule inside Hero Dial Card */
    .room-sched-panel {
      container-type: inline-size;
      margin-top: 14px;
      border-radius: 16px;
      background: var(--itherm-card-bg);
      overflow: hidden;
    }

    .room-sched-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 10px 12px;
    }

    .room-sched-trigger {
      flex: 1;
      min-width: 0;
      display: flex;
      align-items: center;
      gap: 8px;
      border: none;
      background: transparent;
      padding: 0;
      color: inherit;
      font-family: inherit;
      cursor: pointer;
      text-align: left;
      -webkit-tap-highlight-color: transparent;
    }

    .room-sched-trigger:active {
      opacity: 0.78;
    }

    .room-sched-icon {
      width: 28px;
      height: 28px;
      border-radius: 50%;
      background: var(--itherm-pill-bg);
      color: var(--secondary-text-color, #6b7280);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    .room-sched-icon svg {
      width: 15px;
      height: 15px;
    }

    .room-sched-icon.is-on {
      background: rgba(59, 130, 246, 0.16);
      color: #3b82f6;
    }

    .room-sched-icon.is-preheating {
      background: rgba(249, 115, 22, 0.16);
      color: #ea580c;
    }

    .room-sched-icon.is-coasting,
    .room-sched-icon.is-away {
      background: rgba(16, 185, 129, 0.16);
      color: #10b981;
    }

    .room-sched-icon.is-learning {
      background: rgba(139, 92, 246, 0.16);
      color: #7c3aed;
    }

    .room-sched-title {
      font-size: 13.5px;
      font-weight: 700;
      color: var(--primary-text-color, #111318);
      white-space: nowrap;
    }

    .room-sched-summary {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 5px;
      width: 100%;
      box-sizing: border-box;
      padding: 0 12px 10px;
      border: 0;
      background: transparent;
      color: var(--secondary-text-color, #6b7280);
      font: inherit;
      font-size: 11px;
      text-align: left;
      cursor: pointer;
    }

    .room-sched-detail { min-width: 0; overflow-wrap: anywhere; }
    .room-sched-time, .room-sched-target { white-space: nowrap; color: var(--primary-text-color, #111318); }
    .room-sched-panel button:focus-visible { outline: 2px solid var(--itherm-blue); outline-offset: -2px; }
    .rooms .room-sched-panel { margin-top: 0; min-width: 0; cursor: default; }
    .rooms.layout-list .room-sched-panel { grid-column: 1 / -1; order: 6; }
    .rooms.layout-list .room-tile:has(.room-sched-panel) { border-radius: var(--itherm-radius-lg); }

    .room-sched-chevron {
      font-size: 12px;
      line-height: 1;
      color: var(--secondary-text-color, #6b7280);
      transition: transform 0.18s ease;
    }

    .room-sched-chevron.is-open {
      transform: rotate(180deg);
    }

    @container (max-width: 220px) {
      .room-sched-bar { padding: 9px 8px; gap: 6px; }
      .room-sched-trigger { gap: 5px; }
      .room-sched-title { font-size: 12px; }
      .room-sched-icon { width: 24px; height: 24px; }
      .room-sched-trigger .sched-btn-dot { display: none; }
    }

    .room-sched-panel .schedule-drawer {
      padding: 10px 12px 12px;
      border-top: 1px solid var(--itherm-border);
    }

    .room-sched-panel .sched-global-box,
    .room-sched-panel .sched-room-box,
    .room-sched-panel .learn-card {
      background: var(--itherm-pill-bg);
    }

    .room-sched-panel .seg-pills,
    .room-sched-panel .inline-stepper,
    .room-sched-panel .timeline-block,
    .room-sched-panel .slot-row,
    .room-sched-panel .soft-pill-btn {
      background: var(--itherm-card-bg);
    }

    .room-sched-panel .slot-time-input,
    .room-sched-panel .slot-action-btn,
    .room-sched-panel .inline-step-btn,
    .room-sched-panel .slot-del-btn,
    .room-sched-panel .learn-history-row {
      background: var(--itherm-pill-bg);
    }

    .room-sched-panel .slot-action-btn {
      background: rgba(59, 130, 246, 0.12);
    }

    .schedule-modal {
      box-sizing: border-box;
      width: min(680px, calc(100vw - 48px));
      max-width: none;
      max-height: calc(100vh - 48px);
      max-height: calc(100dvh - 48px);
      margin: auto;
      padding: 0;
      border: 1px solid var(--itherm-border);
      border-radius: 28px;
      background: var(--itherm-card-bg);
      color: var(--primary-text-color, #111318);
      box-shadow: 0 24px 100px rgba(0, 0, 0, 0.25);
      overflow: hidden;
      overscroll-behavior: contain;
    }
    .schedule-modal[open] { display: flex; flex-direction: column; }
    .schedule-modal::backdrop { background: rgba(15, 23, 42, 0.48); }
    .schedule-modal-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      padding: 20px 24px 16px;
      flex-shrink: 0;
      border-bottom: 1px solid var(--itherm-border);
    }
    .schedule-modal-title { margin: 0; font-size: 20px; font-weight: 750; }
    .schedule-modal-subtitle { margin-top: 5px; font-size: 12px; color: var(--secondary-text-color, #6b7280); }
    .schedule-modal-close {
      display: grid;
      place-items: center;
      width: 36px;
      height: 36px;
      flex-shrink: 0;
      border: 0;
      border-radius: 50%;
      font-size: 24px;
      background: var(--itherm-pill-bg);
      color: inherit;
      cursor: pointer;
    }
    .schedule-modal-body {
      min-height: 0;
      overflow-y: auto;
      overscroll-behavior: contain;
      -webkit-overflow-scrolling: touch;
      padding: 18px 24px 24px;
    }
    .schedule-modal .schedule-drawer { margin: 0; padding: 0; border: 0; }
    .schedule-modal .sched-global-box,
    .schedule-modal .sched-room-box { background: var(--itherm-pill-bg); }
    .schedule-modal .slot-row { background: var(--itherm-card-bg); }
    .schedule-modal .sched-footer {
      position: sticky;
      bottom: -24px;
      z-index: 1;
      padding: 14px 0;
      background: var(--itherm-card-bg);
      border-top: 1px solid var(--itherm-border);
    }
    .schedule-modal button:focus-visible { outline: 2px solid var(--itherm-blue); outline-offset: 3px; }
    @media (max-width: 600px) {
      .schedule-modal {
        width: 100%;
        max-height: calc(100vh - 24px);
        max-height: calc(100dvh - max(16px, env(safe-area-inset-top)));
        margin: auto 0 0;
        border-radius: 26px 26px 0 0;
        border-bottom: 0;
      }
      .schedule-modal-header { padding: 18px 18px 14px; }
      .schedule-modal-title { font-size: 18px; }
      .schedule-modal-body { padding: 16px 16px calc(20px + env(safe-area-inset-bottom)); }
      .schedule-modal .sched-footer {
        bottom: calc(-20px - env(safe-area-inset-bottom));
        padding-bottom: calc(14px + env(safe-area-inset-bottom));
      }
    }

    .room-sched-panel .slot-action-btn.is-off {
      background: var(--itherm-pill-bg);
    }

    .room-sched-panel .learn-toast {
      margin: 0 12px 10px;
      background: rgba(139, 92, 246, 0.10);
    }
  `;

  const CLOCK_ICON_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>`;

  const POWER_ICON_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 3v8" /><path d="M18.36 6.64a9 9 0 1 1-12.73 0" /></svg>`;
  const HEAT_WAVES_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M6 16c0-2.4 2-2.4 2-4.8S6 8.8 6 6.4" /><path d="M12 16c0-2.4 2-2.4 2-4.8S12 8.8 12 6.4" /><path d="M18 16c0-2.4 2-2.4 2-4.8S18 8.8 18 6.4" /><line x1="4" y1="19.5" x2="20" y2="19.5" /></svg>`;
  const FLAME_ICON_SVG = `<svg viewBox="0 0 24 24" fill="rgba(255, 255, 255, 0.22)" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z" /></svg>`;
  const ARROW_UP_RIGHT_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 17L17 7" /><path d="M8 7h9v9" /></svg>`;

  function cardNodeKey(node) {
    if (node.nodeType !== 1) return String(node.nodeType);
    // Base classes and action attributes distinguish optional siblings without
    // treating live state (is-active, aria-checked, style, value) as identity.
    const actions = Array.from(node.attributes)
      .filter((attr) => attr.name.startsWith("data-"))
      .map((attr) => `${attr.name}=${attr.value}`).join("|");
    return `${node.namespaceURI}:${node.localName}:${node.getAttribute("class")?.split(/\s+/)[0] || ""}:${actions}`;
  }

  function patchCardChildren(parent, nextParent) {
    let current = parent.firstChild;
    for (const next of Array.from(nextParent.childNodes)) {
      const key = cardNodeKey(next);
      if (!current || cardNodeKey(current) !== key) {
        let match = current?.nextSibling;
        while (match && cardNodeKey(match) !== key) match = match.nextSibling;
        if (match) {
          // Remove obsolete optional content rather than detaching the surviving
          // control/anchor and re-inserting it (which would lose native focus).
          while (current !== match) {
            const obsolete = current;
            current = current.nextSibling;
            parent.removeChild(obsolete);
          }
        } else {
          parent.insertBefore(next.cloneNode(true), current || null);
          continue;
        }
      }
      if (current.nodeType === 1) {
        const inputValueChanged = current.localName === "input" &&
          current.getAttribute("value") !== next.getAttribute("value");
        for (const attr of Array.from(current.attributes)) {
          // Native dialog owns its open state; removing it would dismiss the
          // top-layer modal and lose focus on every background refresh.
          if (current.localName === "dialog" && attr.name === "open") continue;
          if (!next.hasAttribute(attr.name)) current.removeAttribute(attr.name);
        }
        for (const attr of Array.from(next.attributes)) {
          if (current.getAttribute(attr.name) !== attr.value) {
            current.setAttribute(attr.name, attr.value);
          }
        }
        if (current.localName === "input") {
          // Do not overwrite an in-progress native time edit on a background HA
          // refresh when the rendered draft value itself has not changed.
          if (inputValueChanged && current.value !== next.value) current.value = next.value;
          current.checked = next.checked;
        }
        patchCardChildren(current, next);
      } else if (current.nodeValue !== next.nodeValue) {
        current.nodeValue = next.nodeValue;
      }
      current = current.nextSibling;
    }
    while (current) {
      const obsolete = current;
      current = current.nextSibling;
      parent.removeChild(obsolete);
    }
  }

  class IThermCard extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: "open" });
      this._config = {};
      this._hass = null;
      this._lastFingerprint = null;
      this._optimistic = new Map();
      this._tempTimers = new Map();
      this._historyByEntity = {};
      this._historyCacheKey = null;
      this._historyFetchedAt = 0;
      this._historyRev = 0;
      this._historyLoading = false;
      this._chartHours = 24;
      this._activeRoomId = null;
      this._selectedChartEntity = null;
      this._lastChartGeometry = null;
      this._dialDragging = false;
      this._cardWidth = 560;
      this._resizeObserver = null;
      this._scheduleOpen = false;
      this._schedulePanelKey = null;
      this._scheduleDialogElement = null;
      this._scheduleReturnFocus = null;
      this._scheduleScrollLocks = [];
      this._scheduleDrawerTab = "schedule";
      this._scheduleEditEntity = null;
      this._scheduleDayTab = "weekday";
      this._scheduleDraft = null;
      this._scheduleDraftRev = 0;
      this._scheduleSavedFlash = false;
      this._optimisticSchedRooms = new Map();
      this._optimisticSchedRev = 0;
      this._learnResetConfirm = false;
      this._dismissedLearnedBannerId = null;
      this._extTipEntity = null;
      this._boundClick = this._onShadowClick.bind(this);
      this._boundChange = this._onShadowChange.bind(this);
      this._boundPointerDown = this._onPointerDown.bind(this);
      this._boundPointerMove = this._onPointerMove.bind(this);
      this._boundPointerUp = this._onPointerUp.bind(this);
      this._boundPointerLeave = this._onChartPointerLeave.bind(this);
    }

    static getStubConfig(hass) {
      const autoEntity = findOverviewEntityId(hass);
      return autoEntity
        ? { entity: autoEntity, layout: "grid", show_dial: true, show_chart: true }
        : { title: "全屋地暖", layout: "grid", show_dial: true, show_chart: true };
    }

    static getConfigElement() {
      return document.createElement(EDITOR_TAG);
    }

    setConfig(config) {
      const configuredHours = safeNumber(config.chart_hours);
      this._config = {
        layout: "grid",
        columns: "auto",
        show_header: false,
        show_schedule: true,
        show_dial: true,
        show_humidity: true,
        show_global_controls: false,
        show_chart: true,
        show_sparkline: true,
        chart_hours: configuredHours && configuredHours > 0 ? configuredHours : 24,
        turn_on_on_temp_change: false,
        buttons_only_temp: false,
        ...config,
      };
      this._chartHours = this._config.chart_hours;
      this._lastFingerprint = null;
      this._render();
      this._ensureHistoryLoaded(false);
    }

    set hass(hass) {
      this._hass = hass;
      this._reconcileOptimistic(hass);
      this._render();
      this._ensureHistoryLoaded(false);
    }

    get hass() {
      return this._hass;
    }

    getCardSize() {
      const vm = resolveViewModel(this._hass, this._config, this._optimistic);
      const count = vm.rooms.length || 2;
      let size =
        this._config.layout === "list"
          ? Math.max(2, count + 1)
          : Math.max(3, Math.ceil(count / 2) * 2 + 1);
      if (this._config.show_dial !== false) size += 3;
      if (this._config.show_chart !== false) size += 3;
      return size;
    }

    connectedCallback() {
      this.shadowRoot.addEventListener("click", this._boundClick);
      this.shadowRoot.addEventListener("change", this._boundChange);
      this.shadowRoot.addEventListener("pointerdown", this._boundPointerDown);
      this.shadowRoot.addEventListener("pointermove", this._boundPointerMove);
      this.shadowRoot.addEventListener("pointerup", this._boundPointerUp);
      this.shadowRoot.addEventListener("pointercancel", this._boundPointerUp);
      this.shadowRoot.addEventListener("pointerleave", this._boundPointerLeave);
      if (typeof ResizeObserver !== "undefined" && !this._resizeObserver) {
        this._resizeObserver = new ResizeObserver((entries) => {
          const width = entries?.[0]?.contentRect?.width;
          if (width && Math.abs(width - this._cardWidth) >= 24) {
            this._cardWidth = Math.round(width);
            this._lastFingerprint = null;
            this._render();
          }
        });
        this._resizeObserver.observe(this);
      }
      if (this.clientWidth > 0) {
        this._cardWidth = this.clientWidth;
      }
      this._render();
      this._ensureHistoryLoaded(false);
    }

    disconnectedCallback() {
      this._releaseScheduleScrollLock();
      this._scheduleDialogElement?.close?.();
      this._scheduleDialogElement = null;
      this.shadowRoot.removeEventListener("click", this._boundClick);
      this.shadowRoot.removeEventListener("change", this._boundChange);
      this.shadowRoot.removeEventListener("pointerdown", this._boundPointerDown);
      this.shadowRoot.removeEventListener("pointermove", this._boundPointerMove);
      this.shadowRoot.removeEventListener("pointerup", this._boundPointerUp);
      this.shadowRoot.removeEventListener("pointercancel", this._boundPointerUp);
      this.shadowRoot.removeEventListener("pointerleave", this._boundPointerLeave);
      if (this._resizeObserver) {
        this._resizeObserver.disconnect();
        this._resizeObserver = null;
      }
      for (const timer of this._tempTimers.values()) {
        clearTimeout(timer);
      }
      this._tempTimers.clear();
    }

    async _ensureHistoryLoaded(force = false) {
      if (!this._hass) return;
      const needsHistory =
        this._config.show_chart !== false ||
        this._config.show_sparkline !== false;
      if (!needsHistory) return;

      const vm = resolveViewModel(this._hass, this._config, this._optimistic);
      const roomEntries = vm.rooms.filter((r) => Boolean(r.entity_id));
      if (roomEntries.length === 0) return;

      const queryIds = Array.from(
        new Set(
          roomEntries.flatMap((r) =>
            r.external_sensor_entity_id
              ? [r.entity_id, r.external_sensor_entity_id]
              : [r.entity_id]
          )
        )
      );

      const hours = this._chartHours || 24;
      const cacheKey = `${hours}|${queryIds.join(",")}`;
      const now = Date.now();
      if (
        !force &&
        this._historyCacheKey === cacheKey &&
        now - this._historyFetchedAt < HISTORY_CACHE_TTL_MS
      ) {
        return;
      }
      if (this._historyLoading && this._historyCacheKey === cacheKey) {
        return;
      }

      this._historyCacheKey = cacheKey;
      this._historyLoading = true;
      this._lastFingerprint = null;
      this._render();

      const startIso = new Date(now - hours * 3600 * 1000).toISOString();
      const endIso = new Date(now).toISOString();

      try {
        let raw = null;
        if (typeof this._hass.callWS === "function") {
          try {
            raw = await this._hass.callWS({
              type: "history/history_during_period",
              start_time: startIso,
              end_time: endIso,
              entity_ids: queryIds,
              minimal_response: false,
              significant_changes_only: false,
            });
          } catch (_wsErr) {
            raw = null;
          }
        }
        if (raw === null && typeof this._hass.callApi === "function") {
          const encodedIds = encodeURIComponent(queryIds.join(","));
          const path = `history/period/${encodeURIComponent(startIso)}?end_time=${encodeURIComponent(endIso)}&filter_entity_id=${encodedIds}&significant_changes_only=0`;
          raw = await this._hass.callApi("GET", path);
        }

        if (raw !== null) {
          const parsed = parseHistoryResponse(raw, queryIds);
          const mapped = {};
          for (const room of roomEntries) {
            const extPoints = room.external_sensor_entity_id
              ? parsed[room.external_sensor_entity_id]
              : null;
            mapped[room.entity_id] =
              Array.isArray(extPoints) && extPoints.length > 0
                ? extPoints
                : parsed[room.entity_id] || [];
          }
          this._historyByEntity = mapped;
          this._historyFetchedAt = Date.now();
          this._historyRev += 1;
        }
      } catch (err) {
        console.warn("[iTherm] Failed to fetch temperature history:", err);
      } finally {
        this._historyLoading = false;
        this._lastFingerprint = null;
        this._render();
      }
    }

    _reconcileOptimistic(hass) {
      if (!hass || this._optimistic.size === 0) return;
      const now = Date.now();
      const overviewId = this._config?.entity || findOverviewEntityId(hass);
      const overviewRooms =
        overviewId && Array.isArray(hass.states?.[overviewId]?.attributes?.rooms)
          ? hass.states[overviewId].attributes.rooms
          : [];
      const roomById = new Map(overviewRooms.map((r) => [r.entity_id, r]));

      for (const [entityId, opt] of this._optimistic.entries()) {
        if (now > opt.expiresAt) {
          this._optimistic.delete(entityId);
          continue;
        }
        if (this._tempTimers.has(entityId)) continue;

        const roomSnap = roomById.get(entityId);
        const stateObj = hass.states?.[entityId];
        if (!roomSnap && !stateObj) continue;

        const liveOn = roomSnap
          ? Boolean(roomSnap.is_on)
          : stateObj.state !== "off" &&
            stateObj.state !== "unavailable" &&
            stateObj.state !== "unknown";
        const liveTarget = roomSnap
          ? safeNumber(roomSnap.target_temperature)
          : safeNumber(stateObj.attributes?.temperature);

        const powerMatches =
          typeof opt.is_on !== "boolean" || opt.is_on === liveOn;
        const tempMatches =
          typeof opt.target_temperature !== "number" ||
          (liveTarget !== null &&
            Math.abs(liveTarget - opt.target_temperature) < 0.05);

        if (powerMatches && tempMatches) {
          this._optimistic.delete(entityId);
        }
      }
    }

    _setOptimistic(entityId, patch) {
      const existing = this._optimistic.get(entityId) || {};
      this._optimistic.set(entityId, {
        ...existing,
        ...patch,
        expiresAt: Date.now() + OPTIMISTIC_TTL_MS,
      });
      this._lastFingerprint = null;
      this._render();
    }

    _resolveActiveRoom(vm) {
      if (!vm.rooms.length) return null;
      if (this._activeRoomId) {
        const found = vm.rooms.find((r) => r.entity_id === this._activeRoomId);
        if (found) return found;
      }
      return (
        vm.rooms.find((r) => r.is_heating) ||
        vm.rooms.find((r) => r.is_on) ||
        vm.rooms.find((r) => r.available) ||
        vm.rooms[0]
      );
    }

    _onPointerDown(event) {
      if (this._config.buttons_only_temp) return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      const dialSvg = target.closest(".dial-svg, .mini-dial-svg");
      if (!dialSvg) return;
      const entityId = dialSvg.getAttribute("data-dial-entity");
      if (!entityId) return;

      // On touchscreens, ONLY allow dragging when user intentionally grabs the pointer knob
      // so casual vertical page scrolling over the dial never triggers accidental temp changes.
      const isTouch = event.pointerType === "touch";
      const grabbedKnob = Boolean(target.closest(".dial-knob-hit"));
      if (isTouch && !grabbedKnob) {
        return;
      }

      if (isTouch && typeof event.preventDefault === "function") {
        event.preventDefault();
      }
      this._dialDragging = dialSvg;
      this._applyDialPointer(dialSvg, entityId, event);
    }

    _onPointerMove(event) {
      if (this._dialDragging) {
        const dialSvg = this._dialDragging;
        const entityId = dialSvg?.getAttribute?.("data-dial-entity");
        if (dialSvg && entityId) {
          this._applyDialPointer(dialSvg, entityId, event);
        }
        return;
      }
      this._onChartPointerMove(event);
    }

    _onPointerUp() {
      this._dialDragging = false;
    }

    _applyDialPointer(dialSvg, entityId, event) {
      const room = this._getRoomById(entityId);
      if (!room || !room.available) return;

      const rect = dialSvg.getBoundingClientRect();
      if (!rect || rect.width <= 0 || rect.height <= 0) return;

      const viewH = dialSvg.classList?.contains?.("mini-dial-svg") ? 174 : 178;
      const svgX = ((event.clientX - rect.left) / rect.width) * 320;
      const svgY = ((event.clientY - rect.top) / rect.height) * viewH;
      const dx = svgX - 160;
      const dy = 152 - svgY;
      const dist = Math.hypot(dx, dy);
      if (dist < 42) return;

      let angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
      if (angleDeg < 0) {
        angleDeg = dx < 0 ? 180 : 0;
      }
      const ratio = Math.max(0, Math.min(1, (180 - angleDeg) / 180));

      const bounds = resolveDialBounds(
        room.min_temp,
        room.max_temp,
        room.target_temperature
      );
      const minTemp = bounds.min;
      const maxTemp = bounds.max;
      const configuredStep = safeNumber(this._config.temp_step);
      const step =
        configuredStep && configuredStep > 0
          ? configuredStep
          : safeNumber(room.temp_step) || 0.5;

      const rawTemp = minTemp + ratio * (maxTemp - minTemp);
      const nextTemp = snapTemp(rawTemp, minTemp, maxTemp, step);
      if (nextTemp !== safeNumber(room.target_temperature)) {
        this._queueTemperatureChange(entityId, room, nextTemp);
      }
    }

    _loadRoomScheduleDraft(vm, entityId) {
      const targetId =
        entityId ||
        this._scheduleEditEntity ||
        this._activeRoomId ||
        vm.rooms[0]?.entity_id ||
        null;
      this._scheduleEditEntity = targetId;
      const liveRoomSched = vm.schedule?.rooms?.[targetId];
      if (liveRoomSched) {
        this._scheduleDraft = {
          enabled: Boolean(liveRoomSched.enabled),
          split_weekend: liveRoomSched.split_weekend !== false,
          weekday: (liveRoomSched.weekday || []).map((s) => ({ ...s })),
          weekend: (liveRoomSched.weekend || []).map((s) => ({ ...s })),
        };
      } else {
        this._scheduleDraft = {
          enabled: true,
          split_weekend: true,
          weekday: SCHEDULE_PRESETS.living.weekday.map((s) => ({ ...s })),
          weekend: SCHEDULE_PRESETS.living.weekend.map((s) => ({ ...s })),
        };
      }
      this._scheduleDraftRev += 1;
    }

    _onShadowChange(event) {
      const target = event.target;
      if (!(target instanceof HTMLInputElement)) return;
      const slotIdxStr = target.getAttribute("data-slot-time");
      if (slotIdxStr === null || !this._scheduleDraft) return;
      const idx = Number(slotIdxStr);
      const dayKey = this._scheduleDraft.split_weekend ? this._scheduleDayTab : "weekday";
      const list = this._scheduleDraft[dayKey];
      if (!Array.isArray(list) || !list[idx]) return;
      if (target.value) {
        list[idx].time = target.value.slice(0, 5);
        list[idx].source = "manual";
        list.sort((a, b) => timeToMinutes(a.time) - timeToMinutes(b.time));
        this._scheduleSavedFlash = false;
        this._scheduleDraftRev += 1;
        this._lastFingerprint = null;
        this._render();
      }
    }

    async _callScheduleConfig(patch) {
      if (!this._hass) return;
      const vm = resolveViewModel(this._hass, this._config, this._optimistic);
      const payload = { ...patch, apply_now: true };
      if (vm.entryId) payload.entry_id = vm.entryId;
      try {
        await this._hass.callService("itherm", "set_schedule_config", payload);
      } catch (err) {
        console.error("[iTherm] Failed to update schedule config:", err);
      }
    }

    async _saveRoomScheduleDraft() {
      if (!this._hass || !this._scheduleEditEntity || !this._scheduleDraft) return;
      const vm = resolveViewModel(this._hass, this._config, this._optimistic);
      const wantEnabled = Boolean(this._scheduleDraft.enabled);
      const payload = {
        entity_id: this._scheduleEditEntity,
        enabled: wantEnabled,
        split_weekend: Boolean(this._scheduleDraft.split_weekend),
        weekday: this._scheduleDraft.weekday,
        weekend: this._scheduleDraft.split_weekend
          ? this._scheduleDraft.weekend
          : this._scheduleDraft.weekday,
        apply_now: true,
      };
      if (vm.entryId) payload.entry_id = vm.entryId;

      try {
        if (wantEnabled && !vm.schedule?.enabled) {
          await this._callScheduleConfig({ enabled: true, apply_now: false });
        }
        await this._hass.callService("itherm", "set_room_schedule", payload);
        this._optimisticSchedRooms.set(this._scheduleEditEntity, {
          enabled: wantEnabled,
          expiresAt: Date.now() + 4500,
        });
        this._optimisticSchedRev += 1;
        this._scheduleSavedFlash = true;
        this._lastFingerprint = null;
        this._render();
        setTimeout(() => {
          this._scheduleSavedFlash = false;
          this._lastFingerprint = null;
          this._render();
        }, 2500);
      } catch (err) {
        console.error("[iTherm] Failed to save room schedule:", err);
      }
    }

    _isRoomScheduleEnabled(vm, entityId, roomSchedule) {
      const opt = this._optimisticSchedRooms.get(entityId);
      if (opt && Date.now() <= opt.expiresAt) {
        return Boolean(opt.enabled);
      }
      return Boolean(vm?.schedule?.enabled && roomSchedule?.enabled);
    }

    async _toggleRoomSchedule(vm, entityId, nextOn) {
      if (!this._hass || !entityId) return;
      try {
        if (nextOn && !vm.schedule?.enabled) {
          await this._callScheduleConfig({ enabled: true, apply_now: false });
        }
        const payload = {
          entity_id: entityId,
          enabled: Boolean(nextOn),
          apply_now: Boolean(nextOn),
        };
        if (vm.entryId) payload.entry_id = vm.entryId;
        await this._hass.callService("itherm", "set_room_schedule", payload);
      } catch (err) {
        console.error("[iTherm] Failed to toggle room schedule:", err);
        this._optimisticSchedRooms.delete(entityId);
        this._optimisticSchedRev += 1;
        this._lastFingerprint = null;
        this._render();
      }
    }

    async _clearRoomOverride(entityId) {
      if (!this._hass) return;
      const vm = resolveViewModel(this._hass, this._config, this._optimistic);
      const payload = {};
      if (entityId) payload.entity_id = entityId;
      if (vm.entryId) payload.entry_id = vm.entryId;
      try {
        await this._hass.callService("itherm", "clear_room_override", payload);
      } catch (err) {
        console.error("[iTherm] Failed to clear override:", err);
      }
    }

    async _callLearningConfig(patch) {
      if (!this._hass) return;
      const vm = resolveViewModel(this._hass, this._config, this._optimistic);
      const payload = { ...patch };
      if (vm.entryId) payload.entry_id = vm.entryId;
      try {
        await this._hass.callService("itherm", "set_learning_config", payload);
      } catch (err) {
        console.error("[iTherm] Failed to update learning config:", err);
      }
    }

    async _undoLearnedChange(changeId, entityId = null) {
      if (!this._hass) return;
      const vm = resolveViewModel(this._hass, this._config, this._optimistic);
      const payload = {};
      if (changeId) payload.change_id = changeId;
      if (entityId) payload.entity_id = entityId;
      if (vm.entryId) payload.entry_id = vm.entryId;
      try {
        await this._hass.callService("itherm", "undo_learned_change", payload);
      } catch (err) {
        console.error("[iTherm] Failed to undo learned change:", err);
      }
    }

    async _resetLearning(scope = "all", entityId = null) {
      if (!this._hass) return;
      const vm = resolveViewModel(this._hass, this._config, this._optimistic);
      const payload = { scope };
      if (entityId) payload.entity_id = entityId;
      if (vm.entryId) payload.entry_id = vm.entryId;
      try {
        await this._hass.callService("itherm", "reset_learning", payload);
      } catch (err) {
        console.error("[iTherm] Failed to reset learning data:", err);
      }
    }

    _onShadowClick(event) {
      const target = event.target;
      if (!(target instanceof Element)) return;

      const extTipBtn = target.closest("[data-action='toggle-ext-tip']");
      if (extTipBtn) {
        event.stopPropagation();
        const eid = extTipBtn.getAttribute("data-ext-entity");
        this._extTipEntity = this._extTipEntity === eid ? null : eid;
        this._lastFingerprint = null;
        this._render();
        return;
      }

      if (target.closest("[data-action='close-ext-tip']")) {
        event.stopPropagation();
        if (this._extTipEntity !== null) {
          this._extTipEntity = null;
          this._lastFingerprint = null;
          this._render();
        }
        return;
      }

      if (this._extTipEntity !== null && !target.closest(".ext-calib-tip")) {
        this._extTipEntity = null;
        this._lastFingerprint = null;
        this._render();
      }

      if (target.closest("[data-action='close-schedule-dialog']")) {
        event.stopPropagation();
        this._closeScheduleDialog();
        return;
      }

      // Schedule per-room switch, master switch & drawer toggle
      const roomSchedSwitch = target.closest("[data-action='toggle-room-schedule']");
      if (roomSchedSwitch) {
        event.stopPropagation();
        const vm = resolveViewModel(this._hass, this._config, this._optimistic);
        const eid =
          roomSchedSwitch.getAttribute("data-sched-entity") ||
          this._activeRoomId ||
          vm.rooms[0]?.entity_id;
        if (!eid) return;
        const nextOn = !this._isRoomScheduleEnabled(
          vm,
          eid,
          vm.schedule?.rooms?.[eid] || null
        );
        this._optimisticSchedRooms.set(eid, {
          enabled: nextOn,
          expiresAt: Date.now() + 4500,
        });
        this._optimisticSchedRev += 1;
        if (this._scheduleDraft && this._scheduleEditEntity === eid) {
          this._scheduleDraft.enabled = nextOn;
          this._scheduleDraftRev += 1;
        }
        this._lastFingerprint = null;
        this._render();
        this._toggleRoomSchedule(vm, eid, nextOn);
        return;
      }

      if (target.closest("[data-action='toggle-schedule-master']")) {
        const vm = resolveViewModel(this._hass, this._config, this._optimistic);
        const curEnabled = Boolean(vm.schedule?.enabled);
        this._callScheduleConfig({ enabled: !curEnabled });
        return;
      }

      const scheduleTrigger = target.closest("[data-action='toggle-schedule-drawer']");
      if (scheduleTrigger) {
        event.stopPropagation();
        const vm = resolveViewModel(this._hass, this._config, this._optimistic);
        const entityId = scheduleTrigger.getAttribute("data-sched-entity");
        const panelKey = scheduleTrigger.getAttribute("data-sched-panel") || null;
        const compact = resolveDialMode(this._config) === "single" && this._config.layout !== "list";
        const targetId = entityId || this._resolveActiveRoom(vm)?.entity_id || vm.rooms[0]?.entity_id;
        const nextKey = panelKey || (compact ? `hero:${targetId}` : null);
        this._scheduleReturnFocus = scheduleTrigger;
        this._scheduleOpen = !this._scheduleOpen || this._schedulePanelKey !== nextKey;
        this._schedulePanelKey = nextKey;
        if (this._scheduleOpen) {
          this._scheduleDayTab = vm.schedule?.is_weekend_today ? "weekend" : "weekday";
          this._scheduleDrawerTab = "schedule";
          this._loadRoomScheduleDraft(vm, targetId);
        }
        this._scheduleSavedFlash = false;
        this._lastFingerprint = null;
        this._render();
        return;
      }

      const clearOvBtn = target.closest("[data-action='clear-override']");
      if (clearOvBtn) {
        event.stopPropagation();
        const eid = clearOvBtn.getAttribute("data-override-entity");
        this._clearRoomOverride(eid || null);
        return;
      }

      const undoBtn = target.closest("[data-action='undo-learned']");
      if (undoBtn) {
        event.stopPropagation();
        const changeId = undoBtn.getAttribute("data-change-id") || null;
        this._undoLearnedChange(changeId);
        return;
      }

      const dismissToastBtn = target.closest("[data-action='dismiss-learn-toast']");
      if (dismissToastBtn) {
        event.stopPropagation();
        this._dismissedLearnedBannerId =
          dismissToastBtn.getAttribute("data-change-id") || null;
        this._lastFingerprint = null;
        this._render();
        return;
      }

      const drawerTabBtn = target.closest("[data-drawer-tab]");
      if (drawerTabBtn) {
        const nextTab = drawerTabBtn.getAttribute("data-drawer-tab") || "schedule";
        this._scheduleDrawerTab = nextTab === "learning" ? "learning" : "schedule";
        this._learnResetConfirm = false;
        this._lastFingerprint = null;
        this._render();
        return;
      }

      // Learning panel controls
      const learnToggleBtn = target.closest("[data-learn-toggle]");
      if (learnToggleBtn) {
        const vm = resolveViewModel(this._hass, this._config, this._optimistic);
        const key = learnToggleBtn.getAttribute("data-learn-toggle");
        if (key === "auto_schedule") {
          this._callLearningConfig({
            auto_schedule_enabled: !vm.learning?.auto_schedule_enabled,
          });
        } else if (key === "true_radiant") {
          this._callLearningConfig({
            true_radiant_enabled: !vm.learning?.true_radiant_enabled,
          });
        } else if (key === "early_off") {
          this._callLearningConfig({
            early_off_enabled: !(vm.learning?.early_off_enabled !== false),
          });
        }
        return;
      }

      const sensBtn = target.closest("[data-learn-sensitivity]");
      if (sensBtn) {
        const sens = sensBtn.getAttribute("data-learn-sensitivity");
        if (sens) this._callLearningConfig({ sensitivity: sens });
        return;
      }

      const preheatMaxBtn = target.closest("[data-learn-preheat-max]");
      if (preheatMaxBtn) {
        const mins = Number(preheatMaxBtn.getAttribute("data-learn-preheat-max") || "180");
        this._callLearningConfig({ max_preheat_minutes: mins });
        return;
      }

      const earlyOffMaxBtn = target.closest("[data-learn-early-off-max]");
      if (earlyOffMaxBtn) {
        const mins = Number(earlyOffMaxBtn.getAttribute("data-learn-early-off-max") || "45");
        this._callLearningConfig({ max_early_off_minutes: mins });
        return;
      }

      const resetLearnBtn = target.closest("[data-learn-reset]");
      if (resetLearnBtn) {
        if (!this._learnResetConfirm) {
          this._learnResetConfirm = true;
          this._lastFingerprint = null;
          this._render();
        } else {
          this._learnResetConfirm = false;
          this._resetLearning("all");
          this._lastFingerprint = null;
          this._render();
        }
        return;
      }

      // Schedule global away controls
      if (target.closest("[data-sched-global='toggle-away']")) {
        const vm = resolveViewModel(this._hass, this._config, this._optimistic);
        this._callScheduleConfig({ away_enabled: !vm.schedule?.away_enabled });
        return;
      }

      const awayModeBtn = target.closest("[data-sched-away-mode]");
      if (awayModeBtn) {
        const mode = awayModeBtn.getAttribute("data-sched-away-mode");
        this._callScheduleConfig({ away_mode: mode });
        return;
      }

      const awayDeltaBtn = target.closest("[data-sched-away-delta]");
      if (awayDeltaBtn) {
        const vm = resolveViewModel(this._hass, this._config, this._optimistic);
        const delta = Number(awayDeltaBtn.getAttribute("data-sched-away-delta") || "0");
        const cur = safeNumber(vm.schedule?.away_temperature) ?? 16.0;
        const next = clampTemp(cur + delta * 0.5, 5, 30, 0.5);
        this._callScheduleConfig({ away_temperature: next });
        return;
      }

      const awayDelayBtn = target.closest("[data-sched-away-delay]");
      if (awayDelayBtn) {
        const delay = Number(awayDelayBtn.getAttribute("data-sched-away-delay") || "10");
        this._callScheduleConfig({ away_delay_minutes: delay });
        return;
      }

      // Schedule room tab selection
      const schedRoomBtn = target.closest("[data-sched-room]");
      if (schedRoomBtn) {
        const vm = resolveViewModel(this._hass, this._config, this._optimistic);
        const eid = schedRoomBtn.getAttribute("data-sched-room");
        this._loadRoomScheduleDraft(vm, eid);
        this._scheduleSavedFlash = false;
        this._lastFingerprint = null;
        this._render();
        return;
      }

      // Schedule day tab (weekday / weekend)
      const schedDayBtn = target.closest("[data-sched-day]");
      if (schedDayBtn) {
        this._scheduleDayTab = schedDayBtn.getAttribute("data-sched-day") || "weekday";
        this._lastFingerprint = null;
        this._render();
        return;
      }

      // Draft actions
      const draftActionBtn = target.closest("[data-sched-draft]");
      if (draftActionBtn && this._scheduleDraft) {
        const act = draftActionBtn.getAttribute("data-sched-draft");
        const dayKey = this._scheduleDraft.split_weekend ? this._scheduleDayTab : "weekday";
        if (act === "toggle-enabled") {
          this._scheduleDraft.enabled = !this._scheduleDraft.enabled;
        } else if (act === "toggle-split") {
          this._scheduleDraft.split_weekend = !this._scheduleDraft.split_weekend;
        } else if (act === "copy-weekday") {
          this._scheduleDraft.weekend = this._scheduleDraft.weekday.map((s) => ({ ...s }));
        } else if (act === "add-slot") {
          const list = this._scheduleDraft[dayKey];
          const last = list[list.length - 1];
          const nextMin = last ? (timeToMinutes(last.time) + 120) % 1440 : 480;
          const hh = String(Math.floor(nextMin / 60)).padStart(2, "0");
          const mm = String(nextMin % 60).padStart(2, "0");
          list.push({ time: `${hh}:${mm}`, action: "heat", temperature: 21.0, label: "" });
          list.sort((a, b) => timeToMinutes(a.time) - timeToMinutes(b.time));
        } else if (act === "save-room") {
          if (resolveDialMode(this._config) === "single" && this._config.layout !== "list") {
            this._scheduleDraft.enabled = true;
          }
          this._saveRoomScheduleDraft();
          return;
        } else if (act === "cancel-drawer") {
          this._closeScheduleDialog();
          return;
        }
        this._scheduleSavedFlash = false;
        this._scheduleDraftRev += 1;
        this._lastFingerprint = null;
        this._render();
        return;
      }

      // Preset template buttons
      const presetBtn = target.closest("[data-sched-preset]");
      if (presetBtn && this._scheduleDraft) {
        const key = presetBtn.getAttribute("data-sched-preset");
        const preset = SCHEDULE_PRESETS[key];
        if (preset) {
          this._scheduleDraft.enabled = true;
          this._scheduleDraft.split_weekend = true;
          this._scheduleDraft.weekday = preset.weekday.map((s) => ({ ...s }));
          this._scheduleDraft.weekend = preset.weekend.map((s) => ({ ...s }));
          this._scheduleSavedFlash = false;
          this._scheduleDraftRev += 1;
          this._lastFingerprint = null;
          this._render();
        }
        return;
      }

      // Per-slot action toggle (heat <-> off)
      const slotActBtn = target.closest("[data-slot-toggle-action]");
      if (slotActBtn && this._scheduleDraft) {
        const idx = Number(slotActBtn.getAttribute("data-slot-toggle-action"));
        const dayKey = this._scheduleDraft.split_weekend ? this._scheduleDayTab : "weekday";
        const slot = this._scheduleDraft[dayKey]?.[idx];
        if (slot) {
          slot.action = slot.action === "off" ? "heat" : "off";
          if (slot.action === "heat" && safeNumber(slot.temperature) === null) {
            slot.temperature = 21.0;
          }
          this._scheduleSavedFlash = false;
          this._scheduleDraftRev += 1;
          this._lastFingerprint = null;
          this._render();
        }
        return;
      }

      // Per-slot temperature stepper
      const slotTempBtn = target.closest("[data-slot-temp-idx]");
      if (slotTempBtn && this._scheduleDraft) {
        const idx = Number(slotTempBtn.getAttribute("data-slot-temp-idx"));
        const delta = Number(slotTempBtn.getAttribute("data-slot-temp-delta") || "0");
        const dayKey = this._scheduleDraft.split_weekend ? this._scheduleDayTab : "weekday";
        const slot = this._scheduleDraft[dayKey]?.[idx];
        if (slot) {
          const room = this._getRoomById(this._scheduleEditEntity);
          const minT = safeNumber(room?.min_temp) ?? 5;
          const maxT = safeNumber(room?.max_temp) ?? 35;
          const cur = safeNumber(slot.temperature) ?? 21.0;
          slot.temperature = clampTemp(cur + delta * 0.5, minT, maxT, 0.5);
          slot.source = "manual";
          this._scheduleSavedFlash = false;
          this._scheduleDraftRev += 1;
          this._lastFingerprint = null;
          this._render();
        }
        return;
      }

      // Per-slot delete
      const slotDelBtn = target.closest("[data-slot-remove]");
      if (slotDelBtn && this._scheduleDraft) {
        const idx = Number(slotDelBtn.getAttribute("data-slot-remove"));
        const dayKey = this._scheduleDraft.split_weekend ? this._scheduleDayTab : "weekday";
        const list = this._scheduleDraft[dayKey];
        if (Array.isArray(list) && list.length > 1) {
          list.splice(idx, 1);
          this._scheduleSavedFlash = false;
          this._scheduleDraftRev += 1;
          this._lastFingerprint = null;
          this._render();
        }
        return;
      }

      const selectRoomBtn = target.closest("[data-action='select-room']");
      if (selectRoomBtn) {
        event.stopPropagation();
        const eid = selectRoomBtn.getAttribute("data-entity-id");
        if (eid && eid !== this._activeRoomId) {
          this._activeRoomId = eid;
          if (this._extTipEntity && this._extTipEntity !== eid) {
            this._extTipEntity = null;
          }
          if (this._scheduleOpen) {
            const vm = resolveViewModel(this._hass, this._config, this._optimistic);
            this._loadRoomScheduleDraft(vm, eid);
            if (this._schedulePanelKey?.startsWith("hero:")) this._schedulePanelKey = `hero:${eid}`;
          }
          this._lastFingerprint = null;
          this._render();
        }
        return;
      }

      const dialNavBtn = target.closest("[data-dial-nav]");
      if (dialNavBtn) {
        const dir = Number(dialNavBtn.getAttribute("data-dial-nav") || "0");
        const vm = resolveViewModel(this._hass, this._config, this._optimistic);
        if (vm.rooms.length > 1 && dir) {
          const curRoom = this._resolveActiveRoom(vm);
          const curIdx = Math.max(
            0,
            vm.rooms.findIndex((r) => r.entity_id === curRoom?.entity_id)
          );
          const nextIdx = (curIdx + dir + vm.rooms.length) % vm.rooms.length;
          this._activeRoomId = vm.rooms[nextIdx].entity_id;
          if (this._scheduleOpen && this._schedulePanelKey?.startsWith("hero:")) {
            this._schedulePanelKey = `hero:${this._activeRoomId}`;
            this._loadRoomScheduleDraft(vm, this._activeRoomId);
          }
          this._lastFingerprint = null;
          this._render();
        }
        return;
      }

      const rangeBtn = target.closest("[data-chart-hours]");
      if (rangeBtn) {
        const nextHours = Number(rangeBtn.getAttribute("data-chart-hours") || "24");
        if (nextHours > 0 && nextHours !== this._chartHours) {
          this._chartHours = nextHours;
          this._lastFingerprint = null;
          this._render();
          this._ensureHistoryLoaded(true);
        }
        return;
      }

      const legendBtn = target.closest("[data-chart-entity]");
      if (legendBtn) {
        const entityVal = legendBtn.getAttribute("data-chart-entity");
        if (!entityVal || entityVal === "all" || this._selectedChartEntity === entityVal) {
          this._selectedChartEntity = null;
        } else {
          this._selectedChartEntity = entityVal;
          this._activeRoomId = entityVal;
        }
        this._lastFingerprint = null;
        this._render();
        return;
      }

      const globalBtn = target.closest("[data-global-power]");
      if (globalBtn) {
        const turnOn = globalBtn.getAttribute("data-global-power") === "on";
        this._handleGlobalPower(turnOn);
        return;
      }

      const scoped = target.closest("[data-entity-id]");
      if (!scoped) return;
      const entityId = scoped.getAttribute("data-entity-id");
      if (!entityId) return;

      const powerBtn = target.closest("[data-action='toggle-power']");
      if (powerBtn) {
        event.stopPropagation();
        this._handleTogglePower(entityId);
        return;
      }

      const stepBtn = target.closest("[data-action='step-temp']");
      if (stepBtn) {
        event.stopPropagation();
        const delta = Number(stepBtn.getAttribute("data-delta") || "0");
        this._handleStepTemp(entityId, delta);
        return;
      }

      const infoTrigger = target.closest("[data-action='more-info']");
      if (infoTrigger) {
        event.stopPropagation();
        this._openMoreInfo(entityId);
        return;
      }

      if (target.closest(".room-sched-panel")) return;

      // Clicking a room tile selects it in the hero radial dial
      if (scoped.classList.contains("room-tile")) {
        this._activeRoomId = entityId;
        this._lastFingerprint = null;
        this._render();
      }
    }

    _onChartPointerMove(event) {
      const wrap = this.shadowRoot?.querySelector?.(".chart-svg-wrap");
      const svg = this.shadowRoot?.querySelector?.(".chart-svg");
      const geom = this._lastChartGeometry;
      if (!wrap || !svg || !geom || !geom.series.length) return;

      const target = event.target;
      if (!(target instanceof Element) || !wrap.contains(target)) {
        this._onChartPointerLeave();
        return;
      }

      const rect = svg.getBoundingClientRect();
      if (!rect || rect.width <= 0) return;

      const relX = ((event.clientX - rect.left) / rect.width) * geom.width;
      const clampedX = Math.max(
        geom.pad.left,
        Math.min(geom.pad.left + geom.plotW, relX)
      );
      const ratio = (clampedX - geom.pad.left) / Math.max(1, geom.plotW);
      const hoverTs = geom.startTs + ratio * (geom.endTs - geom.startTs);

      const crosshair = this.shadowRoot.querySelector(".chart-crosshair");
      if (crosshair) {
        crosshair.setAttribute("x1", clampedX.toFixed(1));
        crosshair.setAttribute("x2", clampedX.toFixed(1));
        crosshair.style.opacity = "0.75";
      }

      const tooltip = this.shadowRoot.querySelector(".chart-tooltip");
      if (tooltip) {
        const rows = geom.series
          .map((s) => {
            const pt = findNearestPoint(s.points, hoverTs);
            if (!pt) return "";
            const targetExtra =
              geom.showTargetLine && pt.target !== null
                ? `<div class="tooltip-row"><span>目标温度</span><span class="tooltip-val">${formatTemp(pt.target)}°C</span></div>`
                : "";
            return `
              <div class="tooltip-row">
                <span class="tooltip-name"><span class="legend-dot" style="background:${s.color}"></span>${escapeHtml(s.room_name)}</span>
                <span class="tooltip-val">${formatTemp(pt.temp)}°C</span>
              </div>
              ${targetExtra}
            `;
          })
          .join("");

        tooltip.innerHTML = `
          <div class="tooltip-time">${escapeHtml(formatAxisTime(hoverTs, this._chartHours))}</div>
          ${rows}
        `;
        tooltip.classList.add("is-visible");

        const flipLeft = ratio > 0.58;
        tooltip.style.left = flipLeft ? "auto" : "10px";
        tooltip.style.right = flipLeft ? "10px" : "auto";
      }
    }

    _onChartPointerLeave() {
      const crosshair = this.shadowRoot?.querySelector?.(".chart-crosshair");
      if (crosshair) crosshair.style.opacity = "0";
      const tooltip = this.shadowRoot?.querySelector?.(".chart-tooltip");
      if (tooltip) tooltip.classList.remove("is-visible");
    }

    _openMoreInfo(entityId) {
      this.dispatchEvent(
        new CustomEvent("hass-more-info", {
          bubbles: true,
          composed: true,
          detail: { entityId },
        })
      );
    }

    _getRoomById(entityId) {
      const vm = resolveViewModel(this._hass, this._config, this._optimistic);
      return vm.rooms.find((r) => r.entity_id === entityId) || null;
    }

    async _handleTogglePower(entityId) {
      if (!this._hass) return;
      const room = this._getRoomById(entityId);
      if (!room || !room.available) return;

      const nextOn = !room.is_on;
      this._setOptimistic(entityId, { is_on: nextOn, pending: true });

      try {
        if (this._hass.services?.itherm?.set_room_power) {
          await this._hass.callService("itherm", "set_room_power", {
            entity_id: entityId,
            on: nextOn,
          });
        } else {
          const modes = room.hvac_modes || [];
          if (nextOn) {
            const heatMode = room.preferred_heat_mode || "heat";
            if (!modes.length || modes.includes(heatMode)) {
              await this._hass.callService("climate", "set_hvac_mode", {
                entity_id: entityId,
                hvac_mode: heatMode,
              });
            } else {
              await this._hass.callService("climate", "turn_on", {
                entity_id: entityId,
              });
            }
          } else if (!modes.length || modes.includes("off")) {
            await this._hass.callService("climate", "set_hvac_mode", {
              entity_id: entityId,
              hvac_mode: "off",
            });
          } else {
            await this._hass.callService("climate", "turn_off", {
              entity_id: entityId,
            });
          }
        }
      } catch (err) {
        console.error("[iTherm] Failed to toggle room power:", err);
        this._optimistic.delete(entityId);
        this._lastFingerprint = null;
        this._render();
      }
    }

    _handleStepTemp(entityId, direction) {
      if (!this._hass || !direction) return;
      const room = this._getRoomById(entityId);
      if (!room || !room.available) return;

      const configuredStep = safeNumber(this._config.temp_step);
      const step =
        configuredStep && configuredStep > 0
          ? configuredStep
          : safeNumber(room.temp_step) || 0.5;
      const minTemp = safeNumber(room.min_temp) ?? 5;
      const maxTemp = safeNumber(room.max_temp) ?? 35;

      const baseTemp =
        safeNumber(room.target_temperature) ??
        safeNumber(room.current_temperature) ??
        22;
      const nextTemp = clampTemp(
        baseTemp + direction * step,
        minTemp,
        maxTemp,
        step
      );

      this._queueTemperatureChange(entityId, room, nextTemp);
    }

    _queueTemperatureChange(entityId, room, nextTemp) {
      const patch = { target_temperature: nextTemp, pending: true };
      if (this._config.turn_on_on_temp_change && !room.is_on) {
        patch.is_on = true;
      }
      this._setOptimistic(entityId, patch);

      if (this._tempTimers.has(entityId)) {
        clearTimeout(this._tempTimers.get(entityId));
      }

      const timer = setTimeout(async () => {
        this._tempTimers.delete(entityId);
        await this._commitTemperature(entityId, nextTemp);
      }, DEBOUNCE_MS);
      this._tempTimers.set(entityId, timer);
    }

    async _commitTemperature(entityId, temperature) {
      if (!this._hass) return;
      const turnOn = Boolean(this._config.turn_on_on_temp_change);
      try {
        if (this._hass.services?.itherm?.set_room_temperature) {
          await this._hass.callService("itherm", "set_room_temperature", {
            entity_id: entityId,
            temperature,
            turn_on: turnOn,
          });
        } else {
          if (turnOn) {
            const room = this._getRoomById(entityId);
            if (room && !room.is_on) {
              await this._hass.callService("climate", "set_hvac_mode", {
                entity_id: entityId,
                hvac_mode: room.preferred_heat_mode || "heat",
              });
            }
          }
          await this._hass.callService("climate", "set_temperature", {
            entity_id: entityId,
            temperature,
          });
        }
      } catch (err) {
        console.error("[iTherm] Failed to set room temperature:", err);
        this._optimistic.delete(entityId);
        this._lastFingerprint = null;
        this._render();
      }
    }

    async _handleGlobalPower(turnOn) {
      if (!this._hass) return;
      const vm = resolveViewModel(this._hass, this._config, this._optimistic);
      for (const room of vm.rooms) {
        if (room.available) {
          this._setOptimistic(room.entity_id, { is_on: turnOn, pending: true });
        }
      }

      try {
        if (this._hass.services?.itherm?.set_all_power) {
          const payload = { on: turnOn };
          if (vm.entryId) payload.entry_id = vm.entryId;
          await this._hass.callService("itherm", "set_all_power", payload);
        } else {
          await Promise.all(
            vm.rooms
              .filter((r) => r.available)
              .map((r) =>
                this._hass.callService("climate", "set_hvac_mode", {
                  entity_id: r.entity_id,
                  hvac_mode: turnOn ? r.preferred_heat_mode || "heat" : "off",
                })
              )
          );
        }
      } catch (err) {
        console.error("[iTherm] Failed to set all rooms power:", err);
        this._optimistic.clear();
        this._lastFingerprint = null;
        this._render();
      }
    }

    _updateCardContent(html) {
      const card = this.shadowRoot.querySelector?.("ha-card");
      if (!card) {
        this.shadowRoot.innerHTML = `<style>${CARD_STYLES}</style><ha-card>${html}</ha-card>`;
        return;
      }

      // Keep the live card, focused controls and scroll anchors attached. Replacing
      // shadowRoot.innerHTML on every schedule click makes HA/mobile scroll jump.
      const template = document.createElement("template");
      template.innerHTML = html;
      const scrollParents = [];
      for (let node = this; node; node = node.parentNode || node.host) {
        if (node.nodeType === 1) {
          scrollParents.push([node, node.scrollTop, node.scrollLeft]);
        }
      }
      const scroller = this.ownerDocument?.scrollingElement;
      if (scroller && !scrollParents.some(([node]) => node === scroller)) {
        scrollParents.push([scroller, scroller.scrollTop, scroller.scrollLeft]);
      }
      patchCardChildren(card, template.content);
      // Restore synchronously, not in a delayed callback that could undo a user's
      // subsequent swipe. A shorter panel naturally clamps to the new scroll range.
      for (const [node, top, left] of scrollParents) {
        if (node.scrollTop !== top) node.scrollTop = top;
        if (node.scrollLeft !== left) node.scrollLeft = left;
      }
    }

    _render() {
      const vm = resolveViewModel(this._hass, this._config, this._optimistic);
      if (
        this._selectedChartEntity &&
        !vm.rooms.some((r) => r.entity_id === this._selectedChartEntity)
      ) {
        this._selectedChartEntity = null;
      }

      const activeRoom = this._resolveActiveRoom(vm);
      const activeRoomId = activeRoom ? activeRoom.entity_id : null;
      const dialMode = resolveDialMode(this._config);
      const chartW = Math.max(320, Math.min(640, Math.round((this._cardWidth || 560) - 48)));

      const fingerprint = buildFingerprint(vm, this._config, {
        hours: this._chartHours,
        chartW,
        activeRoomId,
        selectedChartEntity: this._selectedChartEntity,
        historyRev: this._historyRev,
        loading: this._historyLoading,
        schedOpen: this._scheduleOpen,
        schedPanelKey: this._schedulePanelKey,
        schedDrawerTab: this._scheduleDrawerTab,
        schedRoom: this._scheduleEditEntity,
        schedDay: this._scheduleDayTab,
        schedDraftRev: this._scheduleDraftRev,
        schedSaved: this._scheduleSavedFlash,
        optSchedRev: this._optimisticSchedRev,
        learnResetConfirm: this._learnResetConfirm,
        dismissedBannerId: this._dismissedLearnedBannerId,
        extTipEntity: this._extTipEntity,
      });
      if (fingerprint === this._lastFingerprint) {
        return;
      }
      this._lastFingerprint = fingerprint;

      const layoutClass =
        this._config.layout === "list" ? "layout-list" : "layout-grid";
      const cols = this._config.columns;
      const colsClass =
        this._config.layout !== "list" && [1, 2, 3].includes(Number(cols))
          ? `cols-${Number(cols)}`
          : "";

      const showHeader = Boolean(this._config.show_header);
      const showSchedule = this._config.show_schedule !== false && Boolean(vm.schedule);
      const showHumidity = this._config.show_humidity !== false;
      const showGlobal = Boolean(this._config.show_global_controls);
      const showSparkline = this._config.show_sparkline !== false;
      const showChart = this._config.show_chart !== false;
      const useCompactTopSelector =
        dialMode === "single" &&
        this._config.layout !== "list" &&
        vm.rooms.length > 0;

      const subHtml =
        vm.heatingRooms > 0
          ? `<span>${vm.activeRooms}/${vm.totalRooms} 开启</span><span>·</span><span class="banner-heating-tag"><span class="heat-live-dot" aria-hidden="true"></span>${vm.heatingRooms} 加热中</span>`
          : `<span>${vm.activeRooms}/${vm.totalRooms} 开启</span>`;
      const avgThermal =
        vm.averageTemp !== null
          ? getTemperatureThermalStyle(vm.averageTemp)
          : null;
      const hubStyle = avgThermal
        ? `background: ${avgThermal.badgeBg}; color: ${avgThermal.color};`
        : "";

      const headerRightHtml =
        showGlobal && vm.totalRooms > 0
          ? `
            <div class="banner-actions">
              <button class="black-pill-btn" data-global-power="on" type="button">全开</button>
              <button class="black-pill-btn ghost" data-global-power="off" type="button">全关</button>
            </div>`
          : vm.averageTemp !== null
          ? `
            <div class="banner-avg-pill" title="全屋平均室温">
              <span class="banner-avg-dot" style="background: ${
                avgThermal ? avgThermal.color : "#60a5fa"
              }"></span>
              <span>均温 ${formatTemp(vm.averageTemp)}°C</span>
            </div>`
          : "";

      const headerHtml = showHeader
        ? `
          <div class="header-bar">
            <div class="hub-avatar" style="${hubStyle}" aria-hidden="true">${HEAT_WAVES_SVG}</div>
            <div class="summary-banner">
              <div class="banner-text">
                <div class="banner-title">${escapeHtml(vm.title)}</div>
                <div class="banner-sub">${subHtml}</div>
              </div>
              ${headerRightHtml}
            </div>
          </div>
        `
        : "";

      const scheduleCardHtml =
        showSchedule && !useCompactTopSelector ? this._renderScheduleCard(vm) : "";

      const topSelectorHtml = useCompactTopSelector
        ? this._renderRoomSelectorStrip(vm.rooms, activeRoomId)
        : "";

      const dialHtml =
        dialMode === "single" && activeRoom
          ? this._renderHeroDial(
              activeRoom,
              showHumidity,
              !useCompactTopSelector && vm.rooms.length > 1,
              vm.schedule?.rooms?.[activeRoom.entity_id] || null,
              vm,
              showSchedule
            )
          : "";

      const roomsHtml = useCompactTopSelector
        ? ""
        : vm.rooms.length === 0
        ? `
          <div class="empty-state">
            <strong>未检测到地暖房间</strong>
            请先在「设置 → 设备与服务」中添加 <code>iTherm</code> 集成，或在卡片配置中指定地暖 <code>climate</code> 实体。
          </div>`
        : `
          <div class="rooms ${layoutClass} ${colsClass}">
            ${vm.rooms
              .map((room, idx) =>
                this._renderRoomTile(
                  room,
                  idx,
                  room.entity_id === activeRoomId && dialMode === "single",
                  dialMode === "per_room" && this._config.layout !== "list",
                  showHumidity,
                  showSparkline,
                  vm.schedule?.rooms?.[room.entity_id] || null,
                  showSchedule ? vm : null
                )
              )
              .join("")}
          </div>`;

      const chartHtml =
        showChart && vm.rooms.length > 0
          ? this._renderChartPanel(vm, chartW)
          : "";

      this._updateCardContent(`
        ${headerHtml}
        ${topSelectorHtml}
        ${useCompactTopSelector ? dialHtml : `${scheduleCardHtml}${dialHtml}${roomsHtml}`}
        ${chartHtml}
        ${this._renderScheduleDialog(vm)}
      `);
      this._updateScheduleDialog();
    }

    _renderRoomSelectorStrip(rooms, activeRoomId) {
      const cols = Math.max(1, Math.min(4, rooms.length));
      const cardsHtml = rooms
        .map((room) => {
          const meta = STATUS_META[room.status] || STATUS_META.off;
          const isSelected = room.entity_id === activeRoomId;
          const currentStr = formatTemp(room.current_temperature, "--");
          const targetStr = formatTemp(room.target_temperature, "--");
          const stateIcon = room.status === "heating"
            ? FLAME_ICON_SVG
            : room.status === "idle"
            ? HEAT_WAVES_SVG
            : room.status === "unavailable"
            ? `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 3l18 18M8.5 8.5a6 6 0 0 1 7.74 1.26M5 12a10 10 0 0 1 1.1-.95M2 8a16 16 0 0 1 1.64-1.41M8.5 15.5a5 5 0 0 1 7 0M12 20h.01" /></svg>`
            : POWER_ICON_SVG;
          const roomLabel = `${room.room_name} 当前 ${currentStr}°C，目标 ${targetStr}°C，${meta.label}`;

          return `
            <button
              type="button"
              role="tab"
              class="room-mini-card ${meta.className} ${isSelected ? "is-selected" : ""}"
              data-action="select-room"
              data-entity-id="${escapeHtml(room.entity_id)}"
              aria-selected="${isSelected ? "true" : "false"}"
              aria-label="${escapeHtml(roomLabel)}"
              title="${escapeHtml(roomLabel)}"
            >
              <span class="room-mini-heading">
                <span class="room-mini-name">${escapeHtml(room.room_name)}</span>
                <span class="room-mini-state" title="${meta.label}" aria-hidden="true">${stateIcon}</span>
              </span>
              <span class="room-mini-temp">${currentStr}°</span>
            </button>
          `;
        })
        .join("");

      return `<div class="room-selector-strip" style="--itherm-selector-cols: ${cols};" role="tablist" aria-label="选择地暖房间">${cardsHtml}</div>`;
    }

    _collectScheduleMeta(vm) {
      const sched = vm.schedule;
      const preheatingRooms = [];
      const coastingRooms = [];
      let overrideCount = 0;
      if (sched?.rooms && typeof sched.rooms === "object") {
        for (const r of vm.rooms) {
          const rs = sched.rooms[r.entity_id];
          if (rs?.effective_mode === "preheating") {
            preheatingRooms.push({ room: r, tr: rs.true_radiant });
          } else if (rs?.effective_mode === "coasting") {
            coastingRooms.push({ room: r, tr: rs.true_radiant });
          } else if (rs?.effective_mode === "override") {
            overrideCount += 1;
          }
        }
      }
      return { preheatingRooms, coastingRooms, overrideCount };
    }

    _renderScheduleCard(vm) {
      const sched = vm.schedule;
      if (!sched) return "";
      const isOn = Boolean(sched.enabled);
      const isAway = Boolean(sched.away_active);
      const learning = vm.learning || null;
      const meta = this._collectScheduleMeta(vm);

      let cardStateCls = "";
      if (isAway) {
        cardStateCls = "is-away";
      } else if (isOn && meta.preheatingRooms.length > 0) {
        cardStateCls = "is-preheating";
      } else if (isOn && meta.coastingRooms.length > 0) {
        cardStateCls = "is-coasting";
      } else if (isOn) {
        cardStateCls = "is-on";
      } else if (learning?.auto_schedule_enabled) {
        cardStateCls = "is-learning";
      }

      const stripHtml = this._renderScheduleStrip(vm, meta);


      return `
        <div class="schedule-card ${cardStateCls} ${this._scheduleOpen ? "is-open" : ""}">
          ${stripHtml}
        </div>
      `;
    }

    _renderScheduleStrip(vm, meta = null) {
      const sched = vm.schedule;
      if (!sched) return "";
      const isOn = Boolean(sched.enabled);
      const isAway = Boolean(sched.away_active);
      const enabledCount = Number(sched.enabled_rooms_count || 0);
      const learning = vm.learning || null;
      const { preheatingRooms, coastingRooms, overrideCount } =
        meta || this._collectScheduleMeta(vm);

      const hasLearningDot = Boolean(
        learning?.auto_schedule_enabled ||
          learning?.true_radiant_enabled ||
          findLatestUndoableChange(learning)
      );

      let badgeText = "未开启";
      let badgeCls = "";
      let iconCls = "";
      let subHtml = `<span class="sched-ev-text">按房间与工作日/周末自动调温</span>`;

      if (isAway) {
        badgeText = "离家节能中";
        badgeCls = "is-away";
        iconCls = "is-away";
        const awayDesc =
          sched.away_mode === "off"
            ? "全员离家 · 已自动关闭地暖"
            : `全员离家 · 统一保温 ${formatTemp(sched.away_temperature)}°C`;
        subHtml = `<span class="sched-sub-dot is-away" aria-hidden="true"></span><span class="sched-ev-text">${escapeHtml(awayDesc)}</span>`;
      } else if (isOn && preheatingRooms.length > 0) {
        const first = preheatingRooms[0];
        const tr = first.tr;
        badgeText =
          preheatingRooms.length > 1
            ? `${preheatingRooms.length} 房间提前预热`
            : "提前预热中";
        badgeCls = "is-preheating";
        iconCls = "is-preheating";
        subHtml =
          `<span class="sched-sub-dot is-preheating" aria-hidden="true"></span>` +
          `<span class="sched-ev-room">${escapeHtml(first.room.room_name)}</span>` +
          `<span class="sched-ev-prefix">预热中</span>` +
          (tr
            ? `<span class="sched-ev-sep">·</span><strong class="sched-ev-time">${escapeHtml(tr.target_slot_time)}</strong><span class="sched-ev-arrow">达</span><strong class="sched-ev-target is-heat">${formatTemp(tr.target_temperature)}°C</strong>`
            : "");
      } else if (isOn && coastingRooms.length > 0) {
        const first = coastingRooms[0];
        const tr = first.tr;
        badgeText = "余热滑行节能";
        badgeCls = "is-coasting";
        iconCls = "is-coasting";
        subHtml =
          `<span class="sched-sub-dot is-coasting" aria-hidden="true"></span>` +
          `<span class="sched-ev-room">${escapeHtml(first.room.room_name)}</span>` +
          `<span class="sched-ev-prefix">余热滑行</span>` +
          (tr
            ? `<span class="sched-ev-sep">·</span><strong class="sched-ev-time">${escapeHtml(tr.target_slot_time)}</strong><span class="sched-ev-prefix">切换</span>`
            : "");
      } else if (isOn) {
        badgeText = enabledCount > 0 ? `${enabledCount} 房间托管中` : "已开启";
        badgeCls = "is-on";
        iconCls = "is-on";
        if (sched.next_event) {
          const ne = sched.next_event;
          const isOffAct = ne.action === "off";
          const actStr = isOffAct
            ? "自动关机"
            : `${formatTemp(ne.temperature)}°C`;
          subHtml =
            `<span class="sched-sub-dot is-on" aria-hidden="true"></span>` +
            `<span class="sched-ev-prefix sched-next-prefix">下时段</span>` +
            `<strong class="sched-ev-time">${escapeHtml(ne.time)}</strong>` +
            `<span class="sched-ev-sep">·</span>` +
            `<span class="sched-ev-room">${escapeHtml(ne.room_name)}</span>` +
            `<span class="sched-ev-arrow">→</span>` +
            `<strong class="sched-ev-target ${isOffAct ? "is-off" : ""}">${escapeHtml(actStr)}</strong>`;
        } else if (enabledCount === 0) {
          subHtml = `<span class="sched-ev-text">点击「日程与学习」为各房间启用排程</span>`;
        } else {
          subHtml = `<span class="sched-sub-dot is-on" aria-hidden="true"></span><span class="sched-ev-text">按工作日/周末排程自动调温中</span>`;
        }
      } else if (learning?.auto_schedule_enabled) {
        badgeText = "习惯学习中";
        badgeCls = "is-learning";
        iconCls = "is-learning";
        subHtml = `<span class="sched-sub-dot is-learning" aria-hidden="true"></span><span class="sched-ev-text">静默记录调温习惯，稳定后自动排程</span>`;
      }

      const overrideBadgeHtml =
        isOn && !isAway && overrideCount > 0
          ? `<span class="sched-badge is-override">${overrideCount} 暂停</span>`
          : "";

      const latestUndoable = findLatestUndoableChange(learning);
      const showToast =
        latestUndoable && latestUndoable.id !== this._dismissedLearnedBannerId;
      const toastHtml = showToast
        ? `
          <div class="learn-toast" role="status">
            <div class="learn-toast-main">
              <span aria-hidden="true">✨</span>
              <span>已自动学习：${escapeHtml(latestUndoable.summary)}</span>
            </div>
            <div class="learn-toast-actions">
              <button type="button" class="learn-undo-btn" data-action="undo-learned" data-change-id="${escapeHtml(latestUndoable.id)}">撤销</button>
              <button type="button" class="learn-dismiss-btn" data-action="dismiss-learn-toast" data-change-id="${escapeHtml(latestUndoable.id)}" aria-label="忽略提示">×</button>
            </div>
          </div>`
        : "";

      return `
        <div class="schedule-strip">
          <div class="schedule-strip-top">
            <div class="schedule-strip-left" data-action="toggle-schedule-drawer">
              <div class="sched-icon-circle ${iconCls}" aria-hidden="true">${CLOCK_ICON_SVG}</div>
              <div class="sched-strip-title">
                <span class="sched-title-text">智能定时</span>
                <span class="sched-badge ${badgeCls}">${escapeHtml(badgeText)}</span>
                ${overrideBadgeHtml}
              </div>
            </div>
            <div class="schedule-strip-master">
              <button
                type="button"
                class="bento-switch"
                role="switch"
                aria-checked="${isOn ? "true" : "false"}"
                aria-label="智能定时总开关"
                data-action="toggle-schedule-master"
              ><span class="bento-switch-thumb"></span></button>
            </div>
          </div>
          <div class="schedule-strip-bar" data-action="toggle-schedule-drawer">
            <div class="sched-strip-sub">${subHtml}</div>
            <button
              type="button"
              class="sched-edit-btn"
              aria-haspopup="dialog"
              data-action="toggle-schedule-drawer"
            >${!this._scheduleOpen && hasLearningDot ? `<span class="sched-btn-dot" aria-hidden="true"></span>` : ""}<span>日程与学习</span><span class="sched-chevron" aria-hidden="true">›</span></button>
          </div>
        </div>
        ${toastHtml}
      `;
    }

    _renderRoomScheduleSummary(vm, room, rs, enabled, panelKey, isOpen) {
      const sched = vm.schedule;
      let status = "未开启";
      let tone = "";
      let detail = "按房间与工作日/周末自动调温";
      let time = "";
      let action = "";
      if (enabled) {
        status = "托管中";
        tone = "is-on";
        detail = "按日程自动调温";
        if (sched.away_active) {
          status = "离家节能";
          tone = "is-away";
          detail = "回家后自动恢复日程";
          action = sched.away_mode === "off" ? "自动关机" : `${formatTemp(sched.away_temperature)}°C`;
        } else if (rs?.effective_mode === "override") {
          status = "手动暂停";
          tone = "is-override";
          detail = "恢复托管";
          time = rs.next_change_time || "";
        } else if (rs?.effective_mode === "preheating") {
          status = "提前预热";
          tone = "is-preheating";
          detail = "预计到温";
          time = rs.true_radiant?.target_slot_time || "";
          action = `${formatTemp(rs.true_radiant?.target_temperature)}°C`;
        } else if (rs?.effective_mode === "coasting") {
          status = "余热滑行";
          tone = "is-coasting";
          detail = "切换时段";
          time = rs.true_radiant?.target_slot_time || rs.next_change_time || "";
        } else if (rs?.next_slot) {
          detail = "下一时段";
          time = rs.next_change_time || rs.next_slot.time || "";
          action = rs.next_slot.action === "off" ? "自动关机" : `${formatTemp(rs.next_slot.temperature)}°C`;
        }
      } else if (!sched.enabled && rs?.enabled) {
        status = "总控已暂停";
        detail = "开启后恢复本房间日程";
      }
      return `
        <button type="button" class="room-sched-summary" data-action="toggle-schedule-drawer"
          aria-haspopup="dialog" data-sched-entity="${escapeHtml(room.entity_id)}" data-sched-panel="${escapeHtml(panelKey)}"
          aria-expanded="${isOpen ? "true" : "false"}" aria-label="${escapeHtml(room.room_name)} 日程设置">
          <span class="sched-badge ${tone}">${status}</span>
          <span class="room-sched-detail">${escapeHtml(detail)}</span>
          ${time ? `<strong class="room-sched-time">${escapeHtml(time)}</strong>` : ""}
          ${action ? `<strong class="room-sched-target">${escapeHtml(action)}</strong>` : ""}
        </button>`;
    }

    _renderRoomScheduleSection(vm, room, roomSchedule, placement = "hero") {
      const sched = vm?.schedule;
      if (!sched) return "";
      const panelKey = `${placement}:${room.entity_id}`;
      const isOpen = this._scheduleOpen && (this._schedulePanelKey === panelKey ||
        (!this._schedulePanelKey && placement === "hero" &&
          resolveDialMode(this._config) === "single" && this._config.layout !== "list"));
      const learning = vm.learning ? {
        ...vm.learning,
        recent_changes: (vm.learning.recent_changes || []).filter(c => c.entity_id === room.entity_id),
      } : null;
      const isRoomSchedOn = this._isRoomScheduleEnabled(
        vm,
        room.entity_id,
        roomSchedule
      );
      const isAway = Boolean(sched.away_active);
      const effMode = roomSchedule?.effective_mode || "off";

      let iconCls = "";
      if (isAway && isRoomSchedOn) {
        iconCls = "is-away";
      } else if (isRoomSchedOn && effMode === "preheating") {
        iconCls = "is-preheating";
      } else if (isRoomSchedOn && effMode === "coasting") {
        iconCls = "is-coasting";
      } else if (isRoomSchedOn) {
        iconCls = "is-on";
      } else if (learning?.auto_schedule_enabled) {
        iconCls = "is-learning";
      }

      const hasLearningDot = Boolean(
        learning?.auto_schedule_enabled ||
          learning?.true_radiant_enabled ||
          findLatestUndoableChange(learning)
      );

      const latestUndoable = findLatestUndoableChange(learning);
      const showToast =
        latestUndoable && latestUndoable.id !== this._dismissedLearnedBannerId;
      const toastHtml = showToast
        ? `
          <div class="learn-toast" role="status">
            <div class="learn-toast-main">
              <span aria-hidden="true">✨</span>
              <span>已自动学习：${escapeHtml(latestUndoable.summary)}</span>
            </div>
            <div class="learn-toast-actions">
              <button type="button" class="learn-undo-btn" data-action="undo-learned" data-change-id="${escapeHtml(latestUndoable.id)}">撤销</button>
              <button type="button" class="learn-dismiss-btn" data-action="dismiss-learn-toast" data-change-id="${escapeHtml(latestUndoable.id)}" aria-label="忽略提示">×</button>
            </div>
          </div>`
        : "";



      return `
        <div class="room-sched-panel ${isOpen ? "is-open" : ""}" data-room-schedule="${escapeHtml(room.entity_id)}">
          <div class="room-sched-bar">
            <button
              type="button"
              class="room-sched-trigger"
              data-action="toggle-schedule-drawer"
              data-sched-entity="${escapeHtml(room.entity_id)}"
              data-sched-panel="${escapeHtml(panelKey)}"
              aria-haspopup="dialog"
              aria-expanded="${isOpen ? "true" : "false"}"
            >
              <span class="room-sched-icon ${iconCls}" aria-hidden="true">${CLOCK_ICON_SVG}</span>
              <span class="room-sched-title">智能定时</span>
              ${!isOpen && hasLearningDot ? `<span class="sched-btn-dot" aria-hidden="true"></span>` : ""}
              <span class="room-sched-chevron" aria-hidden="true">›</span>
            </button>
            <button
              type="button"
              class="bento-switch"
              role="switch"
              aria-checked="${isRoomSchedOn ? "true" : "false"}"
              aria-label="${escapeHtml(room.room_name)} 智能定时开关"
              data-action="toggle-room-schedule"
              data-sched-entity="${escapeHtml(room.entity_id)}"
            ><span class="bento-switch-thumb"></span></button>
          </div>
          ${this._renderRoomScheduleSummary(vm, room, roomSchedule, isRoomSchedOn, panelKey, isOpen)}
          ${toastHtml}
        </div>
      `;
    }

    _renderScheduleDialog(vm) {
      if (!this._scheduleOpen || this._config.show_schedule === false || !vm.schedule) return "";
      const roomId = this._schedulePanelKey ? this._scheduleEditEntity : null;
      const room = vm.rooms.find(r => r.entity_id === this._scheduleEditEntity);
      return `
        <dialog class="schedule-modal" aria-labelledby="schedule-modal-title" aria-describedby="schedule-modal-description">
          <header class="schedule-modal-header">
            <div>
              <h2 class="schedule-modal-title" id="schedule-modal-title">${roomId ? `${escapeHtml(room?.room_name || "房间")} · ` : ""}智能定时</h2>
              <div class="schedule-modal-subtitle" id="schedule-modal-description">${roomId ? "独立房间排程 · 离家与自学习策略为全屋设置" : "配置房间排程与全屋自学习策略"}</div>
            </div>
            <button type="button" class="schedule-modal-close" data-action="close-schedule-dialog" aria-label="关闭智能定时" autofocus>×</button>
          </header>
          <div class="schedule-modal-body">
            ${this._renderScheduleDrawer(vm, { embeddedRoomId: roomId })}
          </div>
        </dialog>
      `;
    }

    _releaseScheduleScrollLock() {
      for (const { node, overflow, priority, top, left } of this._scheduleScrollLocks) {
        if (overflow) node.style.setProperty("overflow", overflow, priority);
        else node.style.removeProperty("overflow");
        node.scrollTop = top;
        node.scrollLeft = left;
      }
      this._scheduleScrollLocks = [];
    }

    _closeScheduleDialog() {
      this._scheduleOpen = false;
      this._lastFingerprint = null;
      this._render();
    }

    _updateScheduleDialog() {
      const dialog = this.shadowRoot.querySelector?.(".schedule-modal");
      if (!dialog) {
        if (this._scheduleDialogElement) {
          this._scheduleDialogElement.close?.();
          this._scheduleDialogElement = null;
          this._releaseScheduleScrollLock();
          this._scheduleReturnFocus?.focus?.({ preventScroll: true });
          this._scheduleReturnFocus = null;
        }
        return;
      }
      if (dialog !== this._scheduleDialogElement) {
        this._scheduleDialogElement = dialog;
        dialog.addEventListener("cancel", event => {
          event.preventDefault();
          this._closeScheduleDialog();
        });
        dialog.addEventListener("close", () => {
          if (this._scheduleDialogElement === dialog && !dialog.open) this._closeScheduleDialog();
        });
        // Native modal dialogs trap focus and live in the browser top layer,
        // above HA navigation and outside transformed/clipped card ancestors.
        dialog.addEventListener("click", event => {
          if (event.target !== dialog) return;
          const rect = dialog.getBoundingClientRect();
          if (event.clientX < rect.left || event.clientX > rect.right ||
              event.clientY < rect.top || event.clientY > rect.bottom) {
            this._closeScheduleDialog();
          }
        });
      }
      if (!dialog.open) {
        if (!this._scheduleReturnFocus) this._scheduleReturnFocus = this.shadowRoot.activeElement;
        const parents = new Set();
        for (let node = this; node; node = node.parentNode || node.host) {
          if (node.nodeType === 1 && node.style && node.scrollHeight > node.clientHeight) parents.add(node);
        }
        if (this.ownerDocument?.scrollingElement) parents.add(this.ownerDocument.scrollingElement);
        for (const node of parents) {
          this._scheduleScrollLocks.push({ node,
            overflow: node.style.getPropertyValue("overflow"),
            priority: node.style.getPropertyPriority("overflow"),
            top: node.scrollTop, left: node.scrollLeft,
          });
          node.style.setProperty("overflow", "hidden");
        }
        dialog.showModal();
      }
    }

    _renderScheduleDrawer(vm, opts = {}) {
      const sched = vm.schedule;
      if (!sched) return "";
      const embeddedRoomId = opts?.embeddedRoomId || null;
      const learning = vm.learning || null;
      const hasLearningDot = Boolean(
        learning?.auto_schedule_enabled ||
          learning?.true_radiant_enabled ||
          findLatestUndoableChange(learning)
      );

      const modeTabsHtml = `
        <div class="drawer-mode-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected="${this._scheduleDrawerTab === "schedule" ? "true" : "false"}"
            class="drawer-mode-btn ${this._scheduleDrawerTab === "schedule" ? "is-active" : ""}"
            data-drawer-tab="schedule"
          >定时排程</button>
          <button
            type="button"
            role="tab"
            aria-selected="${this._scheduleDrawerTab === "learning" ? "true" : "false"}"
            class="drawer-mode-btn ${this._scheduleDrawerTab === "learning" ? "is-active" : ""}"
            data-drawer-tab="learning"
          >
            <span>Nest 自学习</span>
            ${hasLearningDot ? `<span class="drawer-tab-dot" aria-hidden="true"></span>` : ""}
          </button>
        </div>
      `;

      if (this._scheduleDrawerTab === "learning") {
        return `
          <div class="schedule-drawer">
            ${modeTabsHtml}
            ${embeddedRoomId ? '<div class="sched-label-sub">房间模型与学习记录仅显示本房间；自学习、预热及离家策略开关为全屋设置。</div>' : ""}
            ${this._renderLearningPanel(embeddedRoomId ? {
              ...vm,
              rooms: vm.rooms.filter(r => r.entity_id === embeddedRoomId),
              learning: vm.learning ? {
                ...vm.learning,
                forming_habits: (vm.learning.forming_habits || []).filter(c => c.entity_id === embeddedRoomId),
                recent_changes: (vm.learning.recent_changes || []).filter(c => c.entity_id === embeddedRoomId),
              } : null,
            } : vm)}
          </div>
        `;
      }

      const targetEntity = embeddedRoomId || this._activeRoomId || vm.rooms[0]?.entity_id;
      if (
        !this._scheduleDraft ||
        !this._scheduleEditEntity ||
        (embeddedRoomId && this._scheduleEditEntity !== embeddedRoomId)
      ) {
        this._loadRoomScheduleDraft(vm, targetEntity);
      }

      const draft = this._scheduleDraft;
      const editEntity = this._scheduleEditEntity;
      const awayEnabled = Boolean(sched.away_enabled);
      const awayMode = sched.away_mode || "eco_temp";
      const awayTemp = safeNumber(sched.away_temperature) ?? 16.0;
      const awayDelay = Number(sched.away_delay_minutes ?? 10);

      const presenceText = !sched.presence_known
        ? "未检测到人员实体（请先绑定家庭成员设备）"
        : sched.away_pending
        ? `检测到全员离家 · ${awayDelay} 分钟防抖确认中`
        : sched.is_away
        ? "当前状态：全员离家"
        : "当前状态：家中有成员";

      const roomTabsHtml = embeddedRoomId
        ? ""
        : `<div class="sched-room-tabs">${vm.rooms
            .map((r) => {
              const rSched = sched.rooms?.[r.entity_id];
              const isEdit = r.entity_id === editEntity;
              const rOn = Boolean(rSched?.enabled);
              return `
                <button
                  type="button"
                  class="sched-room-tab ${isEdit ? "is-active" : ""}"
                  data-sched-room="${escapeHtml(r.entity_id)}"
                >
                  <span class="sched-room-dot ${rOn ? "is-on" : ""}"></span>
                  <span>${escapeHtml(r.room_name)}</span>
                </button>`;
            })
            .join("")}</div>`;

      const dayKey = draft.split_weekend ? this._scheduleDayTab : "weekday";
      const slots = Array.isArray(draft[dayKey]) ? draft[dayKey] : [];
      const segments = buildTimelineSegments(slots);
      const nowDate = new Date();
      const nowPct = (((nowDate.getHours() * 60 + nowDate.getMinutes()) / 1440) * 100).toFixed(2);

      const timelineHtml = `
        <div class="timeline-block">
          <div class="timeline-bar">
            ${segments
              .map(
                (seg) =>
                  `<div class="timeline-seg" style="left:${seg.startPct.toFixed(2)}%;width:${seg.widthPct.toFixed(2)}%;background:${seg.color};" title="${
                    seg.action === "off" ? "关闭" : formatTemp(seg.temperature) + "°C"
                  }"></div>`
              )
              .join("")}
            <div class="timeline-now" style="left:${nowPct}%;" title="当前时间"></div>
          </div>
          <div class="timeline-ticks">
            <span>00:00</span><span>06:00</span><span>12:00</span><span>18:00</span><span>24:00</span>
          </div>
        </div>
      `;

      const slotsHtml = slots
        .map((slot, idx) => {
          const isOff = slot.action === "off";
          const isLearned = slot.source === "learned";
          return `
            <div class="slot-row">
              <div class="slot-left">
                <input
                  type="time"
                  class="slot-time-input"
                  value="${escapeHtml(slot.time || "08:00")}"
                  data-slot-time="${idx}"
                />
                <button
                  type="button"
                  class="slot-action-btn ${isOff ? "is-off" : ""}"
                  data-slot-toggle-action="${idx}"
                >${isOff ? "自动关机" : "采暖调温"}</button>
                ${isLearned ? `<span class="slot-learned-badge">✨ 自学习</span>` : ""}
              </div>
              <div class="slot-right">
                ${
                  isOff
                    ? ""
                    : `
                  <div class="inline-stepper">
                    <button type="button" class="inline-step-btn" data-slot-temp-idx="${idx}" data-slot-temp-delta="-1">−</button>
                    <span>${formatTemp(slot.temperature, "21.0")}°C</span>
                    <button type="button" class="inline-step-btn" data-slot-temp-idx="${idx}" data-slot-temp-delta="1">+</button>
                  </div>`
                }
                <button
                  type="button"
                  class="slot-del-btn"
                  data-slot-remove="${idx}"
                  title="删除该时段"
                  ${slots.length <= 1 ? "disabled" : ""}
                >×</button>
              </div>
            </div>
          `;
        })
        .join("");

      const daySwitchHtml = draft.split_weekend
        ? `
          <div class="sched-row-between">
            <div class="seg-pills">
              <button type="button" class="seg-btn ${this._scheduleDayTab === "weekday" ? "is-active" : ""}" data-sched-day="weekday">工作日 (一~五)</button>
              <button type="button" class="seg-btn ${this._scheduleDayTab === "weekend" ? "is-active" : ""}" data-sched-day="weekend">周末 (六~日)</button>
            </div>
            <button type="button" class="soft-pill-btn" data-sched-draft="copy-weekday">工作日同步到周末</button>
          </div>`
        : "";

      return `
        <div class="schedule-drawer">
          ${modeTabsHtml}
          <div class="sched-global-box">
            <div class="sched-row-between sched-switch-row">
              <div class="sched-row-copy">
                <div class="sched-label-main">离家自动节能</div>
                <div class="sched-label-sub">${escapeHtml(presenceText)}</div>
              </div>
              <button
                type="button"
                class="bento-switch"
                role="switch"
                aria-checked="${awayEnabled ? "true" : "false"}"
                aria-label="离家自动节能开关"
                data-sched-global="toggle-away"
              ><span class="bento-switch-thumb"></span></button>
            </div>
            ${
              awayEnabled
                ? `
              <div class="away-controls">
                <div class="seg-pills">
                  <button type="button" class="seg-btn ${awayMode === "eco_temp" ? "is-active" : ""}" data-sched-away-mode="eco_temp">低温保温</button>
                  <button type="button" class="seg-btn ${awayMode === "off" ? "is-active" : ""}" data-sched-away-mode="off">自动关机</button>
                </div>
                ${
                  awayMode === "eco_temp"
                    ? `
                  <div class="inline-stepper">
                    <button type="button" class="inline-step-btn" data-sched-away-delta="-1">−</button>
                    <span>${formatTemp(awayTemp)}°C</span>
                    <button type="button" class="inline-step-btn" data-sched-away-delta="1">+</button>
                  </div>`
                    : ""
                }
              </div>
              <div class="away-controls">
                <span class="sched-label-sub">离家防抖延迟（防手机 Wi-Fi 休眠误判）</span>
                <div class="seg-pills">
                  ${[0, 5, 10, 15]
                    .map(
                      (m) =>
                        `<button type="button" class="seg-btn ${awayDelay === m ? "is-active" : ""}" data-sched-away-delay="${m}">${
                          m === 0 ? "立即" : `${m}分`
                        }</button>`
                    )
                    .join("")}
                </div>
              </div>`
                : ""
            }
          </div>

          ${roomTabsHtml}

          <div class="sched-room-box">
            ${
              embeddedRoomId
                ? ""
                : `
            <div class="sched-row-between sched-switch-row">
              <div class="sched-row-copy">
                <div class="sched-label-main">该房间启用智能定时</div>
                <div class="sched-label-sub">手动改温度时自动暂停托管，下个时段自动恢复</div>
              </div>
              <button
                type="button"
                class="bento-switch"
                role="switch"
                aria-checked="${draft.enabled ? "true" : "false"}"
                data-sched-draft="toggle-enabled"
              ><span class="bento-switch-thumb"></span></button>
            </div>`
            }

            <div class="sched-row-between sched-switch-row">
              <div class="sched-row-copy">
                <span class="sched-label-sub">区分工作日 / 周末不同时间表</span>
              </div>
              <button
                type="button"
                class="bento-switch"
                role="switch"
                aria-checked="${draft.split_weekend ? "true" : "false"}"
                data-sched-draft="toggle-split"
              ><span class="bento-switch-thumb"></span></button>
            </div>

            ${daySwitchHtml}
            ${timelineHtml}
            <div class="slots-list">${slotsHtml}</div>

            <div class="sched-tools-row">
              <button type="button" class="soft-pill-btn" data-sched-draft="add-slot">+ 添加时段</button>
              <div class="sched-preset-group">
                <button type="button" class="soft-pill-btn" data-sched-preset="living">客厅(全天)</button>
                <button type="button" class="soft-pill-btn" data-sched-preset="master">主卧(上班)</button>
                <button type="button" class="soft-pill-btn" data-sched-preset="kids">儿童/老人房</button>
                <button type="button" class="soft-pill-btn" data-sched-preset="study">书房</button>
              </div>
            </div>

            <div class="sched-footer">
              ${
                this._scheduleSavedFlash
                  ? `<span class="sched-saved-msg">✓ 已保存并生效</span>`
                  : ""
              }
              <button type="button" class="soft-pill-btn" data-sched-draft="cancel-drawer">关闭</button>
              <button type="button" class="black-pill-btn" data-sched-draft="save-room">保存并立即应用</button>
            </div>
          </div>
        </div>
      `;
    }

    _renderLearningPanel(vm) {
      const learning = vm.learning;
      if (!learning) {
        return `
          <div class="learn-card">
            <div class="learn-empty-hint">当前集成尚未上报自学习数据，请升级并重启 iTherm 后端集成后刷新页面。</div>
          </div>
        `;
      }

      const autoOn = Boolean(learning.auto_schedule_enabled);
      const trOn = Boolean(learning.true_radiant_enabled);
      const earlyOffOn = learning.early_off_enabled !== false;
      const sens = learning.sensitivity || "balanced";
      const maxPreheat = Number(learning.max_preheat_minutes ?? 180);
      const maxEarlyOff = Number(learning.max_early_off_minutes ?? 45);
      const outdoorTemp = safeNumber(learning.outdoor_temperature);
      const weatherEnt = learning.weather_entity;

      const weatherPillHtml =
        outdoorTemp !== null
          ? `<span class="learn-weather-pill" title="已自动联动室外天气实体 ${escapeHtml(weatherEnt || "")}">🌤 室外 ${formatTemp(outdoorTemp)}°C</span>`
          : `<span class="learn-weather-pill is-fallback">纯室内热模型</span>`;

      const thermalCardsHtml = vm.rooms
        .map((r) => {
          const rLearn = learning.rooms?.[r.entity_id];
          const t = rLearn?.thermal || {};
          const effHeat = safeNumber(t.effective_heat_rate ?? t.heat_rate_base);
          const effCool = safeNumber(t.effective_cool_rate ?? t.cool_rate_base);
          const lag = safeNumber(t.heat_lag_minutes);
          const overshoot = safeNumber(t.overshoot_temp);
          const samples = Number(t.heat_samples || 0);
          const conf = Math.max(0, Math.min(1, Number(t.confidence || 0)));
          const confLabel = formatConfidenceLabel(conf, samples);
          return `
            <div class="thermal-room-card">
              <div class="thermal-room-head">
                <span>${escapeHtml(r.room_name)}</span>
                <span class="thermal-conf-tag">${escapeHtml(confLabel)}</span>
              </div>
              <div class="thermal-metrics">
                <div>升温 <strong>${effHeat !== null ? `${effHeat.toFixed(2)}°/h` : "--"}</strong></div>
                <div>滞后 <strong>${lag !== null ? `${Math.round(lag)}分` : "--"}</strong></div>
                <div>过冲 <strong>${overshoot !== null ? `+${overshoot.toFixed(1)}°` : "--"}</strong></div>
                <div>散热 <strong>${effCool !== null ? `${effCool.toFixed(2)}°/h` : "--"}</strong></div>
              </div>
              <div class="thermal-conf-bar" title="累计有效升温采样 ${samples} 次">
                <div class="thermal-conf-fill" style="width:${Math.max(8, Math.round(conf * 100))}%"></div>
              </div>
            </div>
          `;
        })
        .join("");

      const formingList = Array.isArray(learning.forming_habits)
        ? learning.forming_habits
        : [];
      const formingHtml =
        formingList.length > 0
          ? `<div class="learn-forming-list">
              ${formingList
                .map((c) => {
                  const dayStr = c.day_group === "weekend" ? "周末" : "工作日";
                  const actStr =
                    c.action === "off"
                      ? "自动关机"
                      : `${formatTemp(c.temperature)}°C`;
                  return `
                    <div class="learn-forming-row">
                      <span>${escapeHtml(c.room_name || c.entity_id)} · ${dayStr} ${escapeHtml(c.time)} → ${actStr}</span>
                      <span class="learn-progress-pill">已观察 ${c.distinct_days}/${c.required_days} 天</span>
                    </div>`;
                })
                .join("")}
            </div>`
          : `<div class="learn-empty-hint">暂无正在积累中的新习惯。正常手动调温即可，连续多天在相近时间调温后会自动形成规律。</div>`;

      const changes = Array.isArray(learning.recent_changes)
        ? learning.recent_changes
        : [];
      const historyHtml =
        changes.length > 0
          ? `<div class="learn-history-list">
              ${changes
                .slice(0, 6)
                .map((rec) => {
                  const undoneCls = rec.undone ? "is-undone" : "";
                  return `
                    <div class="learn-history-row ${undoneCls}">
                      <span>${escapeHtml(rec.summary)}</span>
                      ${
                        rec.can_undo
                          ? `<button type="button" class="learn-undo-btn" data-action="undo-learned" data-change-id="${escapeHtml(rec.id)}">撤销</button>`
                          : `<span class="thermal-conf-tag">已撤销</span>`
                      }
                    </div>`;
                })
                .join("")}
            </div>`
          : `<div class="learn-empty-hint">尚无自动写入记录。开启「习惯自学习」后，学到的稳定习惯将自动同步到对应房间排程并保留撤销入口。</div>`;

      return `
        <div class="learn-panel">
          <div class="learn-card">
            <div class="sched-row-between sched-switch-row">
              <div class="sched-row-copy">
                <div class="sched-label-main">习惯自学习（Auto-Schedule）</div>
                <div class="sched-label-sub">自动捕捉你的手动调温规律并写入排程，支持一键撤销</div>
              </div>
              <button
                type="button"
                class="bento-switch"
                role="switch"
                aria-checked="${autoOn ? "true" : "false"}"
                aria-label="习惯自学习开关"
                data-learn-toggle="auto_schedule"
              ><span class="bento-switch-thumb"></span></button>
            </div>
            <div class="away-controls">
              <span class="sched-label-sub">学习灵敏度</span>
              <div class="seg-pills">
                ${[
                  { id: "fast", label: "快速 (2天)" },
                  { id: "balanced", label: "均衡 (3天)" },
                  { id: "conservative", label: "稳健 (4天)" },
                ]
                  .map(
                    (opt) =>
                      `<button type="button" class="seg-btn ${sens === opt.id ? "is-active" : ""}" data-learn-sensitivity="${opt.id}">${opt.label}</button>`
                  )
                  .join("")}
              </div>
            </div>
          </div>

          <div class="learn-card">
            <div class="sched-row-between sched-switch-row">
              <div class="sched-row-copy">
                <div class="sched-label-main">地暖热惯性预热（True Radiant）</div>
                <div class="sched-label-sub">按房间实际升温速率动态提前点火，到点即达目标温度</div>
              </div>
              <button
                type="button"
                class="bento-switch"
                role="switch"
                aria-checked="${trOn ? "true" : "false"}"
                aria-label="地暖热惯性预热开关"
                data-learn-toggle="true_radiant"
              ><span class="bento-switch-thumb"></span></button>
            </div>

            <div class="sched-row-between sched-switch-row">
              <div class="sched-row-copy">
                <span class="sched-label-sub">降温/关机前提前停热防过冲（余热滑行）</span>
              </div>
              <button
                type="button"
                class="bento-switch"
                role="switch"
                aria-checked="${earlyOffOn ? "true" : "false"}"
                aria-label="提前停热防过冲开关"
                data-learn-toggle="early_off"
              ><span class="bento-switch-thumb"></span></button>
            </div>

            <div class="away-controls">
              <span class="sched-label-sub">最大提前预热上限</span>
              <div class="seg-pills">
                ${[60, 120, 180, 240]
                  .map(
                    (m) =>
                      `<button type="button" class="seg-btn ${maxPreheat === m ? "is-active" : ""}" data-learn-preheat-max="${m}">${m / 60}h</button>`
                  )
                  .join("")}
              </div>
            </div>

            ${
              earlyOffOn
                ? `<div class="away-controls">
                    <span class="sched-label-sub">最大提前停热滑行</span>
                    <div class="seg-pills">
                      ${[15, 30, 45, 60]
                        .map(
                          (m) =>
                            `<button type="button" class="seg-btn ${maxEarlyOff === m ? "is-active" : ""}" data-learn-early-off-max="${m}">${m}分</button>`
                        )
                        .join("")}
                    </div>
                  </div>`
                : ""
            }
          </div>

          <div class="learn-card">
            <div class="learn-card-title">
              <span>各房间热惯性模型（后台静默采样）</span>
              ${weatherPillHtml}
            </div>
            <div class="thermal-room-grid">${thermalCardsHtml}</div>
          </div>

          <div class="learn-card">
            <div class="learn-card-title"><span>正在形成中的习惯</span></div>
            ${formingHtml}
          </div>

          <div class="learn-card">
            <div class="learn-card-title"><span>自动学习更新记录</span></div>
            ${historyHtml}
          </div>

          <div class="sched-footer">
            <button
              type="button"
              class="${this._learnResetConfirm ? "danger-pill-btn" : "soft-pill-btn"}"
              data-learn-reset="all"
            >${this._learnResetConfirm ? "再次点击确认清空全部学习数据" : "重置学习数据"}</button>
            <button type="button" class="soft-pill-btn" data-sched-draft="cancel-drawer">关闭</button>
          </div>
        </div>
      `;
    }

    _renderHeroDial(
      room,
      showHumidity,
      hasMultipleRooms = false,
      roomSchedule = null,
      vm = null,
      showEmbeddedSchedule = false
    ) {
      const meta = STATUS_META[room.status] || STATUS_META.off;
      const disabled = !room.available;
      const minTemp = safeNumber(room.min_temp) ?? 5;
      const maxTemp = safeNumber(room.max_temp) ?? 35;
      const targetVal = safeNumber(room.target_temperature);
      const currentStr = formatTemp(room.current_temperature, "--");
      const targetStr = formatTemp(room.target_temperature, "--");

      const isHeating = room.status === "heating";
      const canDecrease = !disabled && (targetVal === null || targetVal > minTemp);
      const canIncrease = !disabled && (targetVal === null || targetVal < maxTemp);

      const geom = buildArcDialGeometry({
        targetTemp: room.target_temperature ?? room.current_temperature ?? 22,
        currentTemp: room.current_temperature,
        minTemp,
        maxTemp,
        isOn: room.is_on,
        isHeating,
      });

      const buttonsOnly = Boolean(this._config.buttons_only_temp);
      const useHeatColors =
        isHeating || (geom.deltaTemp !== null && geom.deltaTemp > 0);
      const pulseCycleMs = useHeatColors ? 2100 : 2600;
      const pulseDelay = `${(-((Date.now() % pulseCycleMs) / 1000)).toFixed(2)}s`;
      const deltaToneClass = useHeatColors ? "is-heat" : "is-cool";
      const deltaGlowSvg =
        room.is_on && geom.deltaArcPath
          ? `<path class="arc-delta-glow ${deltaToneClass}" d="${geom.deltaArcPath}" fill="none" stroke="${
              useHeatColors ? "#f97316" : "#10b981"
            }" stroke-width="12" stroke-linecap="round" style="animation-delay:${pulseDelay};" />`
          : "";
      const deltaArcSvg =
        room.is_on && geom.deltaArcPath
          ? `<path class="arc-delta-highlight ${deltaToneClass}" d="${geom.deltaArcPath}" fill="none" stroke="${
              useHeatColors ? "url(#itherm-delta-heat-grad)" : "#10b981"
            }" stroke-width="5.5" stroke-linecap="round" style="animation-delay:${pulseDelay};" />
             <path class="arc-delta-pulse ${deltaToneClass}" d="${geom.deltaArcPath}" pathLength="100" fill="none" stroke="${
               useHeatColors ? "#fff7ed" : "#ecfdf5"
             }" stroke-width="3.6" stroke-linecap="round" stroke-dasharray="28 140" style="animation-delay:${pulseDelay};" />`
          : "";

      const targetStroke = !room.is_on
        ? "#9ca3af"
        : isHeating
        ? "#f97316"
        : "#10b981";
      const targetHaloSvg = room.is_on
        ? `<circle class="arc-target-halo ${
            geom.deltaArcPath ? `is-pulsing ${deltaToneClass}` : ""
          }" cx="${geom.targetDot.x.toFixed(1)}" cy="${geom.targetDot.y.toFixed(1)}" r="11" fill="${
            isHeating
              ? "rgba(249, 115, 22, 0.18)"
              : "rgba(16, 185, 129, 0.15)"
          }" ${geom.deltaArcPath ? `style="animation-delay:${pulseDelay};"` : ""} />`
        : "";
      const targetWavesSvg = geom.targetDot.showHeatWaves
        ? `
          <g
            class="arc-target-waves"
            transform="translate(${geom.targetDot.iconX.toFixed(1)}, ${geom.targetDot.iconY.toFixed(1)})"
            fill="none"
            stroke="#f97316"
            stroke-width="1.55"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <path d="M -3.6 4.8 C -5.0 3.2 -2.2 1.6 -3.6 0 S -2.2 -3.2 -3.6 -4.8" />
            <path d="M 0 4.8 C -1.4 3.2 1.4 1.6 0 0 S 1.4 -3.2 0 -4.8" />
            <path d="M 3.6 4.8 C 2.2 3.2 5.0 1.6 3.6 0 S 5.0 -3.2 3.6 -4.8" />
          </g>
        `
        : "";
      const targetSvg = room.available
        ? `
          ${targetHaloSvg}
          <circle
            class="arc-target-dot"
            cx="${geom.targetDot.x.toFixed(1)}"
            cy="${geom.targetDot.y.toFixed(1)}"
            r="6"
            fill="var(--itherm-card-bg, #ffffff)"
            stroke="${targetStroke}"
            stroke-width="3"
          />
          ${targetWavesSvg}
          ${
            buttonsOnly
              ? ""
              : `<circle class="dial-knob-hit" cx="${geom.targetDot.x.toFixed(1)}" cy="${geom.targetDot.y.toFixed(1)}" r="20" fill="transparent" />`
          }
        `
        : "";

      const dotsAligned =
        geom.currentDot !== null &&
        Math.abs(geom.targetDot.deg - geom.currentDot.deg) < 3.5;
      const currentDotSvg = geom.currentDot
        ? `
          ${
            dotsAligned
              ? `<circle class="arc-current-dot" cx="${geom.targetDot.x.toFixed(1)}" cy="${geom.targetDot.y.toFixed(1)}" r="2.5" fill="${targetStroke}" />`
              : `<circle
                  class="arc-current-dot"
                  cx="${geom.currentDot.x.toFixed(1)}"
                  cy="${geom.currentDot.y.toFixed(1)}"
                  r="4.2"
                  fill="var(--primary-text-color, #1e293b)"
                  fill-opacity="${room.is_on ? "0.88" : "0.5"}"
                  stroke="var(--itherm-card-bg, #ffffff)"
                  stroke-width="2"
                />`
          }
          <text
            class="arc-cur-label"
            x="${geom.currentDot.labelX.toFixed(1)}"
            y="${geom.currentDot.labelY.toFixed(1)}"
            text-anchor="middle"
            dominant-baseline="central"
          >${escapeHtml(geom.currentDot.label)}</text>
        `
        : "";

      const heroParts = splitNestHeroTemp(room.target_temperature);
      const trInfo = roomSchedule?.true_radiant || null;
      const isPreheating = roomSchedule?.effective_mode === "preheating";
      const isCoasting = roomSchedule?.effective_mode === "coasting";
      const arcCaption = !room.available
        ? "设备离线"
        : !room.is_on
        ? "已关闭"
        : isPreheating && trInfo
        ? `提前预热 · 预计 ${trInfo.target_slot_time} 达 ${formatNestCompactTemp(trInfo.target_temperature)}°`
        : isCoasting && trInfo
        ? `余热滑行 · ${trInfo.target_slot_time} 切换`
        : isHeating && geom.deltaTemp !== null && geom.deltaTemp > 0
        ? `正在升温 · 差 +${formatNestCompactTemp(geom.deltaTemp)}°C`
        : isHeating
        ? "正在升温"
        : "恒温待机";

      const subInfoParts = [`室温 ${currentStr}°C`];

      const extTipOpen =
        Boolean(room.external_sensor_entity_id) &&
        this._extTipEntity === room.entity_id;

      const extChipHtml = room.external_sensor_entity_id
        ? room.calibration_active
          ? `<button type="button" class="status-chip is-ext is-ext-btn ${extTipOpen ? "is-open" : ""}" data-action="toggle-ext-tip" data-ext-entity="${escapeHtml(room.entity_id)}" aria-expanded="${extTipOpen ? "true" : "false"}">外置校准<span class="ext-tip-caret" aria-hidden="true">▾</span></button>`
          : `<button type="button" class="status-chip is-ext-fallback is-ext-btn ${extTipOpen ? "is-open" : ""}" data-action="toggle-ext-tip" data-ext-entity="${escapeHtml(room.entity_id)}" aria-expanded="${extTipOpen ? "true" : "false"}">外置离线<span class="ext-tip-caret" aria-hidden="true">▾</span></button>`
        : "";

      let extTipHtml = "";
      if (extTipOpen) {
        const sensorId = room.external_sensor_entity_id;
        const sensorName =
          this._hass?.states?.[sensorId]?.attributes?.friendly_name || sensorId;
        const panelTempStr = formatTemp(room.panel_temperature, "--");
        const panelTargetStr = formatTemp(
          room.panel_target_temperature ?? room.calibrated_target_temperature,
          "--"
        );
        const offsetNum = safeNumber(room.temperature_offset);
        const offsetStr =
          offsetNum === null
            ? "--"
            : `${offsetNum > 0 ? "+" : ""}${offsetNum.toFixed(1)}°C`;

        if (room.calibration_active) {
          extTipHtml = `
            <div class="ext-calib-tip" role="dialog" aria-label="外置传感器校准详情">
              <div class="ext-calib-tip-head">
                <span class="ext-calib-tip-title">外置传感器动态校准</span>
                <button type="button" class="ext-calib-tip-close" data-action="close-ext-tip" aria-label="关闭提示">×</button>
              </div>
              <div class="ext-calib-tip-grid">
                <div class="ext-calib-metric">
                  <span class="ext-calib-label">真实室温</span>
                  <span class="ext-calib-val">${currentStr}°C</span>
                </div>
                <div class="ext-calib-metric">
                  <span class="ext-calib-label">墙面面板</span>
                  <span class="ext-calib-val">${panelTempStr}°C</span>
                </div>
                <div class="ext-calib-metric">
                  <span class="ext-calib-label">温差补偿</span>
                  <span class="ext-calib-val">${offsetStr}</span>
                </div>
                <div class="ext-calib-metric">
                  <span class="ext-calib-label">面板实设</span>
                  <span class="ext-calib-val">${room.is_on ? `${panelTargetStr}°C` : "已关闭"}</span>
                </div>
              </div>
              <div class="ext-calib-source">数据源：${escapeHtml(sensorName)}</div>
            </div>
          `;
        } else {
          extTipHtml = `
            <div class="ext-calib-tip is-fallback" role="dialog" aria-label="外置传感器离线提示">
              <div class="ext-calib-tip-head">
                <span class="ext-calib-tip-title">外置传感器离线 · 已回退面板</span>
                <button type="button" class="ext-calib-tip-close" data-action="close-ext-tip" aria-label="关闭提示">×</button>
              </div>
              <p class="ext-calib-fallback-msg">当前已自动回退使用墙面面板测温（${panelTempStr}°C），传感器恢复在线后将自动继续补偿。</p>
              <div class="ext-calib-source">数据源：${escapeHtml(sensorName)}</div>
            </div>
          `;
        }
      }

      const navBtns = hasMultipleRooms
        ? `
          <span class="dial-nav-group">
            <button class="dial-nav-btn" type="button" data-dial-nav="-1" title="上一个房间">‹</button>
            <button class="dial-nav-btn" type="button" data-dial-nav="1" title="下一个房间">›</button>
          </span>`
        : "";

      const dialEmblemSvg = isHeating ? FLAME_ICON_SVG : HEAT_WAVES_SVG;
      const statusDotHtml = isHeating
        ? `<span class="heat-live-dot" aria-hidden="true"></span>`
        : "";

      return `
        <div class="dial-card ${meta.className}" data-entity-id="${escapeHtml(room.entity_id)}">
          <div class="dial-top">
            <div class="dial-title-group">
              <div class="dial-emblem" aria-hidden="true">${dialEmblemSvg}</div>
              <button class="dial-room-btn" type="button" data-action="more-info" title="查看 ${escapeHtml(room.room_name)} 详情">
                <div class="dial-room-name">${escapeHtml(room.room_name)}</div>
                <div class="dial-room-sub">${subInfoParts.join(" · ")}</div>
              </button>
              ${navBtns}
            </div>
            <button
              class="power-pill"
              type="button"
              role="switch"
              aria-checked="${room.is_on ? "true" : "false"}"
              aria-label="${escapeHtml(room.room_name)} 开关"
              data-action="toggle-power"
              ${disabled ? "disabled" : ""}
            >
              <span>${room.is_on ? "On" : "Off"}</span>
              <span class="p-dot"></span>
              <span class="p-circle">${POWER_ICON_SVG}</span>
            </button>
          </div>

          <div class="dial-meta-row">
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
              <span class="status-chip ${meta.className}">${statusDotHtml}${meta.label}</span>
              ${extChipHtml}
              ${
                roomSchedule?.effective_mode === "override"
                  ? `<span class="override-pill">手动覆盖 · ${escapeHtml(roomSchedule.next_change_time || "")} 恢复 <button type="button" class="resume-mini-btn" data-action="clear-override" data-override-entity="${escapeHtml(room.entity_id)}">立即恢复</button></span>`
                  : roomSchedule?.effective_mode === "preheating"
                  ? `<span class="status-chip is-preheating">提前预热</span>`
                  : roomSchedule?.effective_mode === "coasting"
                  ? `<span class="status-chip is-coasting">余热滑行</span>`
                  : roomSchedule?.effective_mode === "away"
                  ? `<span class="status-chip is-idle">离家节能</span>`
                  : roomSchedule?.effective_mode === "scheduled"
                  ? `<span class="status-chip">定时托管</span>`
                  : ""
              }
            </div>
            <button class="dial-more-btn" type="button" data-action="more-info" title="打开原生详情">
              ${ARROW_UP_RIGHT_SVG}
            </button>
          </div>
          ${extTipHtml}

          <div class="dial-stage">
            <svg
              class="dial-svg is-arc-dial ${buttonsOnly ? "is-buttons-only" : ""}"
              viewBox="0 0 ${geom.width} ${geom.height}"
              data-dial-entity="${escapeHtml(room.entity_id)}"
              data-dial-kind="arc"
              role="slider"
              aria-label="${escapeHtml(room.room_name)} 目标温度"
              aria-valuemin="${minTemp}"
              aria-valuemax="${maxTemp}"
              aria-valuenow="${targetVal ?? ""}"
            >
              <defs>
                <linearGradient id="itherm-delta-heat-grad" gradientUnits="userSpaceOnUse" x1="48" y1="152" x2="272" y2="52">
                  <stop offset="0%" stop-color="#fb923c" />
                  <stop offset="55%" stop-color="#f97316" />
                  <stop offset="100%" stop-color="#ea580c" />
                </linearGradient>
              </defs>
              <path
                class="arc-track-base"
                d="${geom.trackPath}"
                fill="none"
                stroke="var(--itherm-tick-off, rgba(138, 148, 166, 0.28))"
                stroke-width="5.5"
                stroke-linecap="round"
              />
              ${deltaGlowSvg}
              ${deltaArcSvg}
              ${targetSvg}
              ${currentDotSvg}
              <text x="48" y="171" class="chart-axis-text" text-anchor="middle">${Math.round(geom.minTemp)}°</text>
              <text x="272" y="171" class="chart-axis-text" text-anchor="middle">${Math.round(geom.maxTemp)}°</text>
            </svg>
            <div class="dial-center-readout">
              <div class="dial-big-temp ${room.is_on ? "" : "is-dim"}"><span>${heroParts.intPart}</span>${
                heroParts.decPart
                  ? `<span class="dial-big-dec">${heroParts.decPart}</span>`
                  : ""
              }${heroParts.intPart !== "--" ? `<span class="dial-big-unit">°</span>` : ""}</div>
              <div class="dial-temp-caption ${isHeating && room.is_on ? "is-heating" : ""}">${arcCaption}</div>
            </div>
          </div>

          <div class="dial-controls-row">
            <button
              class="dial-step-btn"
              type="button"
              aria-label="降低目标温度"
              data-action="step-temp"
              data-delta="-1"
              ${canDecrease ? "" : "disabled"}
            >−</button>
            <span class="dial-range-hint">${
              buttonsOnly ? "点按 ± 精准调温" : "点按 ± 或拖动半圆弧调温"
            }</span>
            <button
              class="dial-step-btn"
              type="button"
              aria-label="升高目标温度"
              data-action="step-temp"
              data-delta="1"
              ${canIncrease ? "" : "disabled"}
            >+</button>
          </div>
          ${showEmbeddedSchedule && vm ? this._renderRoomScheduleSection(vm, room, roomSchedule) : ""}
        </div>
      `;
    }

    _renderRoomTile(room, idx, isFocused, showPerRoomDial, showHumidity, showSparkline, roomSchedule = null, vm = null) {
      const meta = STATUS_META[room.status] || STATUS_META.off;
      const pendingClass = room._pending ? "is-pending" : "";
      const focusedClass = isFocused ? "is-focused" : "";
      const disabled = !room.available;

      const currentStr = formatTemp(room.current_temperature, "--");
      const targetStr = formatTemp(room.target_temperature, "--");
      const minTemp = safeNumber(room.min_temp) ?? 5;
      const maxTemp = safeNumber(room.max_temp) ?? 35;
      const targetVal = safeNumber(room.target_temperature);

      const canDecrease = !disabled && (targetVal === null || targetVal > minTemp);
      const canIncrease = !disabled && (targetVal === null || targetVal < maxTemp);

      const statusBits = [meta.label];
      if (showHumidity && safeNumber(room.humidity) !== null) {
        statusBits.push(`${Math.round(Number(room.humidity))}%`);
      }
      if (room.external_sensor_entity_id) {
        statusBits.push(room.calibration_active ? "外置校准" : "外置离线");
      }
      if (roomSchedule?.effective_mode === "preheating") {
        statusBits.push("提前预热");
      } else if (roomSchedule?.effective_mode === "coasting") {
        statusBits.push("余热滑行");
      }
      const extTitleAttr =
        room.external_sensor_entity_id && room.calibration_active
          ? ` title="外置传感器校准中 · 面板 ${formatTemp(room.panel_temperature, "--")}°C → 补偿设定 ${formatTemp(room.panel_target_temperature ?? room.calibrated_target_temperature, "--")}°C"`
          : "";

      const isHeating = room.status === "heating";
      const thermal = room.available
        ? getTemperatureThermalStyle(
            room.current_temperature ?? room.target_temperature
          )
        : null;

      const tileBgStyle = isHeating
        ? ""
        : thermal
        ? `background: ${
            isFocused
              ? thermal.focusedBg
              : room.is_on
              ? thermal.softBg
              : thermal.offBg
          };`
        : "";

      const badgeStyle = isHeating
        ? ""
        : thermal
        ? room.is_on
          ? `background: ${thermal.color}; color: #ffffff;`
          : `background: ${thermal.badgeBg}; color: ${thermal.color};`
        : "";

      const statusTextStyle =
        !isHeating && thermal && room.is_on ? `color: ${thermal.color};` : "";

      const roomIconSvg = isHeating ? FLAME_ICON_SVG : HEAT_WAVES_SVG;
      const statusDotHtml = isHeating
        ? `<span class="heat-live-dot" aria-hidden="true"></span>`
        : "";

      const sparkPoints = this._historyByEntity?.[room.entity_id] || [];
      const sparkColor = isHeating
        ? "#f97316"
        : thermal
        ? thermal.color
        : "#94a3b8";
      const sparkSvg =
        !showPerRoomDial && showSparkline && room.available && sparkPoints.length >= 2
          ? `<div class="room-sparkline">${renderSparklineSvg(
              sparkPoints,
              room.is_on ? room.target_temperature : null,
              sparkColor,
              idx
            )}</div>`
          : "";

      let miniDialHtml = "";
      if (showPerRoomDial) {
        const dGeom = buildDialGeometry({
          targetTemp: room.target_temperature ?? room.current_temperature ?? 22,
          currentTemp: room.current_temperature,
          minTemp,
          maxTemp,
          isOn: room.is_on,
          tickCount: 29,
        });
        const dTicks = dGeom.ticks
          .map(
            (t) =>
              `<line x1="${t.x1.toFixed(1)}" y1="${t.y1.toFixed(1)}" x2="${t.x2.toFixed(1)}" y2="${t.y2.toFixed(1)}" stroke="${
                t.active ? t.color : "var(--itherm-tick-off)"
              }" stroke-width="3.2" stroke-linecap="round" />`
          )
          .join("");
        const pColor = room.is_on ? dGeom.pointer.color : "#9ca3af";
        const buttonsOnly = Boolean(this._config.buttons_only_temp);
        miniDialHtml = `
          <div class="mini-dial-wrap">
            <svg class="mini-dial-svg ${buttonsOnly ? "is-buttons-only" : ""}" viewBox="0 0 ${dGeom.width} ${dGeom.height}" data-dial-entity="${escapeHtml(room.entity_id)}">
              ${dTicks}
              ${
                room.available
                  ? `<line x1="${dGeom.pointer.x1.toFixed(1)}" y1="${dGeom.pointer.y1.toFixed(1)}" x2="${dGeom.pointer.x2.toFixed(1)}" y2="${dGeom.pointer.y2.toFixed(1)}" stroke="${pColor}" stroke-width="3.6" stroke-linecap="round" />
                     <circle cx="${dGeom.pointer.knobX.toFixed(1)}" cy="${dGeom.pointer.knobY.toFixed(1)}" r="7" fill="var(--itherm-card-bg, #ffffff)" stroke="${pColor}" stroke-width="3.4" />
                     ${
                       buttonsOnly
                         ? ""
                         : `<circle class="dial-knob-hit" cx="${dGeom.pointer.knobX.toFixed(1)}" cy="${dGeom.pointer.knobY.toFixed(1)}" r="22" fill="transparent" />`
                     }`
                  : ""
              }
            </svg>
            <div class="mini-dial-center">
              <div class="mini-dial-temp">${currentStr}°</div>
              <div class="mini-dial-sub">当前室温</div>
            </div>
          </div>`;
      }

      const focusPill =
        roomSchedule?.effective_mode === "override"
          ? `<button type="button" class="resume-mini-btn" data-action="clear-override" data-override-entity="${escapeHtml(room.entity_id)}" title="点击恢复定时托管">恢复定时</button>`
          : isFocused
          ? `<span class="room-focus-tag">主控</span>`
          : roomSchedule?.effective_mode === "scheduled"
          ? `<span class="room-focus-tag">定时</span>`
          : "";

      return `
        <div class="room-tile ${meta.className} ${focusedClass} ${pendingClass}" data-entity-id="${escapeHtml(room.entity_id)}" style="${tileBgStyle}">
          <div class="room-top">
            <div class="room-icon-badge" style="${badgeStyle}" aria-hidden="true">${roomIconSvg}</div>
            <div class="room-top-right">
              ${focusPill}
              <button
                class="mini-power-btn"
                type="button"
                role="switch"
                aria-checked="${room.is_on ? "true" : "false"}"
                aria-label="${escapeHtml(room.room_name)} 开关"
                data-action="toggle-power"
                ${disabled ? "disabled" : ""}
              >${POWER_ICON_SVG}</button>
            </div>
          </div>

          <div class="room-info">
            <div class="room-name-group">
              <div class="room-name">${escapeHtml(room.room_name)}</div>
              <div class="room-status-line" style="${statusTextStyle}"${extTitleAttr}>${statusDotHtml}${statusBits.join(" · ")}</div>
            </div>
            ${
              showPerRoomDial
                ? ""
                : `<div class="current-temp">${currentStr}<span class="current-unit">°</span></div>`
            }
          </div>

          ${miniDialHtml}
          ${sparkSvg}

          <div class="stepper">
            <button
              class="step-btn"
              type="button"
              aria-label="降低目标温度"
              data-action="step-temp"
              data-delta="-1"
              ${canDecrease ? "" : "disabled"}
            >−</button>
            <div class="target-display">
              <span class="target-prefix">目标</span>${targetStr}°C
            </div>
            <button
              class="step-btn"
              type="button"
              aria-label="升高目标温度"
              data-action="step-temp"
              data-delta="1"
              ${canIncrease ? "" : "disabled"}
            >+</button>
          </div>
          ${vm ? this._renderRoomScheduleSection(vm, room, roomSchedule, "tile") : ""}
        </div>
      `;
    }

    _renderChartPanel(vm, chartW = 560) {
      const hours = this._chartHours || 24;
      const chartH = chartW < 440 ? 178 : 190;
      const geom = buildChartGeometry({
        rooms: vm.rooms,
        historyByEntity: this._historyByEntity,
        selectedEntityId: this._selectedChartEntity,
        hours,
        width: chartW,
        height: chartH,
      });
      this._lastChartGeometry = geom;

      const rangeButtons = CHART_TIME_RANGES.map(
        (r) => `
          <button
            type="button"
            class="range-btn ${hours === r.hours ? "is-selected" : ""}"
            data-chart-hours="${r.hours}"
          >${r.label}</button>`
      ).join("");

      const legendChips = [
        `<button type="button" class="legend-chip ${
          this._selectedChartEntity === null ? "is-selected" : ""
        }" data-chart-entity="all">全部房间</button>`,
        ...vm.rooms
          .map((room, idx) => {
            if (
              !room.available &&
              !(this._historyByEntity[room.entity_id]?.length)
            ) {
              return "";
            }
            const color = getRoomColor(idx);
            const isSelected = this._selectedChartEntity === room.entity_id;
            const isDimmed =
              this._selectedChartEntity !== null && !isSelected;
            return `
              <button
                type="button"
                class="legend-chip ${isSelected ? "is-selected" : ""} ${
              isDimmed ? "is-dimmed" : ""
            }"
                data-chart-entity="${escapeHtml(room.entity_id)}"
              >
                <span class="legend-dot" style="background:${color}"></span>
                <span>${escapeHtml(room.room_name)}</span>
                <span class="legend-temp">${formatTemp(room.current_temperature, "--")}°</span>
              </button>`;
          })
          .filter(Boolean),
      ].join("");

      const targetHint = geom.showTargetLine
        ? `<span class="legend-target-hint"><span class="dashed-sample"></span>目标温度</span>`
        : "";

      let bodyHtml = "";
      if (this._historyLoading && geom.series.length === 0) {
        bodyHtml = `<div class="chart-empty">正在加载历史温度曲线...</div>`;
      } else if (geom.series.length === 0) {
        bodyHtml = `<div class="chart-empty">暂无历史温度数据，Home Assistant 记录温度后将自动绘制曲线</div>`;
      } else {
        const yGrid = geom.yTicks
          .map(
            (t) => `
            <line class="chart-grid-line" x1="${geom.pad.left}" y1="${t.y.toFixed(
              1
            )}" x2="${geom.pad.left + geom.plotW}" y2="${t.y.toFixed(1)}" />
            <text class="chart-axis-text" x="${geom.pad.left - 7}" y="${(
              t.y + 3.5
            ).toFixed(1)}" text-anchor="end">${t.label}</text>
          `
          )
          .join("");

        const xLabels = geom.xTicks
          .map((t, i) => {
            const anchor =
              i === 0 ? "start" : i === geom.xTicks.length - 1 ? "end" : "middle";
            return `<text class="chart-axis-text" x="${t.x.toFixed(1)}" y="${(
              geom.height - 6
            ).toFixed(1)}" text-anchor="${anchor}">${t.label}</text>`;
          })
          .join("");

        const defs = geom.series
          .map(
            (s, i) => `
            <linearGradient id="itherm-area-${i}" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="${s.color}" stop-opacity="${
              geom.series.length === 1 ? "0.24" : "0.10"
            }" />
              <stop offset="100%" stop-color="${s.color}" stop-opacity="0.01" />
            </linearGradient>`
          )
          .join("");

        const areas =
          geom.series.length <= 2
            ? geom.series
                .map((s, i) =>
                  s.areaPath
                    ? `<path d="${s.areaPath}" fill="url(#itherm-area-${i})" />`
                    : ""
                )
                .join("")
            : "";

        const targetPaths = geom.series
          .map((s) =>
            s.targetStepPath
              ? `<path d="${s.targetStepPath}" fill="none" stroke="${s.color}" stroke-opacity="0.58" stroke-width="1.6" stroke-dasharray="5 4" />`
              : ""
          )
          .join("");

        const lines = geom.series
          .map(
            (s) => `
            <path d="${s.linePath}" fill="none" stroke="${s.color}" stroke-width="${
              geom.series.length === 1 ? "2.5" : "2.1"
            }" stroke-linecap="round" stroke-linejoin="round" />
            ${
              s.lastCoord
                ? `<circle cx="${s.lastCoord.x.toFixed(
                    1
                  )}" cy="${s.lastCoord.y.toFixed(
                    1
                  )}" r="3.5" fill="${s.color}" stroke="var(--itherm-card-bg, #fff)" stroke-width="1.6" />`
                : ""
            }
          `
          )
          .join("");

        bodyHtml = `
          <div class="chart-svg-wrap">
            <div class="chart-tooltip"></div>
            <svg class="chart-svg" viewBox="0 0 ${geom.width} ${geom.height}" role="img" aria-label="各房间地暖温度曲线图">
              <defs>${defs}</defs>
              ${yGrid}
              ${xLabels}
              ${areas}
              ${targetPaths}
              ${lines}
              <line class="chart-crosshair" x1="${geom.pad.left}" y1="${geom.pad.top}" x2="${geom.pad.left}" y2="${
          geom.pad.top + geom.plotH
        }" />
            </svg>
          </div>
        `;
      }

      return `
        <div class="chart-panel">
          <div class="chart-header">
            <div class="chart-title-wrap">
              <span class="chart-title">温度变化曲线</span>
              <span class="chart-subtitle">${
                this._historyLoading ? "同步中..." : "点击房间查看目标温线"
              }</span>
            </div>
            <div class="range-pills">${rangeButtons}</div>
          </div>
          <div class="chart-legend">
            ${legendChips}
            ${targetHint}
          </div>
          ${bodyHtml}
        </div>
      `;
    }
  }

  const EDITOR_STYLES = `
    :host {
      display: block;
    }
    .editor {
      display: flex;
      flex-direction: column;
      gap: 14px;
      padding: 4px 0;
      color: var(--primary-text-color, #111318);
      font-size: 14px;
    }
    .field {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .row {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 12px;
    }
    label {
      font-size: 12px;
      font-weight: 600;
      color: var(--secondary-text-color, #6b7280);
    }
    input[type="text"],
    select {
      width: 100%;
      box-sizing: border-box;
      padding: 8px 10px;
      border-radius: 10px;
      border: 1px solid var(--divider-color, rgba(127, 127, 127, 0.3));
      background: var(--card-background-color, #fff);
      color: var(--primary-text-color, #111318);
      font-size: 14px;
      font-family: inherit;
    }
    .toggles {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px 12px;
      padding-top: 4px;
    }
    .check-row {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 13px;
      color: var(--primary-text-color, #111318);
      cursor: pointer;
    }
    .hint {
      font-size: 12px;
      color: var(--secondary-text-color, #6b7280);
    }
  `;

  class IThermCardEditor extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: "open" });
      this._config = {};
      this._hass = null;
      this._boundChange = this._onChange.bind(this);
    }

    setConfig(config) {
      this._config = { ...config };
      this._render();
    }

    set hass(hass) {
      const shouldRender = !this._hass;
      this._hass = hass;
      if (shouldRender) {
        this._render();
      }
    }

    connectedCallback() {
      this.shadowRoot.addEventListener("change", this._boundChange);
      this.shadowRoot.addEventListener("input", this._boundChange);
      this._render();
    }

    disconnectedCallback() {
      this.shadowRoot.removeEventListener("change", this._boundChange);
      this.shadowRoot.removeEventListener("input", this._boundChange);
    }

    _onChange(event) {
      const el = event.target;
      if (!(el instanceof HTMLElement)) return;
      const key = el.getAttribute("data-key");
      if (!key) return;

      const next = { ...this._config };
      if (el instanceof HTMLInputElement && el.type === "checkbox") {
        next[key] = el.checked;
      } else {
        const val = el.value;
        if (key === "temp_step") {
          if (val === "auto") delete next.temp_step;
          else next.temp_step = Number(val);
        } else if (key === "chart_hours") {
          next.chart_hours = Number(val);
        } else if (key === "columns") {
          next.columns = val === "auto" ? "auto" : Number(val);
        } else if (key === "entity" && !val) {
          delete next.entity;
        } else if (key === "title" && !val.trim()) {
          delete next.title;
        } else {
          next[key] = val;
        }
      }

      this._config = next;
      this.dispatchEvent(
        new CustomEvent("config-changed", {
          bubbles: true,
          composed: true,
          detail: { config: next },
        })
      );
    }

    _render() {
      const overviews = listOverviewEntities(this._hass);
      const selectedEntity = this._config.entity || "";
      const title = this._config.title || "";
      const layout = this._config.layout || "grid";
      const columns = String(this._config.columns || "auto");
      const tempStep = this._config.temp_step
        ? String(this._config.temp_step)
        : "auto";

      const entityOptions = [
        `<option value="" ${selectedEntity === "" ? "selected" : ""}>自动识别 iTherm 总览传感器</option>`,
        ...overviews.map(
          (o) =>
            `<option value="${escapeHtml(o.entity_id)}" ${
              selectedEntity === o.entity_id ? "selected" : ""
            }>${escapeHtml(o.name)} (${escapeHtml(o.entity_id)})</option>`
        ),
      ].join("");

      this.shadowRoot.innerHTML = `
        <style>${EDITOR_STYLES}</style>
        <div class="editor">
          <div class="field">
            <label>数据源（iTherm 总览传感器）</label>
            <select data-key="entity">${entityOptions}</select>
            <span class="hint">若需只显示部分房间，也可在 YAML 模式配置 <code>entities</code> 列表。</span>
          </div>

          <div class="field">
            <label>卡片标题（留空则自动使用集成名称）</label>
            <input type="text" data-key="title" value="${escapeHtml(title)}" placeholder="全屋地暖" />
          </div>

          <div class="row">
            <div class="field">
              <label>房间列表布局</label>
              <select data-key="layout">
                <option value="grid" ${layout === "grid" ? "selected" : ""}>网格卡片（推荐）</option>
                <option value="list" ${layout === "list" ? "selected" : ""}>胶囊列表</option>
              </select>
            </div>

            <div class="field">
              <label>网格列数</label>
              <select data-key="columns">
                <option value="auto" ${columns === "auto" ? "selected" : ""}>自适应</option>
                <option value="1" ${columns === "1" ? "selected" : ""}>1 列</option>
                <option value="2" ${columns === "2" ? "selected" : ""}>2 列</option>
                <option value="3" ${columns === "3" ? "selected" : ""}>3 列</option>
              </select>
            </div>
          </div>

          <div class="row">
            <div class="field">
              <label>调温步进</label>
              <select data-key="temp_step">
                <option value="auto" ${tempStep === "auto" ? "selected" : ""}>跟随温控器默认</option>
                <option value="0.5" ${tempStep === "0.5" ? "selected" : ""}>0.5 °C</option>
                <option value="1" ${tempStep === "1" ? "selected" : ""}>1.0 °C</option>
              </select>
            </div>

            <div class="field">
              <label>默认温度曲线时段</label>
              <select data-key="chart_hours">
                <option value="6" ${Number(this._config.chart_hours || 24) === 6 ? "selected" : ""}>最近 6 小时</option>
                <option value="24" ${Number(this._config.chart_hours || 24) === 24 ? "selected" : ""}>最近 24 小时</option>
                <option value="72" ${Number(this._config.chart_hours || 24) === 72 ? "selected" : ""}>最近 3 天</option>
              </select>
            </div>
          </div>

          <div class="field">
            <label>刻度表盘展示方式</label>
            <select data-key="dial_mode">
              <option value="single" ${resolveDialMode(this._config) === "single" ? "selected" : ""}>顶部主控大表盘（点击房间切换）</option>
              <option value="per_room" ${resolveDialMode(this._config) === "per_room" ? "selected" : ""}>每个房间卡片独立表盘</option>
              <option value="off" ${resolveDialMode(this._config) === "off" ? "selected" : ""}>隐藏表盘（仅紧凑卡片）</option>
            </select>
          </div>

          <div class="toggles">
            <label class="check-row">
              <input type="checkbox" data-key="show_header" ${
                this._config.show_header ? "checked" : ""
              } />
              显示顶部状态胶囊栏
            </label>
            <label class="check-row">
              <input type="checkbox" data-key="show_schedule" ${
                this._config.show_schedule !== false ? "checked" : ""
              } />
              显示智能定时与日程编辑
            </label>
            <label class="check-row">
              <input type="checkbox" data-key="show_chart" ${
                this._config.show_chart !== false ? "checked" : ""
              } />
              显示温度变化曲线
            </label>
            <label class="check-row">
              <input type="checkbox" data-key="show_sparkline" ${
                this._config.show_sparkline !== false ? "checked" : ""
              } />
              房间内嵌迷你趋势线
            </label>
            <label class="check-row">
              <input type="checkbox" data-key="show_humidity" ${
                this._config.show_humidity !== false ? "checked" : ""
              } />
              显示房间湿度
            </label>
            <label class="check-row">
              <input type="checkbox" data-key="show_global_controls" ${
                this._config.show_global_controls ? "checked" : ""
              } />
              显示全开 / 全关按钮
            </label>
            <label class="check-row">
              <input type="checkbox" data-key="turn_on_on_temp_change" ${
                this._config.turn_on_on_temp_change ? "checked" : ""
              } />
              调温时自动开启
            </label>
            <label class="check-row">
              <input type="checkbox" data-key="buttons_only_temp" ${
                this._config.buttons_only_temp ? "checked" : ""
              } />
              仅通过 ± 按钮调温（防误触）
            </label>
          </div>
        </div>
      `;
    }
  }

  const helpers = {
    CARD_TAG,
    EDITOR_TAG,
    CARD_VERSION,
    DEBOUNCE_MS,
    safeNumber,
    roundTemp,
    snapTemp,
    clampTemp,
    formatTemp,
    escapeHtml,
    findOverviewEntityId,
    listOverviewEntities,
    parseWk168PresetHeating,
    normalizeClimateState,
    resolveViewModel,
    buildDialGeometry,
    buildArcDialGeometry,
    buildNestDialGeometry: buildArcDialGeometry,
    formatNestCompactTemp,
    splitNestHeroTemp,
    getTemperatureThermalStyle,
    buildTimelineSegments,
    findLatestUndoableChange,
    formatConfidenceLabel,
    parseTimestampMs,
    parseHistoryResponse,
    downsampleSeries,
    buildSmoothPath,
    buildStepPath,
    buildChartGeometry,
    renderSparklineSvg,
    findNearestPoint,
    buildFingerprint,
    patchCardChildren,
    IThermCard,
    IThermCardEditor,
  };
  if (typeof globalThis !== "undefined") {
    globalThis.__ITHERM_CARD__ = helpers;
  }

  if (typeof customElements !== "undefined") {
    if (!customElements.get(CARD_TAG)) {
      customElements.define(CARD_TAG, IThermCard);
    }
    if (!customElements.get(EDITOR_TAG)) {
      customElements.define(EDITOR_TAG, IThermCardEditor);
    }
  }

  if (typeof window !== "undefined") {
    window.customCards = window.customCards || [];
    if (!window.customCards.some((card) => card.type === CARD_TAG)) {
      window.customCards.push({
        type: CARD_TAG,
        name: "iTherm 全屋地暖卡片",
        description: "集中展示并控制米家不同房间的地暖开关、刻度调温与温度曲线",
        preview: true,
      });
    }
    console.info(
      `%c ITHERM-CARD %c v${CARD_VERSION} `,
      "color: #111318; background: #d8ff1f; font-weight: 700; padding: 2px 6px; border-radius: 999px 0 0 999px;",
      "color: #ffffff; background: #111318; font-weight: 700; padding: 2px 6px; border-radius: 0 999px 999px 0;"
    );
  }
})();
