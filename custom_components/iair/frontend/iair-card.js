/* iAir Card — Neo-Modern Bento Air Quality & Smart Purifier Dashboard for Home Assistant */
(() => {
  const CARD_VERSION = "1.0.3";
  const CARD_TAG = "iair-card";
  const EDITOR_TAG = "iair-card-editor";
  const DOMAIN = "iair";

  console.info(
    `%c IAIR-CARD %c v${CARD_VERSION} `,
    "background:#1ccda6;color:#0b1220;font-weight:700;padding:2px 6px;border-radius:4px 0 0 4px;",
    "background:#111318;color:#f3f4f6;font-weight:600;padding:2px 6px;border-radius:0 4px 4px 0;"
  );

  // ---------------------------------------------------------------------------
  // Pure helpers & OKLCH Air Quality Color System (aligned with iTherm Bento)
  // ---------------------------------------------------------------------------

  function escapeHtml(val) {
    return String(val ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function safeNumber(v) {
    if (v === null || v === undefined || v === "" || typeof v === "boolean") {
      return null;
    }
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }

  function sanitizeMetric(v, maxExclusive) {
    const n = safeNumber(v);
    if (n === null || n < 0 || n >= maxExclusive || n === 65534 || n === 65535) {
      return null;
    }
    return n;
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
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
      const c = Math.max(0, Math.min(1, u));
      const v =
        c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
      return Math.round(v * 255);
    };
    return [
      toSrgb(+4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
      toSrgb(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
      toSrgb(-0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s),
    ];
  }

  /**
   * Mud-free OKLCH air-quality color scale (0 = pristine fresh air, 1 = polluted):
   * Fresh Mint (168°) -> Sky Cyan (210°? No, stay monotonic 168° -> 86° -> 42° to avoid muddy jumps!)
   * Mint-Teal (168°) -> Fresh Emerald (145°) -> Sunlit Gold (86°) -> Honey Amber (62°) -> Cozy Orange (42°)
   */
  function airQualityRgb(ratio) {
    const t = clamp(safeNumber(ratio) ?? 0, 0, 1);
    const stops = [
      { pos: 0.0, lch: [0.74, 0.15, 176] },   // #0cd1ae fresh mint-teal (PM2.5 0..15)
      { pos: 0.22, lch: [0.75, 0.165, 156] }, // #22d18f crisp fresh emerald (PM2.5 ~26)
      { pos: 0.39, lch: [0.81, 0.165, 82] },  // #f4b61e sunlit warm gold (PM2.5 ~47)
      { pos: 0.68, lch: [0.75, 0.18, 60] },   // #fc8f00 warm honey amber (PM2.5 ~82)
      { pos: 1.0, lch: [0.68, 0.195, 40] },   // #f9621a cozy coral orange (PM2.5 120+)
    ];
    for (let i = 0; i < stops.length - 1; i++) {
      const a = stops[i];
      const b = stops[i + 1];
      if (t <= b.pos) {
        const localT = (t - a.pos) / Math.max(0.0001, b.pos - a.pos);
        const L = a.lch[0] + (b.lch[0] - a.lch[0]) * localT;
        const C = a.lch[1] + (b.lch[1] - a.lch[1]) * localT;
        const H = a.lch[2] + (b.lch[2] - a.lch[2]) * localT;
        return oklchToRgb(L, C, H);
      }
    }
    return oklchToRgb(0.68, 0.195, 40);
  }

  function getAirQualityStyle(pm25, fallbackRatio = 0) {
    const val = safeNumber(pm25);
    const ratio = val !== null ? clamp(val / 120, 0, 1) : clamp(fallbackRatio, 0, 1);
    const [r, g, b] = airQualityRgb(ratio);
    return {
      ratio,
      rgb: [r, g, b],
      color: `rgb(${r}, ${g}, ${b})`,
      softBg: `rgba(${r}, ${g}, ${b}, 0.13)`,
      focusedBg: `rgba(${r}, ${g}, ${b}, 0.22)`,
      offBg: `rgba(${r}, ${g}, ${b}, 0.08)`,
      badgeBg: `rgba(${r}, ${g}, ${b}, 0.20)`,
    };
  }

  function getCo2BadgeColor(co2) {
    const val = safeNumber(co2);
    if (val === null) return null;
    if (val >= 1500) return { bg: "rgba(249, 100, 26, 0.16)", fg: "#e05310", text: "急需通风" };
    if (val >= 1000) return { bg: "rgba(245, 166, 35, 0.17)", fg: "#c27803", text: "建议通风" };
    if (val >= 800) return { bg: "rgba(56, 189, 248, 0.14)", fg: "#0284c7", text: "空气适中" };
    return { bg: "rgba(23, 206, 169, 0.14)", fg: "#0d9488", text: "空气清新" };
  }

  function hhmmToMinutes(hhmm) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || "").trim());
    if (!m) return 0;
    return clamp(parseInt(m[1], 10), 0, 23) * 60 + clamp(parseInt(m[2], 10), 0, 59);
  }

  function buildTimelineSegments(slots) {
    if (!Array.isArray(slots) || slots.length === 0) return [];
    const segs = [];
    for (const slot of slots) {
      const start = hhmmToMinutes(slot.start);
      const end = hhmmToMinutes(slot.end);
      const strategy = slot.strategy || "auto_quality";
      const preset = slot.preset || "自动";
      let kind = "auto";
      if (strategy === "off") kind = "off";
      else if (strategy === "always_on") kind = "always";
      else if (String(preset).includes("睡眠") || String(preset).toLowerCase().includes("sleep")) {
        kind = "sleep";
      }
      if (start === end) {
        segs.push({ startPct: 0, widthPct: 100, kind, label: slot.label || preset });
      } else if (start < end) {
        segs.push({
          startPct: (start / 1440) * 100,
          widthPct: ((end - start) / 1440) * 100,
          kind,
          label: slot.label || preset,
        });
      } else {
        segs.push({
          startPct: (start / 1440) * 100,
          widthPct: ((1440 - start) / 1440) * 100,
          kind,
          label: slot.label || preset,
        });
        if (end > 0) {
          segs.push({
            startPct: 0,
            widthPct: (end / 1440) * 100,
            kind,
            label: slot.label || preset,
          });
        }
      }
    }
    return segs;
  }

  function buildAirGaugeGeometry(pm25, maxScale = 120, thresholdOn = 35) {
    const cx = 160;
    const cy = 152;
    const outerR = 114;
    const innerR = 92;
    const dotArcR = 76;
    const totalTicks = 44;
    const startAngleDeg = -188;
    const endAngleDeg = 8;
    const sweepDeg = endAngleDeg - startAngleDeg;

    const val = safeNumber(pm25);
    const clampedRatio = val !== null ? clamp(val / maxScale, 0, 1) : 0;
    const threshRatio = clamp((safeNumber(thresholdOn) ?? 35) / maxScale, 0, 1);

    const toRad = (deg) => (deg * Math.PI) / 180;
    const polar = (r, deg) => ({
      x: cx + r * Math.cos(toRad(deg)),
      y: cy + r * Math.sin(toRad(deg)),
    });

    const ticks = [];
    for (let i = 0; i < totalTicks; i++) {
      const t = i / (totalTicks - 1);
      const deg = startAngleDeg + t * sweepDeg;
      const active = val !== null && t <= clampedRatio + 0.0001;
      const p1 = polar(innerR, deg);
      const p2 = polar(outerR, deg);
      const [r, g, b] = airQualityRgb(t);
      ticks.push({
        x1: Number(p1.x.toFixed(2)),
        y1: Number(p1.y.toFixed(2)),
        x2: Number(p2.x.toFixed(2)),
        y2: Number(p2.y.toFixed(2)),
        t,
        active,
        color: `rgb(${r}, ${g}, ${b})`,
      });
    }

    const arcStart = polar(dotArcR, startAngleDeg);
    const arcEnd = polar(dotArcR, endAngleDeg);
    const innerArcPath = `M ${arcStart.x.toFixed(2)} ${arcStart.y.toFixed(2)} A ${dotArcR} ${dotArcR} 0 1 1 ${arcEnd.x.toFixed(2)} ${arcEnd.y.toFixed(2)}`;

    const threshDeg = startAngleDeg + threshRatio * sweepDeg;
    const threshOuter = polar(outerR + 7, threshDeg);
    const threshInner = polar(innerR - 4, threshDeg);
    const dotPos = polar(dotArcR, startAngleDeg + clampedRatio * sweepDeg);
    const [ar, ag, ab] = airQualityRgb(clampedRatio);

    return {
      cx,
      cy,
      maxScale,
      clampedRatio,
      ticks,
      innerArcPath,
      threshMarker: {
        x1: Number(threshInner.x.toFixed(2)),
        y1: Number(threshInner.y.toFixed(2)),
        x2: Number(threshOuter.x.toFixed(2)),
        y2: Number(threshOuter.y.toFixed(2)),
      },
      dotPos: {
        x: Number(dotPos.x.toFixed(2)),
        y: Number(dotPos.y.toFixed(2)),
      },
      activeColor: `rgb(${ar}, ${ag}, ${ab})`,
    };
  }

  function findOverviewEntityId(hass) {
    if (!hass || !hass.states) return null;
    if (hass.states["sensor.iair_overview"]) return "sensor.iair_overview";
    for (const [eid, st] of Object.entries(hass.states)) {
      if (
        eid.startsWith("sensor.") &&
        st?.attributes &&
        Array.isArray(st.attributes.rooms) &&
        st.attributes.automation &&
        typeof st.attributes.max_pm25 !== "undefined"
      ) {
        return eid;
      }
    }
    return null;
  }

  function resolveViewModel(hass, config, optimisticMap = new Map()) {
    const now = Date.now();
    const sourceEntityId = config.entity || findOverviewEntityId(hass);
    const overview = sourceEntityId ? hass?.states?.[sourceEntityId] : null;
    const attrs = overview?.attributes || {};

    const title = config.title || attrs.title || "全屋空气质量";
    const entryId = attrs.entry_id || null;
    const automation = attrs.automation || null;
    const rawRooms = Array.isArray(attrs.rooms) ? attrs.rooms.map((r) => ({ ...r })) : [];

    const rooms = rawRooms.map((room) => {
      const opt = optimisticMap.get(room.room_id);
      if (!opt || now > opt.expiresAt) return room;
      const next = { ...room };
      if (typeof opt.is_on === "boolean") next.is_on = opt.is_on;
      if (typeof opt.preset_mode === "string") {
        next.preset_mode = opt.preset_mode;
        next.is_on = true;
      }
      next._pending = Boolean(opt.pending);
      return next;
    });

    const purifierRooms = rooms.filter((r) => r.has_purifier);
    const runningPurifiers = purifierRooms.filter((r) => r.available && r.is_on).length;
    const pm25List = rooms.map((r) => sanitizeMetric(r.pm25, 2000)).filter((v) => v !== null);
    const co2List = rooms.map((r) => sanitizeMetric(r.co2, 50000)).filter((v) => v !== null);

    const maxPm25 = pm25List.length ? Math.max(...pm25List) : null;
    const avgPm25 = pm25List.length
      ? Math.round(pm25List.reduce((a, b) => a + b, 0) / pm25List.length)
      : null;
    const maxCo2 = co2List.length ? Math.max(...co2List) : null;

    return {
      sourceEntityId,
      entryId,
      title,
      rooms,
      totalPurifiers: purifierRooms.length,
      runningPurifiers,
      maxPm25,
      avgPm25,
      maxCo2,
      airLabel: attrs.air_label || (maxPm25 === null ? "等待数据" : maxPm25 <= 35 ? "空气优" : maxPm25 <= 75 ? "空气良" : "空气偏高"),
      airRatio: safeNumber(attrs.air_ratio) ?? (maxPm25 !== null ? clamp(maxPm25 / 120, 0, 1) : 0),
      hasAnyCo2: co2List.length > 0 || rooms.some((r) => Boolean(r.co2_entity)),
      automation,
    };
  }

  // ---------------------------------------------------------------------------
  // History Parsing & Multi-Room Chart Geometry
  // ---------------------------------------------------------------------------

  function parseHistorySeries(payload, entityIds) {
    const result = {};
    for (const eid of entityIds) result[eid] = [];
    if (!payload) return result;

    // WebSocket history/history_during_period returns { [entity_id]: [{ s, lu }] }
    if (!Array.isArray(payload) && typeof payload === "object") {
      for (const eid of entityIds) {
        const list = payload[eid];
        if (!Array.isArray(list)) continue;
        for (const item of list) {
          const val = sanitizeMetric(item.s ?? item.state, 65534);
          const tsSec = safeNumber(item.lu ?? item.lc);
          const ts = tsSec !== null ? tsSec * 1000 : Date.parse(item.last_updated || item.last_changed || "");
          if (val !== null && Number.isFinite(ts)) {
            result[eid].push({ t: ts, v: val });
          }
        }
      }
      return result;
    }

    // REST /api/history/period returns [[{ entity_id, state, last_updated }]]
    if (Array.isArray(payload)) {
      for (const group of payload) {
        if (!Array.isArray(group) || group.length === 0) continue;
        const eid = group[0]?.entity_id;
        if (!eid || !(eid in result)) continue;
        for (const item of group) {
          const val = sanitizeMetric(item.state, 65534);
          const ts = Date.parse(item.last_updated || item.last_changed || "");
          if (val !== null && Number.isFinite(ts)) {
            result[eid].push({ t: ts, v: val });
          }
        }
      }
    }
    return result;
  }

  function buildChartGeometry(seriesList, width, height, { hours = 24, metric = "pm25", refValue = null } = {}) {
    const padL = 36;
    const padR = 20;
    const padT = 12;
    const padB = 24;
    const plotW = Math.max(120, width - padL - padR);
    const plotH = Math.max(80, height - padT - padB);

    const nowMs = Date.now();
    const minT = nowMs - hours * 3600 * 1000;
    const maxT = nowMs;

    const allVals = [];
    for (const s of seriesList) {
      for (const pt of s.points || []) allVals.push(pt.v);
    }
    if (refValue !== null) allVals.push(refValue);

    let yMin = 0;
    let yMax = metric === "co2" ? 1400 : 60;
    if (allVals.length > 0) {
      const dataMax = Math.max(...allVals);
      const dataMin = Math.min(...allVals);
      if (metric === "co2") {
        yMin = Math.max(300, Math.floor((Math.min(400, dataMin) - 50) / 200) * 200);
        yMax = Math.ceil((Math.max(1100, dataMax) + 100) / 200) * 200;
      } else {
        yMin = 0;
        yMax = Math.max(40, Math.ceil((dataMax + 10) / 20) * 20);
      }
    }
    const ySpan = Math.max(1, yMax - yMin);

    const xOf = (t) => padL + clamp((t - minT) / Math.max(1, maxT - minT), 0, 1) * plotW;
    const yOf = (v) => padT + (1 - clamp((v - yMin) / ySpan, 0, 1)) * plotH;

    const tickCount = 4;
    const yStep = ySpan / tickCount;
    const yTicks = [];
    for (let i = 0; i <= tickCount; i++) {
      const val = Math.round(yMin + yStep * i);
      yTicks.push({ val, y: Number(yOf(val).toFixed(1)) });
    }

    const xTicks = [];
    const xCount = 4;
    for (let i = 0; i <= xCount; i++) {
      const ts = minT + ((maxT - minT) * i) / xCount;
      const d = new Date(ts);
      const label =
        hours >= 48
          ? `${d.getMonth() + 1}/${d.getDate()}`
          : `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
      xTicks.push({ x: Number(xOf(ts).toFixed(1)), label });
    }

    const paths = seriesList.map((s) => {
      const pts = (s.points || [])
        .filter((p) => p.t >= minT - 3600 * 1000)
        .sort((a, b) => a.t - b.t);
      if (pts.length === 0) return { ...s, lineD: "", areaD: "", lastPt: null };
      const coords = pts.map((p) => ({ x: xOf(p.t), y: yOf(p.v) }));
      let lineD = `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`;
      for (let i = 1; i < coords.length; i++) {
        lineD += ` L ${coords[i].x.toFixed(1)} ${coords[i].y.toFixed(1)}`;
      }
      const last = coords[coords.length - 1];
      const first = coords[0];
      const baseY = (padT + plotH).toFixed(1);
      const areaD = `${lineD} L ${last.x.toFixed(1)} ${baseY} L ${first.x.toFixed(1)} ${baseY} Z`;
      return {
        ...s,
        lineD,
        areaD,
        lastPt: { x: Number(last.x.toFixed(1)), y: Number(last.y.toFixed(1)) },
      };
    });

    const refY = refValue !== null ? Number(yOf(refValue).toFixed(1)) : null;

    return { width, height, padL, padR, padT, padB, plotW, plotH, yTicks, xTicks, paths, refY };
  }

  function buildSparklineGeometry(points, fallbackVal) {
    const pts = Array.isArray(points) && points.length >= 2
      ? points.slice(-24)
      : [
          { t: 0, v: fallbackVal ?? 18 },
          { t: 1, v: fallbackVal ?? 18 },
        ];
    const vals = pts.map((p) => p.v);
    const minV = Math.min(...vals);
    const maxV = Math.max(...vals);
    const span = Math.max(10, maxV - minV);
    const lo = Math.max(0, minV - span * 0.25);
    const hi = maxV + span * 0.25;
    const coords = pts.map((p, i) => {
      const xPct = (i / Math.max(1, pts.length - 1)) * 100;
      const yPct = 86 - ((p.v - lo) / Math.max(1, hi - lo)) * 70;
      return { x: Number(xPct.toFixed(2)), y: Number(yPct.toFixed(2)) };
    });
    const d = coords.map((c, i) => `${i === 0 ? "M" : "L"} ${c.x} ${c.y}`).join(" ");
    const areaD = `${d} L 100 100 L 0 100 Z`;
    const last = coords[coords.length - 1];
    return { d, areaD, lastX: last.x, lastY: last.y };
  }

  // ---------------------------------------------------------------------------
  // Built-in Rule Presets
  // ---------------------------------------------------------------------------

  const RULE_PRESETS = [
    {
      id: "bedroom",
      name: "卧室 · 昼自动/夜睡眠",
      rule: {
        pm25_on: 35,
        pm25_off: 15,
        on_delay_minutes: 2,
        off_delay_minutes: 10,
        clean_action: "off",
        slots: [
          { label: "白天自动", start: "07:30", end: "22:00", strategy: "auto_quality", preset: "自动" },
          { label: "夜间睡眠", start: "22:00", end: "07:30", strategy: "auto_quality", preset: "睡眠" },
        ],
      },
    },
    {
      id: "study",
      name: "书房 · 白天守护/深夜关",
      rule: {
        pm25_on: 35,
        pm25_off: 15,
        on_delay_minutes: 2,
        off_delay_minutes: 10,
        clean_action: "off",
        slots: [
          { label: "白天自动", start: "08:00", end: "23:00", strategy: "auto_quality", preset: "自动" },
          { label: "深夜休眠", start: "23:00", end: "08:00", strategy: "off", preset: "睡眠" },
        ],
      },
    },
    {
      id: "always_fresh",
      name: "全天恒净 · 达标切睡眠",
      rule: {
        pm25_on: 30,
        pm25_off: 12,
        on_delay_minutes: 2,
        off_delay_minutes: 10,
        clean_action: "sleep",
        slots: [
          { label: "白天自动", start: "07:30", end: "22:00", strategy: "auto_quality", preset: "自动" },
          { label: "夜间静音", start: "22:00", end: "07:30", strategy: "auto_quality", preset: "睡眠" },
        ],
      },
    },
  ];

  // ---------------------------------------------------------------------------
  // Icons (Minimalist Apple / Lucide line icons)
  // ---------------------------------------------------------------------------

  const ICON_WIND = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.7 7.7a2.5 2.5 0 1 1 1.8 4.3H2"/><path d="M9.6 4.6A2 2 0 1 1 11 8H2"/><path d="M12.6 19.4A2 2 0 1 0 14 16H2"/></svg>`;
  const ICON_POWER = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2v10"/><path d="M18.4 6.6a9 9 0 1 1-12.77.04"/></svg>`;
  const ICON_CLOCK = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>`;
  const ICON_SPARKLE = ICON_CLOCK;
  const ICON_CHEV_L = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg>`;
  const ICON_CHEV_R = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg>`;

  const CHART_COLORS = ["#17cea9", "#3b82f6", "#f59e0b", "#8b5cf6", "#ec4899"];

  // ---------------------------------------------------------------------------
  // Styles (100% Unified with iTherm Bento borderless design language)
  // ---------------------------------------------------------------------------

  const STYLES = `
    :host {
      display: block;
      --iair-card-bg: var(--ha-card-background, var(--card-background-color, #ffffff));
      --iair-sub-bg: var(--secondary-background-color, #f4f5f7);
      --iair-pill-bg: #eef0f4;
      --iair-text: var(--primary-text-color, #111318);
      --iair-muted: var(--secondary-text-color, #6b7280);
      --iair-dark-btn: #111318;
      --iair-dark-btn-fg: #ffffff;
      --iair-radius: 22px;
      --iair-radius-pill: 999px;
      --iair-tick-off: rgba(17, 19, 24, 0.11);
      --iair-divider: rgba(17, 19, 24, 0.06);
      font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "PingFang SC", "Segoe UI", Roboto, sans-serif;
    }

    @media (prefers-color-scheme: dark) {
      :host(:not(.force-light)) {
        --iair-card-bg: var(--ha-card-background, var(--card-background-color, #1c1f26));
        --iair-sub-bg: var(--secondary-background-color, #252933);
        --iair-pill-bg: #2c313d;
        --iair-text: var(--primary-text-color, #f3f4f6);
        --iair-muted: var(--secondary-text-color, #9ca3af);
        --iair-dark-btn: #f3f4f6;
        --iair-dark-btn-fg: #111318;
        --iair-tick-off: rgba(255, 255, 255, 0.12);
        --iair-divider: rgba(255, 255, 255, 0.08);
      }
    }

    :host(.is-dark) {
      --iair-card-bg: var(--ha-card-background, var(--card-background-color, #1c1f26));
      --iair-sub-bg: var(--secondary-background-color, #252933);
      --iair-pill-bg: #2c313d;
      --iair-text: var(--primary-text-color, #f3f4f6);
      --iair-muted: var(--secondary-text-color, #9ca3af);
      --iair-dark-btn: #f3f4f6;
      --iair-dark-btn-fg: #111318;
      --iair-tick-off: rgba(255, 255, 255, 0.12);
      --iair-divider: rgba(255, 255, 255, 0.08);
    }

    * { box-sizing: border-box; }

    ha-card {
      display: block;
      background: var(--iair-card-bg);
      color: var(--iair-text);
      border: none;
      box-shadow: none;
      border-radius: 26px;
      padding: 16px;
      overflow: hidden;
    }

    button {
      font-family: inherit;
      cursor: pointer;
      border: none;
      background: transparent;
      color: inherit;
      padding: 0;
      -webkit-tap-highlight-color: transparent;
    }

    /* Top Header Banner */
    .header-bar {
      display: flex;
      align-items: center;
      gap: 10px;
      margin-bottom: 12px;
    }

    .hub-avatar {
      width: 46px;
      height: 46px;
      border-radius: 50%;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    .hub-avatar svg { width: 22px; height: 22px; }

    .summary-banner {
      flex: 1;
      min-width: 0;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 10px 14px 10px 18px;
      border-radius: var(--iair-radius-pill);
      background: linear-gradient(
        105deg,
        rgba(23, 206, 169, 0.12) 0%,
        rgba(56, 189, 248, 0.07) 30%,
        rgba(255, 255, 255, 0.0) 52%,
        rgba(253, 200, 74, 0.09) 76%,
        rgba(249, 104, 19, 0.12) 100%
      );
    }

    .banner-text { min-width: 0; }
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
      color: var(--iair-muted);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .banner-pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 6px 12px;
      border-radius: var(--iair-radius-pill);
      background: var(--iair-card-bg);
      font-size: 13px;
      font-weight: 700;
      font-variant-numeric: tabular-nums;
      flex-shrink: 0;
    }

    .status-dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      flex-shrink: 0;
    }

    /* Top Compact Room Selector Strip (1xN single row, aligned with iTherm Bento) */
    .room-selector-strip {
      display: grid;
      grid-template-columns: repeat(var(--iair-selector-cols, 4), minmax(0, 1fr));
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
      background: var(--iair-sub-bg);
      color: var(--iair-text);
      font-family: inherit;
      text-align: center;
      cursor: pointer;
      -webkit-tap-highlight-color: transparent;
      box-shadow: inset 0 0 0 1px var(--iair-divider);
      transition: transform 0.14s ease, box-shadow 0.18s ease, background 0.2s ease, opacity 0.16s ease;
    }

    .room-mini-card:active {
      transform: scale(0.96);
    }

    .room-mini-card.is-running {
      background:
        radial-gradient(circle at 50% 0%, rgba(var(--mini-rgb, 23, 206, 169), 0.22) 0%, transparent 72%),
        var(--iair-sub-bg);
      box-shadow: inset 0 0 0 1px rgba(var(--mini-rgb, 23, 206, 169), 0.34);
    }

    .room-mini-card.is-monitor {
      background:
        radial-gradient(circle at 50% 0%, rgba(var(--mini-rgb, 23, 206, 169), 0.14) 0%, transparent 72%),
        var(--iair-sub-bg);
      box-shadow: inset 0 0 0 1px rgba(var(--mini-rgb, 23, 206, 169), 0.22);
    }

    .room-mini-card.is-standby {
      opacity: 0.82;
    }

    .room-mini-card.is-unavailable {
      opacity: 0.56;
    }

    .room-mini-card.is-selected {
      opacity: 1;
      transform: translateY(-1px);
      box-shadow:
        0 0 0 2px var(--iair-text),
        0 6px 14px rgba(15, 23, 42, 0.10);
    }

    .room-mini-card.is-running.is-selected,
    .room-mini-card.is-monitor.is-selected {
      box-shadow:
        0 0 0 2px rgb(var(--mini-rgb, 23, 206, 169)),
        0 6px 16px rgba(var(--mini-rgb, 23, 206, 169), 0.22);
    }

    .room-mini-name {
      width: 100%;
      font-size: 12px;
      font-weight: 700;
      line-height: 1.2;
      color: var(--iair-text);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .room-mini-val {
      display: inline-flex;
      align-items: baseline;
      justify-content: center;
      gap: 1px;
      font-size: 19px;
      font-weight: 800;
      line-height: 1.1;
      letter-spacing: -0.02em;
      font-variant-numeric: tabular-nums;
      color: var(--iair-text);
    }

    .room-mini-unit {
      font-size: 9.5px;
      font-weight: 650;
      letter-spacing: 0;
      color: var(--iair-muted);
    }

    .room-mini-state {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 4px;
      font-size: 10.5px;
      font-weight: 650;
      line-height: 1.15;
      color: var(--iair-muted);
      white-space: nowrap;
    }

    .room-mini-card.is-running .room-mini-state,
    .room-mini-card.is-monitor .room-mini-state {
      color: rgb(var(--mini-rgb, 23, 206, 169));
    }

    .air-live-dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      flex-shrink: 0;
      background: rgb(var(--mini-rgb, 23, 206, 169));
      box-shadow: 0 0 0 0 rgba(var(--mini-rgb, 23, 206, 169), 0.55);
      animation: iair-dot-pulse 2s ease-out infinite;
    }

    .mini-state-dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      flex-shrink: 0;
      background: currentColor;
      opacity: 0.78;
    }

    @keyframes iair-dot-pulse {
      0% { box-shadow: 0 0 0 0 rgba(var(--mini-rgb, 23, 206, 169), 0.55); }
      70% { box-shadow: 0 0 0 5px rgba(var(--mini-rgb, 23, 206, 169), 0); }
      100% { box-shadow: 0 0 0 0 rgba(var(--mini-rgb, 23, 206, 169), 0); }
    }

    @media (prefers-reduced-motion: reduce) {
      .air-live-dot { animation: none !important; }
    }

    @media (max-width: 390px) {
      .room-selector-strip { gap: 6px; }
      .room-mini-card { padding: 9px 4px 8px; border-radius: 15px; }
      .room-mini-val { font-size: 17px; }
      .room-mini-state { font-size: 10px; }
    }

    /* Per-room embedded Smart Schedule inside Hero Card */
    .room-sched-panel {
      margin-top: 12px;
      border-radius: 16px;
      background: var(--iair-card-bg);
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
    }

    .room-sched-trigger:active {
      opacity: 0.78;
    }

    .room-sched-icon {
      width: 28px;
      height: 28px;
      border-radius: 50%;
      background: var(--iair-sub-bg);
      color: var(--iair-muted);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    .room-sched-icon.is-on {
      background: rgba(59, 130, 246, 0.14);
      color: #3b82f6;
    }

    .room-sched-icon svg {
      width: 15px;
      height: 15px;
    }

    .room-sched-title {
      font-size: 13.5px;
      font-weight: 700;
      color: var(--iair-text);
      white-space: nowrap;
    }

    .room-sched-chevron {
      font-size: 12px;
      line-height: 1;
      color: var(--iair-muted);
      transition: transform 0.18s ease;
    }

    .room-sched-chevron.is-open {
      transform: rotate(180deg);
    }

    .room-sched-panel .rule-editor {
      margin-bottom: 0;
      padding: 12px;
      border-radius: 0;
      background: transparent;
      border-top: 1px solid var(--iair-divider);
    }

    .room-sched-panel .rule-grid {
      grid-template-columns: 1fr;
    }

    .room-sched-panel .preset-chip,
    .room-sched-panel .rule-box,
    .room-sched-panel .timeline-wrap,
    .room-sched-panel .pill-btn {
      background: var(--iair-sub-bg);
    }

    .room-sched-panel .pill-btn.active {
      background: var(--iair-dark-btn);
      color: var(--iair-dark-btn-fg);
    }

    .room-sched-panel .step-btn,
    .room-sched-panel .seg-group,
    .room-sched-panel .slot-row {
      background: var(--iair-card-bg);
    }

    .room-sched-panel .slot-input,
    .room-sched-panel .slot-select {
      background: var(--iair-sub-bg);
    }

    /* Smart Automation Strip */
    .auto-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 10px 12px;
      margin-bottom: 12px;
      border-radius: 20px;
      background: var(--iair-sub-bg);
    }

    .auto-left {
      display: flex;
      align-items: center;
      gap: 9px;
      min-width: 0;
      flex: 1;
    }

    .auto-icon {
      width: 34px;
      height: 34px;
      border-radius: 50%;
      background: rgba(59, 130, 246, 0.14);
      color: #3b82f6;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    .auto-icon svg { width: 17px; height: 17px; }

    .auto-meta { min-width: 0; flex: 1; }
    .auto-title-row {
      display: flex;
      align-items: center;
      gap: 5px;
      flex-wrap: nowrap;
      white-space: nowrap;
    }
    .auto-title {
      font-size: 13px;
      font-weight: 700;
      flex-shrink: 0;
    }
    .auto-badge {
      font-size: 10.5px;
      font-weight: 650;
      padding: 2px 7px;
      border-radius: 999px;
      background: rgba(59, 130, 246, 0.14);
      color: #2563eb;
      white-space: nowrap;
      flex-shrink: 0;
    }
    :host(.is-dark) .auto-badge { color: #60a5fa; }
    @media (prefers-color-scheme: dark) {
      :host(:not(.force-light)) .auto-badge { color: #60a5fa; }
    }

    .auto-sub {
      margin-top: 2px;
      font-size: 11.5px;
      color: var(--iair-muted);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .auto-actions {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-shrink: 0;
    }

    .pill-btn {
      padding: 6px 10px;
      border-radius: 999px;
      background: var(--iair-card-bg);
      color: var(--iair-text);
      font-size: 11.5px;
      font-weight: 650;
      white-space: nowrap;
      transition: transform 0.12s ease, opacity 0.15s ease;
    }
    .pill-btn:active { transform: scale(0.96); }
    .pill-btn.active {
      background: var(--iair-dark-btn);
      color: var(--iair-dark-btn-fg);
    }

    .toggle-switch {
      width: 44px;
      height: 25px;
      border-radius: 999px;
      background: rgba(120, 128, 144, 0.28);
      position: relative;
      transition: background 0.2s ease;
      flex-shrink: 0;
    }
    .toggle-switch.on { background: var(--iair-dark-btn); }
    .toggle-knob {
      width: 19px;
      height: 19px;
      border-radius: 50%;
      background: #ffffff;
      position: absolute;
      top: 3px;
      left: 3px;
      transition: transform 0.2s ease;
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.18);
    }
    .toggle-switch.on .toggle-knob {
      transform: translateX(19px);
      background: var(--iair-dark-btn-fg);
    }

    /* Inline Visual Rule Editor */
    .rule-editor {
      background: var(--iair-sub-bg);
      border-radius: var(--iair-radius);
      padding: 14px;
      margin-bottom: 12px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .editor-tabs {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
    }

    .tab-group {
      display: flex;
      gap: 6px;
      flex-wrap: wrap;
    }

    .tab-chip {
      padding: 5px 12px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 650;
      background: var(--iair-card-bg);
      color: var(--iair-muted);
    }
    .tab-chip.active {
      background: var(--iair-dark-btn);
      color: var(--iair-dark-btn-fg);
    }

    .preset-row {
      display: flex;
      gap: 6px;
      flex-wrap: wrap;
    }
    .preset-chip {
      padding: 4px 10px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 600;
      background: var(--iair-card-bg);
      color: var(--iair-muted);
      white-space: nowrap;
    }
    .preset-chip:hover { color: var(--iair-text); }

    .rule-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 8px;
    }
    @media (max-width: 460px) {
      .rule-grid {
        grid-template-columns: 1fr;
      }
    }

    .rule-box {
      background: var(--iair-card-bg);
      border-radius: 16px;
      padding: 10px 12px;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .rule-box-label {
      font-size: 11px;
      font-weight: 600;
      color: var(--iair-muted);
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
    }
    .rule-box-label > span:first-child {
      white-space: nowrap;
      flex-shrink: 0;
    }

    .delay-stepper {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      white-space: nowrap;
      font-weight: 650;
      color: var(--iair-text);
    }

    .stepper-inline {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
    }

    .step-btn {
      width: 28px;
      height: 28px;
      border-radius: 50%;
      background: var(--iair-sub-bg);
      font-size: 15px;
      font-weight: 700;
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }

    .step-val {
      font-size: 15px;
      font-weight: 750;
      font-variant-numeric: tabular-nums;
    }

    .seg-group {
      display: inline-flex;
      background: var(--iair-sub-bg);
      border-radius: 999px;
      padding: 2px;
      gap: 2px;
      flex-shrink: 0;
    }
    .seg-btn {
      padding: 4px 10px;
      border-radius: 999px;
      font-size: 11.5px;
      font-weight: 650;
      color: var(--iair-muted);
      white-space: nowrap;
    }
    .seg-btn.active {
      background: var(--iair-card-bg);
      color: var(--iair-text);
      box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08);
    }

    /* 24h Timeline Bar */
    .timeline-wrap {
      background: var(--iair-card-bg);
      border-radius: 16px;
      padding: 10px 12px;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .timeline-bar {
      position: relative;
      height: 12px;
      border-radius: 999px;
      background: var(--iair-sub-bg);
      overflow: hidden;
    }
    .timeline-seg {
      position: absolute;
      top: 0;
      bottom: 0;
      border-radius: 2px;
    }
    .timeline-seg.kind-auto { background: #38bdf8; }
    .timeline-seg.kind-sleep { background: #25cfb1; }
    .timeline-seg.kind-always { background: #f59e0b; }
    .timeline-seg.kind-off { background: rgba(148, 163, 184, 0.35); }

    .timeline-axis {
      display: flex;
      justify-content: space-between;
      font-size: 10px;
      color: var(--iair-muted);
      font-variant-numeric: tabular-nums;
    }

    .slot-list {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .slot-row {
      display: flex;
      flex-direction: column;
      gap: 6px;
      background: var(--iair-sub-bg);
      border-radius: 12px;
      padding: 8px 10px;
    }
    .slot-row-times {
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .slot-row-times .slot-input {
      flex: 1 1 0;
      min-width: 96px;
    }
    .slot-time-sep {
      color: var(--iair-muted);
      font-size: 12px;
      font-weight: 600;
      flex-shrink: 0;
    }
    .slot-row-actions {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 6px;
    }
    .slot-input, .slot-select {
      background: var(--iair-card-bg);
      color: var(--iair-text);
      border: none;
      border-radius: 8px;
      padding: 6px 8px;
      font-size: 12px;
      font-family: inherit;
      font-variant-numeric: tabular-nums;
      min-width: 0;
      width: 100%;
    }
    .slot-del {
      width: 24px;
      height: 24px;
      border-radius: 50%;
      color: var(--iair-muted);
      font-size: 14px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .editor-footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }

    /* Hero Room Card */
    .hero-card {
      background: var(--iair-sub-bg);
      border-radius: var(--iair-radius);
      padding: 16px;
      margin-bottom: 12px;
    }

    .hero-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }

    .hero-id {
      display: flex;
      align-items: center;
      gap: 10px;
      min-width: 0;
    }

    .hero-icon {
      width: 38px;
      height: 38px;
      border-radius: 50%;
      background: var(--iair-card-bg);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .hero-icon svg { width: 19px; height: 19px; }

    .hero-name-wrap { min-width: 0; }
    .hero-name-row {
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .hero-name {
      font-size: 17px;
      font-weight: 750;
      letter-spacing: -0.01em;
    }
    .nav-btn {
      width: 26px;
      height: 26px;
      border-radius: 50%;
      background: var(--iair-card-bg);
      color: var(--iair-text);
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }
    .nav-btn svg { width: 14px; height: 14px; }

    .hero-sub {
      margin-top: 2px;
      font-size: 12px;
      color: var(--iair-muted);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .power-pill {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 4px 4px 4px 12px;
      border-radius: 999px;
      background: var(--iair-card-bg);
      font-size: 12.5px;
      font-weight: 700;
      flex-shrink: 0;
    }
    .power-circle {
      width: 30px;
      height: 30px;
      border-radius: 50%;
      background: var(--iair-sub-bg);
      color: var(--iair-muted);
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }
    .power-pill.on .power-circle {
      background: var(--iair-dark-btn);
      color: var(--iair-dark-btn-fg);
    }
    .power-circle svg { width: 15px; height: 15px; }

    .hero-badges {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
      margin-top: 10px;
    }

    .tag-pill {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 4px 10px;
      border-radius: 999px;
      font-size: 11.5px;
      font-weight: 650;
    }
    .tag-pill.actionable { cursor: pointer; }

    /* Radial Air-Quality Gauge */
    .gauge-wrap {
      position: relative;
      width: 100%;
      max-width: 320px;
      margin: 6px auto 4px;
    }
    .gauge-svg {
      display: block;
      width: 100%;
      height: auto;
    }
    .gauge-axis-text {
      font-size: 10.5px;
      font-weight: 600;
      fill: var(--iair-muted);
    }
    .gauge-center {
      position: absolute;
      left: 0;
      right: 0;
      top: 47%;
      text-align: center;
      pointer-events: none;
    }
    .gauge-big-val {
      font-size: clamp(32px, 9.5vw, 42px);
      font-weight: 800;
      line-height: 1;
      letter-spacing: -0.03em;
      font-variant-numeric: tabular-nums;
    }
    .gauge-unit {
      margin-top: 4px;
      font-size: 11.5px;
      font-weight: 600;
      color: var(--iair-muted);
    }
    .gauge-thresh {
      margin-top: 2px;
      font-size: 10.5px;
      color: var(--iair-muted);
      opacity: 0.85;
    }

    /* Secondary Metrics Strip */
    .metrics-strip {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 8px;
      margin-top: 8px;
    }

    .metric-chip {
      background: var(--iair-card-bg);
      border-radius: 14px;
      padding: 8px 10px;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .metric-label {
      font-size: 11px;
      font-weight: 600;
      color: var(--iair-muted);
    }
    .metric-val {
      font-size: 14px;
      font-weight: 750;
      font-variant-numeric: tabular-nums;
    }
    .metric-sub {
      font-size: 10.5px;
      color: var(--iair-muted);
    }

    /* Mode Selector Pills */
    .mode-bar {
      display: flex;
      gap: 6px;
      margin-top: 12px;
      background: var(--iair-card-bg);
      padding: 4px;
      border-radius: 999px;
    }

    .mode-pill {
      flex: 1;
      padding: 7px 10px;
      border-radius: 999px;
      font-size: 12.5px;
      font-weight: 650;
      color: var(--iair-muted);
      transition: all 0.16s ease;
    }
    .mode-pill.active {
      background: var(--iair-dark-btn);
      color: var(--iair-dark-btn-fg);
    }

    /* Room Tiles Grid */
    .rooms-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 10px;
      margin-bottom: 12px;
    }
    .rooms-grid.layout-list {
      grid-template-columns: 1fr;
    }

    .room-tile {
      border-radius: var(--iair-radius);
      padding: 14px;
      display: flex;
      flex-direction: column;
      gap: 8px;
      cursor: pointer;
      transition: transform 0.14s ease;
    }
    .room-tile:active { transform: scale(0.985); }

    .tile-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
    }

    .tile-icon {
      width: 34px;
      height: 34px;
      border-radius: 50%;
      color: #ffffff;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .tile-icon svg { width: 17px; height: 17px; }

    .tile-top-right {
      display: flex;
      align-items: center;
      gap: 6px;
    }

    .tile-badge {
      padding: 3px 8px;
      border-radius: 999px;
      font-size: 10.5px;
      font-weight: 700;
      background: var(--iair-card-bg);
      color: var(--iair-text);
    }
    .tile-badge.override {
      background: var(--iair-dark-btn);
      color: var(--iair-dark-btn-fg);
    }

    .tile-power {
      width: 30px;
      height: 30px;
      border-radius: 50%;
      background: var(--iair-card-bg);
      color: var(--iair-muted);
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }
    .tile-power.on {
      background: var(--iair-dark-btn);
      color: var(--iair-dark-btn-fg);
    }
    .tile-power svg { width: 14px; height: 14px; }

    .tile-body {
      display: flex;
      align-items: flex-end;
      justify-content: space-between;
      gap: 6px;
    }

    .tile-body > div:first-child {
      min-width: 0;
      flex: 1;
    }

    .tile-name {
      font-size: 14.5px;
      font-weight: 750;
      line-height: 1.2;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .tile-status {
      margin-top: 3px;
      font-size: 11.5px;
      font-weight: 600;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .tile-pm-wrap {
      text-align: right;
      line-height: 1;
      flex-shrink: 0;
    }
    .tile-pm {
      font-size: 26px;
      font-weight: 800;
      letter-spacing: -0.03em;
      font-variant-numeric: tabular-nums;
    }
    .tile-pm-unit {
      font-size: 10px;
      font-weight: 600;
      color: var(--iair-muted);
      margin-top: 2px;
    }

    .tile-extra {
      display: flex;
      gap: 5px;
      flex-wrap: wrap;
      min-height: 20px;
    }
    .mini-chip {
      font-size: 10.5px;
      font-weight: 650;
      padding: 2px 7px;
      border-radius: 999px;
      background: var(--iair-card-bg);
      color: var(--iair-muted);
    }

    .spark-wrap {
      position: relative;
      height: 22px;
      width: 100%;
      margin-top: auto;
    }
    .spark-svg {
      display: block;
      width: 100%;
      height: 100%;
      overflow: visible;
    }
    .spark-dot {
      position: absolute;
      width: 7px;
      height: 7px;
      border-radius: 50%;
      transform: translate(-50%, -50%);
      pointer-events: none;
    }

    .tile-modes {
      margin-top: auto;
      display: flex;
      gap: 4px;
      background: var(--iair-card-bg);
      border-radius: 999px;
      padding: 3px;
    }
    .tile-mode-btn {
      flex: 1;
      padding: 4px 4px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 650;
      color: var(--iair-muted);
    }
    .tile-mode-btn.active {
      background: var(--iair-dark-btn);
      color: var(--iair-dark-btn-fg);
    }

    /* History Chart Panel */
    .chart-panel {
      background: var(--iair-sub-bg);
      border-radius: var(--iair-radius);
      padding: 14px;
    }
    .chart-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
      margin-bottom: 10px;
    }
    .chart-title {
      font-size: 14px;
      font-weight: 750;
    }
    .chart-controls {
      display: flex;
      gap: 6px;
      flex-wrap: wrap;
    }
    .chart-legend {
      display: flex;
      gap: 6px;
      flex-wrap: wrap;
      margin-bottom: 8px;
    }
    .legend-pill {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 4px 10px;
      border-radius: 999px;
      font-size: 11.5px;
      font-weight: 650;
      background: var(--iair-card-bg);
      color: var(--iair-text);
    }
    .legend-pill.active {
      background: var(--iair-dark-btn);
      color: var(--iair-dark-btn-fg);
    }
    .chart-svg {
      display: block;
      width: 100%;
      height: 155px;
    }
    .chart-grid-line {
      stroke: var(--iair-divider);
      stroke-width: 1;
    }
    .chart-axis-text {
      font-size: 10px;
      fill: var(--iair-muted);
      font-variant-numeric: tabular-nums;
    }

    .empty-state {
      text-align: center;
      padding: 28px 16px;
      color: var(--iair-muted);
      font-size: 13px;
    }
  `;

  // ---------------------------------------------------------------------------
  // Main Card Custom Element
  // ---------------------------------------------------------------------------

  class IAirCard extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: "open" });
      this._config = {};
      this._hass = null;
      this._focusedRoomId = null;
      this._optimistic = new Map();
      this._optimisticAuto = new Map();
      this._editorOpen = false;
      this._editorRoomId = null;
      this._draftRule = null;
      this._chartHours = 24;
      this._chartMetric = "pm25";
      this._chartRoomFilter = "all";
      this._historyCache = {};
      this._lastHistoryKey = "";
      this._lastHistoryFetch = 0;
      this._chartWidth = 340;
      this._resizeObserver = null;
    }

    static getConfigElement() {
      return document.createElement(EDITOR_TAG);
    }

    static getStubConfig() {
      return {
        title: "全屋空气质量",
        layout: "grid",
        show_automation: true,
        show_chart: true,
        history_hours: 24,
      };
    }

    setConfig(config) {
      this._config = {
        layout: "grid",
        show_header: false,
        show_automation: true,
        show_chart: true,
        history_hours: 24,
        ...(config || {}),
      };
      this._chartHours = Number(this._config.history_hours) || 24;
      this._render();
    }

    getCardSize() {
      return 7;
    }

    set hass(hass) {
      this._hass = hass;
      this._syncThemeClass();
      this._render();
      this._maybeFetchHistory();
    }

    connectedCallback() {
      if (typeof ResizeObserver !== "undefined" && !this._resizeObserver) {
        this._resizeObserver = new ResizeObserver((entries) => {
          const w = entries[0]?.contentRect?.width;
          if (w && Math.abs(w - this._chartWidth) > 8) {
            this._chartWidth = Math.max(240, Math.floor(w - 56));
            this._render();
          }
        });
        this._resizeObserver.observe(this);
      }
      this._render();
    }

    disconnectedCallback() {
      if (this._resizeObserver) {
        this._resizeObserver.disconnect();
        this._resizeObserver = null;
      }
    }

    _syncThemeClass() {
      const dark = Boolean(
        this._hass?.themes?.darkMode ||
          (typeof document !== "undefined" && document.body?.classList?.contains("dark"))
      );
      this.classList.toggle("is-dark", dark);
      this.classList.toggle("force-light", !dark && Boolean(this._hass?.themes && this._hass.themes.darkMode === false));
    }

    async _callService(domain, service, data) {
      if (!this._hass || typeof this._hass.callService !== "function") return;
      try {
        await this._hass.callService(domain, service, data);
      } catch (err) {
        console.warn("[iAir] service call failed:", domain, service, err);
      }
    }

    async _maybeFetchHistory(force = false) {
      if (!this._hass || this._config.show_chart === false) return;
      const vm = resolveViewModel(this._hass, this._config, this._optimistic);
      const entityIds = [];
      for (const r of vm.rooms) {
        if (r.pm25_entity && !entityIds.includes(r.pm25_entity)) entityIds.push(r.pm25_entity);
        if (r.co2_entity && !entityIds.includes(r.co2_entity)) entityIds.push(r.co2_entity);
      }
      if (entityIds.length === 0) return;

      const key = `${this._chartHours}:${entityIds.join(",")}`;
      const now = Date.now();
      if (!force && key === this._lastHistoryKey && now - this._lastHistoryFetch < 120000) {
        return;
      }
      this._lastHistoryKey = key;
      this._lastHistoryFetch = now;

      const startIso = new Date(now - this._chartHours * 3600 * 1000).toISOString();
      const endIso = new Date(now).toISOString();

      try {
        let payload = null;
        if (typeof this._hass.callWS === "function") {
          payload = await this._hass.callWS({
            type: "history/history_during_period",
            start_time: startIso,
            end_time: endIso,
            entity_ids: entityIds,
            minimal_response: true,
            no_attributes: true,
            significant_changes_only: false,
          });
        } else if (typeof this._hass.callApi === "function") {
          const qs = `filter_entity_id=${encodeURIComponent(entityIds.join(","))}&minimal_response&no_attributes`;
          payload = await this._hass.callApi("GET", `history/period/${startIso}?${qs}`);
        }
        if (payload) {
          this._historyCache = parseHistorySeries(payload, entityIds);
          this._render();
        }
      } catch (err) {
        console.debug("[iAir] history fetch skipped:", err);
      }
    }

    _toggleRoomPower(vm, room) {
      if (!room || !room.has_purifier) return;
      const nextOn = !room.is_on;
      this._optimistic.set(room.room_id, {
        is_on: nextOn,
        pending: true,
        expiresAt: Date.now() + 4500,
      });
      this._render();
      const payload = { room_id: room.room_id, on: nextOn };
      if (vm.entryId) payload.entry_id = vm.entryId;
      this._callService(DOMAIN, "set_room_power", payload);
    }

    _setRoomMode(vm, room, mode) {
      if (!room || !room.has_purifier || !mode) return;
      this._optimistic.set(room.room_id, {
        is_on: true,
        preset_mode: mode,
        pending: true,
        expiresAt: Date.now() + 4500,
      });
      this._render();
      const payload = { room_id: room.room_id, preset_mode: mode };
      if (vm.entryId) payload.entry_id = vm.entryId;
      this._callService(DOMAIN, "set_room_mode", payload);
    }

    _clearRoomOverride(vm, roomId) {
      const payload = { room_id: roomId };
      if (vm.entryId) payload.entry_id = vm.entryId;
      this._callService(DOMAIN, "clear_room_override", payload);
    }

    _isRoomAutoEnabled(vm, room) {
      if (!room || !room.has_purifier) return false;
      const opt = this._optimisticAuto.get(room.room_id);
      if (opt && Date.now() <= opt.expiresAt) {
        return Boolean(opt.enabled);
      }
      const rawRule = vm.automation?.config?.rooms?.[room.room_id];
      const roomEnabled = rawRule ? rawRule.enabled !== false : room.automation?.enabled !== false;
      return Boolean(vm.automation?.enabled && roomEnabled);
    }

    _toggleAutomation(vm) {
      const current = Boolean(vm.automation?.enabled);
      const payload = { enabled: !current };
      if (vm.entryId) payload.entry_id = vm.entryId;
      this._callService(DOMAIN, "set_automation_config", payload);
    }

    _toggleRoomAutomation(vm, room) {
      if (!room || !room.has_purifier) return;
      const nextOn = !this._isRoomAutoEnabled(vm, room);
      this._optimisticAuto.set(room.room_id, {
        enabled: nextOn,
        expiresAt: Date.now() + 4500,
      });
      if (this._draftRule && this._editorRoomId === room.room_id) {
        this._draftRule.enabled = nextOn;
      }
      this._render();
      if (nextOn && !vm.automation?.enabled) {
        const autoPayload = { enabled: true };
        if (vm.entryId) autoPayload.entry_id = vm.entryId;
        this._callService(DOMAIN, "set_automation_config", autoPayload);
      }
      const rulePayload = { room_id: room.room_id, enabled: nextOn };
      if (vm.entryId) rulePayload.entry_id = vm.entryId;
      this._callService(DOMAIN, "set_room_rule", rulePayload);
    }

    _loadDraftRuleForRoom(vm, roomId) {
      const purifierRooms = vm.rooms.filter((r) => r.has_purifier);
      const targetId = roomId || this._focusedRoomId || purifierRooms[0]?.room_id;
      this._editorRoomId = targetId;
      const rawRule = vm.automation?.config?.rooms?.[targetId];
      this._draftRule = rawRule
        ? JSON.parse(JSON.stringify(rawRule))
        : JSON.parse(JSON.stringify({ enabled: true, ...RULE_PRESETS[0].rule }));
    }

    _openRuleEditor(vm, roomId) {
      this._loadDraftRuleForRoom(vm, roomId);
      this._editorOpen = true;
      this._render();
    }

    _saveDraftRule(vm) {
      if (!this._editorRoomId || !this._draftRule) return;
      const wantEnabled = Boolean(this._draftRule.enabled);
      const payload = {
        room_id: this._editorRoomId,
        enabled: wantEnabled,
        pm25_on: Number(this._draftRule.pm25_on),
        pm25_off: Number(this._draftRule.pm25_off),
        on_delay_minutes: Number(this._draftRule.on_delay_minutes),
        off_delay_minutes: Number(this._draftRule.off_delay_minutes),
        clean_action: this._draftRule.clean_action || "off",
        slots: this._draftRule.slots || [],
      };
      if (this._draftRule.hcho_on !== undefined) {
        payload.hcho_on = Number(this._draftRule.hcho_on);
      }
      if (vm.entryId) payload.entry_id = vm.entryId;
      if (wantEnabled && vm?.automation && !vm.automation.enabled) {
        const autoPayload = { enabled: true };
        if (vm.entryId) autoPayload.entry_id = vm.entryId;
        this._callService(DOMAIN, "set_automation_config", autoPayload);
      }
      this._optimisticAuto.set(this._editorRoomId, {
        enabled: wantEnabled,
        expiresAt: Date.now() + 4500,
      });
      this._callService(DOMAIN, "set_room_rule", payload);
      this._editorOpen = false;
      this._render();
    }

    _renderAutomationBar(vm) {
      if (this._config.show_automation === false || !vm.automation) return "";
      const auto = vm.automation;
      const isOn = Boolean(auto.enabled);
      const managed = auto.managed_rooms ?? 0;
      const next = auto.next_event;
      let subText = "已暂停自动托管";
      if (isOn) {
        if (next) {
          const act = next.strategy === "off" ? "自动关机" : `切${next.preset || "自动"}`;
          subText = `下个时段 ${next.time} · ${next.room_name} ${act}`;
        } else {
          subText = "按空气质量阈值与时段实时守护中";
        }
      }

      return `
        <div class="auto-bar">
          <div class="auto-left">
            <div class="auto-icon">${ICON_SPARKLE}</div>
            <div class="auto-meta">
              <div class="auto-title-row">
                <span class="auto-title">智能净化</span>
                <span class="auto-badge">${isOn ? `${managed} 房托管` : "已暂停"}</span>
              </div>
              <div class="auto-sub">${escapeHtml(subText)}</div>
            </div>
          </div>
          <div class="auto-actions">
            <button class="pill-btn ${this._editorOpen ? "active" : ""}" data-action="toggle-editor">规则设置</button>
            <button class="toggle-switch ${isOn ? "on" : ""}" data-action="toggle-auto" aria-label="切换智能净化托管">
              <span class="toggle-knob"></span>
            </button>
          </div>
        </div>
      `;
    }

    _renderRoomScheduleSection(vm, room) {
      if (!room?.has_purifier || this._config.show_automation === false || !vm.automation) {
        return "";
      }
      const isOn = this._isRoomAutoEnabled(vm, room);
      return `
        <div class="room-sched-panel ${this._editorOpen ? "is-open" : ""}">
          <div class="room-sched-bar">
            <button
              type="button"
              class="room-sched-trigger"
              data-action="toggle-editor"
              aria-expanded="${this._editorOpen ? "true" : "false"}"
            >
              <span class="room-sched-icon ${isOn ? "is-on" : ""}" aria-hidden="true">${ICON_CLOCK}</span>
              <span class="room-sched-title">智能定时</span>
              <span class="room-sched-chevron ${this._editorOpen ? "is-open" : ""}" aria-hidden="true">▾</span>
            </button>
            <button
              type="button"
              class="toggle-switch ${isOn ? "on" : ""}"
              role="switch"
              aria-checked="${isOn ? "true" : "false"}"
              aria-label="${escapeHtml(room.room_name)} 智能定时开关"
              data-action="toggle-room-auto"
              data-room="${escapeHtml(room.room_id)}"
            >
              <span class="toggle-knob"></span>
            </button>
          </div>
          ${this._editorOpen ? this._renderRuleEditor(vm, room) : ""}
        </div>
      `;
    }

    _renderRuleEditor(vm, embeddedRoom = null) {
      if (!this._editorOpen) return "";
      const purifierRooms = vm.rooms.filter((r) => r.has_purifier);
      if (embeddedRoom && (this._editorRoomId !== embeddedRoom.room_id || !this._draftRule)) {
        this._loadDraftRuleForRoom(vm, embeddedRoom.room_id);
      }
      if (!this._draftRule) return "";
      const activeRoom =
        embeddedRoom ||
        purifierRooms.find((r) => r.room_id === this._editorRoomId) ||
        purifierRooms[0];
      if (!activeRoom) return "";
      const rule = this._draftRule;
      const modes = activeRoom.preset_modes?.length ? activeRoom.preset_modes : ["自动", "睡眠", "最爱"];
      const segs = buildTimelineSegments(rule.slots);

      return `
        <div class="rule-editor">
          ${
            embeddedRoom
              ? ""
              : `
          <div class="editor-tabs">
            <div class="tab-group">
              ${purifierRooms
                .map(
                  (r) =>
                    `<button class="tab-chip ${r.room_id === activeRoom.room_id ? "active" : ""}" data-action="editor-room" data-room="${escapeHtml(r.room_id)}">${escapeHtml(r.room_name)}</button>`
                )
                .join("")}
            </div>
            <button class="toggle-switch ${rule.enabled ? "on" : ""}" data-action="draft-toggle-enabled" aria-label="启用该房间规则">
              <span class="toggle-knob"></span>
            </button>
          </div>`
          }

          <div class="preset-row">
            ${RULE_PRESETS.map(
              (p) =>
                `<button class="preset-chip" data-action="draft-preset" data-preset="${p.id}">${escapeHtml(p.name)}</button>`
            ).join("")}
          </div>

          <div class="rule-grid">
            <div class="rule-box">
              <div class="rule-box-label"><span>PM2.5 自动开启</span><span>µg/m³</span></div>
              <div class="stepper-inline">
                <button class="step-btn" data-action="draft-step" data-field="pm25_on" data-delta="-5">−</button>
                <span class="step-val">≥ ${rule.pm25_on}</span>
                <button class="step-btn" data-action="draft-step" data-field="pm25_on" data-delta="5">+</button>
              </div>
              <div class="rule-box-label">
                <span>超标持续</span>
                <span class="delay-stepper">
                  <button class="preset-chip" data-action="draft-step" data-field="on_delay_minutes" data-delta="-1">−</button>
                  <span>${rule.on_delay_minutes} 分</span>
                  <button class="preset-chip" data-action="draft-step" data-field="on_delay_minutes" data-delta="1">+</button>
                </span>
              </div>
            </div>

            <div class="rule-box">
              <div class="rule-box-label"><span>PM2.5 达标回差</span><span>µg/m³</span></div>
              <div class="stepper-inline">
                <button class="step-btn" data-action="draft-step" data-field="pm25_off" data-delta="-5">−</button>
                <span class="step-val">≤ ${rule.pm25_off}</span>
                <button class="step-btn" data-action="draft-step" data-field="pm25_off" data-delta="5">+</button>
              </div>
              <div class="rule-box-label">
                <span>达标动作</span>
                <div class="seg-group">
                  <button class="seg-btn ${rule.clean_action !== "sleep" ? "active" : ""}" data-action="draft-clean-action" data-val="off">关机</button>
                  <button class="seg-btn ${rule.clean_action === "sleep" ? "active" : ""}" data-action="draft-clean-action" data-val="sleep">切睡眠</button>
                </div>
              </div>
            </div>
          </div>

          <div class="timeline-wrap">
            <div class="rule-box-label">
              <span>24 小时分时段策略</span>
              <span>${(rule.slots || []).length} 个时段</span>
            </div>
            <div class="timeline-bar">
              ${segs
                .map(
                  (s) =>
                    `<div class="timeline-seg kind-${s.kind}" style="left:${s.startPct.toFixed(2)}%;width:${s.widthPct.toFixed(2)}%;" title="${escapeHtml(s.label)}"></div>`
                )
                .join("")}
            </div>
            <div class="timeline-axis">
              <span>00:00</span><span>06:00</span><span>12:00</span><span>18:00</span><span>24:00</span>
            </div>
            <div class="slot-list">
              ${(rule.slots || [])
                .map(
                  (slot, idx) => `
                  <div class="slot-row">
                    <div class="slot-row-times">
                      <input class="slot-input" type="time" value="${escapeHtml(slot.start)}" data-slot-idx="${idx}" data-slot-field="start" />
                      <span class="slot-time-sep" aria-hidden="true">–</span>
                      <input class="slot-input" type="time" value="${escapeHtml(slot.end)}" data-slot-idx="${idx}" data-slot-field="end" />
                      <button class="slot-del" data-action="draft-del-slot" data-idx="${idx}" title="删除时段">×</button>
                    </div>
                    <div class="slot-row-actions">
                      <select class="slot-select" data-slot-idx="${idx}" data-slot-field="strategy">
                        <option value="auto_quality" ${slot.strategy === "auto_quality" ? "selected" : ""}>按质量</option>
                        <option value="always_on" ${slot.strategy === "always_on" ? "selected" : ""}>定时开</option>
                        <option value="off" ${slot.strategy === "off" ? "selected" : ""}>休眠关</option>
                      </select>
                      <select class="slot-select" data-slot-idx="${idx}" data-slot-field="preset" ${slot.strategy === "off" ? "disabled" : ""}>
                        ${modes
                          .map(
                            (m) => `<option value="${escapeHtml(m)}" ${slot.preset === m ? "selected" : ""}>${escapeHtml(m)}</option>`
                          )
                          .join("")}
                      </select>
                    </div>
                  </div>`
                )
                .join("")}
            </div>
          </div>

          <div class="editor-footer">
            <button class="pill-btn" data-action="draft-add-slot">+ 添加时段</button>
            <div style="display:flex;gap:8px;">
              <button class="pill-btn" data-action="cancel-editor">取消</button>
              <button class="pill-btn active" data-action="save-editor">保存规则</button>
            </div>
          </div>
        </div>
      `;
    }

    _renderHero(vm, room, idx, showNav = true, showEmbeddedAuto = false) {
      if (!room) return "";
      const style = getAirQualityStyle(room.pm25, room.air_ratio);
      const autoSt = room.automation || null;
      const pm25On = autoSt?.effective_pm25_on ?? 35;
      const pm25Off = autoSt?.effective_pm25_off ?? 15;
      const gauge = buildAirGaugeGeometry(room.pm25, 120, pm25On);
      const co2Badge = getCo2BadgeColor(room.co2);

      const subParts = [];
      if (room.temperature !== null && room.temperature !== undefined) subParts.push(`${room.temperature}°C`);
      if (room.humidity !== null && room.humidity !== undefined) subParts.push(`${room.humidity}%`);
      if (room.preset_mode && room.is_on) subParts.push(`${room.preset_mode}`);
      else if (room.has_purifier && !room.is_on) subParts.push("待机");

      const ticksSvg = gauge.ticks
        .map(
          (tk) =>
            `<line x1="${tk.x1}" y1="${tk.y1}" x2="${tk.x2}" y2="${tk.y2}" stroke="${tk.active ? tk.color : "var(--iair-tick-off)"}" stroke-width="3.2" stroke-linecap="round" />`
        )
        .join("");

      // Secondary metric chips (auto-selected from real room sensors)
      const chips = [];
      if (room.co2 !== null && room.co2 !== undefined) {
        chips.push({
          label: "CO₂ 二氧化碳",
          val: `${room.co2} ppm`,
          sub: co2Badge?.text || "",
          accent: room.needs_ventilation ? co2Badge?.fg : null,
        });
      }
      if (room.hcho !== null && room.hcho !== undefined) {
        chips.push({
          label: "甲醛 HCHO",
          val: `${Number(room.hcho).toFixed(3)}`,
          sub: room.hcho_high ? "偏高 · mg/m³" : "安全 · mg/m³",
          accent: room.hcho_high ? "#e05310" : null,
        });
      }
      if (room.pm10 !== null && room.pm10 !== undefined) {
        chips.push({
          label: "PM10 颗粒物",
          val: `${room.pm10} µg/m³`,
          sub: room.pm10 <= 50 ? "良好" : "偏高",
        });
      }
      if (room.filter_life !== null && room.filter_life !== undefined) {
        chips.push({
          label: "滤芯剩余",
          val: `${room.filter_life}%`,
          sub: room.filter_days !== null && room.filter_days !== undefined ? `约 ${room.filter_days} 天` : "",
          accent: room.filter_life <= 20 ? "#e05310" : null,
        });
      }
      if (chips.length < 3 && room.rpm !== null && room.rpm !== undefined) {
        chips.push({
          label: "风机转速",
          val: `${room.rpm} rpm`,
          sub: room.is_on ? "运行中" : "已停止",
        });
      }
      if (chips.length < 3 && room.humidity !== null && room.humidity !== undefined) {
        chips.push({
          label: "室内湿度",
          val: `${room.humidity}%`,
          sub: room.humidity >= 40 && room.humidity <= 65 ? "舒适" : room.humidity > 65 ? "偏潮" : "偏干",
        });
      }

      const modes = room.preset_modes || [];

      return `
        <div class="hero-card">
          <div class="hero-top">
            <div class="hero-id">
              <div class="hero-icon" style="color:${style.color};background:${style.softBg};">${ICON_WIND}</div>
              <div class="hero-name-wrap">
                <div class="hero-name-row">
                  <span class="hero-name">${escapeHtml(room.room_name)}</span>
                  ${
                    showNav && vm.rooms.length > 1
                      ? `<button class="nav-btn" data-action="prev-room" aria-label="上一个房间">${ICON_CHEV_L}</button>
                         <button class="nav-btn" data-action="next-room" aria-label="下一个房间">${ICON_CHEV_R}</button>`
                      : ""
                  }
                </div>
                <div class="hero-sub">${escapeHtml(subParts.join(" · ") || "实时监测中")}</div>
              </div>
            </div>
            ${
              room.has_purifier
                ? `<button class="power-pill ${room.is_on ? "on" : ""}" data-action="room-power" data-room="${escapeHtml(room.room_id)}">
                    <span>${room.is_on ? "On" : "Off"}</span>
                    <span class="status-dot" style="background:${room.is_on ? style.color : "var(--iair-muted)"};"></span>
                    <span class="power-circle">${ICON_POWER}</span>
                  </button>`
                : ""
            }
          </div>

          <div class="hero-badges">
            <span class="tag-pill" style="background:${style.softBg};color:${style.color};">${escapeHtml(room.air_label || "未知")}</span>
            ${
              autoSt?.manual_override
                ? `<button class="tag-pill actionable" style="background:var(--iair-dark-btn);color:var(--iair-dark-btn-fg);" data-action="clear-override" data-room="${escapeHtml(room.room_id)}">手动暂停 · 点此恢复托管</button>`
                : autoSt?.managed
                ? `<span class="tag-pill" style="background:rgba(59,130,246,0.13);color:#3b82f6;">${escapeHtml(autoSt.active_slot?.label || "智能托管")}</span>`
                : ""
            }
            ${
              room.needs_ventilation && co2Badge
                ? `<span class="tag-pill" style="background:${co2Badge.bg};color:${co2Badge.fg};">CO₂ ${room.co2} ppm · ${co2Badge.text}</span>`
                : ""
            }
            ${
              autoSt?.pending_state
                ? `<span class="tag-pill" style="background:var(--iair-card-bg);color:var(--iair-muted);">${escapeHtml(autoSt.pending_state)}</span>`
                : ""
            }
          </div>

          <div class="gauge-wrap">
            <svg class="gauge-svg" viewBox="0 0 320 190" aria-label="${escapeHtml(room.room_name)} PM2.5 ${room.pm25 ?? "--"}">
              <defs>
                <linearGradient id="iair-arc-grad-${idx}" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stop-color="#0cd1ae" />
                  <stop offset="22%" stop-color="#22d18f" />
                  <stop offset="40%" stop-color="#f4b61e" />
                  <stop offset="70%" stop-color="#fc8f00" />
                  <stop offset="100%" stop-color="#f9621a" />
                </linearGradient>
              </defs>
              <path d="${gauge.innerArcPath}" fill="none" stroke="url(#iair-arc-grad-${idx})" stroke-opacity="0.55" stroke-width="2" stroke-linecap="round" stroke-dasharray="1.5 7" />
              ${ticksSvg}
              <line x1="${gauge.threshMarker.x1}" y1="${gauge.threshMarker.y1}" x2="${gauge.threshMarker.x2}" y2="${gauge.threshMarker.y2}" stroke="var(--iair-text)" stroke-opacity="0.45" stroke-width="1.8" stroke-linecap="round" />
              <circle cx="${gauge.dotPos.x}" cy="${gauge.dotPos.y}" r="4" fill="${gauge.activeColor}" />
              <text x="56" y="182" class="gauge-axis-text" text-anchor="middle">0</text>
              <text x="264" y="182" class="gauge-axis-text" text-anchor="middle">120</text>
            </svg>
            <div class="gauge-center">
              <div class="gauge-big-val">${room.pm25 !== null && room.pm25 !== undefined ? room.pm25 : "--"}</div>
              <div class="gauge-unit">PM2.5 µg/m³</div>
              ${
                room.has_purifier && autoSt?.enabled
                  ? `<div class="gauge-thresh">≥${pm25On} 自动开 · ≤${pm25Off} 达标</div>`
                  : ""
              }
            </div>
          </div>

          ${
            chips.length > 0
              ? `<div class="metrics-strip">
                  ${chips
                    .slice(0, 3)
                    .map(
                      (c) => `
                    <div class="metric-chip">
                      <span class="metric-label">${escapeHtml(c.label)}</span>
                      <span class="metric-val" ${c.accent ? `style="color:${c.accent};"` : ""}>${escapeHtml(c.val)}</span>
                      ${c.sub ? `<span class="metric-sub">${escapeHtml(c.sub)}</span>` : ""}
                    </div>`
                    )
                    .join("")}
                </div>`
              : ""
          }

          ${
            room.has_purifier && modes.length > 0
              ? `<div class="mode-bar">
                  ${modes
                    .map(
                      (m) =>
                        `<button class="mode-pill ${room.is_on && room.preset_mode === m ? "active" : ""}" data-action="room-mode" data-room="${escapeHtml(room.room_id)}" data-mode="${escapeHtml(m)}">${escapeHtml(m)}</button>`
                    )
                    .join("")}
                </div>`
              : ""
          }
          ${showEmbeddedAuto ? this._renderRoomScheduleSection(vm, room) : ""}
        </div>
      `;
    }

    _renderRoomTiles(vm, focusedId) {
      const layoutClass = this._config.layout === "list" ? "layout-list" : "";
      return `
        <div class="rooms-grid ${layoutClass}">
          ${vm.rooms
            .map((room, idx) => {
              const style = getAirQualityStyle(room.pm25, room.air_ratio);
              const isFocused = room.room_id === focusedId;
              const bg = !room.available
                ? "var(--iair-sub-bg)"
                : isFocused
                ? style.focusedBg
                : room.is_on
                ? style.softBg
                : style.offBg;

              const autoSt = room.automation;
              const statusText = !room.available
                ? "离线"
                : room.has_purifier
                ? room.is_on
                  ? `${room.preset_mode || "运行"}${room.filter_life != null ? ` · 滤芯 ${room.filter_life}%` : ""}`
                  : `待机${room.filter_life != null ? ` · 滤芯 ${room.filter_life}%` : ""}`
                : room.air_label || "监测中";

              const rawSparkPts = room.pm25_entity ? this._historyCache[room.pm25_entity] : null;
              const sparkPts = Array.isArray(rawSparkPts)
                ? rawSparkPts.filter((p) => sanitizeMetric(p.v, 2000) !== null)
                : null;
              const spark = buildSparklineGeometry(sparkPts, room.pm25 ?? 15);
              const gradId = `iair-spark-${idx}`;
              const quickModes = (room.preset_modes || []).slice(0, 3);

              let badgeHtml = "";
              if (autoSt?.manual_override) {
                badgeHtml = `<button class="tile-badge override" data-action="clear-override" data-room="${escapeHtml(room.room_id)}">恢复托管</button>`;
              } else if (isFocused) {
                badgeHtml = `<span class="tile-badge">主控</span>`;
              } else if (autoSt?.managed) {
                badgeHtml = `<span class="tile-badge">托管</span>`;
              }

              return `
                <div class="room-tile" style="background:${bg};" data-action="focus-room" data-room="${escapeHtml(room.room_id)}">
                  <div class="tile-top">
                    <div class="tile-icon" style="background:${room.available ? style.color : "rgba(148,163,184,0.4)"};">${ICON_WIND}</div>
                    <div class="tile-top-right">
                      ${badgeHtml}
                      ${
                        room.has_purifier
                          ? `<button class="tile-power ${room.is_on ? "on" : ""}" data-action="room-power" data-room="${escapeHtml(room.room_id)}" aria-label="开关 ${escapeHtml(room.room_name)}">${ICON_POWER}</button>`
                          : ""
                      }
                    </div>
                  </div>

                  <div class="tile-body">
                    <div>
                      <div class="tile-name">${escapeHtml(room.room_name)}</div>
                      <div class="tile-status" style="color:${room.available ? style.color : "var(--iair-muted)"};">${escapeHtml(statusText)}</div>
                    </div>
                    <div class="tile-pm-wrap">
                      <div class="tile-pm">${room.pm25 !== null && room.pm25 !== undefined ? room.pm25 : "--"}</div>
                      <div class="tile-pm-unit">PM2.5</div>
                    </div>
                  </div>

                  ${
                    room.co2 != null || room.hcho != null
                      ? `<div class="tile-extra">
                          ${
                            room.co2 != null
                              ? `<span class="mini-chip" ${room.needs_ventilation ? `style="color:#c27803;background:rgba(245,166,35,0.18);"` : ""}>CO₂ ${room.co2}${room.needs_ventilation ? " · 通风" : ""}</span>`
                              : ""
                          }
                          ${
                            room.hcho != null
                              ? `<span class="mini-chip">甲醛 ${Number(room.hcho).toFixed(3)}</span>`
                              : ""
                          }
                        </div>`
                      : ""
                  }

                  <div class="spark-wrap">
                    <svg class="spark-svg" viewBox="0 0 100 100" preserveAspectRatio="none">
                      <defs>
                        <linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stop-color="${style.color}" stop-opacity="0.22" />
                          <stop offset="100%" stop-color="${style.color}" stop-opacity="0.0" />
                        </linearGradient>
                      </defs>
                      <path d="${spark.areaD}" fill="url(#${gradId})" />
                      <path d="${spark.d}" fill="none" stroke="${style.color}" stroke-width="2.2" vector-effect="non-scaling-stroke" stroke-linecap="round" stroke-linejoin="round" />
                    </svg>
                    <span class="spark-dot" style="left:${spark.lastX}%;top:${spark.lastY}%;background:${style.color};"></span>
                  </div>

                  ${
                    room.has_purifier && quickModes.length > 0
                      ? `<div class="tile-modes">
                          ${quickModes
                            .map(
                              (m) =>
                                `<button class="tile-mode-btn ${room.is_on && room.preset_mode === m ? "active" : ""}" data-action="room-mode" data-room="${escapeHtml(room.room_id)}" data-mode="${escapeHtml(m)}">${escapeHtml(m)}</button>`
                            )
                            .join("")}
                        </div>`
                      : ""
                  }
                </div>
              `;
            })
            .join("")}
        </div>
      `;
    }

    _renderChart(vm) {
      if (this._config.show_chart === false || vm.rooms.length === 0) return "";
      const metric = this._chartMetric === "co2" && vm.hasAnyCo2 ? "co2" : "pm25";
      const series = [];

      vm.rooms.forEach((room, idx) => {
        if (this._chartRoomFilter !== "all" && this._chartRoomFilter !== room.room_id) return;
        const eid = metric === "co2" ? room.co2_entity : room.pm25_entity;
        if (!eid) return;
        const maxValid = metric === "co2" ? 50000 : 2000;
        const rawPts = (this._historyCache[eid] || []).filter(
          (p) => sanitizeMetric(p.v, maxValid) !== null
        );
        const fallback = metric === "co2" ? room.co2 : room.pm25;
        const pts =
          rawPts.length >= 2
            ? rawPts
            : fallback != null
            ? [
                { t: Date.now() - this._chartHours * 3600 * 1000, v: fallback },
                { t: Date.now(), v: fallback },
              ]
            : [];
        series.push({
          room_id: room.room_id,
          name: room.room_name,
          color: CHART_COLORS[idx % CHART_COLORS.length],
          points: pts,
          current: fallback,
        });
      });

      const focusedRoom = vm.rooms.find((r) => r.room_id === this._focusedRoomId) || vm.rooms[0];
      const refVal =
        metric === "co2"
          ? 1000
          : focusedRoom?.automation?.effective_pm25_on ?? 35;

      const geom = buildChartGeometry(series, this._chartWidth, 155, {
        hours: this._chartHours,
        metric,
        refValue: refVal,
      });

      return `
        <div class="chart-panel">
          <div class="chart-head">
            <span class="chart-title">${metric === "co2" ? "CO₂ 浓度变化" : "PM2.5 变化曲线"}</span>
            <div class="chart-controls">
              ${
                vm.hasAnyCo2
                  ? `<div class="seg-group">
                      <button class="seg-btn ${metric === "pm25" ? "active" : ""}" data-action="chart-metric" data-val="pm25">PM2.5</button>
                      <button class="seg-btn ${metric === "co2" ? "active" : ""}" data-action="chart-metric" data-val="co2">CO₂</button>
                    </div>`
                  : ""
              }
              <div class="seg-group">
                ${[6, 24, 72]
                  .map(
                    (h) =>
                      `<button class="seg-btn ${this._chartHours === h ? "active" : ""}" data-action="chart-hours" data-val="${h}">${h === 72 ? "3天" : `${h}小时`}</button>`
                  )
                  .join("")}
              </div>
            </div>
          </div>

          <div class="chart-legend">
            <button class="legend-pill ${this._chartRoomFilter === "all" ? "active" : ""}" data-action="chart-filter" data-val="all">全部房间</button>
            ${vm.rooms
              .map((r, idx) => {
                const v = metric === "co2" ? r.co2 : r.pm25;
                if (metric === "co2" && !r.co2_entity) return "";
                return `<button class="legend-pill ${this._chartRoomFilter === r.room_id ? "active" : ""}" data-action="chart-filter" data-val="${escapeHtml(r.room_id)}">
                  <span class="status-dot" style="background:${CHART_COLORS[idx % CHART_COLORS.length]};"></span>
                  ${escapeHtml(r.room_name)} ${v != null ? v : "--"}
                </button>`;
              })
              .join("")}
          </div>

          <svg class="chart-svg" viewBox="0 0 ${geom.width} ${geom.height}">
            <defs>
              ${geom.paths
                .map(
                  (p, i) => `
                <linearGradient id="iair-area-${i}" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stop-color="${p.color}" stop-opacity="0.18" />
                  <stop offset="100%" stop-color="${p.color}" stop-opacity="0.0" />
                </linearGradient>`
                )
                .join("")}
            </defs>
            ${geom.yTicks
              .map(
                (t) => `
              <line x1="${geom.padL}" y1="${t.y}" x2="${geom.width - geom.padR}" y2="${t.y}" class="chart-grid-line" />
              <text x="${geom.padL - 6}" y="${t.y + 3}" class="chart-axis-text" text-anchor="end">${t.val}</text>`
              )
              .join("")}
            ${
              geom.refY !== null
                ? `<line x1="${geom.padL}" y1="${geom.refY}" x2="${geom.width - geom.padR}" y2="${geom.refY}" stroke="#f59e0b" stroke-width="1.2" stroke-dasharray="4 4" stroke-opacity="0.85" />
                   <text x="${geom.width - geom.padR}" y="${geom.refY - 4}" class="chart-axis-text" text-anchor="end" style="fill:#d97706;">${metric === "co2" ? "通风线 1000" : `开启线 ${refVal}`}</text>`
                : ""
            }
            ${geom.xTicks
              .map(
                (t) => `<text x="${t.x}" y="${geom.height - 6}" class="chart-axis-text" text-anchor="middle">${t.label}</text>`
              )
              .join("")}
            ${geom.paths
              .map(
                (p, i) =>
                  p.lineD
                    ? `<path d="${p.areaD}" fill="url(#iair-area-${i})" />
                       <path d="${p.lineD}" fill="none" stroke="${p.color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
                       ${p.lastPt ? `<circle cx="${p.lastPt.x}" cy="${p.lastPt.y}" r="3.2" fill="${p.color}" />` : ""}`
                    : ""
              )
              .join("")}
          </svg>
        </div>
      `;
    }

    _renderRoomSelectorStrip(vm, focusedId) {
      const cols = Math.max(1, Math.min(4, vm.rooms.length));
      const cardsHtml = vm.rooms
        .map((room) => {
          const style = getAirQualityStyle(room.pm25, room.air_ratio);
          const [r, g, b] = style.rgb;
          const isSelected = room.room_id === focusedId;
          const isRunning = Boolean(room.available && room.has_purifier && room.is_on);
          const isMonitor = Boolean(room.available && !room.has_purifier);
          const stateCls = !room.available
            ? "is-unavailable"
            : isRunning
            ? "is-running"
            : isMonitor
            ? "is-monitor"
            : "is-standby";

          const pmStr =
            room.pm25 !== null && room.pm25 !== undefined ? String(Math.round(room.pm25)) : "--";
          const rawMode = String(room.preset_mode || "").trim();
          const shortMode =
            rawMode && rawMode.length <= 3 ? rawMode : "净化中";

          const stateHtml = !room.available
            ? `<span>离线</span>`
            : isRunning
            ? `<span class="air-live-dot" aria-hidden="true"></span><span>${escapeHtml(shortMode)}</span>`
            : isMonitor
            ? `<span class="mini-state-dot" aria-hidden="true"></span><span>监测中</span>`
            : `<span>待机</span>`;

          const ariaStatus = !room.available
            ? "离线"
            : isRunning
            ? shortMode
            : isMonitor
            ? "监测中"
            : "待机";

          return `
            <button
              type="button"
              role="tab"
              class="room-mini-card ${stateCls} ${isSelected ? "is-selected" : ""}"
              style="--mini-rgb: ${r}, ${g}, ${b};"
              data-action="focus-room"
              data-room="${escapeHtml(room.room_id)}"
              aria-selected="${isSelected ? "true" : "false"}"
              aria-label="${escapeHtml(room.room_name)} PM2.5 ${pmStr} ${ariaStatus}"
            >
              <span class="room-mini-name">${escapeHtml(room.room_name)}</span>
              <span class="room-mini-val">${pmStr}${pmStr !== "--" ? `<span class="room-mini-unit">µg</span>` : ""}</span>
              <span class="room-mini-state">${stateHtml}</span>
            </button>
          `;
        })
        .join("");

      return `<div class="room-selector-strip" style="--iair-selector-cols: ${cols};" role="tablist" aria-label="选择空气房间">${cardsHtml}</div>`;
    }

    _render() {
      const vm = resolveViewModel(this._hass, this._config, this._optimistic);
      if (vm.rooms.length > 0) {
        if (!this._focusedRoomId || !vm.rooms.some((r) => r.room_id === this._focusedRoomId)) {
          const runningFirst = vm.rooms.find((r) => r.available && r.has_purifier && r.is_on);
          this._focusedRoomId = (runningFirst || vm.rooms[0]).room_id;
        }
      }
      const focusedIdx = Math.max(
        0,
        vm.rooms.findIndex((r) => r.room_id === this._focusedRoomId)
      );
      const focusedRoom = vm.rooms[focusedIdx] || null;
      const topStyle = getAirQualityStyle(vm.maxPm25, vm.airRatio);
      const showHeader = Boolean(this._config.show_header);
      const useCompactTopSelector = this._config.layout !== "list" && vm.rooms.length > 0;

      const headerSub = `${vm.runningPurifiers}/${vm.totalPurifiers} 净化中${
        vm.maxCo2 != null ? ` · CO₂ ${vm.maxCo2} ppm` : ""
      }`;

      const headerHtml = showHeader
        ? `
          <div class="header-bar">
            <div class="hub-avatar" style="background:${topStyle.softBg};color:${topStyle.color};">${ICON_WIND}</div>
            <div class="summary-banner">
              <div class="banner-text">
                <div class="banner-title">${escapeHtml(vm.title)}</div>
                <div class="banner-sub">${escapeHtml(headerSub)}</div>
              </div>
              <div class="banner-pill">
                <span class="status-dot" style="background:${topStyle.color};"></span>
                <span>${vm.maxPm25 !== null ? `PM2.5 ${vm.maxPm25}` : escapeHtml(vm.airLabel)}</span>
              </div>
            </div>
          </div>
        `
        : "";

      this.shadowRoot.innerHTML = `
        <style>${STYLES}</style>
        <ha-card>
          ${headerHtml}
          ${
            vm.rooms.length === 0
              ? `<div class="empty-state">尚未检测到 iAir 概览实体，请先在「设置 → 设备与服务」中添加 iAir 集成。</div>`
              : useCompactTopSelector
              ? `
                ${this._renderRoomSelectorStrip(vm, focusedRoom?.room_id)}
                ${this._renderHero(vm, focusedRoom, focusedIdx, false, true)}
                ${this._renderChart(vm)}
              `
              : `
                ${this._renderAutomationBar(vm)}
                ${this._renderRuleEditor(vm)}
                ${this._renderHero(vm, focusedRoom, focusedIdx, true)}
                ${this._renderRoomTiles(vm, focusedRoom?.room_id)}
                ${this._renderChart(vm)}
              `
          }
        </ha-card>
      `;

      this._bindEvents(vm);
    }

    _bindEvents(vm) {
      const root = this.shadowRoot;
      if (!root) return;

      root.querySelectorAll("[data-action]").forEach((el) => {
        el.addEventListener("click", (e) => {
          const action = el.dataset.action;
          if (action !== "focus-room") e.stopPropagation();

          if (action === "focus-room") {
            this._focusedRoomId = el.dataset.room;
            if (this._editorOpen) {
              this._openRuleEditor(vm, el.dataset.room);
            } else {
              this._render();
            }
          } else if (action === "prev-room" || action === "next-room") {
            const idx = vm.rooms.findIndex((r) => r.room_id === this._focusedRoomId);
            const delta = action === "next-room" ? 1 : -1;
            const nextIdx = (idx + delta + vm.rooms.length) % vm.rooms.length;
            this._focusedRoomId = vm.rooms[nextIdx]?.room_id;
            this._render();
          } else if (action === "room-power") {
            const room = vm.rooms.find((r) => r.room_id === el.dataset.room);
            this._toggleRoomPower(vm, room);
          } else if (action === "room-mode") {
            const room = vm.rooms.find((r) => r.room_id === el.dataset.room);
            this._setRoomMode(vm, room, el.dataset.mode);
          } else if (action === "clear-override") {
            this._clearRoomOverride(vm, el.dataset.room);
          } else if (action === "toggle-auto") {
            this._toggleAutomation(vm);
          } else if (action === "toggle-room-auto") {
            const room = vm.rooms.find((r) => r.room_id === el.dataset.room);
            if (room) this._toggleRoomAutomation(vm, room);
          } else if (action === "toggle-editor") {
            if (this._editorOpen) {
              this._editorOpen = false;
              this._render();
            } else {
              this._openRuleEditor(vm, this._focusedRoomId);
            }
          } else if (action === "cancel-editor") {
            this._editorOpen = false;
            this._render();
          } else if (action === "save-editor") {
            if (this._config.layout !== "list" && this._draftRule) {
              this._draftRule.enabled = true;
            }
            this._saveDraftRule(vm);
          } else if (action === "editor-room") {
            this._openRuleEditor(vm, el.dataset.room);
          } else if (action === "draft-toggle-enabled" && this._draftRule) {
            this._draftRule.enabled = !this._draftRule.enabled;
            this._render();
          } else if (action === "draft-preset" && this._draftRule) {
            const p = RULE_PRESETS.find((x) => x.id === el.dataset.preset);
            if (p) {
              this._draftRule = {
                ...this._draftRule,
                ...JSON.parse(JSON.stringify(p.rule)),
              };
              this._render();
            }
          } else if (action === "draft-step" && this._draftRule) {
            const field = el.dataset.field;
            const delta = Number(el.dataset.delta);
            const cur = Number(this._draftRule[field] ?? 0);
            if (field === "pm25_on") {
              this._draftRule.pm25_on = clamp(cur + delta, 15, 250);
              if (this._draftRule.pm25_off >= this._draftRule.pm25_on) {
                this._draftRule.pm25_off = Math.max(0, this._draftRule.pm25_on - 10);
              }
            } else if (field === "pm25_off") {
              this._draftRule.pm25_off = clamp(cur + delta, 0, Math.max(5, this._draftRule.pm25_on - 5));
            } else if (field === "on_delay_minutes") {
              this._draftRule.on_delay_minutes = clamp(cur + delta, 0, 30);
            }
            this._render();
          } else if (action === "draft-clean-action" && this._draftRule) {
            this._draftRule.clean_action = el.dataset.val;
            this._render();
          } else if (action === "draft-add-slot" && this._draftRule) {
            this._draftRule.slots = [
              ...(this._draftRule.slots || []),
              { label: "新时段", start: "12:00", end: "14:00", strategy: "auto_quality", preset: "睡眠" },
            ];
            this._render();
          } else if (action === "draft-del-slot" && this._draftRule) {
            const idx = Number(el.dataset.idx);
            if ((this._draftRule.slots || []).length > 1) {
              this._draftRule.slots.splice(idx, 1);
              this._render();
            }
          } else if (action === "chart-metric") {
            this._chartMetric = el.dataset.val;
            this._render();
          } else if (action === "chart-hours") {
            this._chartHours = Number(el.dataset.val) || 24;
            this._render();
            this._maybeFetchHistory(true);
          } else if (action === "chart-filter") {
            this._chartRoomFilter = el.dataset.val;
            this._render();
          }
        });
      });

      root.querySelectorAll("[data-slot-idx]").forEach((input) => {
        input.addEventListener("change", (e) => {
          if (!this._draftRule) return;
          const idx = Number(input.dataset.slotIdx);
          const field = input.dataset.slotField;
          const slot = this._draftRule.slots?.[idx];
          if (!slot) return;
          slot[field] = e.target.value;
          if (field === "strategy" || field === "preset") {
            slot.label =
              slot.strategy === "off"
                ? "休眠关闭"
                : slot.strategy === "always_on"
                ? `定时${slot.preset}`
                : `${slot.preset}托管`;
          }
          this._render();
        });
      });
    }
  }

  // ---------------------------------------------------------------------------
  // Visual Card Config Editor
  // ---------------------------------------------------------------------------

  class IAirCardEditor extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: "open" });
      this._config = {};
    }

    setConfig(config) {
      this._config = { ...(config || {}) };
      this._render();
    }

    set hass(hass) {
      this._hass = hass;
    }

    _emit(patch) {
      this._config = { ...this._config, ...patch };
      this.dispatchEvent(
        new CustomEvent("config-changed", {
          detail: { config: this._config },
          bubbles: true,
          composed: true,
        })
      );
      this._render();
    }

    _render() {
      const cfg = this._config;
      this.shadowRoot.innerHTML = `
        <style>
          .ed { display:flex; flex-direction:column; gap:12px; padding:8px 0; font-family:inherit; }
          label { display:flex; flex-direction:column; gap:4px; font-size:13px; font-weight:600; }
          input, select { padding:8px 10px; border-radius:10px; border:1px solid var(--divider-color, #ddd); background:var(--card-background-color, #fff); color:var(--primary-text-color, #111); font-size:13px; }
          .row { display:flex; align-items:center; justify-content:space-between; font-size:13px; font-weight:600; }
        </style>
        <div class="ed">
          <label>卡片标题
            <input id="title" value="${escapeHtml(cfg.title || "全屋空气质量")}" />
          </label>
          <label>房间布局
            <select id="layout">
              <option value="grid" ${cfg.layout !== "list" ? "selected" : ""}>双列网格</option>
              <option value="list" ${cfg.layout === "list" ? "selected" : ""}>单列列表</option>
            </select>
          </label>
          <label class="row">显示顶部概览横条
            <input id="show_header" type="checkbox" ${cfg.show_header === true ? "checked" : ""} />
          </label>
          <label class="row">显示智能净化规则栏
            <input id="show_automation" type="checkbox" ${cfg.show_automation !== false ? "checked" : ""} />
          </label>
          <label class="row">显示历史变化曲线
            <input id="show_chart" type="checkbox" ${cfg.show_chart !== false ? "checked" : ""} />
          </label>
        </div>
      `;
      this.shadowRoot.getElementById("title")?.addEventListener("change", (e) => this._emit({ title: e.target.value }));
      this.shadowRoot.getElementById("layout")?.addEventListener("change", (e) => this._emit({ layout: e.target.value }));
      this.shadowRoot.getElementById("show_header")?.addEventListener("change", (e) => this._emit({ show_header: e.target.checked }));
      this.shadowRoot.getElementById("show_automation")?.addEventListener("change", (e) => this._emit({ show_automation: e.target.checked }));
      this.shadowRoot.getElementById("show_chart")?.addEventListener("change", (e) => this._emit({ show_chart: e.target.checked }));
    }
  }

  if (!customElements.get(CARD_TAG)) {
    customElements.define(CARD_TAG, IAirCard);
  }
  if (!customElements.get(EDITOR_TAG)) {
    customElements.define(EDITOR_TAG, IAirCardEditor);
  }

  window.customCards = window.customCards || [];
  if (!window.customCards.some((c) => c.type === CARD_TAG)) {
    window.customCards.push({
      type: CARD_TAG,
      name: "iAir 空气质量与智能净化卡片",
      description: "Neo-Modern Bento 空气质量看板，支持 PM2.5/CO₂/甲醛/滤芯监测与按空气质量+分时段自动控制净化器",
      preview: true,
    });
  }

  window.__IAIR_TEST_HOOKS__ = {
    CARD_VERSION,
    oklchToRgb,
    airQualityRgb,
    getAirQualityStyle,
    buildTimelineSegments,
    buildAirGaugeGeometry,
    resolveViewModel,
    parseHistorySeries,
    buildChartGeometry,
    buildSparklineGeometry,
  };
})();
