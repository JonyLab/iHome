/* iHome Cards — Neo-Modern Bento Lighting Card & iOS Frosted-Glass Bottom Tab Bar */
(() => {
  const CARD_VERSION = "1.2.11";
  const LIGHT_CARD_TAG = "ihome-light-card";
  const NAVBAR_TAG = "ihome-navbar";
  const FLOORPLAN_TAG = "ihome-floorplan-card";
  const DOMAIN = "ihome";

  console.info(
    `%c IHOME-CARDS %c v${CARD_VERSION} `,
    "background:#f5b82e;color:#111318;font-weight:700;padding:2px 6px;border-radius:4px 0 0 4px;",
    "background:#111318;color:#f3f4f6;font-weight:600;padding:2px 6px;border-radius:0 4px 4px 0;"
  );

  // ---------------------------------------------------------------------------
  // Shared Helpers & Luminous Lighting Color System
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
    if (v === null || v === undefined || v === "" || typeof v === "boolean") return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  /**
   * Convert Kelvin (1700K..6500K) to a clean luminous warm-amber -> ivory -> cool-sky RGB accent.
   */
  function kelvinToAccentRgb(kelvin) {
    const k = clamp(safeNumber(kelvin) ?? 3500, 1700, 6500);
    const t = (k - 1700) / (6500 - 1700);
    // Warm candle amber [249, 142, 42] -> Warm sunlit gold [246, 189, 72] -> Crisp sky white-blue [125, 186, 250]
    if (t <= 0.45) {
      const u = t / 0.45;
      return [
        Math.round(249 + (246 - 249) * u),
        Math.round(142 + (189 - 142) * u),
        Math.round(42 + (72 - 42) * u),
      ];
    }
    const u = (t - 0.45) / 0.55;
    return [
      Math.round(246 + (125 - 246) * u),
      Math.round(189 + (186 - 189) * u),
      Math.round(72 + (250 - 72) * u),
    ];
  }

  function getLightAccentRgb(light) {
    if (
      light.is_on &&
      Array.isArray(light.rgb_color) &&
      light.rgb_color.length === 3 &&
      (light.color_mode === "rgb" || light.color_mode === "hs" || light.color_mode === "xy")
    ) {
      return light.rgb_color.map((c) => clamp(Math.round(Number(c) || 0), 0, 255));
    }
    if (light.color_temp_kelvin) {
      return kelvinToAccentRgb(light.color_temp_kelvin);
    }
    return [246, 182, 58]; // default warm sunlit gold
  }

  function kelvinLabel(k) {
    if (!k) return "";
    if (k <= 2400) return "烛光暖";
    if (k <= 3300) return "温馨暖白";
    if (k <= 4500) return "自然中性";
    return "清澈日光";
  }

  const EFFECT_LABELS_ZH = {
    Reading: "阅读",
    Computer: "电脑",
    "Night Reading": "夜间阅读",
    "Anti-blue": "防蓝光",
    "Effective Work": "专注工作",
    Candle: "烛光",
    Twinkle: "闪烁",
  };

  function formatEffectLabel(effect) {
    return EFFECT_LABELS_ZH[effect] || effect;
  }

  const INDICATOR_KWS = [
    "indicator_light",
    "indicator",
    "指示灯",
    "状态灯",
    "背光",
    "backlight",
    "screen_light",
  ];

  function isIndicatorLight(eid, fname = "") {
    const hay = `${eid} ${fname}`.toLowerCase();
    return INDICATOR_KWS.some((kw) => hay.includes(kw));
  }

  function findOverviewState(hass, preferredId, predicate) {
    if (!hass?.states) return null;
    if (preferredId && hass.states[preferredId]) return hass.states[preferredId];
    for (const [eid, st] of Object.entries(hass.states)) {
      if (!eid.startsWith("sensor.") || !st?.attributes) continue;
      if (predicate(eid, st)) return st;
    }
    return null;
  }

  function findThermOverview(hass) {
    return findOverviewState(
      hass,
      "sensor.itherm_overview",
      (_eid, st) =>
        st.attributes.itherm_overview === true ||
        (Array.isArray(st.attributes.rooms) && st.attributes.heating_rooms !== undefined)
    );
  }

  function findAirOverview(hass) {
    return findOverviewState(
      hass,
      "sensor.iair_overview",
      (_eid, st) =>
        st.attributes.iair_overview === true ||
        (Array.isArray(st.attributes.rooms) && st.attributes.max_pm25 !== undefined)
    );
  }

  function findLightsOverview(hass) {
    return findOverviewState(
      hass,
      "sensor.ihome_lights_overview",
      (_eid, st) => Array.isArray(st.attributes.lights)
    );
  }

  function resolveLightsViewModel(hass, config, optimisticMap = new Map()) {
    const now = Date.now();
    const overview = findLightsOverview(hass);
    const attrs = overview?.attributes || {};
    const title = config.title || attrs.title || "全屋灯光";
    const entryId = attrs.entry_id || null;

    let rawLights = [];
    if (Array.isArray(attrs.lights) && attrs.lights.length > 0) {
      rawLights = attrs.lights.map((l) => ({ ...l }));
    } else if (hass?.states) {
      // Standalone zero-config fallback directly from hass.states
      for (const [eid, st] of Object.entries(hass.states)) {
        if (!eid.startsWith("light.")) continue;
        const a = st?.attributes || {};
        const fname = String(a.friendly_name || "");
        if (isIndicatorLight(eid, fname)) continue;
        const modes = (a.supported_color_modes || []).map((m) => String(m).toLowerCase());
        const supportsRgb = modes.some((m) => ["rgb", "rgbw", "rgbww", "hs", "xy"].includes(m));
        const supportsCt = modes.includes("color_temp") || a.min_color_temp_kelvin != null;
        const supportsBri = supportsRgb || supportsCt || modes.includes("brightness") || a.brightness != null;
        const avail = !["unavailable", "unknown", ""].includes(String(st.state || "").toLowerCase());
        const isOn = avail && st.state === "on";
        rawLights.push({
          entity_id: eid,
          name: fname.replace(/\s*(灯光|灯|light)\s*$/i, "").trim() || eid.split(".")[1],
          area: "全屋",
          available: avail,
          is_on: isOn,
          brightness_pct: isOn && a.brightness != null ? Math.max(1, Math.round((a.brightness / 255) * 100)) : isOn ? 100 : 0,
          supports_brightness: supportsBri,
          supports_color_temp: supportsCt,
          supports_rgb: supportsRgb,
          min_kelvin: Number(a.min_color_temp_kelvin) || 2700,
          max_kelvin: Number(a.max_color_temp_kelvin) || 6500,
          color_temp_kelvin: a.color_temp_kelvin ? Number(a.color_temp_kelvin) : null,
          color_mode: a.color_mode || null,
          rgb_color: Array.isArray(a.rgb_color) ? a.rgb_color : null,
          effect: a.effect || null,
          effect_list: Array.isArray(a.effect_list) ? a.effect_list : [],
        });
      }
    }

    const lights = rawLights.map((l) => {
      const opt = optimisticMap.get(l.entity_id);
      if (!opt || now > opt.expiresAt) return l;
      const next = { ...l };
      if (typeof opt.is_on === "boolean") next.is_on = opt.is_on;
      if (typeof opt.brightness_pct === "number") {
        next.brightness_pct = opt.brightness_pct;
        if (opt.brightness_pct > 0) next.is_on = true;
      }
      if (typeof opt.color_temp_kelvin === "number") {
        next.color_temp_kelvin = opt.color_temp_kelvin;
        next.color_mode = "color_temp";
        next.is_on = true;
      }
      if (Array.isArray(opt.rgb_color)) {
        next.rgb_color = opt.rgb_color;
        next.color_mode = "rgb";
        next.is_on = true;
      }
      if (typeof opt.effect === "string") {
        next.effect = opt.effect;
        next.is_on = true;
      }
      return next;
    });

    const onCount = lights.filter((l) => l.available && l.is_on).length;
    const areaMap = new Map();
    for (const l of lights) {
      const area = l.area || "全屋";
      if (!areaMap.has(area)) areaMap.set(area, []);
      areaMap.get(area).push(l);
    }

    return {
      title,
      entryId,
      lights,
      onCount,
      totalCount: lights.length,
      areaGroups: Array.from(areaMap.entries()).map(([area, items]) => ({
        area,
        items,
        onCount: items.filter((x) => x.available && x.is_on).length,
      })),
    };
  }

  const RGB_PRESETS = [
    { name: "日落橙", rgb: [255, 132, 56] },
    { name: "琥珀金", rgb: [255, 188, 66] },
    { name: "蜜桃粉", rgb: [255, 118, 152] },
    { name: "薰衣草", rgb: [164, 128, 255] },
    { name: "海洋蓝", rgb: [64, 156, 255] },
    { name: "森林绿", rgb: [36, 212, 162] },
  ];

  const SCENES = [
    { id: "bright", label: "明亮日光" },
    { id: "cozy", label: "温馨放松" },
    { id: "cinema", label: "观影氛围" },
    { id: "sleep", label: "晚安关灯" },
  ];

  // Minimalist icons
  const ICON_BULB = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/><path d="M9 18h6"/><path d="M10 22h4"/></svg>`;
  const ICON_POWER = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2v10"/><path d="M18.4 6.6a9 9 0 1 1-12.77.04"/></svg>`;
  const ICON_CHEV_L = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg>`;
  const ICON_CHEV_R = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg>`;

  const NAV_ICONS = {
    home: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V19a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9.5"/><path d="M9.5 21v-6a2.5 2.5 0 0 1 5 0v6"/></svg>`,
    heating: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/></svg>`,
    air: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.7 7.7a2.5 2.5 0 1 1 1.8 4.3H2"/><path d="M9.6 4.6A2 2 0 1 1 11 8H2"/><path d="M12.6 19.4A2 2 0 1 0 14 16H2"/></svg>`,
    lights: ICON_BULB,
    more: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/></svg>`,
  };

  // ---------------------------------------------------------------------------
  // 1. Bento Lighting Card (<ihome-light-card>)
  // ---------------------------------------------------------------------------

  const LIGHT_STYLES = `
    :host {
      display: block;
      --ih-card-bg: var(--ha-card-background, var(--card-background-color, #ffffff));
      --ih-sub-bg: var(--secondary-background-color, #f4f5f7);
      --ih-text: var(--primary-text-color, #111318);
      --ih-muted: var(--secondary-text-color, #6b7280);
      --ih-dark-btn: #111318;
      --ih-dark-btn-fg: #ffffff;
      --ih-radius: 22px;
      font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "PingFang SC", "Segoe UI", Roboto, sans-serif;
    }

    @media (prefers-color-scheme: dark) {
      :host(:not(.force-light)) {
        --ih-card-bg: var(--ha-card-background, var(--card-background-color, #1c1f26));
        --ih-sub-bg: var(--secondary-background-color, #252933);
        --ih-text: var(--primary-text-color, #f3f4f6);
        --ih-muted: var(--secondary-text-color, #9ca3af);
        --ih-dark-btn: #f3f4f6;
        --ih-dark-btn-fg: #111318;
      }
    }

    :host(.is-dark) {
      --ih-card-bg: var(--ha-card-background, var(--card-background-color, #1c1f26));
      --ih-sub-bg: var(--secondary-background-color, #252933);
      --ih-text: var(--primary-text-color, #f3f4f6);
      --ih-muted: var(--secondary-text-color, #9ca3af);
      --ih-dark-btn: #f3f4f6;
      --ih-dark-btn-fg: #111318;
    }

    * { box-sizing: border-box; }

    ha-card {
      display: block;
      background: var(--ih-card-bg);
      color: var(--ih-text);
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

    /* Header */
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
      border-radius: 999px;
      background: linear-gradient(
        105deg,
        rgba(249, 178, 52, 0.14) 0%,
        rgba(253, 216, 118, 0.08) 38%,
        rgba(255, 255, 255, 0.0) 64%,
        rgba(125, 186, 250, 0.10) 100%
      );
    }

    .banner-text { min-width: 0; }
    .banner-title {
      font-size: 15px;
      font-weight: 700;
      line-height: 1.2;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .banner-sub {
      margin-top: 2px;
      font-size: 12px;
      font-weight: 550;
      color: var(--ih-muted);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .all-btn {
      padding: 7px 14px;
      border-radius: 999px;
      background: var(--ih-card-bg);
      color: var(--ih-text);
      font-size: 12.5px;
      font-weight: 700;
      flex-shrink: 0;
      transition: transform 0.12s ease;
    }
    .all-btn.active {
      background: var(--ih-dark-btn);
      color: var(--ih-dark-btn-fg);
    }
    .all-btn:active { transform: scale(0.95); }

    /* Mood Scenes Strip */
    .scene-bar {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 6px;
      margin-bottom: 12px;
      padding: 6px;
      border-radius: 18px;
      background: var(--ih-sub-bg);
    }

    .scene-btn {
      padding: 8px 4px;
      border-radius: 13px;
      background: var(--ih-card-bg);
      color: var(--ih-text);
      font-size: 11.5px;
      font-weight: 650;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      transition: transform 0.12s ease;
    }
    .scene-btn:active { transform: scale(0.96); }

    /* Hero Dimmer Card */
    .hero-card {
      background: var(--ih-sub-bg);
      border-radius: var(--ih-radius);
      padding: 16px;
      margin-bottom: 14px;
      display: flex;
      flex-direction: column;
      gap: 12px;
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
      font-size: 16px;
      font-weight: 750;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .nav-btn {
      width: 24px;
      height: 24px;
      border-radius: 50%;
      background: var(--ih-card-bg);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .nav-btn svg { width: 13px; height: 13px; }

    .hero-sub {
      margin-top: 2px;
      font-size: 12px;
      color: var(--ih-muted);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .power-pill {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      padding: 4px 4px 4px 12px;
      border-radius: 999px;
      background: var(--ih-card-bg);
      font-size: 12.5px;
      font-weight: 700;
      flex-shrink: 0;
    }
    .status-dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
    }
    .power-circle {
      width: 30px;
      height: 30px;
      border-radius: 50%;
      background: var(--ih-sub-bg);
      color: var(--ih-muted);
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }
    .power-pill.on .power-circle {
      background: var(--ih-dark-btn);
      color: var(--ih-dark-btn-fg);
    }
    .power-circle svg { width: 15px; height: 15px; }

    /* Tactile Pill Sliders */
    .slider-block {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .slider-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 11.5px;
      font-weight: 650;
      color: var(--ih-muted);
    }
    .slider-val {
      color: var(--ih-text);
      font-variant-numeric: tabular-nums;
      font-weight: 750;
    }

    .pill-slider-wrap {
      position: relative;
      height: 38px;
      border-radius: 999px;
      background: var(--ih-card-bg);
      overflow: hidden;
    }

    .pill-slider-fill {
      position: absolute;
      left: 0;
      top: 0;
      bottom: 0;
      border-radius: 999px;
      pointer-events: none;
      transition: width 0.06s linear;
    }

    .ct-track {
      background: linear-gradient(90deg, #f98e2a 0%, #f8c65a 42%, #fff3d1 66%, #bfe0ff 100%);
      height: 28px;
    }

    .range-input {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      margin: 0;
      opacity: 0;
      cursor: pointer;
    }

    .ct-thumb {
      position: absolute;
      top: 50%;
      width: 22px;
      height: 22px;
      border-radius: 50%;
      background: #ffffff;
      box-shadow: 0 2px 6px rgba(0, 0, 0, 0.25);
      transform: translate(-50%, -50%);
      pointer-events: none;
    }

    /* RGB Swatches & Effects */
    .swatch-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .swatch-btn {
      flex: 1;
      height: 28px;
      border-radius: 999px;
      transition: transform 0.14s ease;
    }
    .swatch-btn:active { transform: scale(0.92); }

    .effect-row {
      display: flex;
      gap: 6px;
      flex-wrap: wrap;
    }
    .effect-chip {
      padding: 5px 10px;
      border-radius: 999px;
      background: var(--ih-card-bg);
      color: var(--ih-muted);
      font-size: 11.5px;
      font-weight: 650;
    }
    .effect-chip.active {
      background: var(--ih-dark-btn);
      color: var(--ih-dark-btn-fg);
    }

    /* Room Groups & Light Tiles */
    .area-section {
      margin-bottom: 12px;
    }
    .area-section:last-child { margin-bottom: 0; }
    .area-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin: 0 2px 8px;
      font-size: 12.5px;
      font-weight: 700;
      color: var(--ih-muted);
    }

    .lights-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 10px;
    }

    .light-tile {
      border-radius: var(--ih-radius);
      padding: 13px;
      display: flex;
      flex-direction: column;
      gap: 8px;
      cursor: pointer;
      transition: transform 0.14s ease;
    }
    .light-tile:active { transform: scale(0.98); }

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
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .tile-icon svg { width: 17px; height: 17px; }

    .tile-power {
      width: 30px;
      height: 30px;
      border-radius: 50%;
      background: var(--ih-card-bg);
      color: var(--ih-muted);
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }
    .tile-power.on {
      background: var(--ih-dark-btn);
      color: var(--ih-dark-btn-fg);
    }
    .tile-power svg { width: 14px; height: 14px; }

    .tile-name {
      font-size: 14.5px;
      font-weight: 750;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .tile-status {
      font-size: 11.5px;
      font-weight: 600;
      color: var(--ih-muted);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .mini-bar {
      margin-top: auto;
      height: 6px;
      border-radius: 999px;
      background: var(--ih-card-bg);
      overflow: hidden;
    }
    .mini-bar-fill {
      height: 100%;
      border-radius: 999px;
      transition: width 0.2s ease;
    }
  `;

  class IHomeLightCard extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: "open" });
      this._config = {};
      this._hass = null;
      this._focusedId = null;
      this._optimistic = new Map();
      this._debounceTimers = new Map();
    }

    static getStubConfig() {
      return { title: "全屋灯光", show_scenes: true };
    }

    setConfig(config) {
      this._config = { show_scenes: true, ...(config || {}) };
      this._render();
    }

    getCardSize() {
      return 6;
    }

    set hass(hass) {
      this._hass = hass;
      this._syncTheme();
      this._render();
    }

    _syncTheme() {
      const dark = Boolean(
        this._hass?.themes?.darkMode ||
          (typeof document !== "undefined" && document.body?.classList?.contains("dark"))
      );
      this.classList.toggle("is-dark", dark);
      this.classList.toggle(
        "force-light",
        !dark && Boolean(this._hass?.themes && this._hass.themes.darkMode === false)
      );
    }

    _callService(domain, service, data) {
      if (this._hass && typeof this._hass.callService === "function") {
        this._hass.callService(domain, service, data);
      }
    }

    _toggleLight(light) {
      if (!light) return;
      const nextOn = !light.is_on;
      this._optimistic.set(light.entity_id, {
        is_on: nextOn,
        brightness_pct: nextOn ? Math.max(20, light.brightness_pct || 80) : 0,
        expiresAt: Date.now() + 3500,
      });
      this._render();
      this._callService("light", nextOn ? "turn_on" : "turn_off", {
        entity_id: light.entity_id,
      });
    }

    _setBrightness(light, pct) {
      const val = clamp(Math.round(pct), 1, 100);
      this._optimistic.set(light.entity_id, {
        ...(this._optimistic.get(light.entity_id) || {}),
        is_on: true,
        brightness_pct: val,
        expiresAt: Date.now() + 3500,
      });
      this._render();
      clearTimeout(this._debounceTimers.get(`bri:${light.entity_id}`));
      this._debounceTimers.set(
        `bri:${light.entity_id}`,
        setTimeout(() => {
          this._callService("light", "turn_on", {
            entity_id: light.entity_id,
            brightness_pct: val,
          });
        }, 120)
      );
    }

    _setKelvin(light, kelvin) {
      const val = clamp(Math.round(kelvin), light.min_kelvin || 1700, light.max_kelvin || 6500);
      this._optimistic.set(light.entity_id, {
        ...(this._optimistic.get(light.entity_id) || {}),
        is_on: true,
        color_temp_kelvin: val,
        expiresAt: Date.now() + 3500,
      });
      this._render();
      clearTimeout(this._debounceTimers.get(`ct:${light.entity_id}`));
      this._debounceTimers.set(
        `ct:${light.entity_id}`,
        setTimeout(() => {
          this._callService("light", "turn_on", {
            entity_id: light.entity_id,
            color_temp_kelvin: val,
          });
        }, 120)
      );
    }

    _setRgb(light, rgb) {
      this._optimistic.set(light.entity_id, {
        is_on: true,
        rgb_color: rgb,
        brightness_pct: Math.max(30, light.brightness_pct || 75),
        expiresAt: Date.now() + 3500,
      });
      this._render();
      this._callService("light", "turn_on", {
        entity_id: light.entity_id,
        rgb_color: rgb,
      });
    }

    _setEffect(light, effect) {
      this._optimistic.set(light.entity_id, {
        is_on: true,
        effect,
        expiresAt: Date.now() + 3500,
      });
      this._render();
      this._callService("light", "turn_on", {
        entity_id: light.entity_id,
        effect,
      });
    }

    _toggleAll(vm) {
      const turnOn = vm.onCount === 0;
      for (const l of vm.lights) {
        if (!l.available) continue;
        this._optimistic.set(l.entity_id, {
          is_on: turnOn,
          brightness_pct: turnOn ? Math.max(40, l.brightness_pct || 80) : 0,
          expiresAt: Date.now() + 3500,
        });
      }
      this._render();
      if (vm.entryId) {
        this._callService(DOMAIN, "set_all_lights", { on: turnOn, entry_id: vm.entryId });
      } else {
        const eids = vm.lights.filter((l) => l.available).map((l) => l.entity_id);
        if (eids.length) this._callService("light", turnOn ? "turn_on" : "turn_off", { entity_id: eids });
      }
    }

    _applyScene(vm, sceneId) {
      if (vm.entryId) {
        this._callService(DOMAIN, "apply_scene", { scene: sceneId, entry_id: vm.entryId });
        return;
      }
      const eids = vm.lights.filter((l) => l.available).map((l) => l.entity_id);
      if (!eids.length) return;
      if (sceneId === "sleep") {
        this._callService("light", "turn_off", { entity_id: eids });
      } else {
        const bri = sceneId === "bright" ? 100 : sceneId === "cozy" ? 65 : 25;
        const k = sceneId === "bright" ? 5000 : sceneId === "cozy" ? 3200 : 2700;
        this._callService("light", "turn_on", { entity_id: eids, brightness_pct: bri, color_temp_kelvin: k });
      }
    }

    _renderHero(vm, light) {
      if (!light) return "";
      const [r, g, b] = getLightAccentRgb(light);
      const accent = `rgb(${r},${g},${b})`;
      const softBg = `rgba(${r},${g},${b},0.16)`;
      const briPct = light.is_on ? clamp(light.brightness_pct || 0, 1, 100) : 0;
      const minK = light.min_kelvin || 2700;
      const maxK = light.max_kelvin || 6500;
      const curK = clamp(light.color_temp_kelvin || Math.round((minK + maxK) / 2), minK, maxK);
      const ctPct = ((curK - minK) / Math.max(1, maxK - minK)) * 100;

      const subParts = [light.area];
      if (light.is_on) {
        if (light.supports_brightness) subParts.push(`亮度 ${briPct}%`);
        if (light.color_mode === "rgb") subParts.push("氛围彩光");
        else if (light.color_temp_kelvin) subParts.push(`${light.color_temp_kelvin}K`);
      } else {
        subParts.push("已关闭");
      }

      const topEffects = (light.effect_list || []).slice(0, 5);

      return `
        <div class="hero-card">
          <div class="hero-top">
            <div class="hero-id">
              <div class="hero-icon" style="background:${light.is_on ? softBg : "var(--ih-card-bg)"};color:${light.is_on ? accent : "var(--ih-muted)"};">${ICON_BULB}</div>
              <div class="hero-name-wrap">
                <div class="hero-name-row">
                  <span class="hero-name">${escapeHtml(light.name)}</span>
                  ${
                    vm.lights.length > 1
                      ? `<button class="nav-btn" data-action="prev-light" aria-label="上一盏灯">${ICON_CHEV_L}</button>
                         <button class="nav-btn" data-action="next-light" aria-label="下一盏灯">${ICON_CHEV_R}</button>`
                      : ""
                  }
                </div>
                <div class="hero-sub">${escapeHtml(subParts.join(" · "))}</div>
              </div>
            </div>
            <button class="power-pill ${light.is_on ? "on" : ""}" data-action="toggle-light" data-eid="${escapeHtml(light.entity_id)}">
              <span>${light.is_on ? "On" : "Off"}</span>
              <span class="status-dot" style="background:${light.is_on ? accent : "var(--ih-muted)"};"></span>
              <span class="power-circle">${ICON_POWER}</span>
            </button>
          </div>

          ${
            light.supports_brightness
              ? `<div class="slider-block">
                  <div class="slider-head">
                    <span>亮度调节</span>
                    <span class="slider-val">${light.is_on ? `${briPct}%` : "已关闭"}</span>
                  </div>
                  <div class="pill-slider-wrap">
                    <div class="pill-slider-fill" style="width:${briPct}%;background:linear-gradient(90deg, rgba(${r},${g},${b},0.45), ${accent});"></div>
                    <input class="range-input" type="range" min="1" max="100" value="${Math.max(1, briPct)}" data-slider="brightness" data-eid="${escapeHtml(light.entity_id)}" aria-label="亮度" />
                  </div>
                </div>`
              : ""
          }

          ${
            light.supports_color_temp
              ? `<div class="slider-block">
                  <div class="slider-head">
                    <span>色温调节</span>
                    <span class="slider-val">${curK}K · ${kelvinLabel(curK)}</span>
                  </div>
                  <div class="pill-slider-wrap ct-track">
                    <span class="ct-thumb" style="left:${clamp(ctPct, 5, 95).toFixed(1)}%;"></span>
                    <input class="range-input" type="range" min="${minK}" max="${maxK}" step="100" value="${curK}" data-slider="kelvin" data-eid="${escapeHtml(light.entity_id)}" aria-label="色温" />
                  </div>
                </div>`
              : ""
          }

          ${
            light.supports_rgb
              ? `<div class="slider-block">
                  <div class="slider-head"><span>氛围彩光</span><span class="slider-val">RGB</span></div>
                  <div class="swatch-row">
                    ${RGB_PRESETS.map(
                      (p) =>
                        `<button class="swatch-btn" style="background:rgb(${p.rgb.join(",")});" data-action="set-rgb" data-eid="${escapeHtml(light.entity_id)}" data-rgb="${p.rgb.join(",")}" title="${p.name}" aria-label="${p.name}"></button>`
                    ).join("")}
                  </div>
                </div>`
              : ""
          }

          ${
            topEffects.length > 0
              ? `<div class="effect-row">
                  ${topEffects
                    .map(
                      (ef) =>
                        `<button class="effect-chip ${light.is_on && light.effect === ef ? "active" : ""}" data-action="set-effect" data-eid="${escapeHtml(light.entity_id)}" data-effect="${escapeHtml(ef)}">${escapeHtml(formatEffectLabel(ef))}</button>`
                    )
                    .join("")}
                </div>`
              : ""
          }
        </div>
      `;
    }

    _render() {
      const vm = resolveLightsViewModel(this._hass, this._config, this._optimistic);
      if (vm.lights.length > 0) {
        if (!this._focusedId || !vm.lights.some((l) => l.entity_id === this._focusedId)) {
          this._focusedId = vm.lights[0].entity_id;
        }
      }
      const focused = vm.lights.find((l) => l.entity_id === this._focusedId) || vm.lights[0] || null;
      const anyOn = vm.onCount > 0;

      const areaSummary = vm.areaGroups
        .filter((g) => g.onCount > 0)
        .map((g) => `${g.area} ${g.onCount}`)
        .join(" · ");
      const headerSub = anyOn
        ? `${vm.onCount}/${vm.totalCount} 已开启${areaSummary ? ` · ${areaSummary}` : ""}`
        : `共 ${vm.totalCount} 盏照明 · 全部关闭`;

      this.shadowRoot.innerHTML = `
        <style>${LIGHT_STYLES}</style>
        <ha-card>
          <div class="header-bar">
            <div class="hub-avatar" style="background:${anyOn ? "rgba(246,182,58,0.18)" : "var(--ih-sub-bg)"};color:${anyOn ? "#f59e0b" : "var(--ih-muted)"};">${ICON_BULB}</div>
            <div class="summary-banner">
              <div class="banner-text">
                <div class="banner-title">${escapeHtml(vm.title)}</div>
                <div class="banner-sub">${escapeHtml(headerSub)}</div>
              </div>
              <button class="all-btn ${anyOn ? "active" : ""}" data-action="toggle-all">${anyOn ? "全关" : "全开"}</button>
            </div>
          </div>

          ${
            this._config.show_scenes !== false && vm.lights.length > 0
              ? `<div class="scene-bar">
                  ${SCENES.map(
                    (s) =>
                      `<button class="scene-btn" data-action="apply-scene" data-scene="${s.id}">${s.label}</button>`
                  ).join("")}
                </div>`
              : ""
          }

          ${this._renderHero(vm, focused)}

          ${vm.areaGroups
            .map(
              (grp) => `
              <div class="area-section">
                <div class="area-header">
                  <span>${escapeHtml(grp.area)}</span>
                  <span>${grp.onCount}/${grp.items.length} 开启</span>
                </div>
                <div class="lights-grid">
                  ${grp.items
                    .map((l) => {
                      const [r, g, b] = getLightAccentRgb(l);
                      const accent = `rgb(${r},${g},${b})`;
                      const isFocused = l.entity_id === focused?.entity_id;
                      const bg = !l.available
                        ? "var(--ih-sub-bg)"
                        : l.is_on
                        ? isFocused
                          ? `rgba(${r},${g},${b},0.22)`
                          : `rgba(${r},${g},${b},0.13)`
                        : "var(--ih-sub-bg)";
                      const status = !l.available
                        ? "离线"
                        : l.is_on
                        ? l.color_mode === "rgb"
                          ? `彩光 · ${l.brightness_pct}%`
                          : l.color_temp_kelvin
                          ? `${l.brightness_pct}% · ${l.color_temp_kelvin}K`
                          : `亮度 ${l.brightness_pct}%`
                        : "已关闭";
                      return `
                        <div class="light-tile" style="background:${bg};" data-action="focus-light" data-eid="${escapeHtml(l.entity_id)}">
                          <div class="tile-top">
                            <div class="tile-icon" style="background:${l.is_on ? accent : "var(--ih-card-bg)"};color:${l.is_on ? "#ffffff" : "var(--ih-muted)"};">${ICON_BULB}</div>
                            <button class="tile-power ${l.is_on ? "on" : ""}" data-action="toggle-light" data-eid="${escapeHtml(l.entity_id)}" aria-label="开关 ${escapeHtml(l.name)}">${ICON_POWER}</button>
                          </div>
                          <div>
                            <div class="tile-name">${escapeHtml(l.name)}</div>
                            <div class="tile-status" ${l.is_on ? `style="color:${accent};"` : ""}>${escapeHtml(status)}</div>
                          </div>
                          <div class="mini-bar">
                            <div class="mini-bar-fill" style="width:${l.is_on ? l.brightness_pct : 0}%;background:${accent};"></div>
                          </div>
                        </div>`;
                    })
                    .join("")}
                </div>
              </div>`
            )
            .join("")}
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
          if (action !== "focus-light") e.stopPropagation();

          if (action === "focus-light") {
            this._focusedId = el.dataset.eid;
            this._render();
          } else if (action === "prev-light" || action === "next-light") {
            const idx = vm.lights.findIndex((l) => l.entity_id === this._focusedId);
            const delta = action === "next-light" ? 1 : -1;
            const next = vm.lights[(idx + delta + vm.lights.length) % vm.lights.length];
            if (next) {
              this._focusedId = next.entity_id;
              this._render();
            }
          } else if (action === "toggle-light") {
            const l = vm.lights.find((x) => x.entity_id === el.dataset.eid);
            this._toggleLight(l);
          } else if (action === "toggle-all") {
            this._toggleAll(vm);
          } else if (action === "apply-scene") {
            this._applyScene(vm, el.dataset.scene);
          } else if (action === "set-rgb") {
            const l = vm.lights.find((x) => x.entity_id === el.dataset.eid);
            const rgb = String(el.dataset.rgb || "").split(",").map(Number);
            if (l && rgb.length === 3) this._setRgb(l, rgb);
          } else if (action === "set-effect") {
            const l = vm.lights.find((x) => x.entity_id === el.dataset.eid);
            if (l) this._setEffect(l, el.dataset.effect);
          }
        });
      });

      root.querySelectorAll("[data-slider]").forEach((input) => {
        input.addEventListener("input", (e) => {
          const l = vm.lights.find((x) => x.entity_id === input.dataset.eid);
          if (!l) return;
          const val = Number(e.target.value);
          if (input.dataset.slider === "brightness") this._setBrightness(l, val);
          else if (input.dataset.slider === "kelvin") this._setKelvin(l, val);
        });
      });
    }
  }

  // ---------------------------------------------------------------------------
  // 2. iOS Frosted-Glass Floating Bottom Tab Bar (<ihome-navbar>)
  // ---------------------------------------------------------------------------

  const DEFAULT_ROUTES = [
    { id: "home", label: "全屋", icon: "home", url: "/lovelace/default_view" },
    { id: "heating", label: "地暖", icon: "heating", url: "/lovelace/heating" },
    { id: "air", label: "空气", icon: "air", url: "/lovelace/air" },
    { id: "lights", label: "灯光", icon: "lights", url: "/lovelace/lights" },
    { id: "more", label: "更多", icon: "more", url: "/lovelace/more" },
  ];

  function resolveTabBadge(hass, routeId) {
    if (!hass?.states) return null;
    if (routeId === "heating") {
      const ov = findThermOverview(hass);
      const heating = safeNumber(ov?.attributes?.heating_rooms) ?? 0;
      const active = safeNumber(ov?.attributes?.active_rooms) ?? 0;
      if (heating > 0) return { color: "#f97316", count: heating };
      if (active > 0) return { color: "#3b82f6", count: null };
    } else if (routeId === "air") {
      const ov = findAirOverview(hass);
      if (!ov) return null;
      if (ov.attributes?.any_alert) return { color: "#f59e0b", count: null };
      const running = safeNumber(ov.attributes?.running_purifiers) ?? 0;
      if (running > 0) return { color: "#17cea9", count: null };
    } else if (routeId === "lights") {
      const ov = findLightsOverview(hass);
      let onCount = safeNumber(ov?.attributes?.on_lights);
      if (onCount === null) {
        onCount = Object.entries(hass.states).filter(
          ([eid, st]) => eid.startsWith("light.") && st.state === "on" && !isIndicatorLight(eid, st.attributes?.friendly_name)
        ).length;
      }
      if (onCount > 0) return { color: "#f5b82e", count: onCount };
    }
    return null;
  }

  function matchActiveRoute(pathname, routes) {
    const clean = (p) => String(p || "").replace(/\/+$/, "") || "/";
    const cur = clean(pathname);
    for (const r of routes) {
      if (clean(r.url) === cur) return r.id;
    }
    // Root /lovelace or /lovelace/0 maps to first route
    if (cur === "/lovelace" || cur === "/lovelace/0") {
      return routes[0]?.id || null;
    }
    for (const r of routes) {
      const seg = clean(r.url).split("/").pop();
      if (seg && cur.endsWith(`/${seg}`)) return r.id;
    }
    return routes[0]?.id || null;
  }

  const NAVBAR_CSS = `
    .ihome-nav-dock {
      position: fixed;
      left: 50%;
      bottom: max(20px, calc(env(safe-area-inset-bottom, 0px) - 14px));
      transform: translateX(-50%);
      z-index: 9;
      width: min(362px, calc(100vw - 40px));
      padding: 4px;
      border-radius: 999px;
      display: grid;
      grid-auto-flow: column;
      grid-auto-columns: 1fr;
      justify-items: center;
      gap: 2px;
      pointer-events: auto;
      background: rgba(255, 255, 255, 0.72);
      backdrop-filter: blur(26px) saturate(190%);
      -webkit-backdrop-filter: blur(26px) saturate(190%);
      box-shadow:
        0 8px 28px rgba(17, 19, 24, 0.11),
        inset 0 0 0 0.75px rgba(255, 255, 255, 0.85),
        0 0 0 0.5px rgba(17, 19, 24, 0.05);
      font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "PingFang SC", sans-serif;
    }

    .ihome-nav-dock.preview-inline {
      position: static;
      transform: none;
      width: min(362px, calc(100% - 16px));
      margin: 0 auto;
    }

    .ihome-nav-dock.is-dark {
      background: rgba(30, 33, 42, 0.74);
      box-shadow:
        0 12px 32px rgba(0, 0, 0, 0.48),
        inset 0 0 0 0.75px rgba(255, 255, 255, 0.14);
    }

    .ihome-nav-tab {
      position: relative;
      width: 100%;
      max-width: 68px;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 2px;
      padding: 6px 4px;
      border-radius: 999px;
      border: none;
      background: transparent;
      color: rgba(17, 19, 24, 0.86);
      cursor: pointer;
      transition: background 0.18s ease, color 0.18s ease, transform 0.12s ease;
      -webkit-tap-highlight-color: transparent;
      font-family: inherit;
    }

    .ihome-nav-dock.is-dark .ihome-nav-tab {
      color: rgba(243, 244, 246, 0.84);
    }

    .ihome-nav-tab:active { transform: scale(0.94); }

    .ihome-nav-tab.active {
      background: rgba(17, 19, 24, 0.08);
      color: #007aff;
    }

    .ihome-nav-dock.is-dark .ihome-nav-tab.active {
      background: rgba(255, 255, 255, 0.14);
      color: #38a3ff;
    }

    .ihome-nav-icon {
      position: relative;
      width: 20px;
      height: 20px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }
    .ihome-nav-icon svg { width: 18px; height: 18px; }

    .ihome-nav-label {
      font-size: 10px;
      font-weight: 650;
      line-height: 1.1;
      letter-spacing: 0.01em;
    }

    .ihome-nav-dot {
      position: absolute;
      top: -1px;
      right: -4px;
      width: 6px;
      height: 6px;
      border-radius: 50%;
    }
  `;

  const ACTIVE_NAVBARS = new Set();
  const HIDE_TABS_STYLE_ID = "ihome-hide-top-tabs";
  let activeFullscreenCard = null;
  let savedStatusBarState = null;
  let lastAppliedBarHex = null;
  let lastAppliedBarText = null;
  let lastNotifiedExternal = false;
  let themeUpdateTimer = null;

  function getInlineStyleProp(el, prop) {
    if (!el?.style) return "";
    if (typeof el.style.getPropertyValue === "function") {
      return el.style.getPropertyValue(prop) || "";
    }
    return prop === "background-color" ? el.style.backgroundColor || "" : "";
  }

  function setInlineStyleProp(el, prop, value) {
    if (!el?.style) return;
    if (typeof el.style.setProperty === "function") {
      if (value) {
        el.style.setProperty(prop, value);
      } else if (typeof el.style.removeProperty === "function") {
        el.style.removeProperty(prop);
      } else {
        el.style.setProperty(prop, "");
      }
    } else if (prop === "background-color") {
      el.style.backgroundColor = value || "";
    }
  }

  function notifyCompanionThemeUpdate(hass) {
    if (themeUpdateTimer && typeof clearTimeout === "function") {
      clearTimeout(themeUpdateTimer);
      themeUpdateTimer = null;
    }
    const ext = hass?.auth?.external;
    if (typeof ext?.fireMessage !== "function") return;
    const send = () => {
      try {
        ext.fireMessage({ type: "theme-update" });
      } catch (_err) {
        // Ignore bridge errors in standalone preview
      }
    };
    send();
    if (typeof setTimeout === "function") {
      themeUpdateTimer = setTimeout(() => {
        themeUpdateTimer = null;
        send();
      }, 60);
      if (themeUpdateTimer && typeof themeUpdateTimer.unref === "function") {
        themeUpdateTimer.unref();
      }
    }
  }

  function syncNativeStatusBarColor(hex, textColor, hass) {
    if (typeof document === "undefined" || !hex) return;
    const hasExt = typeof hass?.auth?.external?.fireMessage === "function";
    if (
      savedStatusBarState &&
      lastAppliedBarHex === hex &&
      lastAppliedBarText === textColor &&
      (lastNotifiedExternal || !hasExt)
    ) {
      return;
    }

    const docEl = document.documentElement || null;
    const bodyEl = document.body || null;
    const haEl = typeof document.querySelector === "function" ? document.querySelector("home-assistant") : null;
    const targets = [docEl, bodyEl, haEl].filter(Boolean);
    const props = ["--app-header-background-color", "--app-header-text-color", "--app-theme-color", "background-color"];

    if (!savedStatusBarState) {
      const styleSnapshots = targets.map((el) => {
        const values = {};
        for (const p of props) values[p] = getInlineStyleProp(el, p);
        return { el, values };
      });
      const existingMetas =
        typeof document.querySelectorAll === "function"
          ? Array.from(document.querySelectorAll('meta[name="theme-color"]') || [])
          : [];
      const metas = existingMetas.map((el) => ({
        el,
        prevContent: typeof el.getAttribute === "function" ? el.getAttribute("content") : el.content ?? null,
        created: false,
      }));
      if (metas.length === 0 && typeof document.createElement === "function" && document.head?.appendChild) {
        const meta = document.createElement("meta");
        if (typeof meta.setAttribute === "function") {
          meta.setAttribute("name", "theme-color");
        } else {
          meta.name = "theme-color";
        }
        document.head.appendChild(meta);
        metas.push({ el: meta, prevContent: null, created: true });
      }
      savedStatusBarState = { styleSnapshots, metas };
    }

    for (const el of targets) {
      setInlineStyleProp(el, "--app-header-background-color", hex);
      setInlineStyleProp(el, "--app-header-text-color", textColor || "#ffffff");
      setInlineStyleProp(el, "--app-theme-color", hex);
    }
    for (const el of [docEl, bodyEl].filter(Boolean)) {
      setInlineStyleProp(el, "background-color", hex);
    }
    for (const entry of savedStatusBarState.metas) {
      if (typeof entry.el?.setAttribute === "function") {
        entry.el.setAttribute("content", hex);
      } else if (entry.el) {
        entry.el.content = hex;
      }
    }

    lastAppliedBarHex = hex;
    lastAppliedBarText = textColor;
    lastNotifiedExternal = hasExt;
    if (hasExt) notifyCompanionThemeUpdate(hass);
  }

  function restoreNativeStatusBarColor(hass) {
    if (themeUpdateTimer && typeof clearTimeout === "function") {
      clearTimeout(themeUpdateTimer);
      themeUpdateTimer = null;
    }
    if (!savedStatusBarState) return;
    const { styleSnapshots, metas } = savedStatusBarState;
    for (const snap of styleSnapshots) {
      for (const [prop, val] of Object.entries(snap.values)) {
        setInlineStyleProp(snap.el, prop, val);
      }
    }
    for (const entry of metas) {
      if (entry.created) {
        if (typeof entry.el?.remove === "function") entry.el.remove();
      } else if (entry.prevContent !== null && entry.prevContent !== undefined) {
        if (typeof entry.el?.setAttribute === "function") {
          entry.el.setAttribute("content", entry.prevContent);
        } else if (entry.el) {
          entry.el.content = entry.prevContent;
        }
      } else if (typeof entry.el?.removeAttribute === "function") {
        entry.el.removeAttribute("content");
      }
    }
    savedStatusBarState = null;
    lastAppliedBarHex = null;
    lastAppliedBarText = null;
    lastNotifiedExternal = false;
    notifyCompanionThemeUpdate(hass);
  }

  function syncFullscreenAndNavbarPortals() {
    if (typeof document === "undefined") return;
    const navPortal = document.getElementById("ihome-navbar-portal");
    const fsPortal = document.getElementById("ihome-fullscreen-portal");
    const hasNav = ACTIVE_NAVBARS.size > 0 && !isHaEditMode();
    const isFs = Boolean(activeFullscreenCard && fsPortal);
    if (navPortal) {
      navPortal.style.cssText =
        isFs && hasNav
          ? "position:fixed;left:0;right:0;bottom:0;z-index:10005;pointer-events:none;"
          : "";
    }
    const fsShell = fsPortal?.shadowRoot?.querySelector?.(".fp-fs-shell");
    if (fsShell) {
      fsShell.classList.toggle("has-navbar", hasNav);
    }
  }

  function findHuiRootShadow() {
    if (typeof document === "undefined") return null;
    try {
      const ha = document.querySelector("home-assistant");
      const main = ha?.shadowRoot?.querySelector("home-assistant-main");
      const panel = main?.shadowRoot?.querySelector("ha-panel-lovelace");
      const huiRoot = panel?.shadowRoot?.querySelector("hui-root");
      return huiRoot?.shadowRoot || null;
    } catch (_err) {
      return null;
    }
  }

  function syncTopTabsVisibility(shouldHide) {
    const root = findHuiRootShadow();
    if (!root) return;
    const existing = root.getElementById ? root.getElementById(HIDE_TABS_STYLE_ID) : root.querySelector?.(`#${HIDE_TABS_STYLE_ID}`);
    if (shouldHide) {
      if (!existing && typeof document !== "undefined") {
        const style = document.createElement("style");
        style.id = HIDE_TABS_STYLE_ID;
        style.textContent = `
          sl-tab-group, ha-tab-group, ha-tabs, paper-tabs {
            visibility: hidden !important;
            opacity: 0 !important;
            pointer-events: none !important;
          }
        `;
        root.appendChild(style);
      }
    } else if (existing && typeof existing.remove === "function") {
      existing.remove();
    }
  }

  function getOrCreatePortal() {
    if (typeof document === "undefined" || !document.body) return null;
    let host = document.getElementById("ihome-navbar-portal");
    if (!host) {
      host = document.createElement("div");
      host.id = "ihome-navbar-portal";
      host.attachShadow({ mode: "open" });
      document.body.appendChild(host);
    }
    return host;
  }

  function isHaEditMode() {
    if (typeof window === "undefined") return false;
    return String(window.location?.search || "").includes("edit=1");
  }

  class IHomeNavbar extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: "open" });
      this._config = {};
      this._hass = null;
      this._connected = false;
      this._onRouteChange = () => this._render();
    }

    static getStubConfig() {
      return { routes: DEFAULT_ROUTES };
    }

    setConfig(config) {
      this._config = {
        routes: Array.isArray(config?.routes) && config.routes.length ? config.routes : DEFAULT_ROUTES,
        preview_inline: Boolean(config?.preview_inline),
        hide_top_tabs: config?.hide_top_tabs !== false,
        active_id: config?.active_id || null,
        ...(config || {}),
      };
      this._render();
    }

    getCardSize() {
      return 1;
    }

    set hass(hass) {
      this._hass = hass;
      this._render();
    }

    connectedCallback() {
      this._connected = true;
      if (!this._config.preview_inline) {
        ACTIVE_NAVBARS.add(this);
      }
      if (typeof window !== "undefined") {
        window.addEventListener("location-changed", this._onRouteChange);
        window.addEventListener("popstate", this._onRouteChange);
      }
      this._render();
    }

    disconnectedCallback() {
      this._connected = false;
      ACTIVE_NAVBARS.delete(this);
      if (typeof window !== "undefined") {
        window.removeEventListener("location-changed", this._onRouteChange);
        window.removeEventListener("popstate", this._onRouteChange);
      }
      if (!this._config.preview_inline && typeof document !== "undefined") {
        // Track live instances via ACTIVE_NAVBARS (document.querySelector cannot pierce HA Shadow DOM!)
        setTimeout(() => {
          if (ACTIVE_NAVBARS.size === 0) {
            const portal = document.getElementById("ihome-navbar-portal");
            if (portal && portal.shadowRoot) portal.shadowRoot.innerHTML = "";
            syncTopTabsVisibility(false);
            syncFullscreenAndNavbarPortals();
          } else {
            const latest = Array.from(ACTIVE_NAVBARS).at(-1);
            if (latest) latest._render();
          }
        }, 80);
      }
    }

    _navigate(route) {
      if (!route?.url) return;
      if (this._config.preview_inline) {
        this._config.active_id = route.id;
        this.dispatchEvent(new CustomEvent("ihome-tab-select", { detail: route, bubbles: true, composed: true }));
        this._render();
        return;
      }
      if (typeof window !== "undefined" && window.history) {
        if (window.location.pathname !== route.url) {
          window.history.pushState(null, "", route.url);
          window.dispatchEvent(new Event("location-changed"));
        }
      }
    }

    _buildDockHtml(isDark, inline) {
      const routes = this._config.routes || DEFAULT_ROUTES;
      const activeId =
        this._config.active_id ||
        matchActiveRoute(typeof window !== "undefined" ? window.location.pathname : "/", routes);

      return `
        <style>${NAVBAR_CSS}</style>
        <nav class="ihome-nav-dock ${isDark ? "is-dark" : ""} ${inline ? "preview-inline" : ""}" aria-label="全屋导航">
          ${routes
            .map((r) => {
              const isActive = r.id === activeId;
              const badge = resolveTabBadge(this._hass, r.id);
              const iconSvg = NAV_ICONS[r.icon] || NAV_ICONS[r.id] || NAV_ICONS.more;
              return `
                <button class="ihome-nav-tab ${isActive ? "active" : ""}" data-route-id="${escapeHtml(r.id)}" aria-current="${isActive ? "page" : "false"}">
                  <span class="ihome-nav-icon">
                    ${iconSvg}
                    ${badge ? `<span class="ihome-nav-dot" style="background:${badge.color};"></span>` : ""}
                  </span>
                  <span class="ihome-nav-label">${escapeHtml(r.label)}</span>
                </button>`;
            })
            .join("")}
        </nav>
      `;
    }

    _bindNavClicks(container) {
      const routes = this._config.routes || DEFAULT_ROUTES;
      container.querySelectorAll("[data-route-id]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const r = routes.find((x) => x.id === btn.dataset.routeId);
          if (r) this._navigate(r);
        });
      });
    }

    _render() {
      const isDark = Boolean(
        this._hass?.themes?.darkMode ||
          (typeof document !== "undefined" && document.body?.classList?.contains("dark"))
      );

      if (this._config.preview_inline) {
        ACTIVE_NAVBARS.delete(this);
        this.shadowRoot.innerHTML = this._buildDockHtml(isDark, true);
        this._bindNavClicks(this.shadowRoot);
        return;
      }

      if (this._connected) {
        ACTIVE_NAVBARS.add(this);
      }

      if (isHaEditMode()) {
        const portal = document.getElementById("ihome-navbar-portal");
        if (portal?.shadowRoot) portal.shadowRoot.innerHTML = "";
        syncTopTabsVisibility(false);
        syncFullscreenAndNavbarPortals();
        this.shadowRoot.innerHTML = `
          <div style="padding:10px 14px;border-radius:16px;background:var(--secondary-background-color,#f4f5f7);color:var(--secondary-text-color,#6b7280);font-size:12px;text-align:center;">
            iHome 底部悬浮 Tab 栏（退出编辑模式后自动固定于屏幕底部）
          </div>
        `;
        return;
      }

      syncTopTabsVisibility(this._config.hide_top_tabs !== false);
      // Render a transparent bottom spacer inside the view so the last card never hides under the floating dock
      this.shadowRoot.innerHTML = `<div style="height:66px;pointer-events:none;"></div>`;
      const portal = getOrCreatePortal();
      if (portal?.shadowRoot) {
        portal.shadowRoot.innerHTML = this._buildDockHtml(isDark, false);
        this._bindNavClicks(portal.shadowRoot);
      }
      syncFullscreenAndNavbarPortals();
    }
  }

  // ---------------------------------------------------------------------------
  // 3. Interactive 2.5D Architectural Home View (<ihome-floorplan-card>)
  // ---------------------------------------------------------------------------

  const FLOORPLAN_ROOMS = [
    {
      id: "主卧",
      match: ["主卧", "master"],
      pin: { x: 25.5, y: 19.5 },
      zoom: { cx: 26.5, cy: 20.5, scale: 2.28, pitch: 22, yaw: 5 },
      heatRect: { x: 11.5, y: 8.5, w: 26.5, h: 22.5 },
      airPoint: { x: 16.5, y: 24.5 },
    },
    {
      id: "儿童房",
      match: ["儿童房", "次卧", "kids"],
      pin: { x: 71.0, y: 24.5 },
      zoom: { cx: 70.5, cy: 27.5, scale: 2.28, pitch: 22, yaw: -6 },
      heatRect: { x: 61.5, y: 17.0, w: 21.0, h: 22.0 },
      airPoint: { x: 66.0, y: 34.0 },
    },
    {
      id: "书房",
      match: ["书房", "study"],
      pin: { x: 27.0, y: 42.5 },
      zoom: { cx: 27.0, cy: 42.0, scale: 2.32, pitch: 23, yaw: 5 },
      heatRect: { x: 12.0, y: 33.5, w: 27.5, h: 17.0 },
      airPoint: { x: 17.5, y: 45.5 },
    },
    {
      id: "客厅",
      match: ["客厅", "living"],
      pin: { x: 29.0, y: 65.5 },
      zoom: { cx: 29.0, cy: 64.5, scale: 2.25, pitch: 24, yaw: 5 },
      heatRect: { x: 13.0, y: 52.5, w: 30.0, h: 26.5 },
      airPoint: null,
    },
  ];

  function computeRoomCameraTransform(room) {
    if (!room || !room.zoom) {
      return {
        scale: 1,
        tx: 0,
        ty: 0,
        pitch: 0,
        yaw: 0,
        invScale: 1,
        css: "rotateX(0deg) rotateY(0deg) scale(1) translate3d(0%, 0%, 0px)",
      };
    }
    const scale = clamp(safeNumber(room.zoom.scale) ?? 2.3, 1.2, 3.0);
    const cx = clamp(safeNumber(room.zoom.cx) ?? 50, 0, 100);
    const cy = clamp(safeNumber(room.zoom.cy) ?? 50, 0, 100);
    const pitch = clamp(safeNumber(room.zoom.pitch) ?? 24, 0, 35);
    const yaw = clamp(safeNumber(room.zoom.yaw) ?? 0, -15, 15);
    // With transform-origin: 50% 50%, clamp translate so 3D perspective pitch never exposes empty stage corners
    const maxShift = 50 * Math.max(0, 1 - 1 / (scale * 0.86));
    const tx = Number(clamp(50 - cx, -maxShift, maxShift).toFixed(2));
    const ty = Number(clamp(50 - cy, -maxShift, maxShift).toFixed(2));
    const invScale = Number((1 / scale).toFixed(4));
    return {
      scale,
      tx,
      ty,
      pitch,
      yaw,
      invScale,
      css: `rotateX(${pitch}deg) rotateY(${yaw}deg) scale(${scale}) translate3d(${tx}%, ${ty}%, 0px)`,
    };
  }

  // Pinpoint fixture positions matching the exact 1024x1024 architectural render
  function resolveLightFixturePos(light) {
    const hay = `${light.entity_id || ""} ${light.name || ""} ${light.area || ""}`.toLowerCase();
    if (hay.includes("color2") || hay.includes("落地灯")) {
      return { x: 23.5, y: 61.5, radius: 19, kind: "floor" };
    }
    if (hay.includes("wy0d02") || hay.includes("轨道灯")) {
      return { x: 29.5, y: 64.0, radius: 28, kind: "ceiling" };
    }
    if (hay.includes("wy0c15") || hay.includes("射灯")) {
      return { x: 29.0, y: 74.5, radius: 18, kind: "spot" };
    }
    if (hay.includes("lamp4") || hay.includes("台灯") || hay.includes("儿童")) {
      return { x: 74.5, y: 35.5, radius: 17, kind: "desk" };
    }
    const room = FLOORPLAN_ROOMS.find((r) => r.match.some((k) => hay.includes(k)));
    return room ? { x: room.pin.x, y: room.pin.y, radius: 22, kind: "generic" } : null;
  }

  function resolveFloorplanState(hass) {
    const thermOv = findThermOverview(hass)?.attributes || {};
    const airOv = findAirOverview(hass)?.attributes || {};
    const ihomeOv = findLightsOverview(hass)?.attributes || {};
    const lightVm = resolveLightsViewModel(hass, {});

    let thermRooms = Array.isArray(thermOv.rooms) ? thermOv.rooms : [];
    // Fallback: if iTherm overview sensor hasn't loaded yet, discover floor-heating climate.* directly
    if (thermRooms.length === 0 && hass?.states) {
      thermRooms = Object.entries(hass.states)
        .filter(([eid, st]) => {
          if (!eid.startsWith("climate.")) return false;
          const attrs = st.attributes || {};
          const hay = `${eid} ${attrs.friendly_name || ""} ${attrs.model || ""}`.toLowerCase();
          return (
            hay.includes("地暖") ||
            hay.includes("wk168") ||
            hay.includes("floor") ||
            hay.includes("underfloor") ||
            hay.includes("温控器")
          );
        })
        .map(([eid, st]) => {
          const attrs = st.attributes || {};
          const mode = String(st.state || "off").toLowerCase();
          const cur = safeNumber(attrs.current_temperature);
          const tgt = safeNumber(attrs.temperature);
          const isOn = mode !== "off" && mode !== "unavailable" && mode !== "unknown";
          const isHeating =
            isOn &&
            (String(attrs.hvac_action || "").toLowerCase() === "heating" ||
              (cur != null && tgt != null && tgt > cur + 0.3));
          return {
            entity_id: eid,
            room_name: attrs.friendly_name || eid.split(".")[1],
            current_temperature: cur,
            target_temperature: tgt,
            is_on: isOn,
            is_heating: isHeating,
          };
        });
    }
    const airRooms = Array.isArray(airOv.rooms) ? airOv.rooms : [];
    const thermEids = new Set(thermRooms.map((t) => t.entity_id).filter(Boolean));

    // Discover AC entities from iHome backend (Area Registry aware) + direct hass.states fallback
    const acList = [];
    const seenAc = new Set();
    if (Array.isArray(ihomeOv.acs)) {
      for (const a of ihomeOv.acs) {
        if (!a?.entity_id || seenAc.has(a.entity_id)) continue;
        seenAc.add(a.entity_id);
        acList.push(a);
      }
    }
    if (hass?.states) {
      for (const [eid, st] of Object.entries(hass.states)) {
        if (!eid.startsWith("climate.") || thermEids.has(eid) || seenAc.has(eid)) continue;
        const attrs = st.attributes || {};
        const fname = String(attrs.friendly_name || "");
        const hay = `${eid} ${fname} ${attrs.model || ""} ${attrs.miot_type || ""}`.toLowerCase();
        if (hay.includes("地暖") || hay.includes("温控器") || hay.includes("floor") || hay.includes("underfloor")) {
          continue;
        }
        const modes = (attrs.hvac_modes || []).map((m) => String(m).toLowerCase());
        const isAc =
          modes.some((m) => m === "cool" || m === "dry" || m === "fan_only") ||
          hay.includes("空调") ||
          hay.includes("air_conditioner") ||
          hay.includes("airconditioner");
        if (!isAc) continue;
        seenAc.add(eid);
        const stateStr = String(st.state || "unavailable").toLowerCase();
        const available = stateStr !== "unavailable" && stateStr !== "unknown" && stateStr !== "none";
        acList.push({
          entity_id: eid,
          name: fname || eid.split(".")[1],
          area: fname || eid.split(".")[1],
          available,
          is_on: available && stateStr !== "off",
          hvac_mode: available ? stateStr : "off",
          hvac_action: attrs.hvac_action ? String(attrs.hvac_action).toLowerCase() : null,
          current_temperature: safeNumber(attrs.current_temperature),
          target_temperature: safeNumber(attrs.temperature),
          fan_mode: attrs.fan_mode || null,
          hvac_modes: modes,
        });
      }
    }

    // Home presence from person.* entities
    const people = [];
    if (hass?.states) {
      for (const [eid, st] of Object.entries(hass.states)) {
        if (!eid.startsWith("person.")) continue;
        people.push({
          entity_id: eid,
          name: st.attributes?.friendly_name || eid.split(".")[1],
          is_home: st.state === "home",
        });
      }
    }

    const matchByName = (list, keys, field = "room_name") =>
      list.find((item) => {
        const text = String(item[field] || "").toLowerCase();
        return keys.some((k) => text.includes(k));
      }) || null;

    const rooms = FLOORPLAN_ROOMS.map((def) => {
      const therm = matchByName(thermRooms, def.match, "room_name");
      const air = matchByName(airRooms, def.match, "room_name");
      const ac =
        acList.find((a) => {
          const hay = `${a.area || ""} ${a.name || ""} ${a.entity_id || ""}`.toLowerCase();
          return def.match.some((k) => hay.includes(k));
        }) || null;
      const lights = lightVm.lights.filter((l) => {
        const area = String(l.area || "").toLowerCase();
        return def.match.some((k) => area.includes(k));
      });
      const temp =
        safeNumber(therm?.current_temperature) ??
        safeNumber(ac?.current_temperature) ??
        safeNumber(air?.temperature) ??
        null;
      return {
        ...def,
        therm,
        air,
        ac,
        lights,
        lightsOn: lights.filter((l) => l.available && l.is_on).length,
        temp,
        pm25: safeNumber(air?.pm25),
        co2: safeNumber(air?.co2),
        needsVentilation: Boolean(air?.needs_ventilation),
        isHeating: Boolean(therm?.is_heating),
        thermOn: Boolean(therm?.is_on),
        acOn: Boolean(ac?.available && ac?.is_on),
        acMode: ac?.hvac_mode || "off",
        purifierOn: Boolean(air?.has_purifier && air?.is_on),
      };
    });

    const fixtures = lightVm.lights
      .map((l) => {
        const pos = resolveLightFixturePos(l);
        return pos ? { light: l, rgb: getLightAccentRgb(l), ...pos } : null;
      })
      .filter(Boolean);

    // Optional outdoor weather entity (e.g., weather.forecast_wo_de_jia) for 3D sky atmosphere
    let weather = null;
    if (hass?.states) {
      const wEntry = Object.entries(hass.states).find(([eid]) => eid.startsWith("weather."));
      if (wEntry) {
        const [, wst] = wEntry;
        weather = {
          state: wst.state,
          temperature: safeNumber(wst.attributes?.temperature),
        };
      }
    }

    return {
      thermEntryId: thermOv.entry_id || null,
      airEntryId: airOv.entry_id || null,
      avgTemp: safeNumber(thermOv.average_current_temperature),
      heatingCount: safeNumber(thermOv.heating_rooms) ?? 0,
      maxPm25: safeNumber(airOv.max_pm25),
      runningPurifiers: safeNumber(airOv.running_purifiers) ?? 0,
      acsOn: acList.filter((a) => a.available && a.is_on).length,
      lightsOn: lightVm.onCount,
      totalLights: lightVm.totalCount,
      people,
      rooms,
      fixtures,
      weather,
    };
  }

  const FLOORPLAN_STYLES = `
    :host {
      display: block;
      --fp-card-bg: var(--ha-card-background, var(--card-background-color, #ffffff));
      --fp-sub-bg: var(--secondary-background-color, #f4f5f7);
      --fp-text: var(--primary-text-color, #111318);
      --fp-muted: var(--secondary-text-color, #6b7280);
      --fp-dark-btn: #111318;
      --fp-dark-btn-fg: #ffffff;
      --fp-glass: rgba(255, 255, 255, 0.80);
      --fp-glass-border: rgba(255, 255, 255, 0.85);
      font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "PingFang SC", sans-serif;
    }

    @media (prefers-color-scheme: dark) {
      :host(:not(.force-light)) {
        --fp-card-bg: var(--ha-card-background, var(--card-background-color, #1c1f26));
        --fp-sub-bg: var(--secondary-background-color, #252933);
        --fp-text: var(--primary-text-color, #f3f4f6);
        --fp-muted: var(--secondary-text-color, #9ca3af);
        --fp-dark-btn: #f3f4f6;
        --fp-dark-btn-fg: #111318;
        --fp-glass: rgba(24, 27, 34, 0.78);
        --fp-glass-border: rgba(255, 255, 255, 0.14);
      }
    }

    :host(.is-dark) {
      --fp-card-bg: var(--ha-card-background, var(--card-background-color, #1c1f26));
      --fp-sub-bg: var(--secondary-background-color, #252933);
      --fp-text: var(--primary-text-color, #f3f4f6);
      --fp-muted: var(--secondary-text-color, #9ca3af);
      --fp-dark-btn: #f3f4f6;
      --fp-dark-btn-fg: #111318;
      --fp-glass: rgba(24, 27, 34, 0.78);
      --fp-glass-border: rgba(255, 255, 255, 0.14);
    }

    * { box-sizing: border-box; }

    ha-card {
      display: block;
      background: var(--fp-card-bg);
      color: var(--fp-text);
      border: none;
      box-shadow: none;
      border-radius: 26px;
      padding: 14px;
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

    /* Top Header & Presence Row */
    .fp-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin-bottom: 10px;
    }

    .fp-title-wrap { min-width: 0; }
    .fp-title {
      font-size: 16px;
      font-weight: 750;
      letter-spacing: -0.01em;
    }
    .fp-summary {
      margin-top: 2px;
      font-size: 11.5px;
      color: var(--fp-muted);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .presence-row {
      display: flex;
      align-items: center;
      gap: 5px;
      flex-shrink: 0;
    }
    .person-pill {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 4px 8px;
      border-radius: 999px;
      background: var(--fp-sub-bg);
      font-size: 11px;
      font-weight: 650;
      color: var(--fp-muted);
    }
    .person-pill.home { color: var(--fp-text); }
    .dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      flex-shrink: 0;
    }

    /* Layer Switcher Bar */
    .fp-controls {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin-bottom: 10px;
    }

    .layer-seg {
      flex: 1;
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 3px;
      padding: 3px;
      border-radius: 999px;
      background: var(--fp-sub-bg);
    }
    .layer-btn {
      padding: 6px 4px;
      border-radius: 999px;
      font-size: 11.5px;
      font-weight: 650;
      color: var(--fp-muted);
      transition: all 0.16s ease;
    }
    .layer-btn.active {
      background: var(--fp-card-bg);
      color: var(--fp-text);
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.08);
    }

    .scene-toggle {
      width: 34px;
      height: 34px;
      border-radius: 50%;
      background: var(--fp-sub-bg);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 14px;
      flex-shrink: 0;
    }

    /* 2.5D -> 3D Perspective Flyover Canvas */
    .fp-stage {
      position: relative;
      width: 100%;
      aspect-ratio: 1 / 1;
      border-radius: 22px;
      overflow: hidden;
      background: #e5e7eb;
      user-select: none;
      perspective: 820px;
      perspective-origin: 50% 48%;
    }
    .fp-stage.night { background: #14171f; }

    .fp-stage::after {
      content: "";
      position: absolute;
      inset: 0;
      border-radius: 22px;
      pointer-events: none;
      z-index: 6;
      opacity: 0;
      transition: opacity 0.45s ease;
      box-shadow: inset 0 0 46px rgba(0, 0, 0, 0.24);
    }
    .fp-stage.zoomed::after { opacity: 1; }
    .fp-stage.night.zoomed::after {
      box-shadow: inset 0 0 58px rgba(0, 0, 0, 0.56);
    }

    .fp-camera {
      position: absolute;
      inset: 0;
      transform-origin: 50% 50%;
      transform-style: preserve-3d;
      transition: transform 0.65s cubic-bezier(0.22, 1, 0.36, 1);
      will-change: transform;
    }

    .fp-hit-zone {
      position: absolute;
      border-radius: 14px;
      background: transparent;
      z-index: 2;
    }

    .fp-back-btn {
      position: absolute;
      top: 10px;
      left: 10px;
      z-index: 8;
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 6px 12px;
      border-radius: 999px;
      background: var(--fp-glass);
      backdrop-filter: blur(16px) saturate(180%);
      -webkit-backdrop-filter: blur(16px) saturate(180%);
      box-shadow: 0 4px 14px rgba(0, 0, 0, 0.16), inset 0 0 0 0.75px var(--fp-glass-border);
      color: var(--fp-text);
      font-size: 12px;
      font-weight: 700;
      transition: transform 0.12s ease;
    }
    .fp-back-btn:active { transform: scale(0.95); }

    .fp-zoom-badge {
      position: absolute;
      top: 10px;
      right: 10px;
      z-index: 8;
      padding: 6px 10px;
      border-radius: 999px;
      background: var(--fp-glass);
      backdrop-filter: blur(16px) saturate(180%);
      -webkit-backdrop-filter: blur(16px) saturate(180%);
      box-shadow: 0 4px 14px rgba(0, 0, 0, 0.14), inset 0 0 0 0.75px var(--fp-glass-border);
      color: var(--fp-muted);
      font-size: 11px;
      font-weight: 650;
      pointer-events: none;
    }

    .fp-img {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: cover;
      pointer-events: none;
      transition: opacity 0.35s ease;
    }

    .fp-fx-layer {
      position: absolute;
      inset: 0;
      pointer-events: none;
      overflow: hidden;
    }

    @keyframes fpBreathe {
      0%, 100% { opacity: 0.62; transform: scale(1); }
      50% { opacity: 0.92; transform: scale(1.03); }
    }

    @keyframes fpRipple {
      0% { transform: translate(-50%, -50%) scale(0.7); opacity: 0.85; }
      100% { transform: translate(-50%, -50%) scale(1.9); opacity: 0; }
    }

    .heat-aura {
      position: absolute;
      border-radius: 18px;
      background: radial-gradient(circle at center, rgba(249, 115, 22, 0.34) 0%, rgba(251, 146, 60, 0.16) 55%, rgba(249, 115, 22, 0) 100%);
      animation: fpBreathe 3.6s ease-in-out infinite;
    }

    .light-bloom {
      position: absolute;
      border-radius: 50%;
      transform: translate(-50%, -50%);
      transition: opacity 0.3s ease;
      filter: blur(8px);
    }

    .air-ripple {
      position: absolute;
      width: 26px;
      height: 26px;
      border-radius: 50%;
      border: 2px solid rgba(23, 206, 169, 0.78);
      animation: fpRipple 2.8s ease-out infinite;
    }
    .air-ripple.warn {
      border-color: rgba(245, 158, 11, 0.88);
    }

    /* Floating Glass Room Pins */
    .room-pin {
      position: absolute;
      transform: translate(-50%, -50%) scale(var(--inv-scale, 1));
      padding: 4px 7px;
      border-radius: 12px;
      background: var(--fp-glass);
      backdrop-filter: blur(14px) saturate(160%);
      -webkit-backdrop-filter: blur(14px) saturate(160%);
      box-shadow: 0 4px 14px rgba(0, 0, 0, 0.14), inset 0 0 0 0.75px var(--fp-glass-border);
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 1.5px;
      min-width: 58px;
      transition: transform 0.2s ease, opacity 0.25s ease, box-shadow 0.15s ease;
      z-index: 3;
    }
    .room-pin.dimmed {
      opacity: 0;
      pointer-events: none;
    }
    .room-pin:active { transform: translate(-50%, -50%) scale(calc(var(--inv-scale, 1) * 0.94)); }
    .room-pin.selected {
      box-shadow: 0 6px 18px rgba(0, 122, 255, 0.28), inset 0 0 0 1.6px #007aff;
    }
    :host(.is-dark) .room-pin.selected {
      box-shadow: 0 6px 18px rgba(56, 163, 255, 0.32), inset 0 0 0 1.6px #38a3ff;
    }

    .pin-top {
      display: flex;
      align-items: center;
      gap: 3px;
      font-size: 10.5px;
      font-weight: 750;
      line-height: 1.1;
      white-space: nowrap;
    }
    .pin-dots {
      display: inline-flex;
      gap: 2px;
      align-items: center;
    }
    .pin-dot {
      width: 4.5px;
      height: 4.5px;
      border-radius: 50%;
    }
    .pin-val {
      font-size: 9.5px;
      font-weight: 650;
      color: var(--fp-muted);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
      line-height: 1.1;
    }

    /* Direct Tappable Lamp Hotspots (3D elevated billboards with parallax depth!) */
    .lamp-pin {
      position: absolute;
      transform: translate(-50%, -50%) translateZ(var(--pin-z, 0px)) rotateX(var(--pin-rx, 0deg)) rotateY(var(--pin-ry, 0deg)) scale(var(--inv-scale, 1));
      padding: 5px 9px;
      border-radius: 999px;
      background: var(--fp-glass);
      backdrop-filter: blur(12px);
      -webkit-backdrop-filter: blur(12px);
      box-shadow: 0 8px 18px rgba(0, 0, 0, 0.28), inset 0 0 0 1px var(--fp-glass-border);
      display: inline-flex;
      align-items: center;
      gap: 4px;
      color: var(--fp-muted);
      font-size: 10.5px;
      font-weight: 700;
      white-space: nowrap;
      z-index: 4;
      transition: transform 0.2s ease;
    }
    .lamp-pin.compact {
      width: 28px;
      height: 28px;
      padding: 0;
      justify-content: center;
    }
    .lamp-pin:active { transform: translate(-50%, -50%) translateZ(var(--pin-z, 0px)) rotateX(var(--pin-rx, 0deg)) rotateY(var(--pin-ry, 0deg)) scale(calc(var(--inv-scale, 1) * 0.92)); }
    .lamp-pin svg { width: 13px; height: 13px; flex-shrink: 0; }

    /* Interactive Room Quick-Control Drawer */
    .room-drawer {
      margin-top: 12px;
      padding: 13px;
      border-radius: 20px;
      background: var(--fp-sub-bg);
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .drawer-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .drawer-title {
      font-size: 15px;
      font-weight: 750;
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .drawer-badges {
      display: flex;
      gap: 5px;
      flex-wrap: wrap;
    }
    .mini-tag {
      padding: 3px 8px;
      border-radius: 999px;
      font-size: 10.5px;
      font-weight: 650;
      background: var(--fp-card-bg);
      color: var(--fp-muted);
    }

    .ctrl-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 9px 11px;
      border-radius: 15px;
      background: var(--fp-card-bg);
    }
    .ctrl-info {
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 1px;
    }
    .ctrl-name {
      font-size: 12.5px;
      font-weight: 700;
    }
    .ctrl-sub {
      font-size: 11px;
      color: var(--fp-muted);
      font-variant-numeric: tabular-nums;
    }
    .ctrl-actions {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-shrink: 0;
    }

    .step-btn {
      width: 28px;
      height: 28px;
      border-radius: 50%;
      background: var(--fp-sub-bg);
      font-size: 15px;
      font-weight: 700;
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }
    .step-val {
      min-width: 42px;
      text-align: center;
      font-size: 13.5px;
      font-weight: 750;
      font-variant-numeric: tabular-nums;
    }

    .mode-pills {
      display: flex;
      gap: 4px;
    }
    .chip-btn {
      padding: 5px 9px;
      border-radius: 999px;
      background: var(--fp-sub-bg);
      color: var(--fp-muted);
      font-size: 11px;
      font-weight: 650;
    }
    .chip-btn.active {
      background: var(--fp-dark-btn);
      color: var(--fp-dark-btn-fg);
    }

    .pwr-btn {
      width: 30px;
      height: 30px;
      border-radius: 50%;
      background: var(--fp-sub-bg);
      color: var(--fp-muted);
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }
    .pwr-btn.on {
      background: var(--fp-dark-btn);
      color: var(--fp-dark-btn-fg);
    }
    .pwr-btn svg { width: 14px; height: 14px; }

    .light-chips {
      display: flex;
      gap: 6px;
      flex-wrap: wrap;
    }
    .light-chip {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 7px 11px;
      border-radius: 999px;
      background: var(--fp-card-bg);
      font-size: 12px;
      font-weight: 650;
      color: var(--fp-muted);
      transition: transform 0.12s ease;
    }
    .light-chip:active { transform: scale(0.95); }
    .fp-webgl-host {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      z-index: 1;
    }

    .fp-overlay-slot {
      position: absolute;
      inset: 0;
      pointer-events: none;
      z-index: 5;
    }

    .fp-overlay-slot > button {
      pointer-events: auto;
    }

    .fp-hud-slot {
      position: absolute;
      inset: 0;
      pointer-events: none;
      z-index: 8;
    }
    .fp-hud-slot button { pointer-events: auto; }

    .fp-weather-hud {
      position: absolute;
      top: 10px;
      left: 10px;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 5px 10px;
      border-radius: 999px;
      background: rgba(15, 23, 42, 0.34);
      backdrop-filter: blur(14px);
      -webkit-backdrop-filter: blur(14px);
      box-shadow: inset 0 0 0 0.75px rgba(255, 255, 255, 0.22);
      color: #ffffff;
      font-size: 11px;
      font-weight: 650;
      font-variant-numeric: tabular-nums;
    }

    .fp-mood-bar {
      position: absolute;
      top: 10px;
      right: 10px;
      display: inline-flex;
      gap: 3px;
      padding: 3px;
      border-radius: 999px;
      background: rgba(15, 23, 42, 0.34);
      backdrop-filter: blur(14px);
      -webkit-backdrop-filter: blur(14px);
      box-shadow: inset 0 0 0 0.75px rgba(255, 255, 255, 0.2);
    }

    .fp-mood-btn {
      padding: 4px 8px;
      border-radius: 999px;
      color: rgba(255, 255, 255, 0.78);
      font-size: 10.5px;
      font-weight: 650;
      transition: background 0.16s ease, color 0.16s ease;
    }
    .fp-mood-btn.active {
      background: rgba(255, 255, 255, 0.92);
      color: #111318;
    }

    .fp-hint-pill {
      position: absolute;
      bottom: 10px;
      left: 50%;
      transform: translateX(-50%);
      padding: 4px 10px;
      border-radius: 999px;
      background: rgba(15, 23, 42, 0.32);
      backdrop-filter: blur(12px);
      -webkit-backdrop-filter: blur(12px);
      color: rgba(255, 255, 255, 0.84);
      font-size: 10px;
      font-weight: 600;
      white-space: nowrap;
      pointer-events: none;
    }

    .mode-pill-mini {
      padding: 6px 10px;
      border-radius: 999px;
      background: var(--fp-sub-bg);
      color: var(--fp-text);
      font-size: 11px;
      font-weight: 700;
      flex-shrink: 0;
    }

    .fp-25d-layer {
      position: absolute;
      inset: 0;
      z-index: 2;
    }

    .light-chip.on {
      color: var(--fp-text);
      box-shadow: inset 0 0 0 1.4px rgba(245, 184, 46, 0.55);
    }

    /* Fullscreen Trigger Button (bottom-right of stage) */
    .fp-fs-btn {
      position: absolute;
      right: 10px;
      bottom: 10px;
      width: 32px;
      height: 32px;
      border-radius: 50%;
      background: rgba(15, 23, 42, 0.36);
      backdrop-filter: blur(14px) saturate(160%);
      -webkit-backdrop-filter: blur(14px) saturate(160%);
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.22), inset 0 0 0 0.75px rgba(255, 255, 255, 0.24);
      color: #ffffff;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      transition: transform 0.14s ease, background 0.16s ease;
    }
    .fp-fs-btn:active { transform: scale(0.92); }
    .fp-fs-btn svg { width: 15px; height: 15px; }

    /* Fullscreen Portal Layout (100vw x 100dvh edge-to-edge on iOS / Android / Desktop) */
    .fp-fs-shell {
      position: fixed;
      inset: 0;
      width: 100vw;
      height: 100dvh;
      overflow: hidden;
      background: var(--fp-fs-bg, #09101c);
      container-type: inline-size;
      font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "PingFang SC", sans-serif;
      color: var(--fp-text);
    }

    .fp-fs-stage-slot {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
    }

    .fp-stage.is-fullscreen {
      width: 100%;
      height: 100%;
      aspect-ratio: auto;
      border-radius: 0;
    }

    .fp-fs-topbar {
      position: absolute;
      top: max(14px, env(safe-area-inset-top));
      left: 14px;
      right: 14px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
      pointer-events: none;
    }
    .fp-fs-topbar .fp-weather-hud,
    .fp-fs-topbar .fp-back-btn,
    .fp-fs-topbar .fp-mood-bar {
      position: static;
    }
    .fp-fs-left {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      order: 1;
      pointer-events: auto;
    }
    .fp-fs-mood-wrap {
      order: 2;
      margin-left: auto;
      pointer-events: auto;
    }
    .fp-fs-actions {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      order: 3;
      pointer-events: auto;
    }
    @media (max-width: 560px) {
      .fp-fs-left { order: 1; }
      .fp-fs-actions { order: 2; margin-left: auto; }
      .fp-fs-mood-wrap {
        order: 3;
        flex-basis: 100%;
        margin-left: 0;
        display: flex;
        justify-content: flex-start;
        pointer-events: none;
      }
      .fp-fs-mood-wrap .fp-mood-bar { pointer-events: auto; }
    }
    @container (max-width: 560px) {
      .fp-fs-left { order: 1; }
      .fp-fs-actions { order: 2; margin-left: auto; }
      .fp-fs-mood-wrap {
        order: 3;
        flex-basis: 100%;
        margin-left: 0;
        display: flex;
        justify-content: flex-start;
        pointer-events: none;
      }
      .fp-fs-mood-wrap .fp-mood-bar { pointer-events: auto; }
    }

    .fp-fs-glass-pill {
      height: 29px;
      padding: 0 10px;
      border-radius: 999px;
      background: rgba(15, 23, 42, 0.36);
      backdrop-filter: blur(14px);
      -webkit-backdrop-filter: blur(14px);
      box-shadow: inset 0 0 0 0.75px rgba(255, 255, 255, 0.22);
      color: #ffffff;
      font-size: 11px;
      font-weight: 700;
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }

    .fp-fs-close-btn {
      width: 30px;
      height: 30px;
      border-radius: 50%;
      background: rgba(15, 23, 42, 0.42);
      backdrop-filter: blur(14px);
      -webkit-backdrop-filter: blur(14px);
      box-shadow: inset 0 0 0 0.75px rgba(255, 255, 255, 0.24);
      color: #ffffff;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      transition: transform 0.14s ease;
    }
    .fp-fs-close-btn:active { transform: scale(0.92); }
    .fp-fs-close-btn svg { width: 15px; height: 15px; }

    .fp-fs-bottom-panel {
      position: absolute;
      left: 50%;
      transform: translateX(-50%);
      bottom: max(14px, env(safe-area-inset-bottom));
      width: min(calc(100% - 24px), 420px);
      z-index: 12;
      pointer-events: auto;
    }

    .fp-fs-shell.has-navbar .fp-fs-bottom-panel {
      bottom: calc(max(20px, calc(env(safe-area-inset-bottom, 0px) - 14px)) + 63px);
    }

    .fp-fs-bottom-panel.is-collapsed {
      width: min(362px, calc(100vw - 40px));
    }

    .fp-fs-dock {
      border-radius: 24px;
      padding: 10px 12px;
      max-height: calc(100dvh - 210px);
      overflow-y: auto;
      background: var(--fp-glass);
      backdrop-filter: blur(22px) saturate(180%);
      -webkit-backdrop-filter: blur(22px) saturate(180%);
      box-shadow: 0 12px 32px rgba(0, 0, 0, 0.24), inset 0 0 0 0.75px var(--fp-glass-border);
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .fp-fs-dock.collapsed {
      border-radius: 999px;
      padding: 4px 5px;
      max-height: none;
      overflow: visible;
    }

    .fp-fs-dock-bar {
      display: flex;
      align-items: center;
      gap: 6px;
    }

    .fp-fs-dock .layer-seg {
      background: rgba(128, 128, 128, 0.14);
    }

    .fp-fs-dock.collapsed .layer-seg {
      background: transparent;
      padding: 0;
    }

    .fp-fs-dock .room-drawer {
      margin-top: 0;
      padding: 0;
      background: transparent;
    }

    .fp-fs-collapse-btn {
      height: 28px;
      padding: 0 10px;
      border-radius: 999px;
      background: rgba(128, 128, 128, 0.16);
      color: var(--fp-text);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 3px;
      flex-shrink: 0;
      font-size: 11px;
      font-weight: 700;
      white-space: nowrap;
    }

    .fp-stage-placeholder {
      width: 100%;
      aspect-ratio: 1 / 1;
      border-radius: 22px;
      background: var(--fp-sub-bg);
      display: flex;
      align-items: center;
      justify-content: center;
      color: var(--fp-muted);
      font-size: 12.5px;
      font-weight: 600;
    }

    /* Xiaomi Smart Home Seamless One-Piece Frosted Glass Status Pills */
    .mi-callout {
      position: absolute;
      transform: translate(-50%, -100%);
      display: inline-flex;
      align-items: center;
      gap: 5px;
      height: 25px;
      padding: 0 10px;
      border-radius: 999px;
      background: rgba(20, 27, 40, 0.76);
      backdrop-filter: blur(16px) saturate(160%);
      -webkit-backdrop-filter: blur(16px) saturate(160%);
      box-shadow: 0 6px 18px rgba(0, 0, 0, 0.28), inset 0 0 0 0.75px rgba(255, 255, 255, 0.20);
      color: #f8fafc;
      font-size: 10.5px;
      font-weight: 650;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
      z-index: 4;
      transition: transform 0.16s ease, opacity 0.22s ease;
    }
    .mi-callout:active { transform: translate(-50%, -100%) scale(0.94); }
    .mi-callout.warn {
      background: rgba(96, 42, 14, 0.82);
      box-shadow: 0 6px 18px rgba(245, 158, 11, 0.28), inset 0 0 0 0.85px rgba(251, 191, 36, 0.44);
    }
    .mi-callout svg { width: 12px; height: 12px; flex-shrink: 0; }

    /* Xiaomi Circular Luminous Arc-Ring Device Gauge (light brightness / room temp) */
    .mi-ring-wrap {
      position: absolute;
      transform: translate(-50%, -50%);
      display: inline-flex;
      flex-direction: column;
      align-items: center;
      gap: 3px;
      background: transparent;
      z-index: 5;
      transition: transform 0.16s ease, opacity 0.22s ease;
    }
    .mi-ring-wrap:active { transform: translate(-50%, -50%) scale(0.93); }
    .mi-ring {
      position: relative;
      width: 42px;
      height: 42px;
      border-radius: 50%;
      background: rgba(20, 27, 40, 0.78);
      backdrop-filter: blur(14px) saturate(160%);
      -webkit-backdrop-filter: blur(14px) saturate(160%);
      box-shadow: 0 6px 18px rgba(0, 0, 0, 0.34), inset 0 0 0 0.75px rgba(255, 255, 255, 0.16);
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .mi-ring.compact { width: 38px; height: 38px; }
    .mi-ring svg.ring-svg {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      transform: rotate(135deg);
    }
    .mi-ring-val {
      font-size: 10.5px;
      font-weight: 750;
      color: #ffffff;
      font-variant-numeric: tabular-nums;
      line-height: 1;
      margin-top: -3px;
      letter-spacing: -0.02em;
    }
    .mi-ring-ico {
      position: absolute;
      bottom: 3px;
      left: 50%;
      transform: translateX(-50%);
      width: 10px;
      height: 10px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }
    .mi-ring-ico svg { width: 10px; height: 10px; }
    .mi-ring-label {
      padding: 2px 7px;
      border-radius: 999px;
      background: rgba(18, 24, 36, 0.74);
      backdrop-filter: blur(10px);
      -webkit-backdrop-filter: blur(10px);
      color: rgba(255, 255, 255, 0.92);
      font-size: 9.5px;
      font-weight: 650;
      white-space: nowrap;
      box-shadow: inset 0 0 0 0.6px rgba(255, 255, 255, 0.16);
    }

    /* Clean 1-line 4-room Switcher Strip inside Bottom Drawer (fits 100% on 360px+ without clipping!) */
    .room-strip {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 5px;
      margin-bottom: 2px;
    }
    .room-chip {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 4px;
      padding: 6px 4px;
      border-radius: 999px;
      background: var(--fp-card-bg);
      color: var(--fp-muted);
      font-size: 11.5px;
      font-weight: 650;
      white-space: nowrap;
      transition: background 0.16s ease, color 0.16s ease, transform 0.12s ease;
    }
    .room-chip:active { transform: scale(0.95); }
    .room-chip.active {
      background: var(--fp-dark-btn);
      color: var(--fp-dark-btn-fg);
    }
    .room-chip .chip-dots {
      display: inline-flex;
      gap: 2.5px;
      align-items: center;
    }
    .room-chip .chip-dot {
      width: 4.5px;
      height: 4.5px;
      border-radius: 50%;
    }
  `;

  const ICON_EXPAND = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>`;
  const ICON_SHRINK = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polyline points="4 14 10 14 10 20"/><polyline points="20 10 14 10 14 4"/><line x1="14" y1="10" x2="21" y2="3"/><line x1="3" y1="21" x2="10" y2="14"/></svg>`;
  const ICON_CLOSE = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`;
  const ICON_LEAF = `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M17 8C8 10 5.9 16.17 3.82 21.34l1.89.66.95-2.3c.48.17.98.3 1.34.3C19 20 22 3 22 3c-1 2-8 2.25-13 3.25S2 11.5 2 13.5s1.75 3.75 1.75 3.75C7 8 17 8 17 8Z"/></svg>`;
  const ICON_FLAME_SM = `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2c.5 4.2-3 6.2-3 10.2 0 2.1 1.4 3.8 3.3 3.8 2.1 0 3.7-1.7 3.7-4.1 0-1.6-.6-3.1-1.6-4.4 2.8 1.4 4.6 4.1 4.6 7.3 0 4-3.1 7.2-7 7.2s-7-3.2-7-7.2c0-4.4 2.9-8.1 7-12.8Z"/></svg>`;
  const ICON_WARN_SM = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`;
  const ICON_SUN_SM = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>`;
  const ICON_SNOW_SM = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2v20M4.9 6.5l14.2 11M19.1 6.5L4.9 17.5M10 4l2 2 2-2M10 20l2-2 2 2M5 9.5l2.5-.5-.5-2.5M19 14.5l-2.5.5.5 2.5"/></svg>`;

  function buildMiRingHtml({ value, pct, color, iconSvg, label, compact = false, attrs = "" }) {
    const r = 17;
    const circ = 2 * Math.PI * r;
    const arcLen = circ * 0.75; // 270-degree open-bottom dial (Xiaomi style)
    const fillLen = arcLen * clamp(pct, 0, 1);
    return `
      <button class="mi-ring-wrap" ${attrs}>
        <span class="mi-ring ${compact ? "compact" : ""}">
          <svg class="ring-svg" viewBox="0 0 42 42" aria-hidden="true">
            <circle cx="21" cy="21" r="${r}" fill="none" stroke="rgba(255,255,255,0.16)" stroke-width="2.8" stroke-linecap="round" stroke-dasharray="${arcLen.toFixed(1)} ${circ.toFixed(1)}" />
            <circle cx="21" cy="21" r="${r}" fill="none" stroke="${color}" stroke-width="2.8" stroke-linecap="round" stroke-dasharray="${fillLen.toFixed(1)} ${circ.toFixed(1)}" />
          </svg>
          <span class="mi-ring-val">${escapeHtml(value)}</span>
          <span class="mi-ring-ico" style="color:${color};">${iconSvg}</span>
        </span>
        ${label ? `<span class="mi-ring-label">${escapeHtml(label)}</span>` : ""}
      </button>`;
  }

  const ATMOSPHERE_TOP_HEX = {
    night: "#09101c",
    rain: "#4a627d",
    sunny: "#1b6dc4",
    sunset: "#634525",
  };

  const ATMOSPHERE_BG = {
    night: "linear-gradient(180deg, #09101c 0%, #162336 48%, #2b3d54 100%)",
    rain: "linear-gradient(180deg, #4a627d 0%, #6d86a2 48%, #93acc6 100%)",
    sunny: "linear-gradient(180deg, #1b6dc4 0%, #529ce6 48%, #c3dff9 100%)",
    sunset: "linear-gradient(180deg, #634525 0%, #8f6f4d 48%, #be9f80 100%)",
  };

  function resolveAtmosphereId(override, weatherState, isDarkTheme) {
    if (override && ATMOSPHERE_BG[override]) return override;
    const hour = new Date().getHours();
    const w = String(weatherState || "").toLowerCase();
    if (w.includes("rain") || w.includes("pouring") || w.includes("snow") || w.includes("fog") || w.includes("cloudy")) {
      return isDarkTheme && (hour >= 20 || hour < 6) ? "night" : "rain";
    }
    if (hour >= 19 || hour < 6) return "night";
    if (hour >= 17 && hour < 19) return "sunset";
    return isDarkTheme ? "night" : "sunny";
  }

  class IHomeFloorplanCard extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: "open" });
      this._config = {};
      this._hass = null;
      this._layer = "all"; // all | lights | heating | air
      this._selectedRoomId = "客厅";
      this._zoomedRoomId = null;
      this._viewMode = "3d"; // "3d" (True WebGL Three.js) | "25d" (Photorealistic 2.5D render)
      this._atmosphereOverride = null; // null (auto) | "night" | "sunny" | "sunset" | "rain"
      this._sceneOverride = null; // for 2.5D fallback: null | "day" | "night"
      this._lastCameraCss = "rotateX(0deg) rotateY(0deg) scale(1) translate3d(0%, 0%, 0px)";
      this._domBuilt = false;
      this._scene3d = null;
      this._loading3d = false;
      this._resizeObserver = null;
      this._projected = { rooms: {}, purifiers: {}, acs: {}, fixtures: {} };
      this._isFullscreen = false;
      this._fsDrawerCollapsed = false;
      this._userExitedFullscreen = false;
      this._fsPortal = null;
      this._stageEl = null;
      this._stagePlaceholder = null;
      this._prevOverflow = "";
      this._onRouteChange = () => this._handleRouteChange();
      this._onFsKeyDown = (e) => {
        if (e.key === "Escape" && this._isFullscreen) {
          this._setFullscreen(false, { userInitiated: true });
        }
      };
      this._onFsWindowResize = () => {
        if (this._scene3d) this._scene3d.resize();
      };
    }

    static getStubConfig() {
      return { title: "我的家", view_mode: "3d", default_fullscreen: true };
    }

    setConfig(config) {
      this._config = {
        title: "我的家",
        view_mode: "3d",
        default_fullscreen: config?.default_fullscreen !== false,
        engine_url: "/ihome/ihome-3d.js?v=" + CARD_VERSION,
        day_image: "/ihome/floorplan-day.jpg",
        night_image: "/ihome/floorplan-night.jpg",
        ...(config || {}),
      };
      this._configured = true;
      this._viewMode = this._config.view_mode === "25d" ? "25d" : "3d";
      this._ensureDom();
      if (this._viewMode === "3d" && this.isConnected) this._init3D();
      this._render();
      if (!this._isFullscreen && !this._userExitedFullscreen && this._isEligibleForAutoFullscreen()) {
        this._setFullscreen(true);
      }
    }

    getCardSize() {
      return 8;
    }

    connectedCallback() {
      this._ensureDom();
      this._userExitedFullscreen = false;
      if (typeof window !== "undefined") {
        window.addEventListener("location-changed", this._onRouteChange);
        window.addEventListener("popstate", this._onRouteChange);
      }
      if (this._configured && this._viewMode === "3d") this._init3D();
      if (typeof ResizeObserver !== "undefined" && !this._resizeObserver) {
        this._resizeObserver = new ResizeObserver(() => {
          if (this._scene3d) this._scene3d.resize();
        });
        if (this._stageEl) this._resizeObserver.observe(this._stageEl);
        this._resizeObserver.observe(this);
      }
      this._render();
      if (!this._isFullscreen && this._isEligibleForAutoFullscreen()) {
        this._setFullscreen(true);
      }
    }

    disconnectedCallback() {
      if (typeof window !== "undefined") {
        window.removeEventListener("location-changed", this._onRouteChange);
        window.removeEventListener("popstate", this._onRouteChange);
      }
      if (this._isFullscreen) {
        this._setFullscreen(false, { userInitiated: false });
      }
      if (this._resizeObserver) {
        this._resizeObserver.disconnect();
        this._resizeObserver = null;
      }
      if (this._scene3d) {
        this._scene3d.dispose();
        this._scene3d = null;
      }
    }

    set hass(hass) {
      this._hass = hass;
      this._syncTheme();
      if (this._isFullscreen && isHaEditMode()) {
        this._setFullscreen(false, { userInitiated: false });
        return;
      }
      if (!this._isFullscreen && !this._userExitedFullscreen && this._isEligibleForAutoFullscreen()) {
        this._setFullscreen(true);
        return;
      }
      this._render();
    }

    _syncTheme() {
      const dark = Boolean(
        this._hass?.themes?.darkMode ||
          (typeof document !== "undefined" && document.body?.classList?.contains("dark"))
      );
      const forceLight = !dark && Boolean(this._hass?.themes && this._hass.themes.darkMode === false);
      this.classList.toggle("is-dark", dark);
      this.classList.toggle("force-light", forceLight);
      if (this._fsPortal) {
        this._fsPortal.classList.toggle("is-dark", dark);
        this._fsPortal.classList.toggle("force-light", forceLight);
      }
    }

    _isDark() {
      return Boolean(
        this._hass?.themes?.darkMode ||
          (typeof document !== "undefined" && document.body?.classList?.contains("dark"))
      );
    }

    _isNightScene() {
      if (this._sceneOverride === "day") return false;
      if (this._sceneOverride === "night") return true;
      return this._isDark();
    }

    _callService(domain, service, data) {
      if (this._hass && typeof this._hass.callService === "function") {
        this._hass.callService(domain, service, data);
      }
    }

    _ensureDom() {
      if (this._domBuilt) return;
      this._domBuilt = true;
      this.shadowRoot.innerHTML = `
        <style>${FLOORPLAN_STYLES}</style>
        <ha-card>
          <div class="fp-header-slot"></div>
          <div class="fp-controls-slot"></div>
          <div class="fp-stage-mount">
            <div class="fp-stage">
              <div class="fp-webgl-host"></div>
              <div class="fp-25d-layer" style="display:none;"></div>
              <div class="fp-overlay-slot"></div>
              <div class="fp-hud-slot"></div>
            </div>
            <div class="fp-stage-placeholder" style="display:none;">全屏显示中…</div>
          </div>
          <div class="fp-drawer-slot"></div>
        </ha-card>
      `;
      this._stageEl = this.shadowRoot.querySelector(".fp-stage");
      this._stagePlaceholder = this.shadowRoot.querySelector(".fp-stage-placeholder");
    }

    _isEligibleForAutoFullscreen() {
      if (!this.isConnected || !this._configured || this._config.default_fullscreen === false || isHaEditMode()) {
        return false;
      }
      let n = this;
      while (n) {
        if (n.hidden || n.style?.display === "none") return false;
        n = n.parentNode || n.host;
      }
      if (ACTIVE_NAVBARS.size > 0 && typeof window !== "undefined") {
        const firstNav = Array.from(ACTIVE_NAVBARS)[0];
        const routes = firstNav?._config?.routes || DEFAULT_ROUTES;
        const homeId = routes[0]?.id || "home";
        const activeId = firstNav?._config?.active_id || matchActiveRoute(window.location?.pathname || "/", routes);
        if (activeId !== homeId) return false;
      }
      return true;
    }

    _handleRouteChange() {
      if (isHaEditMode()) {
        if (this._isFullscreen) this._setFullscreen(false, { userInitiated: false });
        return;
      }
      if (ACTIVE_NAVBARS.size > 0 && typeof window !== "undefined") {
        const firstNav = Array.from(ACTIVE_NAVBARS)[0];
        const routes = firstNav?._config?.routes || DEFAULT_ROUTES;
        const homeId = routes[0]?.id || "home";
        const activeId = firstNav?._config?.active_id || matchActiveRoute(window.location?.pathname || "/", routes);
        if (activeId !== homeId) {
          if (this._isFullscreen) this._setFullscreen(false, { userInitiated: false });
          this._userExitedFullscreen = false;
          return;
        }
      }
      if (!this._isFullscreen && !this._userExitedFullscreen && this._isEligibleForAutoFullscreen()) {
        this._setFullscreen(true);
      }
    }

    _setFullscreen(active, { userInitiated = false } = {}) {
      if (typeof document === "undefined" || !this._stageEl) return;
      const next = Boolean(active);
      if (next === this._isFullscreen) return;
      this._isFullscreen = next;

      if (next) {
        this._fsDrawerCollapsed = true;
        this._userExitedFullscreen = false;
        activeFullscreenCard = this;
        let portal = document.getElementById("ihome-fullscreen-portal");
        if (!portal) {
          portal = document.createElement("div");
          portal.id = "ihome-fullscreen-portal";
          portal.style.cssText = "position:fixed;inset:0;z-index:10000;pointer-events:auto;";
          portal.attachShadow({ mode: "open" });
          portal.shadowRoot.innerHTML = `
            <style>${FLOORPLAN_STYLES}</style>
            <div class="fp-fs-shell">
              <div class="fp-fs-stage-slot"></div>
              <div class="fp-fs-bottom-panel"></div>
            </div>
          `;
          document.body.appendChild(portal);
        }
        this._fsPortal = portal;
        this._syncTheme();

        const stageSlot = portal.shadowRoot.querySelector(".fp-fs-stage-slot");
        if (stageSlot && this._stageEl.parentNode !== stageSlot) {
          stageSlot.appendChild(this._stageEl);
        }
        this._stageEl.classList.add("is-fullscreen");
        if (this._stagePlaceholder) this._stagePlaceholder.style.display = "flex";
        syncFullscreenAndNavbarPortals();

        this._prevOverflow = document.documentElement.style.overflow || "";
        document.documentElement.style.overflow = "hidden";
        if (typeof window !== "undefined") {
          window.addEventListener("keydown", this._onFsKeyDown);
          window.addEventListener("resize", this._onFsWindowResize);
        }
      } else {
        if (userInitiated) this._userExitedFullscreen = true;
        if (activeFullscreenCard === this) activeFullscreenCard = null;
        this._stageEl.classList.remove("is-fullscreen");
        const mount = this.shadowRoot?.querySelector(".fp-stage-mount");
        if (mount && this._stagePlaceholder) {
          mount.insertBefore(this._stageEl, this._stagePlaceholder);
          this._stagePlaceholder.style.display = "none";
        }
        if (this._fsPortal) {
          this._fsPortal.remove();
          this._fsPortal = null;
        }
        syncFullscreenAndNavbarPortals();
        if (!activeFullscreenCard) {
          restoreNativeStatusBarColor(this._hass);
        }
        document.documentElement.style.overflow = this._prevOverflow;
        if (typeof window !== "undefined") {
          window.removeEventListener("keydown", this._onFsKeyDown);
          window.removeEventListener("resize", this._onFsWindowResize);
        }
      }

      this._render();
      if (typeof requestAnimationFrame === "function") {
        requestAnimationFrame(() => {
          this._scene3d?.resize();
          requestAnimationFrame(() => this._scene3d?.resize());
        });
      } else {
        this._scene3d?.resize();
      }
    }

    async _init3D() {
      if (this._scene3d || this._loading3d || this._viewMode !== "3d") return;
      if (typeof window === "undefined" || !this._stageEl) return;
      const host = this._stageEl.querySelector(".fp-webgl-host");
      if (!host) return;
      this._loading3d = true;
      try {
        const url = this._config.engine_url || `/ihome/ihome-3d.js?v=${CARD_VERSION}`;
        const mod = await import(url);
        if (this._viewMode !== "3d" || !this.isConnected) {
          this._loading3d = false;
          return;
        }
        this._scene3d = new mod.IHome3DScene(host, {
          onSelectRoom: (roomId) => {
            this._selectedRoomId = roomId;
            if (this._zoomedRoomId === roomId) {
              this._zoomedRoomId = null;
              this._scene3d?.resetCamera();
            } else {
              this._zoomedRoomId = roomId;
              this._scene3d?.focusRoom(roomId);
            }
            this._render();
          },
          onProject: (proj) => {
            this._projected = proj;
            this._syncProjectedPositions();
          },
        });
        const fp = resolveFloorplanState(this._hass);
        const atm = resolveAtmosphereId(this._atmosphereOverride, fp.weather?.state, this._isDark());
        this._scene3d.setAtmosphere(atm);
        this._scene3d.updateState(fp, this._layer);
        if (this._zoomedRoomId) this._scene3d.focusRoom(this._zoomedRoomId);
      } catch (err) {
        console.warn("[iHome 3D] fallback to 2.5D mode:", err);
        this._viewMode = "25d";
        this._render();
      } finally {
        this._loading3d = false;
      }
    }

    _syncProjectedPositions() {
      if (this._viewMode !== "3d" || !this._stageEl) return;
      const overlay = this._stageEl.querySelector(".fp-overlay-slot");
      if (!overlay) return;
      const hasNav = ACTIVE_NAVBARS.size > 0 && !isHaEditMode();
      const maxY = this._isFullscreen ? (!this._fsDrawerCollapsed ? (hasNav ? 58 : 70) : (hasNav ? 78 : 84)) : 84;
      const syncGroup = (selector, map, minY = 14, minX = 12, maxX = 88) => {
        overlay.querySelectorAll(selector).forEach((el) => {
          const key = el.dataset.projKey;
          const p = map?.[key];
          if (!p || !p.visible) {
            el.style.display = "none";
            return;
          }
          el.style.display = "";
          el.style.left = `${clamp(p.x, minX, maxX).toFixed(2)}%`;
          el.style.top = `${clamp(p.y, minY, maxY).toFixed(2)}%`;
        });
      };
      syncGroup("[data-proj-room]", this._projected.rooms, 14, 15, 85);
      syncGroup("[data-proj-purifier]", this._projected.purifiers, 16, 17, 83);
      syncGroup("[data-proj-ac]", this._projected.acs, 14, 15, 85);
      syncGroup("[data-proj-fixture]", this._projected.fixtures, 15, 13, 87);
    }

    _renderPinSub(room) {
      if (this._layer === "lights") {
        if (room.lights.length === 0) return "无主灯";
        return room.lightsOn > 0 ? `${room.lightsOn}/${room.lights.length} 灯开` : "灯已关";
      }
      if (this._layer === "heating") {
        if (!room.therm) return room.temp != null ? `${room.temp}°` : "--";
        const tgt = safeNumber(room.therm.target_temperature);
        return `${room.temp ?? "--"}°${room.thermOn && tgt != null ? ` → ${tgt}°` : " · 关"}`;
      }
      if (this._layer === "air") {
        if (!room.air) return room.temp != null ? `${room.temp}°` : "--";
        const parts = [];
        if (room.pm25 != null) parts.push(`PM ${room.pm25}`);
        if (room.co2 != null) parts.push(`CO₂ ${room.co2}`);
        return parts.join(" · ") || "监测中";
      }
      const parts = [];
      if (room.temp != null) parts.push(`${room.temp}°`);
      if (room.pm25 != null) parts.push(`PM${room.pm25}`);
      else if (room.lightsOn > 0) parts.push(`${room.lightsOn}灯开`);
      return parts.join(" · ") || "正常";
    }

    _renderDrawer(fp, room) {
      if (!room) return "";
      const therm = room.therm;
      const air = room.air;
      const ac = room.ac;
      const badges = [];
      if (room.acOn) {
        const isAcHeat = ac.hvac_mode === "heat" || ac.hvac_action === "heating";
        badges.push({ text: isAcHeat ? "空调制热中" : "空调制冷中", color: isAcHeat ? "#f97316" : "#0ea5e9" });
      }
      if (room.isHeating) badges.push({ text: "地暖加热中", color: "#f97316" });
      else if (room.thermOn) badges.push({ text: "地暖保温", color: "#17cea9" });
      if (room.needsVentilation) badges.push({ text: `CO₂ ${room.co2} · 建议通风`, color: "#d97706" });
      if (air?.filter_life != null) badges.push({ text: `滤芯 ${air.filter_life}%`, color: null });

      return `
        <div class="room-drawer">
          <div class="room-strip">
            ${fp.rooms
              .map((r) => {
                const active = r.id === room.id;
                return `
                  <button class="room-chip ${active ? "active" : ""}" data-fp-action="zoom-room" data-room="${escapeHtml(r.id)}">
                    <span>${escapeHtml(r.id)}</span>
                    <span class="chip-dots">
                      ${r.acOn ? `<span class="chip-dot" style="background:${r.acMode === "heat" ? "#fb923c" : "#38bdf8"};"></span>` : ""}
                      ${r.isHeating ? `<span class="chip-dot" style="background:#f97316;"></span>` : ""}
                      ${r.needsVentilation ? `<span class="chip-dot" style="background:#f59e0b;"></span>` : r.purifierOn ? `<span class="chip-dot" style="background:#17cea9;"></span>` : ""}
                      ${r.lightsOn > 0 ? `<span class="chip-dot" style="background:#f5b82e;"></span>` : ""}
                    </span>
                  </button>`;
              })
              .join("")}
          </div>
          <div class="drawer-head">
            <div class="drawer-title">
              <span>${escapeHtml(room.id)}</span>
              ${room.temp != null ? `<span style="font-size:12.5px;color:var(--fp-muted);font-weight:600;">${room.temp}°C</span>` : ""}
            </div>
            <div class="drawer-badges">
              ${badges
                .map(
                  (b) =>
                    `<span class="mini-tag" ${b.color ? `style="color:${b.color};"` : ""}>${escapeHtml(b.text)}</span>`
                )
                .join("")}
            </div>
          </div>

          ${
            ac
              ? `<div class="ctrl-row">
                  <div class="ctrl-info">
                    <span class="ctrl-name">空调控制</span>
                    <span class="ctrl-sub">${ac.is_on ? (ac.hvac_mode === "heat" ? "制热运行" : ac.hvac_mode === "dry" ? "除湿运行" : ac.hvac_mode === "fan_only" ? "送风运行" : "制冷运行") : "已关闭"}</span>
                  </div>
                  <div class="ctrl-actions">
                    <button class="step-btn" data-fp-action="ac-step" data-eid="${escapeHtml(ac.entity_id)}" data-delta="-1">−</button>
                    <span class="step-val">${ac.target_temperature != null ? `${Math.round(Number(ac.target_temperature))}°` : "--"}</span>
                    <button class="step-btn" data-fp-action="ac-step" data-eid="${escapeHtml(ac.entity_id)}" data-delta="1">+</button>
                    <button class="pwr-btn ${ac.is_on ? "on" : ""}" data-fp-action="ac-power" data-eid="${escapeHtml(ac.entity_id)}" data-on="${ac.is_on ? "0" : "1"}" aria-label="开关空调">${ICON_POWER}</button>
                  </div>
                </div>`
              : ""
          }

          ${
            therm
              ? `<div class="ctrl-row">
                  <div class="ctrl-info">
                    <span class="ctrl-name">地暖温控</span>
                    <span class="ctrl-sub">${therm.is_on ? (therm.is_heating ? "正在加热" : "保温待机") : "已关闭"}</span>
                  </div>
                  <div class="ctrl-actions">
                    <button class="step-btn" data-fp-action="therm-step" data-eid="${escapeHtml(therm.entity_id)}" data-delta="-0.5">−</button>
                    <span class="step-val">${therm.target_temperature != null ? `${Number(therm.target_temperature).toFixed(1)}°` : "--"}</span>
                    <button class="step-btn" data-fp-action="therm-step" data-eid="${escapeHtml(therm.entity_id)}" data-delta="0.5">+</button>
                    <button class="pwr-btn ${therm.is_on ? "on" : ""}" data-fp-action="therm-power" data-eid="${escapeHtml(therm.entity_id)}" data-on="${therm.is_on ? "0" : "1"}" aria-label="开关地暖">${ICON_POWER}</button>
                  </div>
                </div>`
              : ""
          }

          ${
            air
              ? `<div class="ctrl-row">
                  <div class="ctrl-info">
                    <span class="ctrl-name">空气净化</span>
                    <span class="ctrl-sub">PM2.5 ${air.pm25 ?? "--"}${air.co2 != null ? ` · CO₂ ${air.co2}` : ""}${air.hcho != null ? ` · 甲醛 ${Number(air.hcho).toFixed(3)}` : ""}</span>
                  </div>
                  <div class="ctrl-actions">
                    <div class="mode-pills">
                      ${(air.preset_modes || ["自动", "睡眠", "最爱"])
                        .slice(0, 3)
                        .map(
                          (m) =>
                            `<button class="chip-btn ${air.is_on && air.preset_mode === m ? "active" : ""}" data-fp-action="air-mode" data-rid="${escapeHtml(air.room_id)}" data-mode="${escapeHtml(m)}">${escapeHtml(m)}</button>`
                        )
                        .join("")}
                    </div>
                    <button class="pwr-btn ${air.is_on ? "on" : ""}" data-fp-action="air-power" data-rid="${escapeHtml(air.room_id)}" data-on="${air.is_on ? "0" : "1"}" aria-label="开关净化器">${ICON_POWER}</button>
                  </div>
                </div>`
              : ""
          }

          ${
            room.lights.length > 0
              ? `<div class="light-chips">
                  ${room.lights
                    .map((l) => {
                      const [r, g, b] = getLightAccentRgb(l);
                      return `
                        <button class="light-chip ${l.is_on ? "on" : ""}" data-fp-action="toggle-light" data-eid="${escapeHtml(l.entity_id)}">
                          <span class="dot" style="background:${l.is_on ? `rgb(${r},${g},${b})` : "var(--fp-muted)"};"></span>
                          <span>${escapeHtml(l.name)}${l.is_on && l.brightness_pct ? ` ${l.brightness_pct}%` : ""}</span>
                        </button>`;
                    })
                    .join("")}
                </div>`
              : ""
          }
        </div>
      `;
    }

    _render() {
      this._ensureDom();
      const root = this.shadowRoot;
      if (!root) return;

      const fp = resolveFloorplanState(this._hass);
      const isNight = this._isNightScene();
      const selectedRoom = fp.rooms.find((r) => r.id === this._selectedRoomId) || fp.rooms[0];
      const zoomedRoom = this._zoomedRoomId
        ? fp.rooms.find((r) => r.id === this._zoomedRoomId) || null
        : null;
      const isZoomed = Boolean(zoomedRoom);
      const atmId = resolveAtmosphereId(this._atmosphereOverride, fp.weather?.state, this._isDark());

      const summaryParts = [];
      if (fp.avgTemp != null) summaryParts.push(`均温 ${fp.avgTemp}°C`);
      if (fp.maxPm25 != null) summaryParts.push(`PM2.5 ${fp.maxPm25}`);
      summaryParts.push(fp.lightsOn > 0 ? `${fp.lightsOn} 灯开启` : "灯光全关");

      // 1. Header Slot
      const headerSlot = root.querySelector(".fp-header-slot");
      if (headerSlot) {
        headerSlot.innerHTML = `
          <div class="fp-header">
            <div class="fp-title-wrap">
              <div class="fp-title">${escapeHtml(this._config.title || "我的家")}</div>
              <div class="fp-summary">${escapeHtml(summaryParts.join(" · "))}</div>
            </div>
            ${
              fp.people.length > 0
                ? `<div class="presence-row">
                    ${fp.people
                      .slice(0, 3)
                      .map(
                        (p) =>
                          `<span class="person-pill ${p.is_home ? "home" : ""}">
                            <span class="dot" style="background:${p.is_home ? "#17cea9" : "#9ca3af"};"></span>
                            ${escapeHtml(p.name)}
                          </span>`
                      )
                      .join("")}
                  </div>`
                : ""
            }
          </div>
        `;
      }

      // 2. Controls Slot
      const ctrlSlot = root.querySelector(".fp-controls-slot");
      if (ctrlSlot) {
        ctrlSlot.innerHTML = `
          <div class="fp-controls">
            <div class="layer-seg">
              ${[
                { id: "all", label: "综合" },
                { id: "lights", label: "灯光" },
                { id: "heating", label: "地暖" },
                { id: "air", label: "空气" },
              ]
                .map(
                  (tab) =>
                    `<button class="layer-btn ${this._layer === tab.id ? "active" : ""}" data-fp-action="set-layer" data-layer="${tab.id}">${tab.label}</button>`
                )
                .join("")}
            </div>
            <button class="mode-pill-mini" data-fp-action="toggle-view-mode" title="切换真 3D 玻璃模型 / 2.5D 渲染图">${this._viewMode === "3d" ? "3D" : "2.5D"}</button>
          </div>
        `;
      }

      // 3. Stage & 3D / 2.5D Canvas (uses direct _stageEl ref so Fullscreen portal reparenting is seamless!)
      const stage = this._stageEl || root.querySelector(".fp-stage");
      const webglHost = stage?.querySelector(".fp-webgl-host");
      const layer25d = stage?.querySelector(".fp-25d-layer");
      const overlaySlot = stage?.querySelector(".fp-overlay-slot");
      const hudSlot = stage?.querySelector(".fp-hud-slot");
      const isFs = this._isFullscreen;

      if (this._viewMode === "3d") {
        if (stage) {
          stage.className = `fp-stage ${atmId === "night" ? "night" : ""} ${isFs ? "is-fullscreen" : ""}`;
          stage.style.background = ATMOSPHERE_BG[atmId] || ATMOSPHERE_BG.night;
        }
        if (isFs) {
          const topHex = ATMOSPHERE_TOP_HEX[atmId] || "#09101c";
          const fsShell = this._fsPortal?.shadowRoot?.querySelector?.(".fp-fs-shell");
          setInlineStyleProp(fsShell, "--fp-fs-bg", topHex);
          syncNativeStatusBarColor(topHex, "#ffffff", this._hass);
        }
        if (webglHost) webglHost.style.display = "block";
        if (layer25d) layer25d.style.display = "none";

        if (this._scene3d) {
          this._scene3d.setAtmosphere(atmId);
          this._scene3d.updateState(fp, this._layer);
        } else if (this._configured) {
          this._init3D();
        }

        // Render Xiaomi-style non-blocking 3D micro-indicators (ZERO bulky room cards blocking furniture!)
        const hasNav = ACTIVE_NAVBARS.size > 0 && !isHaEditMode();
        const maxY = isFs ? (!this._fsDrawerCollapsed ? (hasNav ? 58 : 70) : (hasNav ? 78 : 84)) : 84;
        const posStyle = (p, fallbackX, fallbackY, minY = 14, minX = 15, maxX = 85) => {
          const x = p ? clamp(p.x, minX, maxX) : fallbackX;
          const y = p ? clamp(p.y, minY, maxY) : fallbackY;
          return `left:${x.toFixed(2)}%;top:${y.toFixed(2)}%;${p && !p.visible ? "display:none;" : ""}`;
        };

        const overlayParts = [];

        // 1. Air Purifier Xiaomi Dark-Glass Callouts (above purifier towers — never over beds/sofas!)
        const airRooms = fp.rooms.filter((r) => {
          if (!r.air) return false;
          if (isZoomed) return r.id === zoomedRoom.id;
          if (this._layer === "air") return true;
          if (this._layer === "all") return Boolean(r.needsVentilation || r.purifierOn);
          return false;
        });
        // In overview ("all"), keep ultra-minimal: prioritize ventilation alerts + at most 1 clean-air pill
        const visibleAirRooms =
          !isZoomed && this._layer === "all"
            ? [
                ...airRooms.filter((r) => r.needsVentilation),
                ...airRooms.filter((r) => !r.needsVentilation).slice(0, 1),
              ]
            : airRooms;

        for (const r of visibleAirRooms) {
          const p = this._projected.purifiers?.[r.id];
          const warn = Boolean(r.needsVentilation || (r.pm25 != null && r.pm25 >= 75));
          const text = r.needsVentilation
            ? isZoomed || this._layer === "air"
              ? `CO₂ ${r.co2} · 通风`
              : `CO₂ ${r.co2}`
            : r.pm25 != null
            ? r.pm25 <= 35
              ? isZoomed || this._layer === "air"
                ? `空气优 · PM${r.pm25}`
                : "空气优"
              : `PM ${r.pm25}`
            : r.purifierOn
            ? "净化中"
            : "空气优";
          const icon = warn
            ? `<span style="color:#fbbf24;display:inline-flex;">${ICON_WARN_SM}</span>`
            : `<span style="color:#34d399;display:inline-flex;">${ICON_LEAF}</span>`;
          overlayParts.push(
            `<button class="mi-callout ${warn ? "warn" : ""}" style="${posStyle(p, r.airPoint?.x || r.pin.x, r.airPoint?.y || r.pin.y, 16, 17, 83)}" data-proj-purifier="1" data-proj-key="${escapeHtml(r.id)}" data-fp-action="zoom-room" data-room="${escapeHtml(r.id)}">${icon}<span>${escapeHtml(text)}</span></button>`
          );
        }

        // 2. Active AC Xiaomi Indicators (exact "❄ 24°C" pill in overview & icy-blue circular ring in close-up!)
        const acRooms = fp.rooms.filter((r) => {
          if (!r.acOn) return false;
          if (isZoomed) return r.id === zoomedRoom.id;
          return this._layer === "all" || this._layer === "heating";
        });
        const acShownIds = new Set();
        for (const r of acRooms) {
          acShownIds.add(r.id);
          const p = this._projected.acs?.[r.id] || this._projected.rooms?.[r.id];
          const isAcHeat = r.ac?.hvac_mode === "heat" || r.ac?.hvac_action === "heating";
          const tgtT = safeNumber(r.ac?.target_temperature) ?? r.temp;
          const color = isAcHeat ? "#fb923c" : "#38bdf8";
          const iconSvg = isAcHeat ? ICON_SUN_SM : ICON_SNOW_SM;
          if (isZoomed || this._layer === "heating") {
            const pct = tgtT != null ? clamp((tgtT - 16) / 14, 0.15, 1) : 0.5;
            overlayParts.push(
              buildMiRingHtml({
                value: `${tgtT != null ? Math.round(tgtT) : "--"}°`,
                pct,
                color,
                iconSvg,
                label: isZoomed ? `${r.id} 空调` : "",
                compact: !isZoomed,
                attrs: `style="${posStyle(p, r.pin.x, r.pin.y, 14, 15, 85)}" data-proj-ac="1" data-proj-key="${escapeHtml(r.id)}" data-fp-action="zoom-room" data-room="${escapeHtml(r.id)}"`,
              })
            );
          } else {
            overlayParts.push(
              `<button class="mi-callout" style="${posStyle(p, r.pin.x, r.pin.y, 14, 15, 85)}" data-proj-ac="1" data-proj-key="${escapeHtml(r.id)}" data-fp-action="zoom-room" data-room="${escapeHtml(r.id)}"><span style="color:${color};display:inline-flex;">${iconSvg}</span><span>${tgtT != null ? `${Math.round(tgtT)}°C` : "--"}</span></button>`
            );
          }
        }

        // 3. Heating / Temp Xiaomi Micro-Indicators (anchored HIGH above wall tops, clear of all furniture!)
        const thermRooms = fp.rooms.filter((r) => {
          if (!r.therm) return false;
          if (acShownIds.has(r.id)) return false; // avoid overlapping AC badge on the same wall anchor
          if (isZoomed) return r.id === zoomedRoom.id;
          if (this._layer === "heating") return true;
          if (this._layer === "all") return Boolean(r.isHeating);
          return false;
        });

        for (const r of thermRooms) {
          const p = this._projected.rooms?.[r.id];
          const curT = r.temp ?? safeNumber(r.therm.target_temperature);
          const tgtT = safeNumber(r.therm.target_temperature);
          if (this._layer === "heating" || isZoomed) {
            const color = r.isHeating ? "#f97316" : r.thermOn ? "#17cea9" : "#94a3b8";
            const pct = curT != null ? clamp((curT - 12) / 18, 0.12, 1) : 0.4;
            overlayParts.push(
              buildMiRingHtml({
                value: `${curT != null ? Math.round(curT) : "--"}°`,
                pct: r.thermOn ? pct : 0,
                color,
                iconSvg: ICON_FLAME_SM,
                label: isZoomed && tgtT != null ? `${r.id} 目标 ${tgtT}°` : this._layer === "heating" ? r.id : "",
                compact: !isZoomed,
                attrs: `style="${posStyle(p, r.pin.x, r.pin.y, 14, 15, 85)}" data-proj-room="1" data-proj-key="${escapeHtml(r.id)}" data-fp-action="zoom-room" data-room="${escapeHtml(r.id)}"`,
              })
            );
          } else {
            // In overview ("all"): concise Xiaomi-style temperature pill ("🔥 23°C") high above wall top!
            const showT = tgtT ?? curT;
            overlayParts.push(
              `<button class="mi-callout" style="${posStyle(p, r.pin.x, r.pin.y, 14, 15, 85)}" data-proj-room="1" data-proj-key="${escapeHtml(r.id)}" data-fp-action="zoom-room" data-room="${escapeHtml(r.id)}"><span style="color:#fb923c;display:inline-flex;">${ICON_FLAME_SM}</span><span>${showT != null ? `${showT}°C` : "--"}</span></button>`
            );
          }
        }

        // 3. Light Fixture Xiaomi Circular Luminous Arc-Ring Dials (in 灯光 layer or when zoomed into a room!)
        const visibleFixtures =
          this._layer === "lights"
            ? fp.fixtures
            : isZoomed
            ? fp.fixtures.filter((f) => zoomedRoom.lights.some((l) => l.entity_id === f.light.entity_id))
            : [];

        for (const f of visibleFixtures) {
          const [r, g, b] = getLightAccentRgb(f.light);
          const on = Boolean(f.light.is_on);
          const bri = on ? clamp(f.light.brightness_pct || 75, 5, 100) : 0;
          const color = on ? `rgb(${r},${g},${b})` : "#64748b";
          const p = this._projected.fixtures?.[f.kind];
          overlayParts.push(
            buildMiRingHtml({
              value: on ? `${bri}%` : "关",
              pct: on ? bri / 100 : 0,
              color,
              iconSvg: ICON_SUN_SM,
              label: isZoomed ? f.light.name : "",
              compact: !isZoomed,
              attrs: `style="${posStyle(p, f.x, f.y, 15)}" data-proj-fixture="1" data-proj-key="${escapeHtml(f.kind)}" data-fp-action="toggle-light" data-eid="${escapeHtml(f.light.entity_id)}" title="${escapeHtml(f.light.name)}"`,
            })
          );
        }

        if (overlaySlot) {
          overlaySlot.innerHTML = overlayParts.join("");
        }

        if (hudSlot) {
          const outTemp = fp.weather?.temperature != null ? `${Math.round(fp.weather.temperature)}°C` : "";
          const moodBarHtml = `
            <div class="fp-mood-bar">
              ${[
                { id: "night", label: "星夜" },
                { id: "rain", label: "阴雨" },
                { id: "sunny", label: "晴日" },
                { id: "sunset", label: "黄昏" },
              ]
                .map(
                  (m) =>
                    `<button class="fp-mood-btn ${atmId === m.id ? "active" : ""}" data-fp-action="set-atmosphere" data-atm="${m.id}">${m.label}</button>`
                )
                .join("")}
            </div>`;
          const leftHudHtml = isZoomed
            ? `<button class="fp-back-btn" data-fp-action="zoom-out">‹ 返回全屋</button>`
            : isFs
            ? `<span class="fp-weather-hud">${escapeHtml(this._config.title || "我的家")}${outTemp ? ` · ${escapeHtml(outTemp)}` : ""}</span>`
            : outTemp
            ? `<span class="fp-weather-hud">${escapeHtml(outTemp)} · 实时 3D</span>`
            : "";
          hudSlot.innerHTML = isFs
            ? `<div class="fp-fs-topbar">
                <div class="fp-fs-left">${leftHudHtml}</div>
                <div class="fp-fs-mood-wrap">${moodBarHtml}</div>
                <div class="fp-fs-actions">
                  <button class="fp-fs-glass-pill" data-fp-action="toggle-view-mode" title="切换 3D / 2.5D">3D</button>
                  <button class="fp-fs-close-btn" data-fp-action="toggle-fullscreen" aria-label="收起全屏" title="收起为卡片视图">${ICON_SHRINK}</button>
                </div>
              </div>`
            : `${leftHudHtml}
               ${moodBarHtml}
               ${!isZoomed ? `<span class="fp-hint-pill">拖动 360° 旋转 · 点击房间拉近</span>` : ""}
               <button class="fp-fs-btn" data-fp-action="toggle-fullscreen" aria-label="全屏显示" title="全屏显示">${ICON_EXPAND}</button>`;
        }
      } else {
        // 2.5D Photorealistic Fallback Mode
        if (webglHost) webglHost.style.display = "none";
        if (overlaySlot) overlaySlot.innerHTML = "";
        if (layer25d) layer25d.style.display = "block";

        const cam = computeRoomCameraTransform(zoomedRoom);
        const shouldAnimateCam = cam.css !== this._lastCameraCss;
        const initialCamCss = shouldAnimateCam ? this._lastCameraCss : cam.css;

        if (stage) {
          stage.className = `fp-stage ${isNight ? "night" : ""} ${isZoomed ? "zoomed" : ""} ${isFs ? "is-fullscreen" : ""}`;
          stage.style.background = isNight ? "#14171f" : "#e5e7eb";
          stage.style.setProperty("--inv-scale", String(cam.invScale));
          stage.style.setProperty("--pin-z", isZoomed ? "24px" : "0px");
          stage.style.setProperty("--pin-rx", isZoomed ? `${-Math.round(cam.pitch * 0.8)}deg` : "0deg");
          stage.style.setProperty("--pin-ry", isZoomed ? `${-Math.round(cam.yaw * 0.8)}deg` : "0deg");
        }
        if (isFs) {
          const topHex = isNight ? "#14171f" : "#e5e7eb";
          const fsShell = this._fsPortal?.shadowRoot?.querySelector?.(".fp-fs-shell");
          setInlineStyleProp(fsShell, "--fp-fs-bg", topHex);
          syncNativeStatusBarColor(topHex, isNight ? "#ffffff" : "#111318", this._hass);
        }

        const showLightsFx = this._layer === "all" || this._layer === "lights";
        const showHeatFx = this._layer === "all" || this._layer === "heating";
        const showAirFx = this._layer === "all" || this._layer === "air";

        const lightBloomsHtml = showLightsFx
          ? fp.fixtures
              .filter((f) => f.light.available && f.light.is_on)
              .map((f) => {
                const [r, g, b] = getLightAccentRgb(f.light);
                const briFactor = clamp((f.light.brightness_pct || 70) / 100, 0.35, 1);
                const size = f.radius * 2;
                const alphaCore = isNight ? (0.58 * briFactor).toFixed(2) : (0.34 * briFactor).toFixed(2);
                const alphaMid = isNight ? (0.26 * briFactor).toFixed(2) : (0.14 * briFactor).toFixed(2);
                const blend = isNight ? "screen" : "normal";
                return `<div class="light-bloom" style="left:${f.x}%;top:${f.y}%;width:${size}%;height:${size}%;mix-blend-mode:${blend};background:radial-gradient(circle, rgba(${r},${g},${b},${alphaCore}) 0%, rgba(${r},${g},${b},${alphaMid}) 46%, rgba(${r},${g},${b},0) 76%);"></div>`;
              })
              .join("")
          : "";
        const heatAurasHtml = showHeatFx
          ? fp.rooms
              .filter((r) => r.isHeating)
              .map((r) => `<div class="heat-aura" style="left:${r.heatRect.x}%;top:${r.heatRect.y}%;width:${r.heatRect.w}%;height:${r.heatRect.h}%;"></div>`)
              .join("")
          : "";
        const airRipplesHtml = showAirFx
          ? fp.rooms
              .filter((r) => r.airPoint && (r.purifierOn || r.needsVentilation))
              .map((r) => `<div class="air-ripple ${r.needsVentilation ? "warn" : ""}" style="left:${r.airPoint.x}%;top:${r.airPoint.y}%;"></div>`)
              .join("")
          : "";

        if (layer25d) {
          layer25d.innerHTML = `
            <div class="fp-camera" style="transform:${initialCamCss};">
              <img class="fp-img" src="${escapeHtml(this._config.day_image)}" alt="2.5D 日间户型" style="opacity:${isNight ? 0 : 1};" />
              <img class="fp-img" src="${escapeHtml(this._config.night_image)}" alt="2.5D 夜间户型" style="opacity:${isNight ? 1 : 0};" />
              <div class="fp-fx-layer">${heatAurasHtml}${lightBloomsHtml}${airRipplesHtml}</div>
              ${fp.rooms
                .map(
                  (room) => `
                  <button class="room-pin ${room.id === selectedRoom?.id ? "selected" : ""} ${isZoomed && room.id !== zoomedRoom.id ? "dimmed" : ""}" style="left:${room.pin.x}%;top:${room.pin.y}%;" data-fp-action="zoom-room" data-room="${escapeHtml(room.id)}">
                    <span class="pin-top"><span>${escapeHtml(room.id)}</span></span>
                    <span class="pin-val">${escapeHtml(this._renderPinSub(room))}</span>
                  </button>`
                )
                .join("")}
            </div>
          `;
          if (shouldAnimateCam) {
            this._lastCameraCss = cam.css;
            const camEl = layer25d.querySelector(".fp-camera");
            if (camEl && typeof requestAnimationFrame === "function") {
              requestAnimationFrame(() => requestAnimationFrame(() => { camEl.style.transform = cam.css; }));
            } else if (camEl) {
              camEl.style.transform = cam.css;
            }
          }
        }
        if (hudSlot) {
          hudSlot.innerHTML = isFs
            ? `<div class="fp-fs-topbar">
                <div class="fp-fs-left">${isZoomed ? `<button class="fp-back-btn" data-fp-action="zoom-out">‹ 返回全屋</button>` : `<span class="fp-weather-hud">${escapeHtml(this._config.title || "我的家")} · 2.5D</span>`}</div>
                <div class="fp-fs-actions">
                  <button class="fp-fs-glass-pill" data-fp-action="toggle-scene">${isNight ? "☾ 夜景" : "☀ 日景"}</button>
                  <button class="fp-fs-glass-pill" data-fp-action="toggle-view-mode">2.5D</button>
                  <button class="fp-fs-close-btn" data-fp-action="toggle-fullscreen" aria-label="收起全屏" title="收起为卡片视图">${ICON_SHRINK}</button>
                </div>
              </div>`
            : `${isZoomed ? `<button class="fp-back-btn" data-fp-action="zoom-out">‹ 返回全屋</button>` : ""}
               <button class="scene-toggle" style="position:absolute;top:10px;right:10px;" data-fp-action="toggle-scene">${isNight ? "☾" : "☀"}</button>
               <button class="fp-fs-btn" data-fp-action="toggle-fullscreen" aria-label="全屏显示" title="全屏显示">${ICON_EXPAND}</button>`;
        }
      }

      // 4. Drawer Slot (normal card) & Collapsible Floating Glass Dock (fullscreen portal)
      const drawerSlot = root.querySelector(".fp-drawer-slot");
      if (drawerSlot) {
        drawerSlot.innerHTML = this._renderDrawer(fp, selectedRoom);
      }

      if (isFs && this._fsPortal?.shadowRoot) {
        const fsPanel = this._fsPortal.shadowRoot.querySelector(".fp-fs-bottom-panel");
        if (fsPanel) {
          fsPanel.classList.toggle("is-collapsed", Boolean(this._fsDrawerCollapsed));
          fsPanel.innerHTML = `
            <div class="fp-fs-dock ${this._fsDrawerCollapsed ? "collapsed" : ""}">
              <div class="fp-fs-dock-bar">
                <div class="layer-seg">
                  ${[
                    { id: "all", label: "综合" },
                    { id: "lights", label: "灯光" },
                    { id: "heating", label: "地暖" },
                    { id: "air", label: "空气" },
                  ]
                    .map(
                      (tab) =>
                        `<button class="layer-btn ${this._layer === tab.id ? "active" : ""}" data-fp-action="set-layer" data-layer="${tab.id}">${tab.label}</button>`
                    )
                    .join("")}
                </div>
                <button class="fp-fs-collapse-btn" data-fp-action="toggle-fs-collapse" aria-label="${this._fsDrawerCollapsed ? "展开房间控制" : "收起房间控制"}" title="${this._fsDrawerCollapsed ? "展开房间控制" : "收起房间控制"}">${this._fsDrawerCollapsed ? `${escapeHtml(selectedRoom?.id || "房间")} ▴` : "收起 ▾"}</button>
              </div>
              ${this._fsDrawerCollapsed ? "" : this._renderDrawer(fp, selectedRoom)}
            </div>
          `;
        }
        syncFullscreenAndNavbarPortals();
      }

      this._bindEvents(fp);
    }

    _bindEvents(fp) {
      const roots = [this.shadowRoot];
      if (this._fsPortal?.shadowRoot) roots.push(this._fsPortal.shadowRoot);

      for (const root of roots) {
        if (!root) continue;
        root.querySelectorAll("[data-fp-action]").forEach((el) => {
          el.addEventListener("click", (e) => {
            e.stopPropagation();
            const act = el.dataset.fpAction;
            if (act === "zoom-room" || act === "select-room") {
              const rid = el.dataset.room;
              if (this._zoomedRoomId === rid) {
                this._zoomedRoomId = null;
                this._scene3d?.resetCamera();
              } else {
                this._selectedRoomId = rid;
                this._zoomedRoomId = rid;
                this._scene3d?.focusRoom(rid);
              }
              this._render();
            } else if (act === "zoom-out") {
              this._zoomedRoomId = null;
              this._scene3d?.resetCamera();
              this._render();
            } else if (act === "set-layer") {
              this._layer = el.dataset.layer;
              this._render();
            } else if (act === "set-atmosphere") {
              this._atmosphereOverride = el.dataset.atm;
              this._scene3d?.setAtmosphere(el.dataset.atm);
              this._render();
            } else if (act === "toggle-view-mode") {
              this._viewMode = this._viewMode === "3d" ? "25d" : "3d";
              if (this._viewMode === "3d") this._init3D();
              this._render();
            } else if (act === "toggle-fullscreen") {
              this._setFullscreen(!this._isFullscreen, { userInitiated: this._isFullscreen });
            } else if (act === "toggle-fs-collapse") {
              this._fsDrawerCollapsed = !this._fsDrawerCollapsed;
              this._render();
            } else if (act === "toggle-scene") {
              this._sceneOverride = this._isNightScene() ? "day" : "night";
              this._render();
            } else if (act === "toggle-light") {
              const eid = el.dataset.eid;
              const st = this._hass?.states?.[eid];
              const isOn =
                st?.state === "on" ||
                fp.fixtures.find((f) => f.light.entity_id === eid)?.light?.is_on;
              this._callService("light", isOn ? "turn_off" : "turn_on", { entity_id: eid });
            } else if (act === "ac-power") {
              const turnOn = el.dataset.on === "1";
              if (turnOn) {
                const room = fp.rooms.find((r) => r.ac?.entity_id === el.dataset.eid);
                const modes = room?.ac?.hvac_modes || [];
                const preferred = modes.includes("cool")
                  ? "cool"
                  : modes.includes("heat")
                  ? "heat"
                  : modes.find((m) => m !== "off") || "cool";
                this._callService("climate", "set_hvac_mode", { entity_id: el.dataset.eid, hvac_mode: preferred });
              } else {
                this._callService("climate", "turn_off", { entity_id: el.dataset.eid });
              }
            } else if (act === "ac-step") {
              const room = fp.rooms.find((r) => r.ac?.entity_id === el.dataset.eid);
              const cur = safeNumber(room?.ac?.target_temperature) ?? 24;
              const next = clamp(Math.round(cur + Number(el.dataset.delta)), 16, 30);
              this._callService("climate", "set_temperature", { entity_id: el.dataset.eid, temperature: next });
            } else if (act === "therm-power") {
              const payload = { entity_id: el.dataset.eid, on: el.dataset.on === "1" };
              if (fp.thermEntryId) payload.entry_id = fp.thermEntryId;
              this._callService("itherm", "set_room_power", payload);
            } else if (act === "therm-step") {
              const room = fp.rooms.find((r) => r.therm?.entity_id === el.dataset.eid);
              const cur = safeNumber(room?.therm?.target_temperature) ?? 21;
              const next = clamp(Math.round((cur + Number(el.dataset.delta)) * 2) / 2, 5, 35);
              const payload = { entity_id: el.dataset.eid, temperature: next };
              if (fp.thermEntryId) payload.entry_id = fp.thermEntryId;
              this._callService("itherm", "set_room_temperature", payload);
            } else if (act === "air-power") {
              const payload = { room_id: el.dataset.rid, on: el.dataset.on === "1" };
              if (fp.airEntryId) payload.entry_id = fp.airEntryId;
              this._callService("iair", "set_room_power", payload);
            } else if (act === "air-mode") {
              const payload = { room_id: el.dataset.rid, preset_mode: el.dataset.mode };
              if (fp.airEntryId) payload.entry_id = fp.airEntryId;
              this._callService("iair", "set_room_mode", payload);
            }
          });
        });
      }
    }
  }

  if (!customElements.get(LIGHT_CARD_TAG)) {
    customElements.define(LIGHT_CARD_TAG, IHomeLightCard);
  }
  if (!customElements.get(NAVBAR_TAG)) {
    customElements.define(NAVBAR_TAG, IHomeNavbar);
  }
  if (!customElements.get(FLOORPLAN_TAG)) {
    customElements.define(FLOORPLAN_TAG, IHomeFloorplanCard);
  }

  window.customCards = window.customCards || [];
  if (!window.customCards.some((c) => c.type === FLOORPLAN_TAG)) {
    window.customCards.push({
      type: FLOORPLAN_TAG,
      name: "iHome 2.5D 全屋户型视图",
      description: "基于真实户型的日/夜双模 2.5D 建筑模型视图，实时联动灯光光晕、地暖热感、空气质量与分房快捷控制",
      preview: true,
    });
  }
  if (!window.customCards.some((c) => c.type === LIGHT_CARD_TAG)) {
    window.customCards.push({
      type: LIGHT_CARD_TAG,
      name: "iHome Bento 灯光控制卡片",
      description: "与 iTherm / iAir 风格统一的全屋灯光卡片，支持亮度、色温、RGB 氛围光与预设情景",
      preview: true,
    });
  }
  if (!window.customCards.some((c) => c.type === NAVBAR_TAG)) {
    window.customCards.push({
      type: NAVBAR_TAG,
      name: "iHome 底部悬浮毛玻璃 Tab 栏",
      description: "iOS 风格悬浮毛玻璃底部导航栏，在全屋、地暖、空气、灯光等多视图间一键顺滑切换",
      preview: true,
    });
  }

  window.__IHOME_TEST_HOOKS__ = {
    CARD_VERSION,
    DEFAULT_ROUTES,
    kelvinToAccentRgb,
    isIndicatorLight,
    resolveLightsViewModel,
    resolveTabBadge,
    matchActiveRoute,
    resolveLightFixturePos,
    resolveFloorplanState,
    computeRoomCameraTransform,
  };
})();
