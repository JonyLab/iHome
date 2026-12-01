/**
 * iTherm Floor Heating Lovelace Card & Visual Editor
 * Neo-Modern Bento UI with interactive semicircular radial tick thermostat dial,
 * multi-room controls, micro sparklines, and temperature history curves.
 * Self-contained ES/classic-compatible Web Component for Home Assistant.
 */
(() => {
  const CARD_TAG = "itherm-card";
  const EDITOR_TAG = "itherm-card-editor";
  const CARD_VERSION = "1.3.6";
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
      } else if (hvacAction === "idle" || hvacAction === "off") {
        isHeating = false;
      } else if (currentTemp !== null && targetTemp !== null) {
        isHeating = targetTemp - currentTemp >= 0.5;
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

  /* ---------- History & Temperature Curve Helpers ---------- */

  function parseTimestampMs(raw) {
    if (raw === null || raw === undefined) return null;
    if (typeof raw === "number" && Number.isFinite(raw)) {
      return raw < 1e12 ? Math.round(raw * 1000) : Math.round(raw);
    }
    const parsed = Date.parse(String(raw));
    return Number.isFinite(parsed) ? parsed : null;
  }

  function extractHistoryPoint(entry) {
    if (!entry || typeof entry !== "object") return null;
    const attrs = entry.attributes || entry.a || {};
    const rawState = entry.state ?? entry.s ?? "";
    const state = String(rawState).toLowerCase();
    const ts = parseTimestampMs(
      entry.last_updated ?? entry.lu ?? entry.last_changed ?? entry.lc
    );
    if (ts === null) return null;

    const temp = safeNumber(
      attrs.current_temperature ??
        attrs["thermostat.temperature"] ??
        attrs["environment.temperature"]
    );
    const target = safeNumber(
      attrs.temperature ?? attrs["thermostat.target_temperature"]
    );
    if (temp === null) return null;

    return {
      ts,
      temp,
      target,
      isOn: state !== "off" && state !== "unavailable" && state !== "unknown",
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
          const pt = extractHistoryPoint(item);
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
          const pt = extractHistoryPoint(item);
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

  function buildFingerprint(vm, config, uiState = {}) {
    return JSON.stringify({
      title: vm.title,
      layout: config.layout || "grid",
      columns: config.columns || "auto",
      show_header: config.show_header !== false,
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
      sched_room: uiState.schedRoom || null,
      sched_day: uiState.schedDay || "weekday",
      sched_draft_rev: uiState.schedDraftRev || 0,
      sched_saved: Boolean(uiState.schedSaved),
      sched_live: vm.schedule || null,
      step: config.temp_step || "auto",
      rooms: vm.rooms.map((r) => [
        r.entity_id,
        r.room_name,
        r.status,
        r.is_on,
        r.current_temperature,
        r.target_temperature,
        r.humidity,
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
      .dial-card.is-heating .dial-emblem {
        animation: none !important;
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
      margin: 2px auto 0;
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

    .dial-center-readout {
      position: absolute;
      left: 50%;
      bottom: 14px;
      transform: translateX(-50%);
      text-align: center;
      pointer-events: none;
      font-variant-numeric: tabular-nums;
    }

    .dial-cur-mini {
      font-size: 11px;
      font-weight: 600;
      color: var(--secondary-text-color, #6b7280);
      margin-bottom: 3px;
    }

    .dial-big-temp {
      font-size: 40px;
      font-weight: 700;
      line-height: 1;
      letter-spacing: -0.03em;
      color: var(--primary-text-color, #111318);
    }

    .dial-temp-caption {
      margin-top: 4px;
      font-size: 11px;
      color: var(--secondary-text-color, #6b7280);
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

    /* Smart Schedule Bento Strip & Visual Editor */
    .schedule-strip {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 10px 14px;
      margin-bottom: 12px;
      border-radius: var(--itherm-radius-lg);
      background: var(--itherm-pill-bg);
    }

    .schedule-strip-left {
      display: flex;
      align-items: center;
      gap: 10px;
      min-width: 0;
      flex: 1;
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

    .sched-icon-circle.is-away {
      background: rgba(16, 185, 129, 0.16);
      color: #10b981;
    }

    .sched-icon-circle svg {
      width: 17px;
      height: 17px;
    }

    .sched-strip-meta {
      min-width: 0;
    }

    .sched-strip-title {
      font-size: 13px;
      font-weight: 700;
      display: flex;
      align-items: center;
      gap: 6px;
    }

    .sched-badge {
      font-size: 10px;
      font-weight: 650;
      padding: 2px 7px;
      border-radius: var(--itherm-radius-pill);
      background: var(--itherm-card-bg);
      color: var(--secondary-text-color, #6b7280);
    }

    .sched-badge.is-on {
      background: rgba(59, 130, 246, 0.16);
      color: #3b82f6;
    }

    .sched-badge.is-away {
      background: rgba(16, 185, 129, 0.16);
      color: #10b981;
    }

    .sched-strip-sub {
      margin-top: 2px;
      font-size: 11px;
      color: var(--secondary-text-color, #6b7280);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      font-variant-numeric: tabular-nums;
    }

    .schedule-strip-right {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-shrink: 0;
    }

    .sched-edit-btn {
      border: none;
      background: var(--itherm-card-bg);
      color: var(--primary-text-color, #111318);
      border-radius: var(--itherm-radius-pill);
      padding: 6px 12px;
      font-size: 12px;
      font-weight: 650;
      cursor: pointer;
      font-family: inherit;
      transition: transform 0.1s ease, background 0.15s ease;
    }

    .sched-edit-btn.is-open {
      background: var(--itherm-ink);
      color: #ffffff;
    }

    .sched-edit-btn:active {
      transform: scale(0.95);
    }

    .bento-switch {
      position: relative;
      width: 38px;
      height: 22px;
      border-radius: var(--itherm-radius-pill);
      border: none;
      padding: 0;
      background: rgba(148, 163, 184, 0.38);
      cursor: pointer;
      flex-shrink: 0;
      transition: background 0.2s ease;
    }

    .bento-switch[aria-checked="true"] {
      background: var(--itherm-ink);
    }

    .bento-switch-thumb {
      position: absolute;
      top: 3px;
      left: 3px;
      width: 16px;
      height: 16px;
      border-radius: 50%;
      background: #ffffff;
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
      margin-bottom: 12px;
      padding: 15px 16px;
      border-radius: var(--itherm-radius-lg);
      background: var(--itherm-pill-bg);
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .sched-global-box {
      padding: 12px 14px;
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
      flex-wrap: wrap;
      gap: 6px;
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
      padding: 13px 14px;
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
      gap: 8px;
      padding: 7px 10px;
      border-radius: 14px;
      background: var(--itherm-pill-bg);
      flex-wrap: wrap;
    }

    .slot-left {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .slot-time-input {
      border: none;
      border-radius: 10px;
      padding: 5px 8px;
      background: var(--itherm-card-bg);
      color: var(--primary-text-color, #111318);
      font-size: 13px;
      font-weight: 700;
      font-family: inherit;
      font-variant-numeric: tabular-nums;
    }

    .slot-action-btn {
      border: none;
      border-radius: var(--itherm-radius-pill);
      padding: 5px 10px;
      font-size: 11px;
      font-weight: 650;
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
      gap: 6px;
      margin-left: auto;
    }

    .slot-del-btn {
      width: 26px;
      height: 26px;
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
  `;

  const CLOCK_ICON_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>`;

  const POWER_ICON_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 3v8" /><path d="M18.36 6.64a9 9 0 1 1-12.73 0" /></svg>`;
  const HEAT_WAVES_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M6 16c0-2.4 2-2.4 2-4.8S6 8.8 6 6.4" /><path d="M12 16c0-2.4 2-2.4 2-4.8S12 8.8 12 6.4" /><path d="M18 16c0-2.4 2-2.4 2-4.8S18 8.8 18 6.4" /><line x1="4" y1="19.5" x2="20" y2="19.5" /></svg>`;
  const FLAME_ICON_SVG = `<svg viewBox="0 0 24 24" fill="rgba(255, 255, 255, 0.22)" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z" /></svg>`;
  const ARROW_UP_RIGHT_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 17L17 7" /><path d="M8 7h9v9" /></svg>`;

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
      this._scheduleEditEntity = null;
      this._scheduleDayTab = "weekday";
      this._scheduleDraft = null;
      this._scheduleDraftRev = 0;
      this._scheduleSavedFlash = false;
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
        show_header: true,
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
      const entityIds = vm.rooms.map((r) => r.entity_id).filter(Boolean);
      if (entityIds.length === 0) return;

      const hours = this._chartHours || 24;
      const cacheKey = `${hours}|${entityIds.join(",")}`;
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
              entity_ids: entityIds,
              minimal_response: false,
              significant_changes_only: false,
            });
          } catch (_wsErr) {
            raw = null;
          }
        }
        if (raw === null && typeof this._hass.callApi === "function") {
          const encodedIds = encodeURIComponent(entityIds.join(","));
          const path = `history/period/${encodeURIComponent(startIso)}?end_time=${encodeURIComponent(endIso)}&filter_entity_id=${encodedIds}&significant_changes_only=0`;
          raw = await this._hass.callApi("GET", path);
        }

        if (raw !== null) {
          this._historyByEntity = parseHistoryResponse(raw, entityIds);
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
      for (const [entityId, opt] of this._optimistic.entries()) {
        if (now > opt.expiresAt) {
          this._optimistic.delete(entityId);
          continue;
        }
        if (this._tempTimers.has(entityId)) continue;

        const stateObj = hass.states?.[entityId];
        if (!stateObj) continue;

        const liveOn =
          stateObj.state !== "off" &&
          stateObj.state !== "unavailable" &&
          stateObj.state !== "unknown";
        const liveTarget = safeNumber(stateObj.attributes?.temperature);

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

      const svgX = ((event.clientX - rect.left) / rect.width) * 320;
      const svgY = ((event.clientY - rect.top) / rect.height) * 174;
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
      const payload = {
        entity_id: this._scheduleEditEntity,
        enabled: Boolean(this._scheduleDraft.enabled),
        split_weekend: Boolean(this._scheduleDraft.split_weekend),
        weekday: this._scheduleDraft.weekday,
        weekend: this._scheduleDraft.split_weekend
          ? this._scheduleDraft.weekend
          : this._scheduleDraft.weekday,
        apply_now: true,
      };
      if (vm.entryId) payload.entry_id = vm.entryId;

      try {
        await this._hass.callService("itherm", "set_room_schedule", payload);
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

    _onShadowClick(event) {
      const target = event.target;
      if (!(target instanceof Element)) return;

      // Schedule master switch & drawer toggle
      if (target.closest("[data-action='toggle-schedule-master']")) {
        const vm = resolveViewModel(this._hass, this._config, this._optimistic);
        const curEnabled = Boolean(vm.schedule?.enabled);
        this._callScheduleConfig({ enabled: !curEnabled });
        return;
      }

      if (target.closest("[data-action='toggle-schedule-drawer']")) {
        const vm = resolveViewModel(this._hass, this._config, this._optimistic);
        this._scheduleOpen = !this._scheduleOpen;
        if (this._scheduleOpen) {
          this._scheduleDayTab = vm.schedule?.is_weekend_today ? "weekend" : "weekday";
          this._loadRoomScheduleDraft(vm, this._activeRoomId || vm.rooms[0]?.entity_id);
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
          this._saveRoomScheduleDraft();
          return;
        } else if (act === "cancel-drawer") {
          this._scheduleOpen = false;
          this._lastFingerprint = null;
          this._render();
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
        schedRoom: this._scheduleEditEntity,
        schedDay: this._scheduleDayTab,
        schedDraftRev: this._scheduleDraftRev,
        schedSaved: this._scheduleSavedFlash,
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

      const showHeader = this._config.show_header !== false;
      const showSchedule = this._config.show_schedule !== false && Boolean(vm.schedule);
      const showHumidity = this._config.show_humidity !== false;
      const showGlobal = Boolean(this._config.show_global_controls);
      const showSparkline = this._config.show_sparkline !== false;
      const showChart = this._config.show_chart !== false;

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

      const scheduleStripHtml = showSchedule ? this._renderScheduleStrip(vm) : "";
      const scheduleDrawerHtml =
        showSchedule && this._scheduleOpen ? this._renderScheduleDrawer(vm) : "";

      const dialHtml =
        dialMode === "single" && activeRoom
          ? this._renderHeroDial(
              activeRoom,
              showHumidity,
              vm.rooms.length > 1,
              vm.schedule?.rooms?.[activeRoom.entity_id] || null
            )
          : "";

      const roomsHtml =
        vm.rooms.length === 0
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
                  vm.schedule?.rooms?.[room.entity_id] || null
                )
              )
              .join("")}
          </div>`;

      const chartHtml =
        showChart && vm.rooms.length > 0
          ? this._renderChartPanel(vm, chartW)
          : "";

      this.shadowRoot.innerHTML = `
        <style>${CARD_STYLES}</style>
        <ha-card>
          ${headerHtml}
          ${scheduleStripHtml}
          ${scheduleDrawerHtml}
          ${dialHtml}
          ${roomsHtml}
          ${chartHtml}
        </ha-card>
      `;
    }

    _renderScheduleStrip(vm) {
      const sched = vm.schedule;
      if (!sched) return "";
      const isOn = Boolean(sched.enabled);
      const isAway = Boolean(sched.away_active);
      const enabledCount = Number(sched.enabled_rooms_count || 0);

      let badgeText = "未开启";
      let badgeCls = "";
      let iconCls = "";
      let subText = "按房间与工作日/周末自动调温";

      if (isAway) {
        badgeText = "离家节能中";
        badgeCls = "is-away";
        iconCls = "is-away";
        subText =
          sched.away_mode === "off"
            ? "全员离家 · 已自动关闭地暖，回家后自动恢复"
            : `全员离家 · 统一保温 ${formatTemp(sched.away_temperature)}°C，回家自动恢复`;
      } else if (isOn) {
        badgeText = enabledCount > 0 ? `${enabledCount} 房间托管中` : "已开启";
        badgeCls = "is-on";
        iconCls = "is-on";
        if (sched.next_event) {
          const ne = sched.next_event;
          const actStr =
            ne.action === "off" ? "自动关机" : `${formatTemp(ne.temperature)}°C`;
          subText = `下个时段 ${ne.time} · ${ne.room_name} → ${actStr}`;
        } else if (enabledCount === 0) {
          subText = "点右侧「编辑日程」为各房间启用定时策略";
        }
      }

      return `
        <div class="schedule-strip">
          <div class="schedule-strip-left">
            <div class="sched-icon-circle ${iconCls}" aria-hidden="true">${CLOCK_ICON_SVG}</div>
            <div class="sched-strip-meta">
              <div class="sched-strip-title">
                <span>智能定时</span>
                <span class="sched-badge ${badgeCls}">${badgeText}</span>
              </div>
              <div class="sched-strip-sub">${escapeHtml(subText)}</div>
            </div>
          </div>
          <div class="schedule-strip-right">
            <button
              type="button"
              class="sched-edit-btn ${this._scheduleOpen ? "is-open" : ""}"
              data-action="toggle-schedule-drawer"
            >${this._scheduleOpen ? "收起" : "编辑日程"}</button>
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
      `;
    }

    _renderScheduleDrawer(vm) {
      const sched = vm.schedule;
      if (!sched) return "";
      if (!this._scheduleDraft || !this._scheduleEditEntity) {
        this._loadRoomScheduleDraft(vm, this._activeRoomId || vm.rooms[0]?.entity_id);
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

      const roomTabs = vm.rooms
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
        .join("");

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
          <div class="sched-global-box">
            <div class="sched-row-between">
              <div>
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

          <div class="sched-room-tabs">${roomTabs}</div>

          <div class="sched-room-box">
            <div class="sched-row-between">
              <div>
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
            </div>

            <div class="sched-row-between">
              <span class="sched-label-sub">区分工作日 / 周末不同时间表</span>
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
              <button type="button" class="soft-pill-btn" data-sched-draft="cancel-drawer">收起</button>
              <button type="button" class="black-pill-btn" data-sched-draft="save-room">保存并立即应用</button>
            </div>
          </div>
        </div>
      `;
    }

    _renderHeroDial(room, showHumidity, hasMultipleRooms = false, roomSchedule = null) {
      const meta = STATUS_META[room.status] || STATUS_META.off;
      const disabled = !room.available;
      const minTemp = safeNumber(room.min_temp) ?? 5;
      const maxTemp = safeNumber(room.max_temp) ?? 35;
      const targetVal = safeNumber(room.target_temperature);
      const currentStr = formatTemp(room.current_temperature, "--");
      const targetStr = formatTemp(room.target_temperature, "--");

      const canDecrease = !disabled && (targetVal === null || targetVal > minTemp);
      const canIncrease = !disabled && (targetVal === null || targetVal < maxTemp);

      const geom = buildDialGeometry({
        targetTemp: room.target_temperature ?? room.current_temperature ?? 22,
        currentTemp: room.current_temperature,
        minTemp,
        maxTemp,
        isOn: room.is_on,
      });

      const ticksSvg = geom.ticks
        .map(
          (t) =>
            `<line x1="${t.x1.toFixed(1)}" y1="${t.y1.toFixed(1)}" x2="${t.x2.toFixed(1)}" y2="${t.y2.toFixed(1)}" stroke="${
              t.active ? t.color : "var(--itherm-tick-off)"
            }" stroke-width="2.3" stroke-linecap="round" />`
        )
        .join("");

      const buttonsOnly = Boolean(this._config.buttons_only_temp);
      const pointerColor = room.is_on ? geom.pointer.color : "#9ca3af";
      const pointerSvg = room.available
        ? `
          <line
            x1="${geom.pointer.x1.toFixed(1)}"
            y1="${geom.pointer.y1.toFixed(1)}"
            x2="${geom.pointer.x2.toFixed(1)}"
            y2="${geom.pointer.y2.toFixed(1)}"
            stroke="${pointerColor}"
            stroke-width="2.6"
            stroke-linecap="round"
          />
          <circle
            cx="${geom.pointer.knobX.toFixed(1)}"
            cy="${geom.pointer.knobY.toFixed(1)}"
            r="5.5"
            fill="var(--itherm-card-bg, #ffffff)"
            stroke="${pointerColor}"
            stroke-width="2.8"
          />
          ${
            buttonsOnly
              ? ""
              : `<circle class="dial-knob-hit" cx="${geom.pointer.knobX.toFixed(1)}" cy="${geom.pointer.knobY.toFixed(1)}" r="18" fill="transparent" />`
          }
        `
        : "";

      const currentDotSvg = geom.currentMarker
        ? `<circle cx="${geom.currentMarker.x.toFixed(1)}" cy="${geom.currentMarker.y.toFixed(1)}" r="3.2" fill="#10b981" stroke="var(--itherm-card-bg, #ffffff)" stroke-width="1.5" />`
        : "";

      const subInfoParts = [`室温 ${currentStr}°C`];
      if (showHumidity && safeNumber(room.humidity) !== null) {
        subInfoParts.push(`湿度 ${Math.round(Number(room.humidity))}%`);
      }

      const navBtns = hasMultipleRooms
        ? `
          <span class="dial-nav-group">
            <button class="dial-nav-btn" type="button" data-dial-nav="-1" title="上一个房间">‹</button>
            <button class="dial-nav-btn" type="button" data-dial-nav="1" title="下一个房间">›</button>
          </span>`
        : "";

      const isHeating = room.status === "heating";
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
              ${
                roomSchedule?.effective_mode === "override"
                  ? `<span class="override-pill">手动覆盖 · ${escapeHtml(roomSchedule.next_change_time || "")} 恢复 <button type="button" class="resume-mini-btn" data-action="clear-override" data-override-entity="${escapeHtml(room.entity_id)}">立即恢复</button></span>`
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

          <div class="dial-stage">
            <svg
              class="dial-svg ${buttonsOnly ? "is-buttons-only" : ""}"
              viewBox="0 0 ${geom.width} ${geom.height}"
              data-dial-entity="${escapeHtml(room.entity_id)}"
              role="slider"
              aria-label="${escapeHtml(room.room_name)} 目标温度"
              aria-valuemin="${minTemp}"
              aria-valuemax="${maxTemp}"
              aria-valuenow="${targetVal ?? ""}"
            >
              <defs>
                <linearGradient id="itherm-dial-arc-grad" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stop-color="#2885ef" />
                  <stop offset="28%" stop-color="#00b8ec" />
                  <stop offset="46%" stop-color="#25cfb1" />
                  <stop offset="57%" stop-color="#7bd282" />
                  <stop offset="70%" stop-color="#f5c324" />
                  <stop offset="86%" stop-color="#fd9700" />
                  <stop offset="100%" stop-color="#f96813" />
                </linearGradient>
              </defs>
              <path
                d="${geom.innerArcPath}"
                fill="none"
                stroke="url(#itherm-dial-arc-grad)"
                stroke-opacity="${room.is_on ? "0.6" : "0.22"}"
                stroke-width="2"
                stroke-linecap="round"
                stroke-dasharray="1.5 7"
              />
              ${ticksSvg}
              ${currentDotSvg}
              ${pointerSvg}
              <text x="58" y="169" class="chart-axis-text" text-anchor="middle">${Math.round(geom.minTemp)}°</text>
              <text x="262" y="169" class="chart-axis-text" text-anchor="middle">${Math.round(geom.maxTemp)}°</text>
            </svg>
            <div class="dial-center-readout">
              <div class="dial-big-temp">${targetStr}°</div>
              <div class="dial-temp-caption">目标温度</div>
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
              buttonsOnly ? "点按 ± 精准调温" : "点按 ± 或拖动指针圆环调温"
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
        </div>
      `;
    }

    _renderRoomTile(room, idx, isFocused, showPerRoomDial, showHumidity, showSparkline, roomSchedule = null) {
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
              <div class="room-status-line" style="${statusTextStyle}">${statusDotHtml}${statusBits.join(" · ")}</div>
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
                this._config.show_header !== false ? "checked" : ""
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
    normalizeClimateState,
    resolveViewModel,
    buildDialGeometry,
    getTemperatureThermalStyle,
    buildTimelineSegments,
    parseTimestampMs,
    parseHistoryResponse,
    downsampleSeries,
    buildSmoothPath,
    buildStepPath,
    buildChartGeometry,
    renderSparklineSvg,
    findNearestPoint,
    buildFingerprint,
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
