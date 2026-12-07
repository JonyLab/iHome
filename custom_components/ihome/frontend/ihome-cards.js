/* iHome Cards — Neo-Modern Bento Lighting Card & iOS Frosted-Glass Bottom Tab Bar */
(() => {
  const CARD_VERSION = "1.2.30";
  const LIGHT_CARD_TAG = "ihome-light-card";
  const AC_CARD_TAG = "ihome-ac-card";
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
   * Convert Kelvin (1700K..6500K) to a clean luminous warm-amber -> warm-ivory -> soft-daylight RGB accent.
   */
  function kelvinToAccentRgb(kelvin) {
    const k = clamp(safeNumber(kelvin) ?? 3500, 1700, 6500);
    const t = (k - 1700) / (6500 - 1700);
    // 1700K candle amber [249, 142, 42] -> 3500K sunlit gold [246, 189, 72] -> 4900K warm ivory [255, 242, 212] -> 6500K soft daylight [198, 224, 252]
    if (t <= 0.375) {
      const u = t / 0.375;
      return [
        Math.round(249 + (246 - 249) * u),
        Math.round(142 + (189 - 142) * u),
        Math.round(42 + (72 - 42) * u),
      ];
    }
    if (t <= 0.67) {
      const u = (t - 0.375) / (0.67 - 0.375);
      return [
        Math.round(246 + (255 - 246) * u),
        Math.round(189 + (242 - 189) * u),
        Math.round(72 + (212 - 72) * u),
      ];
    }
    const u = (t - 0.67) / 0.33;
    return [
      Math.round(255 + (198 - 255) * u),
      Math.round(242 + (224 - 242) * u),
      Math.round(212 + (252 - 212) * u),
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

  /**
   * Unified 3D architectural warm-white / color-temperature palette (ignores RGB color so 3D rooms always keep a refined warm glow).
   */
  function getFloorplanLightRgb(light) {
    const rawK = safeNumber(light?.color_temp_kelvin);
    if (rawK === null) {
      return [246, 182, 58]; // signature warm sunlit gold
    }
    const k = clamp(rawK, 1700, 6500);
    const t = (k - 1700) / (6500 - 1700);
    // 1700K deep candle amber [249, 152, 46] -> 3500K sunlit gold [246, 182, 58] -> 6500K warm champagne ivory [255, 224, 156]
    if (t <= 0.375) {
      const u = t / 0.375;
      return [
        Math.round(249 + (246 - 249) * u),
        Math.round(152 + (182 - 152) * u),
        Math.round(46 + (58 - 46) * u),
      ];
    }
    const u = (t - 0.375) / 0.625;
    return [
      Math.round(246 + (255 - 246) * u),
      Math.round(182 + (224 - 182) * u),
      Math.round(58 + (156 - 58) * u),
    ];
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

  function cleanLightName(friendlyName, areaName, entityId = "") {
    let name = String(friendlyName || "").trim();
    if (areaName && name.startsWith(areaName)) {
      const rest = name.slice(areaName.length);
      if (rest && /^[\s\-_·]/.test(rest)) {
        const stripped = rest.replace(/^[\s\-_·]+/, "");
        if (stripped) name = stripped;
      }
    }
    const cleaned = name.replace(/(?:\s+(?:灯光|灯|light))+\s*$/i, "").trim();
    return cleaned || name || String(entityId).split(".").pop() || "灯光";
  }

  function inferLightRoom(areaName, friendlyName = "", entityId = "") {
    const hay = `${entityId} ${friendlyName}`.toLowerCase();
    const area = String(areaName || "").trim();
    if (hay.includes("主卫") || hay.includes("zhu_wei")) return "主卫";
    if (hay.includes("衣帽间") || hay.includes("yi_mao_jian")) return "衣帽间";
    if (
      hay.includes("次卫") ||
      hay.includes("客卫") ||
      hay.includes("公卫") ||
      hay.includes("ke_wei") ||
      hay.includes("ci_wei") ||
      area === "次卫" ||
      area === "客卫" ||
      area === "公卫" ||
      area === "洗手间"
    ) {
      return "次卫";
    }
    if (hay.includes("厨房") || hay.includes("chu_fang") || area === "厨房") return "厨房";
    if (
      hay.includes("餐厅") ||
      hay.includes("餐边") ||
      hay.includes("岛台") ||
      hay.includes("咖啡") ||
      hay.includes("ka_pei") ||
      area === "餐厅"
    ) {
      return "餐厅";
    }
    if (
      hay.includes("过道") ||
      hay.includes("走廊") ||
      hay.includes("玄关") ||
      hay.includes("guo_dao") ||
      hay.includes("xuan_guan") ||
      area === "过道" ||
      area === "走廊" ||
      area === "玄关"
    ) {
      return "过道";
    }
    if (hay.includes("阳台") || hay.includes("晾衣") || area.includes("阳台")) return "阳台";
    if (area && area !== "全屋") return area;
    if (hay.includes("主卧") || hay.includes("zhu_wo")) return "主卧";
    if (hay.includes("儿童房") || hay.includes("次卧") || hay.includes("er_tong")) return "儿童房";
    if (hay.includes("书房") || hay.includes("shu_fang")) return "书房";
    if (hay.includes("客厅") || hay.includes("ke_ting")) return "客厅";
    return "全屋";
  }

  function findLightsOverview(hass) {
    if (!hass?.states) return null;
    const candidates = [];
    for (const [eid, st] of Object.entries(hass.states)) {
      if (!eid.startsWith("sensor.") || !st?.attributes) continue;
      if (Array.isArray(st.attributes.lights) || st.attributes.on_lights !== undefined) {
        candidates.push(st);
      }
    }
    if (candidates.length === 0) return null;
    candidates.sort((a, b) => {
      const aLen = Array.isArray(a.attributes.lights) ? a.attributes.lights.length : -1;
      const bLen = Array.isArray(b.attributes.lights) ? b.attributes.lights.length : -1;
      return bLen - aLen;
    });
    if (candidates.length === 1) return candidates[0];

    // Merge unique lights & groups across duplicate ihome overview sensors, prioritizing richest entry
    const primary = candidates[0];
    const seen = new Set();
    const mergedLights = [];
    const seenGroups = new Set();
    const mergedGroups = [];
    for (const st of candidates) {
      for (const l of st.attributes.lights || []) {
        if (!l?.entity_id || seen.has(l.entity_id)) continue;
        seen.add(l.entity_id);
        mergedLights.push(l);
      }
      for (const g of st.attributes.groups || []) {
        if (!g?.id || seenGroups.has(g.id)) continue;
        seenGroups.add(g.id);
        mergedGroups.push(g);
      }
    }
    return {
      ...primary,
      attributes: {
        ...primary.attributes,
        lights: mergedLights,
        groups: mergedGroups,
        control_preferences: Object.assign({}, ...candidates.slice().reverse().map((st) => st.attributes.control_preferences || {})),
      },
    };
  }

  function floorplanControlId(attrs) {
    // Attribute values may contain Chinese room names; use exact quoted boundaries.
    const get = (name) => attrs.match(new RegExp(`(?:^|\\s)${name}="([^" ]*)"`))?.[1];
    if (get("data-control-id")) return get("data-control-id");
    if (get("data-proj-fixture")) {
      if (get("data-gid")) return `group:${get("data-gid")}`;
      if (get("data-eid")) return `light:${get("data-eid")}`;
    }
    const room = get("data-proj-key");
    if (room && get("data-proj-ac")) return `ac:${room}`;
    if (room && get("data-proj-purifier")) return `air:${room}`;
    if (room && get("data-proj-room")) return `room:${room}`;
    return null;
  }

  function decorateFloorplanControls(html, preferences = {}) {
    return html.replace(/<button\b([^>]*)>([\s\S]*?)<\/button>/g, (whole, attrs, body) => {
      const id = floorplanControlId(attrs);
      if (!id) return whole;
      if (preferences[id]?.hidden === true) return "";
      const withId = /data-control-id=/.test(attrs) ? attrs : `${attrs} data-control-id="${id}"`;
      return `<button${withId}>${body}</button>`;
    });
  }

  function resolveLightGroups(rawGroups, lights) {
    if (!Array.isArray(rawGroups) || rawGroups.length === 0) return [];
    const byId = new Map((lights || []).map((l) => [l.entity_id, l]));
    const resolved = [];
    const seenGroupIds = new Set();

    for (const raw of rawGroups) {
      if (!raw?.id || seenGroupIds.has(String(raw.id))) continue;
      const eidsRaw = Array.isArray(raw.entity_ids) ? raw.entity_ids : [];
      const memberSeen = new Set();
      const members = [];
      for (const eid of eidsRaw) {
        if (!eid || memberSeen.has(eid)) continue;
        const m = byId.get(eid);
        if (m) {
          memberSeen.add(eid);
          members.push(m);
        }
      }
      if (members.length === 0) continue;
      seenGroupIds.add(String(raw.id));

      let area = String(raw.area || "").trim();
      if (!area || area === "全屋") {
        const counts = new Map();
        for (const m of members) {
          const z = m.area || "全屋";
          if (z !== "全屋") counts.set(z, (counts.get(z) || 0) + 1);
        }
        let best = "";
        let bestCount = 0;
        for (const [z, c] of counts.entries()) {
          if (c > bestCount) {
            best = z;
            bestCount = c;
          }
        }
        area = best || "全屋";
      }

      const availableMembers = members.filter((m) => m.available);
      const onMembers = availableMembers.filter((m) => m.is_on);
      const onCount = onMembers.length;
      const available = availableMembers.length > 0;
      const isOn = onCount > 0;
      const allOn = available && onCount === availableMembers.length;

      const briVals = onMembers
        .map((m) => safeNumber(m.brightness_pct))
        .filter((v) => v !== null && v > 0);
      const brightnessPct = isOn
        ? briVals.length > 0
          ? clamp(Math.round(briVals.reduce((s, v) => s + v, 0) / briVals.length), 1, 100)
          : 100
        : 0;

      const supportsBri = members.some((m) => m.supports_brightness);
      const ctMembers = members.filter((m) => m.supports_color_temp);
      const supportsCt = ctMembers.length > 0;
      const supportsRgb = members.some((m) => m.supports_rgb);

      let minK = ctMembers.length ? Math.max(...ctMembers.map((m) => m.min_kelvin || 2700)) : 2700;
      let maxK = ctMembers.length ? Math.min(...ctMembers.map((m) => m.max_kelvin || 6500)) : 6500;
      if (minK > maxK) {
        minK = 2700;
        maxK = 6500;
      }

      const activeCtVals = onMembers
        .filter((m) => m.supports_color_temp)
        .map((m) => safeNumber(m.color_temp_kelvin))
        .filter((v) => v !== null);
      const fallbackCtVals = ctMembers
        .map((m) => safeNumber(m.color_temp_kelvin))
        .filter((v) => v !== null);
      const ctPool = activeCtVals.length > 0 ? activeCtVals : fallbackCtVals;
      const colorTempKelvin =
        ctPool.length > 0
          ? Math.round(ctPool.reduce((s, v) => s + v, 0) / ctPool.length)
          : null;

      const rgbMember = onMembers.find(
        (m) =>
          m.supports_rgb &&
          Array.isArray(m.rgb_color) &&
          m.rgb_color.length === 3 &&
          (m.color_mode === "rgb" || m.color_mode === "hs" || m.color_mode === "xy")
      );
      const colorMode = rgbMember
        ? "rgb"
        : onMembers[0]?.color_mode || members[0]?.color_mode || null;
      const rgbColor = rgbMember ? rgbMember.rgb_color : null;

      const effectPools = members
        .map((m) => (Array.isArray(m.effect_list) ? m.effect_list : []))
        .filter((arr) => arr.length > 0);
      let effectList = [];
      if (effectPools.length > 0) {
        effectList = effectPools[0].filter((ef) => effectPools.every((p) => p.includes(ef)));
      }
      const onEffects = Array.from(
        new Set(onMembers.map((m) => m.effect).filter((ef) => typeof ef === "string" && ef))
      );
      const effect = onEffects.length === 1 ? onEffects[0] : null;

      resolved.push({
        id: String(raw.id),
        name: String(raw.name || "灯光组"),
        area,
        entity_ids: members.map((m) => m.entity_id),
        members,
        memberCount: members.length,
        availableMembers,
        onMembers,
        onCount,
        available,
        is_on: isOn,
        all_on: allOn,
        brightness_pct: brightnessPct,
        supports_brightness: supportsBri,
        supports_color_temp: supportsCt,
        supports_rgb: supportsRgb,
        min_kelvin: minK,
        max_kelvin: maxK,
        color_temp_kelvin: colorTempKelvin,
        color_mode: colorMode,
        rgb_color: rgbColor,
        effect,
        effect_list: effectList,
        show_in_3d: raw.show_in_3d !== false,
        isGroup: true,
      });
    }
    return resolved;
  }

  function suggestLightGroups(lights, existingGroups = []) {
    const groupedIds = new Set();
    for (const g of existingGroups || []) {
      for (const eid of g.entity_ids || []) groupedIds.add(eid);
    }
    const ungrouped = (lights || []).filter((l) => !groupedIds.has(l.entity_id));
    if (ungrouped.length < 2) return [];

    const families = [
      {
        label: "磁吸灯",
        match: (name, eid) => name.includes("磁吸") || eid.includes("ci_xi"),
      },
      {
        label: "射灯",
        match: (name, eid) => name.includes("射灯") || name.endsWith("射") || eid.includes("she_deng"),
      },
      {
        label: "吊灯",
        match: (name, eid) => name.includes("吊灯") || name.endsWith("吊") || eid.includes("diao_deng"),
      },
      {
        label: "灯带",
        match: (name, eid) => name.includes("灯带") || eid.includes("deng_dai"),
      },
      {
        label: "筒灯",
        match: (name, eid) => name.includes("筒灯") || eid.includes("tong_deng"),
      },
    ];

    const byArea = new Map();
    for (const l of ungrouped) {
      const area = l.area || "全屋";
      if (!byArea.has(area)) byArea.set(area, []);
      byArea.get(area).push(l);
    }

    const suggestions = [];
    for (const [area, items] of byArea.entries()) {
      if (items.length < 2) continue;
      const used = new Set();
      for (const fam of families) {
        const hits = items.filter((l) => {
          if (used.has(l.entity_id)) return false;
          const n = String(l.name || "").toLowerCase();
          const eid = String(l.entity_id || "").toLowerCase();
          return fam.match(n, eid);
        });
        if (hits.length >= 2) {
          for (const h of hits) used.add(h.entity_id);
          suggestions.push({
            name: area === "全屋" ? fam.label : `${area}${fam.label}`,
            area,
            entity_ids: hits.map((h) => h.entity_id),
            count: hits.length,
            show_in_3d: true,
          });
        }
      }
    }
    return suggestions;
  }

  function resolveLightsViewModel(hass, config, optimisticMap = new Map(), groupsOverride = null) {
    const now = Date.now();
    const overview = findLightsOverview(hass);
    const attrs = overview?.attributes || {};
    const title = config.title || attrs.title || "全屋灯光";
    const entryId = attrs.entry_id || null;

    let rawLights = [];
    if (Array.isArray(attrs.lights) && attrs.lights.length > 0) {
      rawLights = attrs.lights.map((l) => {
        const live = hass?.states?.[l.entity_id];
        const liveAttrs = live?.attributes || {};
        const rawFname = String(liveAttrs.friendly_name || l.name || "").trim();
        const zone = inferLightRoom(l.area, rawFname, l.entity_id);
        const healedName = cleanLightName(rawFname || l.name, l.area !== "全屋" ? l.area : zone, l.entity_id);
        if (!live) {
          return { ...l, name: healedName, area: zone };
        }
        const stStr = String(live.state || "unavailable").toLowerCase();
        const avail = !["unavailable", "unknown", "", "none"].includes(stStr);
        const isOn = avail && stStr === "on";
        const briPct =
          isOn && liveAttrs.brightness != null
            ? clamp(Math.round((Number(liveAttrs.brightness) / 255) * 100), 1, 100)
            : isOn
            ? l.brightness_pct || 100
            : 0;
        return {
          ...l,
          name: healedName,
          area: zone,
          available: avail,
          is_on: isOn,
          brightness_pct: briPct,
          color_temp_kelvin: liveAttrs.color_temp_kelvin != null ? Number(liveAttrs.color_temp_kelvin) : l.color_temp_kelvin,
          color_mode: liveAttrs.color_mode ?? l.color_mode,
          rgb_color: Array.isArray(liveAttrs.rgb_color) ? liveAttrs.rgb_color : l.rgb_color,
          effect: liveAttrs.effect ?? l.effect,
        };
      });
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
        const avail = !["unavailable", "unknown", "", "none"].includes(String(st.state || "").toLowerCase());
        const isOn = avail && st.state === "on";
        const zone = inferLightRoom("全屋", fname, eid);
        rawLights.push({
          entity_id: eid,
          name: cleanLightName(fname, zone, eid),
          area: zone,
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

    const rawGroups = Array.isArray(groupsOverride)
      ? groupsOverride
      : Array.isArray(attrs.groups)
      ? attrs.groups
      : Array.isArray(config?.groups)
      ? config.groups
      : [];
    const groups = resolveLightGroups(rawGroups, lights);
    const groupedEntityIds = new Set();
    for (const g of groups) {
      for (const eid of g.entity_ids) groupedEntityIds.add(eid);
    }
    const suggestions = suggestLightGroups(lights, groups);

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
      rawGroups,
      groups,
      groupedEntityIds,
      suggestions,
      onCount,
      totalCount: lights.length,
      areaGroups: Array.from(areaMap.entries()).map(([area, items]) => {
        const areaGroupsList = groups.filter((g) => g.area === area);
        const areaGroupedIds = new Set();
        for (const g of areaGroupsList) {
          for (const eid of g.entity_ids) areaGroupedIds.add(eid);
        }
        return {
          area,
          items,
          groups: areaGroupsList,
          ungroupedItems: items.filter((x) => !groupedEntityIds.has(x.entity_id)),
          groupedItems: items.filter((x) => areaGroupedIds.has(x.entity_id)),
          onCount: items.filter((x) => x.available && x.is_on).length,
        };
      }),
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
  const ICON_GROUP = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="8" height="8" rx="2.5"/><rect x="13" y="3" width="8" height="8" rx="2.5"/><rect x="3" y="13" width="8" height="8" rx="2.5"/><rect x="13" y="13" width="8" height="8" rx="2.5"/></svg>`;
  const ICON_GROUP_SM = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="8" height="8" rx="2.5"/><rect x="13" y="3" width="8" height="8" rx="2.5"/><rect x="3" y="13" width="8" height="8" rx="2.5"/><rect x="13" y="13" width="8" height="8" rx="2.5"/></svg>`;
  const ICON_PLUS = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>`;
  const ICON_EDIT = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>`;
  const ICON_TRASH = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/></svg>`;
  const ICON_POWER = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2v10"/><path d="M18.4 6.6a9 9 0 1 1-12.77.04"/></svg>`;
  const ICON_CHEV_L = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg>`;
  const ICON_CHEV_R = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg>`;

  const NAV_ICONS = {
    home: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V19a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9.5"/><path d="M9.5 21v-6a2.5 2.5 0 0 1 5 0v6"/></svg>`,
    heating: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/></svg>`,
    ac: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2v20"/><path d="m17 5-5 3-5-3"/><path d="m17 19-5-3-5 3"/><path d="M2 12h20"/><path d="m5 7 3 5-3 5"/><path d="m19 7-3 5 3 5"/></svg>`,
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

    /* Light Groups & Inline Group Manager */
    .banner-actions {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      flex-shrink: 0;
    }
    .grp-manage-btn {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 7px 11px;
      border-radius: 999px;
      background: var(--ih-card-bg);
      color: var(--ih-text);
      font-size: 12px;
      font-weight: 700;
      transition: transform 0.12s ease, background 0.15s ease;
    }
    .grp-manage-btn.active {
      background: var(--ih-dark-btn);
      color: var(--ih-dark-btn-fg);
    }
    .grp-manage-btn:active { transform: scale(0.95); }
    .grp-cnt {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 16px;
      height: 16px;
      padding: 0 4px;
      border-radius: 999px;
      background: rgba(245, 184, 46, 0.22);
      color: #d97706;
      font-size: 10.5px;
      font-weight: 750;
    }
    .grp-manage-btn.active .grp-cnt {
      background: rgba(255, 255, 255, 0.22);
      color: inherit;
    }

    .area-meta {
      display: inline-flex;
      align-items: center;
      gap: 8px;
    }
    .area-add-btn {
      padding: 2px 8px;
      border-radius: 999px;
      background: var(--ih-sub-bg);
      color: var(--ih-text);
      font-size: 11px;
      font-weight: 650;
      transition: transform 0.12s ease;
    }
    .area-add-btn:active { transform: scale(0.94); }

    .tile-right {
      display: inline-flex;
      align-items: center;
      gap: 5px;
    }
    .tile-badge {
      padding: 2px 7px;
      border-radius: 999px;
      background: var(--ih-card-bg);
      color: var(--ih-muted);
      font-size: 10px;
      font-weight: 700;
    }
    .tile-badge.is-3d {
      background: rgba(245, 184, 46, 0.2);
      color: #d97706;
    }
    .light-tile.is-group {
      box-shadow: inset 0 0 0 1px rgba(245, 184, 46, 0.22);
    }

    .area-expand-btn {
      margin-top: 8px;
      width: 100%;
      padding: 7px 12px;
      border-radius: 14px;
      background: var(--ih-sub-bg);
      color: var(--ih-muted);
      font-size: 11.5px;
      font-weight: 650;
      text-align: center;
      transition: transform 0.12s ease;
    }
    .area-expand-btn:active { transform: scale(0.98); }
    .sub-grid { margin-top: 8px; }

    .hero-edit-btn {
      width: 24px;
      height: 24px;
      border-radius: 50%;
      background: var(--ih-card-bg);
      color: var(--ih-muted);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .hero-edit-btn svg { width: 12px; height: 12px; }

    .hero-members {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      padding-top: 2px;
    }
    .hero-member-pill {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 5px 10px;
      border-radius: 999px;
      background: var(--ih-card-bg);
      color: var(--ih-muted);
      font-size: 11.5px;
      font-weight: 650;
      transition: transform 0.12s ease;
    }
    .hero-member-pill:active { transform: scale(0.94); }
    .hero-member-pill.on {
      color: var(--ih-text);
      box-shadow: inset 0 0 0 1.2px rgba(245, 184, 46, 0.55);
    }
    .hero-member-dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
    }

    .grp-editor {
      background: var(--ih-sub-bg);
      border-radius: var(--ih-radius);
      padding: 14px;
      margin-bottom: 14px;
      display: flex;
      flex-direction: column;
      gap: 11px;
    }
    .grp-ed-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .grp-ed-title {
      font-size: 14px;
      font-weight: 750;
    }
    .grp-ed-btn {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 5px 11px;
      border-radius: 999px;
      background: var(--ih-card-bg);
      color: var(--ih-text);
      font-size: 11.5px;
      font-weight: 650;
    }
    .grp-ed-btn.primary {
      background: var(--ih-dark-btn);
      color: var(--ih-dark-btn-fg);
    }
    .grp-ed-btn:disabled {
      opacity: 0.42;
      cursor: not-allowed;
    }
    .grp-ed-btn svg { width: 12px; height: 12px; }

    .grp-list {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .grp-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 10px 12px;
      border-radius: 16px;
      background: var(--ih-card-bg);
    }
    .grp-row-info { min-width: 0; }
    .grp-row-name {
      font-size: 13.5px;
      font-weight: 700;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .grp-row-sub {
      margin-top: 2px;
      font-size: 11px;
      color: var(--ih-muted);
    }
    .grp-row-acts {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      flex-shrink: 0;
    }
    .grp-3d-pill {
      padding: 4px 8px;
      border-radius: 999px;
      background: var(--ih-sub-bg);
      color: var(--ih-muted);
      font-size: 10.5px;
      font-weight: 700;
    }
    .grp-3d-pill.on {
      background: rgba(245, 184, 46, 0.22);
      color: #d97706;
    }
    .grp-icon-btn {
      width: 28px;
      height: 28px;
      border-radius: 50%;
      background: var(--ih-sub-bg);
      color: var(--ih-muted);
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }
    .grp-icon-btn.danger { color: #ef4444; }
    .grp-icon-btn svg { width: 13px; height: 13px; }

    .grp-sug-block {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .grp-sug-title {
      font-size: 11.5px;
      font-weight: 650;
      color: var(--ih-muted);
    }
    .grp-sug-row {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }
    .grp-sug-chip {
      padding: 6px 10px;
      border-radius: 999px;
      background: var(--ih-card-bg);
      color: var(--ih-text);
      font-size: 11.5px;
      font-weight: 650;
      box-shadow: inset 0 0 0 1px rgba(245, 184, 46, 0.35);
    }

    .grp-room-bar {
      display: flex;
      gap: 6px;
      overflow-x: auto;
      scrollbar-width: none;
    }
    .grp-room-bar::-webkit-scrollbar { display: none; }
    .grp-room-pill {
      padding: 5px 10px;
      border-radius: 999px;
      background: var(--ih-card-bg);
      color: var(--ih-muted);
      font-size: 11.5px;
      font-weight: 650;
      white-space: nowrap;
      flex-shrink: 0;
    }
    .grp-room-pill.active {
      background: var(--ih-dark-btn);
      color: var(--ih-dark-btn-fg);
    }

    .grp-name-input {
      width: 100%;
      padding: 10px 12px;
      border-radius: 14px;
      border: 1px solid rgba(128, 128, 128, 0.22);
      background: var(--ih-card-bg);
      color: var(--ih-text);
      font-family: inherit;
      font-size: 13.5px;
      font-weight: 650;
      outline: none;
    }
    .grp-name-input:focus {
      border-color: #f59e0b;
    }

    .grp-pick-list {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 7px;
      max-height: 220px;
      overflow-y: auto;
    }
    .grp-pick-item {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      padding: 9px 10px;
      border-radius: 14px;
      background: var(--ih-card-bg);
      color: var(--ih-muted);
      font-size: 12px;
      font-weight: 650;
      text-align: left;
    }
    .grp-pick-item.selected {
      color: var(--ih-text);
      box-shadow: inset 0 0 0 1.5px #f59e0b;
      background: rgba(245, 184, 46, 0.14);
    }
    .grp-pick-name {
      min-width: 0;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .grp-pick-check {
      width: 16px;
      height: 16px;
      border-radius: 50%;
      border: 1.5px solid var(--ih-muted);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      font-size: 10px;
    }
    .grp-pick-item.selected .grp-pick-check {
      background: #f59e0b;
      border-color: #f59e0b;
      color: #ffffff;
    }

    .grp-switch-row {
      width: 100%;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 10px 12px;
      border-radius: 14px;
      background: var(--ih-card-bg);
      text-align: left;
    }
    .grp-switch-title {
      font-size: 12.5px;
      font-weight: 700;
    }
    .grp-switch-sub {
      margin-top: 2px;
      font-size: 11px;
      color: var(--ih-muted);
    }
    .grp-ed-foot {
      display: flex;
      align-items: center;
      justify-content: flex-end;
      gap: 8px;
    }
    .grp-save-btn {
      padding: 7px 14px;
      border-radius: 999px;
      background: var(--ih-dark-btn);
      color: var(--ih-dark-btn-fg);
      font-size: 12px;
      font-weight: 700;
    }
    .grp-save-btn:disabled {
      opacity: 0.42;
      cursor: not-allowed;
    }
  `;

  class IHomeLightCard extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: "open" });
      this._config = {};
      this._hass = null;
      this._focusedId = null;
      this._focusedGroupId = null;
      this._expandedAreas = new Set();
      this._editor = null;
      this._pendingGroups = null;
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
      if (!this._editor) {
        this._render();
      }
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

    _toggleGroup(vm, group) {
      if (!group) return;
      const nextOn = !group.is_on;
      for (const m of group.members || []) {
        if (!m.available) continue;
        this._optimistic.set(m.entity_id, {
          is_on: nextOn,
          brightness_pct: nextOn ? Math.max(20, m.brightness_pct || 80) : 0,
          expiresAt: Date.now() + 3500,
        });
      }
      this._render();
      if (vm.entryId) {
        this._callService(DOMAIN, "control_light_group", {
          group_id: group.id,
          on: nextOn,
          entry_id: vm.entryId,
        });
      } else {
        const eids = (group.availableMembers || []).map((m) => m.entity_id);
        if (eids.length) {
          this._callService("light", nextOn ? "turn_on" : "turn_off", { entity_id: eids });
        }
      }
    }

    _setGroupBrightness(vm, group, pct) {
      if (!group) return;
      const val = clamp(Math.round(pct), 1, 100);
      for (const m of group.members || []) {
        if (!m.available) continue;
        this._optimistic.set(m.entity_id, {
          ...(this._optimistic.get(m.entity_id) || {}),
          is_on: true,
          brightness_pct: val,
          expiresAt: Date.now() + 3500,
        });
      }
      this._render();
      clearTimeout(this._debounceTimers.get(`gbri:${group.id}`));
      this._debounceTimers.set(
        `gbri:${group.id}`,
        setTimeout(() => {
          if (vm.entryId) {
            this._callService(DOMAIN, "control_light_group", {
              group_id: group.id,
              brightness_pct: val,
              entry_id: vm.entryId,
            });
          } else {
            for (const m of group.availableMembers || []) {
              const svc = { entity_id: m.entity_id };
              if (m.supports_brightness) svc.brightness_pct = val;
              this._callService("light", "turn_on", svc);
            }
          }
        }, 120)
      );
    }

    _setGroupKelvin(vm, group, kelvin) {
      if (!group) return;
      const val = clamp(Math.round(kelvin), group.min_kelvin || 1700, group.max_kelvin || 6500);
      for (const m of group.members || []) {
        if (!m.available) continue;
        const mVal = clamp(val, m.min_kelvin || 1700, m.max_kelvin || 6500);
        this._optimistic.set(m.entity_id, {
          ...(this._optimistic.get(m.entity_id) || {}),
          is_on: true,
          ...(m.supports_color_temp ? { color_temp_kelvin: mVal } : {}),
          expiresAt: Date.now() + 3500,
        });
      }
      this._render();
      clearTimeout(this._debounceTimers.get(`gct:${group.id}`));
      this._debounceTimers.set(
        `gct:${group.id}`,
        setTimeout(() => {
          if (vm.entryId) {
            this._callService(DOMAIN, "control_light_group", {
              group_id: group.id,
              color_temp_kelvin: val,
              entry_id: vm.entryId,
            });
          } else {
            for (const m of group.availableMembers || []) {
              const svc = { entity_id: m.entity_id };
              if (m.supports_color_temp) {
                svc.color_temp_kelvin = clamp(val, m.min_kelvin || 2700, m.max_kelvin || 6500);
              }
              this._callService("light", "turn_on", svc);
            }
          }
        }, 120)
      );
    }

    _setGroupRgb(vm, group, rgb) {
      if (!group) return;
      for (const m of group.members || []) {
        if (!m.available) continue;
        this._optimistic.set(m.entity_id, {
          is_on: true,
          ...(m.supports_rgb ? { rgb_color: rgb } : {}),
          brightness_pct: Math.max(30, m.brightness_pct || 75),
          expiresAt: Date.now() + 3500,
        });
      }
      this._render();
      if (vm.entryId) {
        this._callService(DOMAIN, "control_light_group", {
          group_id: group.id,
          rgb_color: rgb,
          entry_id: vm.entryId,
        });
      } else {
        for (const m of group.availableMembers || []) {
          const svc = { entity_id: m.entity_id };
          if (m.supports_rgb) svc.rgb_color = rgb;
          this._callService("light", "turn_on", svc);
        }
      }
    }

    _setGroupEffect(vm, group, effect) {
      if (!group) return;
      for (const m of group.members || []) {
        if (!m.available) continue;
        this._optimistic.set(m.entity_id, {
          is_on: true,
          effect,
          expiresAt: Date.now() + 3500,
        });
      }
      this._render();
      if (vm.entryId) {
        this._callService(DOMAIN, "control_light_group", {
          group_id: group.id,
          effect,
          entry_id: vm.entryId,
        });
      } else {
        for (const m of group.availableMembers || []) {
          const svc = { entity_id: m.entity_id };
          if ((m.effect_list || []).includes(effect)) svc.effect = effect;
          this._callService("light", "turn_on", svc);
        }
      }
    }

    _saveGroup(vm, payload, { keepEditorList = false } = {}) {
      const name = String(payload?.name || "").trim().slice(0, 24);
      const entityIds = Array.from(new Set(payload?.entity_ids || [])).filter(Boolean);
      if (!name || entityIds.length === 0) return;

      const groupId = String(payload?.group_id || payload?.id || "").trim() || `grp_${Date.now().toString(36)}`;
      let area = String(payload?.area || "").trim();
      if (!area || area === "全屋") {
        const byId = new Map(vm.lights.map((l) => [l.entity_id, l]));
        const firstArea = entityIds.map((id) => byId.get(id)?.area).find((a) => a && a !== "全屋");
        area = firstArea || "全屋";
      }
      const nextItem = {
        id: groupId,
        name,
        area,
        entity_ids: entityIds,
        show_in_3d: payload?.show_in_3d !== false,
      };
      const baseList = Array.isArray(vm.rawGroups) ? vm.rawGroups : [];
      const exists = baseList.some((g) => g.id === groupId);
      const nextGroups = exists
        ? baseList.map((g) => (g.id === groupId ? nextItem : g))
        : [...baseList, nextItem];

      this._pendingGroups = { groups: nextGroups, expiresAt: Date.now() + 4500 };
      this._focusedGroupId = groupId;
      this._focusedId = null;
      this._editor = keepEditorList ? { mode: "list" } : null;
      this._render();

      const svcPayload = {
        group_id: groupId,
        name,
        entity_ids: entityIds,
        area,
        show_in_3d: nextItem.show_in_3d,
      };
      if (vm.entryId) svcPayload.entry_id = vm.entryId;
      this._callService(DOMAIN, "save_light_group", svcPayload);
    }

    _deleteGroup(vm, groupId) {
      const gid = String(groupId || "").trim();
      if (!gid) return;
      const baseList = Array.isArray(vm.rawGroups) ? vm.rawGroups : [];
      const nextGroups = baseList.filter((g) => g.id !== gid);
      this._pendingGroups = { groups: nextGroups, expiresAt: Date.now() + 4500 };
      if (this._focusedGroupId === gid) this._focusedGroupId = null;
      this._render();

      const svcPayload = { group_id: gid };
      if (vm.entryId) svcPayload.entry_id = vm.entryId;
      this._callService(DOMAIN, "delete_light_group", svcPayload);
    }

    _renderGroupEditor(vm) {
      const ed = this._editor;
      if (!ed) return "";

      if (ed.mode === "list") {
        return `
          <div class="grp-editor">
            <div class="grp-ed-head">
              <span class="grp-ed-title">灯光编组管理</span>
              <div style="display:inline-flex;gap:6px;">
                <button class="grp-ed-btn primary" data-action="new-group">${ICON_PLUS}<span>新建编组</span></button>
                <button class="grp-ed-btn" data-action="close-group-mgr">完成</button>
              </div>
            </div>
            ${
              vm.groups.length > 0
                ? `<div class="grp-list">
                    ${vm.groups
                      .map(
                        (g) => `
                        <div class="grp-row">
                          <div class="grp-row-info">
                            <div class="grp-row-name">${escapeHtml(g.name)}</div>
                            <div class="grp-row-sub">${escapeHtml(g.area)} · ${g.memberCount} 盏灯 · ${g.onCount} 开启</div>
                          </div>
                          <div class="grp-row-acts">
                            <button class="grp-3d-pill ${g.show_in_3d ? "on" : ""}" data-action="toggle-group-3d" data-gid="${escapeHtml(g.id)}" title="3D 视图合并显示">${g.show_in_3d ? "3D 合并" : "3D 单显"}</button>
                            <button class="grp-icon-btn" data-action="edit-group" data-gid="${escapeHtml(g.id)}" aria-label="编辑 ${escapeHtml(g.name)}">${ICON_EDIT}</button>
                            <button class="grp-icon-btn danger" data-action="delete-group" data-gid="${escapeHtml(g.id)}" aria-label="删除 ${escapeHtml(g.name)}">${ICON_TRASH}</button>
                          </div>
                        </div>`
                      )
                      .join("")}
                  </div>`
                : `<div class="grp-sug-title">暂无自定义编组，点击右上角「新建编组」或下方推荐一键创建。</div>`
            }
            ${
              vm.suggestions.length > 0
                ? `<div class="grp-sug-block">
                    <div class="grp-sug-title">智能推荐一键编组</div>
                    <div class="grp-sug-row">
                      ${vm.suggestions
                        .map(
                          (s, idx) =>
                            `<button class="grp-sug-chip" data-action="apply-suggestion" data-sug-idx="${idx}">+ ${escapeHtml(s.name)} (${s.count}盏)</button>`
                        )
                        .join("")}
                    </div>
                  </div>`
                : ""
            }
          </div>
        `;
      }

      const selectedSet = ed.entityIds instanceof Set ? ed.entityIds : new Set();
      const areaChoices = ["全部", ...vm.areaGroups.map((a) => a.area)];
      const roomFilter = ed.area && areaChoices.includes(ed.area) ? ed.area : "全部";
      const pickLights =
        roomFilter === "全部"
          ? vm.lights
          : vm.lights.filter((l) => l.area === roomFilter || selectedSet.has(l.entity_id));
      const canSave = Boolean(String(ed.name || "").trim()) && selectedSet.size >= 1;

      return `
        <div class="grp-editor">
          <div class="grp-ed-head">
            <span class="grp-ed-title">${ed.id ? "编辑编组" : "新建灯光编组"}</span>
            <button class="grp-ed-btn" data-action="editor-back">‹ 返回列表</button>
          </div>
          <input class="grp-name-input" type="text" maxlength="24" placeholder="输入编组名称（如：客厅射灯组）" value="${escapeHtml(ed.name || "")}" />
          <div class="grp-room-bar">
            ${areaChoices
              .map(
                (a) =>
                  `<button class="grp-room-pill ${roomFilter === a ? "active" : ""}" data-action="editor-room" data-area="${escapeHtml(a)}">${escapeHtml(a)}</button>`
              )
              .join("")}
          </div>
          <div class="grp-sug-title">选择灯具（已选 ${selectedSet.size} 盏${selectedSet.size < 2 ? "，建议选择 2 盏及以上" : ""}）</div>
          <div class="grp-pick-list">
            ${pickLights
              .map((l) => {
                const isSel = selectedSet.has(l.entity_id);
                const lbl = roomFilter === "全部" ? `${l.name} · ${l.area}` : l.name;
                return `
                  <button class="grp-pick-item ${isSel ? "selected" : ""}" data-action="editor-toggle-eid" data-eid="${escapeHtml(l.entity_id)}">
                    <span class="grp-pick-name">${escapeHtml(lbl)}</span>
                    <span class="grp-pick-check">${isSel ? "✓" : ""}</span>
                  </button>`;
              })
              .join("")}
          </div>
          <button class="grp-switch-row" data-action="editor-toggle-3d">
            <div>
              <div class="grp-switch-title">在 3D 视图中合并显示</div>
              <div class="grp-switch-sub">放大房间时将组内灯具收起为 1 个控灯圆环</div>
            </div>
            <span class="grp-3d-pill ${ed.showIn3d !== false ? "on" : ""}">${ed.showIn3d !== false ? "已开启" : "已关闭"}</span>
          </button>
          <div class="grp-ed-foot">
            <button class="grp-ed-btn" data-action="close-group-mgr">取消</button>
            <button class="grp-save-btn" data-action="editor-save" ${canSave ? "" : "disabled"}>保存编组</button>
          </div>
        </div>
      `;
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

    _renderHero(vm, target, navCount = vm.lights.length) {
      if (!target) return "";
      const isGroup = Boolean(target.isGroup);
      const [r, g, b] = getLightAccentRgb(target);
      const accent = `rgb(${r},${g},${b})`;
      const softBg = `rgba(${r},${g},${b},0.16)`;
      const briPct = target.is_on ? clamp(target.brightness_pct || 0, 1, 100) : 0;
      const minK = target.min_kelvin || 2700;
      const maxK = target.max_kelvin || 6500;
      const curK = clamp(target.color_temp_kelvin || Math.round((minK + maxK) / 2), minK, maxK);
      const ctPct = ((curK - minK) / Math.max(1, maxK - minK)) * 100;

      const subParts = [target.area];
      if (isGroup) {
        subParts.push(`${target.onCount}/${target.memberCount} 盏开启`);
        if (target.is_on && target.supports_brightness) subParts.push(`亮度 ${briPct}%`);
      } else if (target.is_on) {
        if (target.supports_brightness) subParts.push(`亮度 ${briPct}%`);
        if (target.color_mode === "rgb") subParts.push("氛围彩光");
        else if (target.color_temp_kelvin) subParts.push(`${target.color_temp_kelvin}K`);
      } else {
        subParts.push("已关闭");
      }

      const topEffects = (target.effect_list || []).slice(0, 5);
      const idAttr = isGroup
        ? `data-gid="${escapeHtml(target.id)}"`
        : `data-eid="${escapeHtml(target.entity_id)}"`;

      return `
        <div class="hero-card">
          <div class="hero-top">
            <div class="hero-id">
              <div class="hero-icon" style="background:${target.is_on ? softBg : "var(--ih-card-bg)"};color:${target.is_on ? accent : "var(--ih-muted)"};">${isGroup ? ICON_GROUP : ICON_BULB}</div>
              <div class="hero-name-wrap">
                <div class="hero-name-row">
                  <span class="hero-name">${escapeHtml(target.name)}</span>
                  ${
                    isGroup
                      ? `<button class="hero-edit-btn" data-action="edit-group" data-gid="${escapeHtml(target.id)}" aria-label="编辑编组" title="编辑编组">${ICON_EDIT}</button>`
                      : ""
                  }
                  ${
                    navCount > 1
                      ? `<button class="nav-btn" data-action="prev-light" aria-label="上一项">${ICON_CHEV_L}</button>
                         <button class="nav-btn" data-action="next-light" aria-label="下一项">${ICON_CHEV_R}</button>`
                      : ""
                  }
                </div>
                <div class="hero-sub">${escapeHtml(subParts.join(" · "))}</div>
              </div>
            </div>
            <button class="power-pill ${target.is_on ? "on" : ""}" data-action="${isGroup ? "toggle-group" : "toggle-light"}" ${idAttr}>
              <span>${target.is_on ? "On" : "Off"}</span>
              <span class="status-dot" style="background:${target.is_on ? accent : "var(--ih-muted)"};"></span>
              <span class="power-circle">${ICON_POWER}</span>
            </button>
          </div>

          ${
            target.supports_brightness
              ? `<div class="slider-block">
                  <div class="slider-head">
                    <span>亮度调节</span>
                    <span class="slider-val">${target.is_on ? `${briPct}%` : "已关闭"}</span>
                  </div>
                  <div class="pill-slider-wrap">
                    <div class="pill-slider-fill" style="width:${briPct}%;background:linear-gradient(90deg, rgba(${r},${g},${b},0.45), ${accent});"></div>
                    <input class="range-input" type="range" min="1" max="100" value="${Math.max(1, briPct)}" data-slider="${isGroup ? "group-brightness" : "brightness"}" ${idAttr} aria-label="亮度" />
                  </div>
                </div>`
              : ""
          }

          ${
            target.supports_color_temp
              ? `<div class="slider-block">
                  <div class="slider-head">
                    <span>色温调节</span>
                    <span class="slider-val">${curK}K · ${kelvinLabel(curK)}</span>
                  </div>
                  <div class="pill-slider-wrap ct-track">
                    <span class="ct-thumb" style="left:${clamp(ctPct, 5, 95).toFixed(1)}%;"></span>
                    <input class="range-input" type="range" min="${minK}" max="${maxK}" step="100" value="${curK}" data-slider="${isGroup ? "group-kelvin" : "kelvin"}" ${idAttr} aria-label="色温" />
                  </div>
                </div>`
              : ""
          }

          ${
            target.supports_rgb
              ? `<div class="slider-block">
                  <div class="slider-head"><span>氛围彩光</span><span class="slider-val">RGB</span></div>
                  <div class="swatch-row">
                    ${RGB_PRESETS.map(
                      (p) =>
                        `<button class="swatch-btn" style="background:rgb(${p.rgb.join(",")});" data-action="${isGroup ? "set-group-rgb" : "set-rgb"}" ${idAttr} data-rgb="${p.rgb.join(",")}" title="${p.name}" aria-label="${p.name}"></button>`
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
                        `<button class="effect-chip ${target.is_on && target.effect === ef ? "active" : ""}" data-action="${isGroup ? "set-group-effect" : "set-effect"}" ${idAttr} data-effect="${escapeHtml(ef)}">${escapeHtml(formatEffectLabel(ef))}</button>`
                    )
                    .join("")}
                </div>`
              : ""
          }

          ${
            isGroup && (target.members || []).length > 0
              ? `<div class="hero-members">
                  ${target.members
                    .map((m) => {
                      const [mr, mg, mb] = getLightAccentRgb(m);
                      return `
                        <button class="hero-member-pill ${m.is_on ? "on" : ""}" data-action="toggle-light" data-eid="${escapeHtml(m.entity_id)}">
                          <span class="hero-member-dot" style="background:${!m.available ? "#9ca3af" : m.is_on ? `rgb(${mr},${mg},${mb})` : "var(--ih-muted)"};"></span>
                          <span>${escapeHtml(m.name)}</span>
                        </button>`;
                    })
                    .join("")}
                </div>`
              : ""
          }
        </div>
      `;
    }

    _renderLightTileHtml(l, focused) {
      const [r, g, b] = getLightAccentRgb(l);
      const accent = `rgb(${r},${g},${b})`;
      const isFocused = !focused?.isGroup && l.entity_id === focused?.entity_id;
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
    }

    _renderGroupTileHtml(grp, focused) {
      const [r, g, b] = getLightAccentRgb(grp);
      const accent = `rgb(${r},${g},${b})`;
      const isFocused = Boolean(focused?.isGroup && focused.id === grp.id);
      const bg = !grp.available
        ? "var(--ih-sub-bg)"
        : grp.is_on
        ? isFocused
          ? `rgba(${r},${g},${b},0.22)`
          : `rgba(${r},${g},${b},0.13)`
        : "var(--ih-sub-bg)";
      const status = !grp.available
        ? "离线"
        : grp.is_on
        ? `${grp.onCount}/${grp.memberCount} 开启${grp.supports_brightness ? ` · ${grp.brightness_pct}%` : ""}`
        : `${grp.memberCount} 盏 · 已关闭`;
      return `
        <div class="light-tile is-group" style="background:${bg};" data-action="focus-group" data-gid="${escapeHtml(grp.id)}">
          <div class="tile-top">
            <div class="tile-icon" style="background:${grp.is_on ? accent : "var(--ih-card-bg)"};color:${grp.is_on ? "#ffffff" : "var(--ih-muted)"};">${ICON_GROUP}</div>
            <div class="tile-right">
              ${grp.show_in_3d ? `<span class="tile-badge is-3d">3D</span>` : ""}
              <button class="tile-power ${grp.is_on ? "on" : ""}" data-action="toggle-group" data-gid="${escapeHtml(grp.id)}" aria-label="开关 ${escapeHtml(grp.name)}">${ICON_POWER}</button>
            </div>
          </div>
          <div>
            <div class="tile-name">${escapeHtml(grp.name)}</div>
            <div class="tile-status" ${grp.is_on ? `style="color:${accent};"` : ""}>${escapeHtml(status)}</div>
          </div>
          <div class="mini-bar">
            <div class="mini-bar-fill" style="width:${grp.is_on ? grp.brightness_pct : 0}%;background:${accent};"></div>
          </div>
        </div>`;
    }

    _render() {
      const now = Date.now();
      let groupsOverride = null;
      if (this._pendingGroups) {
        if (now <= this._pendingGroups.expiresAt) {
          groupsOverride = this._pendingGroups.groups;
        } else {
          this._pendingGroups = null;
        }
      }
      const vm = resolveLightsViewModel(this._hass, this._config, this._optimistic, groupsOverride);

      const focusItems = [];
      for (const areaGrp of vm.areaGroups) {
        for (const g of areaGrp.groups) focusItems.push(g);
        for (const l of areaGrp.ungroupedItems) focusItems.push(l);
      }

      let focused = null;
      if (this._focusedGroupId) {
        focused = vm.groups.find((g) => g.id === this._focusedGroupId) || null;
        if (!focused) this._focusedGroupId = null;
      }
      if (!focused && this._focusedId) {
        focused = vm.lights.find((l) => l.entity_id === this._focusedId) || null;
      }
      if (!focused && focusItems.length > 0) {
        focused = focusItems[0];
        if (focused.isGroup) {
          this._focusedGroupId = focused.id;
          this._focusedId = null;
        } else {
          this._focusedId = focused.entity_id;
          this._focusedGroupId = null;
        }
      }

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
              <div class="banner-actions">
                ${
                  vm.lights.length > 1
                    ? `<button class="grp-manage-btn ${this._editor ? "active" : ""}" data-action="open-group-mgr">编组${vm.groups.length > 0 ? `<span class="grp-cnt">${vm.groups.length}</span>` : ""}</button>`
                    : ""
                }
                <button class="all-btn ${anyOn ? "active" : ""}" data-action="toggle-all">${anyOn ? "全关" : "全开"}</button>
              </div>
            </div>
          </div>

          ${this._editor ? this._renderGroupEditor(vm) : ""}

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

          ${this._renderHero(vm, focused, focusItems.length)}

          ${vm.areaGroups
            .map((grp) => {
              const isExpanded = this._expandedAreas.has(grp.area);
              const hasTopTiles = grp.groups.length > 0 || grp.ungroupedItems.length > 0;
              return `
                <div class="area-section">
                  <div class="area-header">
                    <span>${escapeHtml(grp.area)}</span>
                    <div class="area-meta">
                      ${
                        grp.items.length >= 2
                          ? `<button class="area-add-btn" data-action="new-group-area" data-area="${escapeHtml(grp.area)}">+ 编组</button>`
                          : ""
                      }
                      <span>${grp.onCount}/${grp.items.length} 开启</span>
                    </div>
                  </div>
                  ${
                    hasTopTiles
                      ? `<div class="lights-grid">
                          ${grp.groups.map((g) => this._renderGroupTileHtml(g, focused)).join("")}
                          ${grp.ungroupedItems.map((l) => this._renderLightTileHtml(l, focused)).join("")}
                        </div>`
                      : ""
                  }
                  ${
                    grp.groupedItems.length > 0
                      ? `<button class="area-expand-btn" data-action="toggle-area-expand" data-area="${escapeHtml(grp.area)}">${isExpanded ? `收起组内 ${grp.groupedItems.length} 盏单灯 ▴` : `展开组内 ${grp.groupedItems.length} 盏单灯 ▾`}</button>
                         ${
                           isExpanded
                             ? `<div class="lights-grid sub-grid">
                                 ${grp.groupedItems.map((l) => this._renderLightTileHtml(l, focused)).join("")}
                               </div>`
                             : ""
                         }`
                      : ""
                  }
                </div>`;
            })
            .join("")}
        </ha-card>
      `;

      this._bindEvents(vm, focusItems);
    }

    _bindEvents(vm, focusItems = vm.lights) {
      const root = this.shadowRoot;
      if (!root) return;

      const nameInput = root.querySelector(".grp-name-input");
      if (nameInput && this._editor) {
        nameInput.addEventListener("input", (e) => {
          if (!this._editor) return;
          this._editor.name = e.target.value;
          const saveBtn = root.querySelector(".grp-save-btn");
          if (saveBtn) {
            saveBtn.disabled =
              !String(this._editor.name || "").trim() ||
              (this._editor.entityIds?.size || 0) < 1;
          }
        });
      }

      root.querySelectorAll("[data-action]").forEach((el) => {
        el.addEventListener("click", (e) => {
          const action = el.dataset.action;
          if (action !== "focus-light" && action !== "focus-group") e.stopPropagation();

          if (action === "focus-light") {
            this._focusedGroupId = null;
            this._focusedId = el.dataset.eid;
            this._render();
          } else if (action === "focus-group") {
            this._focusedGroupId = el.dataset.gid;
            this._focusedId = null;
            this._render();
          } else if (action === "prev-light" || action === "next-light") {
            if (!focusItems.length) return;
            const curKey = this._focusedGroupId ? `g:${this._focusedGroupId}` : `l:${this._focusedId}`;
            const idx = focusItems.findIndex((item) =>
              item.isGroup ? `g:${item.id}` === curKey : `l:${item.entity_id}` === curKey
            );
            const delta = action === "next-light" ? 1 : -1;
            const next = focusItems[(Math.max(0, idx) + delta + focusItems.length) % focusItems.length];
            if (next) {
              if (next.isGroup) {
                this._focusedGroupId = next.id;
                this._focusedId = null;
              } else {
                this._focusedId = next.entity_id;
                this._focusedGroupId = null;
              }
              this._render();
            }
          } else if (action === "toggle-light") {
            const l = vm.lights.find((x) => x.entity_id === el.dataset.eid);
            this._toggleLight(l);
          } else if (action === "toggle-group") {
            const g = vm.groups.find((x) => x.id === el.dataset.gid);
            this._toggleGroup(vm, g);
          } else if (action === "toggle-all") {
            this._toggleAll(vm);
          } else if (action === "apply-scene") {
            this._applyScene(vm, el.dataset.scene);
          } else if (action === "set-rgb") {
            const l = vm.lights.find((x) => x.entity_id === el.dataset.eid);
            const rgb = String(el.dataset.rgb || "").split(",").map(Number);
            if (l && rgb.length === 3) this._setRgb(l, rgb);
          } else if (action === "set-group-rgb") {
            const g = vm.groups.find((x) => x.id === el.dataset.gid);
            const rgb = String(el.dataset.rgb || "").split(",").map(Number);
            if (g && rgb.length === 3) this._setGroupRgb(vm, g, rgb);
          } else if (action === "set-effect") {
            const l = vm.lights.find((x) => x.entity_id === el.dataset.eid);
            if (l) this._setEffect(l, el.dataset.effect);
          } else if (action === "set-group-effect") {
            const g = vm.groups.find((x) => x.id === el.dataset.gid);
            if (g) this._setGroupEffect(vm, g, el.dataset.effect);
          } else if (action === "toggle-area-expand") {
            const area = el.dataset.area;
            if (this._expandedAreas.has(area)) this._expandedAreas.delete(area);
            else this._expandedAreas.add(area);
            this._render();
          } else if (action === "open-group-mgr") {
            this._editor = this._editor ? null : { mode: "list" };
            this._render();
          } else if (action === "close-group-mgr") {
            this._editor = null;
            this._render();
          } else if (action === "editor-back" || action === "new-group") {
            if (action === "editor-back") {
              this._editor = { mode: "list" };
            } else {
              const firstArea = vm.areaGroups[0]?.area || "全部";
              this._editor = {
                mode: "form",
                id: null,
                name: "",
                area: firstArea,
                entityIds: new Set(),
                showIn3d: true,
              };
            }
            this._render();
          } else if (action === "new-group-area") {
            const area = el.dataset.area || "全部";
            this._editor = {
              mode: "form",
              id: null,
              name: "",
              area,
              entityIds: new Set(),
              showIn3d: true,
            };
            this._render();
          } else if (action === "edit-group") {
            const g = vm.groups.find((x) => x.id === el.dataset.gid);
            if (g) {
              this._editor = {
                mode: "form",
                id: g.id,
                name: g.name,
                area: g.area || "全部",
                entityIds: new Set(g.entity_ids || []),
                showIn3d: g.show_in_3d !== false,
              };
              this._render();
            }
          } else if (action === "delete-group") {
            this._deleteGroup(vm, el.dataset.gid);
          } else if (action === "toggle-group-3d") {
            const g = vm.groups.find((x) => x.id === el.dataset.gid);
            if (g) {
              this._saveGroup(
                vm,
                {
                  group_id: g.id,
                  name: g.name,
                  area: g.area,
                  entity_ids: g.entity_ids,
                  show_in_3d: !g.show_in_3d,
                },
                { keepEditorList: true }
              );
            }
          } else if (action === "apply-suggestion") {
            const sug = vm.suggestions[Number(el.dataset.sugIdx)];
            if (sug) {
              this._saveGroup(vm, sug, { keepEditorList: true });
            }
          } else if (action === "editor-room" && this._editor) {
            this._editor.area = el.dataset.area || "全部";
            this._render();
          } else if (action === "editor-toggle-eid" && this._editor) {
            const eid = el.dataset.eid;
            if (!this._editor.entityIds) this._editor.entityIds = new Set();
            if (this._editor.entityIds.has(eid)) this._editor.entityIds.delete(eid);
            else this._editor.entityIds.add(eid);
            this._render();
          } else if (action === "editor-toggle-3d" && this._editor) {
            this._editor.showIn3d = this._editor.showIn3d === false;
            this._render();
          } else if (action === "editor-save" && this._editor) {
            this._saveGroup(vm, {
              group_id: this._editor.id,
              name: this._editor.name,
              area: this._editor.area === "全部" ? "" : this._editor.area,
              entity_ids: Array.from(this._editor.entityIds || []),
              show_in_3d: this._editor.showIn3d !== false,
            });
          }
        });
      });

      root.querySelectorAll("[data-slider]").forEach((input) => {
        input.addEventListener("input", (e) => {
          const val = Number(e.target.value);
          if (input.dataset.slider === "brightness" || input.dataset.slider === "kelvin") {
            const l = vm.lights.find((x) => x.entity_id === input.dataset.eid);
            if (!l) return;
            if (input.dataset.slider === "brightness") this._setBrightness(l, val);
            else this._setKelvin(l, val);
          } else if (input.dataset.slider === "group-brightness" || input.dataset.slider === "group-kelvin") {
            const g = vm.groups.find((x) => x.id === input.dataset.gid);
            if (!g) return;
            if (input.dataset.slider === "group-brightness") this._setGroupBrightness(vm, g, val);
            else this._setGroupKelvin(vm, g, val);
          }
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
    { id: "ac", label: "空调", icon: "ac", url: "/lovelace/ac" },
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
    } else if (routeId === "ac") {
      const acVm = resolveAcsViewModel(hass, {});
      if (acVm.runningCount > 0) {
        const anyHeat = acVm.acs.some((a) => a.is_on && a.hvac_mode === "heat");
        return { color: anyHeat ? "#f97316" : "#0ea5e9", count: acVm.runningCount };
      }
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
      width: min(384px, calc(100vw - 28px));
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
      width: min(384px, calc(100% - 16px));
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
      white-space: nowrap;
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
  const STATUS_BAR_STYLE_ID = "ihome-status-bar-style";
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
    const docEl = document.documentElement || null;
    const bodyEl = document.body || null;
    const haEl = typeof document.querySelector === "function" ? document.querySelector("home-assistant") : null;
    const targets = [docEl, bodyEl, haEl].filter(Boolean);
    const props = [
      "--app-header-background-color",
      "--app-header-text-color",
      "--app-theme-color",
      "--primary-background-color",
      "--lovelace-background",
      "background-color",
    ];
    const docMatches = !docEl || getInlineStyleProp(docEl, "--app-header-background-color").trim() === hex;
    const styleElExists =
      typeof document.getElementById !== "function" || Boolean(document.getElementById(STATUS_BAR_STYLE_ID));

    if (
      savedStatusBarState &&
      lastAppliedBarHex === hex &&
      lastAppliedBarText === textColor &&
      docMatches &&
      styleElExists &&
      (lastNotifiedExternal || !hasExt)
    ) {
      return;
    }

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

    const fg = textColor || "#ffffff";
    for (const el of targets) {
      setInlineStyleProp(el, "--app-header-background-color", hex);
      setInlineStyleProp(el, "--app-header-text-color", fg);
      setInlineStyleProp(el, "--app-theme-color", hex);
      setInlineStyleProp(el, "--primary-background-color", hex);
      setInlineStyleProp(el, "--lovelace-background", hex);
    }
    for (const el of [docEl, bodyEl].filter(Boolean)) {
      setInlineStyleProp(el, "background-color", hex);
    }
    let lockStyle =
      typeof document.getElementById === "function" ? document.getElementById(STATUS_BAR_STYLE_ID) : null;
    if (!lockStyle && typeof document.createElement === "function" && document.body?.appendChild) {
      lockStyle = document.createElement("style");
      lockStyle.id = STATUS_BAR_STYLE_ID;
      document.body.appendChild(lockStyle);
    }
    if (lockStyle) {
      lockStyle.textContent = `html, body, home-assistant { --app-header-background-color: ${hex} !important; --app-header-text-color: ${fg} !important; --app-theme-color: ${hex} !important; --primary-background-color: ${hex} !important; --lovelace-background: ${hex} !important; background-color: ${hex} !important; }`;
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
    const lockStyle =
      typeof document !== "undefined" && typeof document.getElementById === "function"
        ? document.getElementById(STATUS_BAR_STYLE_ID)
        : null;
    if (lockStyle && typeof lockStyle.remove === "function") {
      lockStyle.remove();
    }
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
  // 3. Interactive 3D Architectural Home View (<ihome-floorplan-card>)
  // ---------------------------------------------------------------------------

  // Fictional four-room demonstration. These coordinates are deliberately
  // unrelated to a household CAD plan or a particular device inventory.
  const FLOORPLAN_ROOMS = [
    { id: "主卧", match: ["主卧", "master"], pin: { x: 30, y: 30 }, airPoint: { x: 25, y: 35 }, center: [-2.5, -2] },
    { id: "儿童房", match: ["儿童房", "次卧", "kids"], pin: { x: 70, y: 30 }, airPoint: { x: 75, y: 35 }, center: [2.5, -2] },
    { id: "书房", match: ["书房", "study"], pin: { x: 70, y: 65 }, airPoint: { x: 75, y: 60 }, center: [2.5, 2] },
    { id: "客厅", match: ["客厅", "living"], pin: { x: 30, y: 65 }, airPoint: { x: 25, y: 60 }, center: [-2.5, 2] },
  ];

  // Generic fixture distribution: live entities determine only capability/type,
  // never a household-specific device ID or private physical position.
  function resolveLightFixtureSpec(light, idxInRoom = 0, countInRoom = 1) {
    const room = inferLightRoom(light.area, light.name, light.entity_id);
    const meta = FLOORPLAN_ROOMS.find((item) => item.id === room);
    if (!meta) return null;
    const name = String(light.name || "").toLowerCase();
    const style = /落地|floor/.test(name) ? "floor"
      : /台灯|desk/.test(name) ? "desk"
      : /灯带|strip/.test(name) ? "strip"
      : /吊灯|pendant/.test(name) ? "pendant"
      : /磁吸|轨道|track/.test(name) ? "track" : "spot";
    const count = Math.max(1, countInRoom);
    const columns = Math.max(1, Math.ceil(Math.sqrt(count)));
    const rows = Math.ceil(count / columns);
    const index = Math.max(0, idxInRoom);
    const col = index % columns;
    const row = Math.floor(index / columns);
    const x = meta.center[0] + (col - (columns - 1) / 2) * Math.min(0.7, 3 / columns);
    const z = meta.center[1] + (row - (rows - 1) / 2) * Math.min(0.7, 2.4 / rows);
    const height = style === "desk" ? 1.1 : style === "floor" ? 1.5 : style === "pendant" ? 1.65 : 2.3;
    return {
      id: light.entity_id || `${room}:${index}`, room, kind: style, style,
      pos: [x, height, z], floorPos: [x, 0.055, z],
      poolRadius: 1.5, stripLen: style === "strip" ? 1.6 : 0.7,
      ry: 0, baseIntensity: 2.1, distance: 5.5,
      x: meta.pin.x, y: meta.pin.y, radius: 18,
    };
  }

  function resolveLightFixturePos(light, idxInRoom = 0, countInRoom = 1) {
    return resolveLightFixtureSpec(light, idxInRoom, countInRoom);
  }

  function resolveFloorplanState(hass, optimisticMap = new Map()) {
    const thermOv = findThermOverview(hass)?.attributes || {};
    const airOv = findAirOverview(hass)?.attributes || {};
    const ihomeOv = findLightsOverview(hass)?.attributes || {};
    const lightVm = resolveLightsViewModel(hass, {}, optimisticMap);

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

    const roomLightCounts = new Map();
    const roomLightIdx = new Map();
    for (const l of lightVm.lights) {
      const z = inferLightRoom(l.area, l.name, l.entity_id);
      roomLightCounts.set(z, (roomLightCounts.get(z) || 0) + 1);
    }
    const fixtures = lightVm.lights
      .map((l) => {
        const z = inferLightRoom(l.area, l.name, l.entity_id);
        const idx = roomLightIdx.get(z) || 0;
        roomLightIdx.set(z, idx + 1);
        const spec = resolveLightFixtureSpec(l, idx, roomLightCounts.get(z) || 1);
        return spec ? { light: l, rgb: getFloorplanLightRgb(l), ...spec } : null;
      })
      .filter(Boolean);
    const fixtureById = new Map(fixtures.map((f) => [f.id, f]));
    const groupAnchors = [];

    const rooms = FLOORPLAN_ROOMS.map((def) => {
      const therm = matchByName(thermRooms, def.match, "room_name");
      const air = matchByName(airRooms, def.match, "room_name");
      const ac =
        acList.find((a) => {
          const hay = `${a.area || ""} ${a.name || ""} ${a.entity_id || ""}`.toLowerCase();
          return def.match.some((k) => hay.includes(k));
        }) || null;
      const lights = lightVm.lights.filter((l) => {
        const zone = inferLightRoom(l.area, l.name, l.entity_id);
        return def.id === zone || def.match.some((k) => zone.toLowerCase().includes(k));
      });
      const roomGroups3d = lightVm.groups
        .filter((g) => {
          if (g.show_in_3d === false) return false;
          if (g.area && g.area !== "全屋") {
            return g.area === def.id || lights.some((l) => g.entity_ids.includes(l.entity_id));
          }
          return lights.some((l) => g.entity_ids.includes(l.entity_id));
        })
        .map((g) => {
          let memberFx = g.entity_ids
            .map((eid) => fixtureById.get(eid))
            .filter((f) => f && f.room === def.id);
          if (memberFx.length === 0) {
            memberFx = g.entity_ids.map((eid) => fixtureById.get(eid)).filter(Boolean);
          }
          const pos =
            memberFx.length > 0
              ? [
                  memberFx.reduce((s, f) => s + f.pos[0], 0) / memberFx.length,
                  memberFx.reduce((s, f) => s + f.pos[1], 0) / memberFx.length,
                  memberFx.reduce((s, f) => s + f.pos[2], 0) / memberFx.length,
                ]
              : null;
          const fx =
            memberFx.length > 0
              ? memberFx.reduce((s, f) => s + f.x, 0) / memberFx.length
              : def.pin.x;
          const fy =
            memberFx.length > 0
              ? memberFx.reduce((s, f) => s + f.y, 0) / memberFx.length
              : def.pin.y;
          const projKey = `group:${g.id}@${def.id}`;
          if (pos) {
            groupAnchors.push({
              key: projKey,
              groupId: g.id,
              room: def.id,
              pos,
              x: fx,
              y: fy,
              memberIds: memberFx.map((f) => f.id),
            });
          }
          return {
            ...g,
            projKey,
            pos,
            x: fx,
            y: fy,
            memberFixtureIds: memberFx.map((f) => f.id),
          };
        });
      const groupedSet = new Set();
      for (const g of roomGroups3d) {
        for (const eid of g.entity_ids) {
          if (lights.some((l) => l.entity_id === eid)) groupedSet.add(eid);
        }
      }
      const ungroupedLights = lights.filter((l) => !groupedSet.has(l.entity_id));
      const lightControlsTotal = roomGroups3d.length + ungroupedLights.length;
      const lightControlsOn =
        roomGroups3d.filter((g) => g.available && g.is_on).length +
        ungroupedLights.filter((l) => l.available && l.is_on).length;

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
        groups3d: roomGroups3d,
        groupedEntityIds: Array.from(groupedSet),
        ungroupedLights,
        lightControlsTotal,
        lightControlsOn,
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

    // Optional outdoor weather entity (e.g., weather.demo_outdoor) for 3D sky atmosphere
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
      ihomeEntryId: lightVm.entryId || null,
      thermEntryId: thermOv.entry_id || null,
      airEntryId: airOv.entry_id || null,
      avgTemp: safeNumber(thermOv.average_current_temperature),
      heatingCount: safeNumber(thermOv.heating_rooms) ?? 0,
      maxPm25: safeNumber(airOv.max_pm25),
      runningPurifiers: safeNumber(airOv.running_purifiers) ?? 0,
      acsOn: acList.filter((a) => a.available && a.is_on).length,
      lightsOn: lightVm.onCount,
      totalLights: lightVm.totalCount,
      groups: lightVm.groups,
      groupAnchors,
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

    /* Real-Time 3D WebGL Stage Canvas */
    .fp-stage {
      position: relative;
      width: 100%;
      aspect-ratio: 1 / 1;
      border-radius: 22px;
      overflow: hidden;
      background: #e5e7eb;
      user-select: none;
    }

    .fp-stage.is-custom-floorplan {
      aspect-ratio: auto;
      height: auto;
      min-height: 680px;
      overflow: visible;
      background: var(--fp-card-bg, #111e30);
      color: var(--fp-text, #e2e8f0);
    }

    .fp-stage.is-custom-floorplan .fp-webgl-host {
      position: relative;
      inset: auto;
      height: auto;
    }

    .fp-custom-error {
      margin: 16px;
      padding: 16px;
      border-radius: 14px;
      background: #1b2434;
      border: 1px solid #ef7a77;
      color: #f8fafc;
      font-size: 14px;
      line-height: 1.5;
    }

    .fp-custom-error p {
      margin: 0 0 12px;
      color: #fecaca;
      white-space: pre-wrap;
    }

    .fp-custom-retry {
      display: inline-flex;
      align-items: center;
      padding: 8px 14px;
      border-radius: 8px;
      border: 1px solid #60a5fa;
      background: #1e3a5f;
      color: #f8fafc;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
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

    .fp-card-topleft {
      position: absolute;
      top: 10px;
      left: 10px;
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 6px;
      pointer-events: none;
    }
    .fp-card-topleft .fp-weather-hud,
    .fp-card-topleft .fp-back-btn,
    .fp-card-topleft .fp-mood-bar {
      position: static;
      pointer-events: auto;
    }
    .fp-card-topright {
      position: absolute;
      top: 10px;
      right: 10px;
      display: inline-flex;
      align-items: center;
      pointer-events: auto;
    }

    /* Top-Right Multi-Select Layer Checkboxes (灯光 / 地暖 / 空气) */
    .fp-layer-checks {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      padding: 3px;
      border-radius: 999px;
      background: rgba(15, 23, 42, 0.44);
      backdrop-filter: blur(16px) saturate(160%);
      -webkit-backdrop-filter: blur(16px) saturate(160%);
      box-shadow: 0 4px 14px rgba(0, 0, 0, 0.18), inset 0 0 0 0.75px rgba(255, 255, 255, 0.22);
    }
    .fp-check-btn {
      display: inline-flex;
      align-items: center;
      gap: 4.5px;
      padding: 4px 8px;
      border-radius: 999px;
      color: rgba(255, 255, 255, 0.58);
      font-size: 10.5px;
      font-weight: 650;
      white-space: nowrap;
      transition: background 0.16s ease, color 0.16s ease, transform 0.12s ease;
    }
    .fp-check-btn:active { transform: scale(0.94); }
    .fp-check-btn.checked {
      background: rgba(255, 255, 255, 0.16);
      color: #ffffff;
    }
    .fp-check-box {
      width: 13px;
      height: 13px;
      border-radius: 4px;
      border: 1.3px solid rgba(255, 255, 255, 0.42);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      transition: background 0.16s ease, border-color 0.16s ease;
    }
    .fp-check-box svg {
      width: 9.5px;
      height: 9.5px;
    }
    .fp-check-btn[data-accent="lights"].checked .fp-check-box {
      background: #f59e0b;
      border-color: #fbbf24;
      color: #ffffff;
    }
    .fp-check-btn[data-accent="heating"].checked .fp-check-box {
      background: #f97316;
      border-color: #fb923c;
      color: #ffffff;
    }
    .fp-check-btn[data-accent="air"].checked .fp-check-box {
      background: #10b981;
      border-color: #34d399;
      color: #ffffff;
    }
    .fp-check-btn[data-accent="controls"].checked .fp-check-box {
      background: #0ea5e9;
      border-color: #38bdf8;
      color: #ffffff;
    }
    .fp-hud-fold-btn {
      width: 22px;
      height: 22px;
      border-radius: 50%;
      color: rgba(255, 255, 255, 0.72);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      transition: background 0.14s ease, color 0.14s ease, transform 0.12s ease;
    }
    .fp-hud-fold-btn:hover { background: rgba(255, 255, 255, 0.14); color: #ffffff; }
    .fp-hud-fold-btn:active { transform: scale(0.92); }
    .fp-hud-fold-btn svg { width: 12px; height: 12px; }

    .fp-hud-unfold-btn {
      width: 30px;
      height: 30px;
      border-radius: 50%;
      background: rgba(15, 23, 42, 0.44);
      backdrop-filter: blur(16px) saturate(160%);
      -webkit-backdrop-filter: blur(16px) saturate(160%);
      box-shadow: 0 4px 14px rgba(0, 0, 0, 0.18), inset 0 0 0 0.75px rgba(255, 255, 255, 0.22);
      color: #ffffff;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      transition: transform 0.14s ease;
    }
    .fp-hud-unfold-btn:active { transform: scale(0.92); }
    .fp-hud-unfold-btn svg { width: 14px; height: 14px; }

    .fp-card-drawer-bar {
      display: flex;
      justify-content: center;
      margin-top: 10px;
    }
    .fp-drawer-hide-btn {
      height: 24px;
      padding: 0 10px;
      border-radius: 999px;
      background: var(--fp-card-bg);
      color: var(--fp-muted);
      font-size: 11px;
      font-weight: 650;
      display: inline-flex;
      align-items: center;
      gap: 4px;
      flex-shrink: 0;
      transition: transform 0.12s ease, color 0.14s ease;
    }
    .fp-drawer-hide-btn:active { transform: scale(0.94); }
    .fp-card-drawer-bar .fp-drawer-hide-btn {
      background: var(--fp-sub-bg);
      color: var(--fp-text);
      height: 28px;
      padding: 0 12px;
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
      flex-shrink: 0;
    }
    @media (max-width: 680px) {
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
    @media (max-width: 460px) {
      .fp-check-btn { padding: 3.5px 6px; font-size: 10px; gap: 3px; }
      .fp-check-box { width: 11.5px; height: 11.5px; }
    }
    @container (max-width: 460px) {
      .fp-check-btn { padding: 3.5px 6px; font-size: 10px; gap: 3px; }
      .fp-check-box { width: 11.5px; height: 11.5px; }
    }
    @container (max-width: 680px) {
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
    @media (max-width: 460px) {
      .fp-check-btn { padding: 3.5px 6px; font-size: 10px; gap: 3px; }
      .fp-check-box { width: 11.5px; height: 11.5px; }
    }
    @container (max-width: 460px) {
      .fp-check-btn { padding: 3.5px 6px; font-size: 10px; gap: 3px; }
      .fp-check-box { width: 11.5px; height: 11.5px; }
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
      width: auto;
      max-width: calc(100vw - 32px);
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
      justify-content: space-between;
      gap: 8px;
    }

    .fp-fs-dock-label {
      font-size: 11.5px;
      font-weight: 700;
      color: var(--fp-muted);
      padding-left: 4px;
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
    [data-control-id], [data-control-id] * {
      -webkit-user-select: none;
      user-select: none;
      -webkit-touch-callout: none;
      -webkit-user-drag: none;
    }
    [data-control-id] { touch-action: none; }
    [data-control-id].is-dragging { z-index: 20; cursor: grabbing; filter: drop-shadow(0 0 8px #f5b82e); }
    .fp-control-settings { border-top: 1px solid rgba(128,128,128,.2); padding-top: 8px; }
    .fp-control-settings-head { display:flex; justify-content:space-between; align-items:center; gap:8px; }
    .fp-control-settings-list { display:grid; gap:6px; max-height:230px; overflow:auto; margin-top:8px; }
    .fp-control-settings-row { display:flex; align-items:center; justify-content:space-between; gap:6px; font-size:12px; }
    .fp-control-settings-row > span { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .fp-control-settings-row button { padding:6px 9px; border-radius:999px; background:var(--fp-card-bg); font-size:11px; white-space:nowrap; }
    .fp-control-settings-row .is-hidden { color:var(--fp-muted); }
    .fp-control-help { font-size:11px; color:var(--fp-muted); margin:7px 0; }
    .fp-control-error { font-size:11px; color:#ef4444; }
    .fp-control-menu { position:absolute; z-index:25; transform:translate(-50%,0); padding:10px; border-radius:16px; background:rgba(20,27,40,.95); color:#fff; pointer-events:auto; box-shadow:0 8px 24px #0006; min-width:185px; }
    .fp-control-menu p { margin:0 0 8px; font-size:11px; }
    .fp-control-menu button { padding:7px 9px; border-radius:999px; background:#ffffff22; color:#fff; margin-right:4px; font-size:11px; border:0; }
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
    .mi-ring.is-group {
      box-shadow: 0 6px 18px rgba(0, 0, 0, 0.36), inset 0 0 0 1.15px rgba(246, 182, 58, 0.52);
    }
    .light-chip.is-group {
      box-shadow: inset 0 0 0 1.1px rgba(245, 184, 46, 0.32);
    }
    .light-chip.is-group.on {
      box-shadow: inset 0 0 0 1.5px rgba(245, 184, 46, 0.72);
    }
    .light-chip .chip-meta {
      font-size: 10.5px;
      opacity: 0.78;
      font-variant-numeric: tabular-nums;
    }
    .light-chip.chip-expand {
      background: transparent;
      border: 1px dashed rgba(128, 128, 128, 0.34);
    }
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

    /* Horizontally scrollable room Switcher Strip inside Bottom Drawer */
    .room-strip {
      display: flex;
      gap: 5px;
      overflow-x: auto;
      scrollbar-width: none;
      -webkit-overflow-scrolling: touch;
      margin-bottom: 2px;
      padding-bottom: 1px;
    }
    .room-strip::-webkit-scrollbar { display: none; }
    .room-chip {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 4px;
      padding: 6px 10px;
      flex-shrink: 0;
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
  const ICON_CHECK_SM = `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="3.2 8.4 6.6 11.8 12.8 4.6"/></svg>`;
  const ICON_SLIDERS_SM = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><line x1="4" y1="7" x2="20" y2="7"/><circle cx="9" cy="7" r="2.2" fill="currentColor"/><line x1="4" y1="17" x2="20" y2="17"/><circle cx="15" cy="17" r="2.2" fill="currentColor"/></svg>`;
  const ICON_CHEV_R_SM = `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 3.5 10.5 8 6 12.5"/></svg>`;

  function buildMiRingHtml({ value, pct, color, iconSvg, label, compact = false, isGroup = false, attrs = "" }) {
    const r = 17;
    const circ = 2 * Math.PI * r;
    const arcLen = circ * 0.75; // 270-degree open-bottom dial (Xiaomi style)
    const fillLen = arcLen * clamp(pct, 0, 1);
    return `
      <button class="mi-ring-wrap" ${attrs}>
        <span class="mi-ring ${compact ? "compact" : ""} ${isGroup ? "is-group" : ""}">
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
    sunny: "#3f89a6",
    sunset: "#634525",
  };

  const ATMOSPHERE_BG = {
    night: "linear-gradient(180deg, #09101c 0%, #09101c 8%, #162336 54%, #2b3d54 100%)",
    rain: "linear-gradient(180deg, #4a627d 0%, #4a627d 8%, #6d86a2 54%, #93acc6 100%)",
    sunny:
      "linear-gradient(180deg, #3f89a6 0%, #3f89a6 8%, rgba(63, 137, 166, 0) 24%), radial-gradient(circle at 16% 24%, rgba(255, 250, 232, 0.44) 0%, rgba(255, 238, 198, 0.16) 24%, rgba(255, 238, 198, 0) 52%), linear-gradient(180deg, #3f89a6 0%, #3f89a6 8%, #73b3c9 54%, #cbe5ec 100%)",
    sunset: "linear-gradient(180deg, #634525 0%, #634525 8%, #8f6f4d 54%, #be9f80 100%)",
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

  function normalizeDefaultLayers(raw) {
    if (Array.isArray(raw)) {
      const set = new Set(raw.map((k) => String(k).toLowerCase()));
      return {
        lights: set.has("lights") || set.has("all"),
        heating: set.has("heating") || set.has("all"),
        air: set.has("air") || set.has("all"),
        controls: set.has("controls") || set.has("all"),
      };
    }
    if (raw && typeof raw === "object") {
      return {
        lights: raw.lights !== false,
        heating: raw.heating !== false,
        air: raw.air !== false,
        controls: raw.controls !== false,
      };
    }
    return { lights: true, heating: true, air: true, controls: true };
  }

  class IHomeFloorplanCard extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: "open" });
      this._config = {};
      this._hass = null;
      this._layers = { lights: true, heating: true, air: true, controls: true };
      this._selectedRoomId = "客厅";
      this._zoomedRoomId = null;
      this._atmosphereOverride = null; // null (auto) | "night" | "sunny" | "sunset" | "rain"
      this._domBuilt = false;
      this._scene3d = null;
      this._loading3d = false;
      this._customRevision = 0;
      this._customLoading = false;
      this._customElement = null;
      this._customFailedRevision = null;
      this._resizeObserver = null;
      this._projected = { rooms: {}, purifiers: {}, acs: {}, fixtures: {} };
      this._optimistic = new Map();
      this._expandedDrawerRooms = new Set();
      this._controlPreferences = {};
      this._pendingControlPreferences = new Map();
      this._controlWriteQueue = new Map();
      this._controlSettingsRooms = new Set();
      this._controlGesture = null;
      this._controlMenu = null;
      this._controlError = "";
      this._controlRefreshTimer = null;
      this._isFullscreen = false;
      this._fsDrawerCollapsed = false;
      this._cardDrawerCollapsed = false;
      this._hudCollapsed = false;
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
      return { title: "我的家", default_fullscreen: true };
    }

    setConfig(config) {
      this._config = {
        title: "我的家",
        default_fullscreen: config?.default_fullscreen !== false,
        engine_url: "/ihome/ihome-3d.js?v=" + CARD_VERSION,
        ...(config || {}),
      };
      if (config?.default_layers !== undefined) {
        this._layers = normalizeDefaultLayers(config.default_layers);
      }
      if (config?.hide_controls === true) {
        this._layers = { ...this._layers, controls: false };
      }
      this._configured = true;
      this._customRevision = (this._customRevision || 0) + 1;
      this._customFailedRevision = null;
      this._customElement?.remove();
      this._customElement = null;
      const isCustomMode = this._config.floorplan !== undefined || this._config.floorplan_url !== undefined;
      if (isCustomMode) {
        if (this._isFullscreen) this._setFullscreen(false, { userInitiated: false });
        this._scene3d?.dispose();
        this._scene3d = null;
      }
      this._ensureDom();
      if (this._stageEl) {
        if (isCustomMode) {
          this._stageEl.classList.add('is-custom-floorplan');
          this._stageEl.classList.remove('night', 'is-fullscreen');
          this._stageEl.style.background = '';
          this._stageEl.style.aspectRatio = '';
          this._stageEl.style.height = '';
          this._stageEl.style.overflow = '';
        } else {
          this._stageEl.classList.remove('is-custom-floorplan');
          this._stageEl.style.background = '';
          this._stageEl.style.aspectRatio = '';
          this._stageEl.style.height = '';
          this._stageEl.style.overflow = '';
          const host = this._stageEl.querySelector('.fp-webgl-host');
          if (host && !this._scene3d) {
            if (typeof host.replaceChildren === 'function') host.replaceChildren();
            else host.textContent = '';
          }
        }
      }
      if (this.isConnected) this._init3D();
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
      if (this._configured) this._init3D();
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
      this._cancelControlGesture();
      clearTimeout(this._controlRefreshTimer);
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
      if (this._controlGesture) return;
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
      if (!this.isConnected || !this._configured || this._config.floorplan !== undefined || this._config.floorplan_url !== undefined || this._config.default_fullscreen === false || isHaEditMode()) {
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
      if (this._config.floorplan !== undefined || this._config.floorplan_url !== undefined) return;
      if (this._scene3d || this._loading3d) return;
      if (typeof window === "undefined" || !this._stageEl) return;
      const host = this._stageEl.querySelector(".fp-webgl-host");
      if (!host) return;
      this._loading3d = true;
      try {
        const url = this._config.engine_url || `/ihome/ihome-3d.js?v=${CARD_VERSION}`;
        const mod = await import(url);
        if (!this.isConnected || this._config.floorplan !== undefined || this._config.floorplan_url !== undefined) {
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
        const fp = resolveFloorplanState(this._hass, this._optimistic);
        const atm = resolveAtmosphereId(this._atmosphereOverride, fp.weather?.state, this._isDark());
        this._scene3d.setAtmosphere(atm);
        this._scene3d.updateState(fp, this._layers);
        if (this._zoomedRoomId) this._scene3d.focusRoom(this._zoomedRoomId);
      } catch (err) {
        console.warn("[iHome 3D] failed to load WebGL scene:", err);
      } finally {
        this._loading3d = false;
      }
    }

    _resolveControlPreferences() {
      const stored = findLightsOverview(this._hass)?.attributes?.control_preferences || {};
      const prefs = { ...stored };
      for (const [id, pending] of this._pendingControlPreferences) {
        const actual = stored[id] || {};
        const acknowledged = pending.reset
          ? !Object.keys(actual).length
          : Object.entries(pending.value).every(([key, value]) => actual[key] === value);
        if (acknowledged || Date.now() > pending.expiresAt) {
          this._pendingControlPreferences.delete(id);
        } else if (pending.reset) {
          delete prefs[id];
        } else {
          prefs[id] = pending.value;
        }
      }
      return prefs;
    }

    async _saveControlPreference(id, patch) {
      if (!id) return;
      const predecessor = this._controlWriteQueue.get(id);
      const operation = (async () => {
        if (predecessor) await predecessor;
        return this._performControlPreferenceSave(id, patch);
      })();
      this._controlWriteQueue.set(id, operation);
      try {
        await operation;
      } finally {
        if (this._controlWriteQueue.get(id) === operation) this._controlWriteQueue.delete(id);
      }
    }

    async _performControlPreferenceSave(id, patch) {
      this._controlMenu = null;
      const previous = this._resolveControlPreferences()[id] || {};
      const value = patch.reset ? {} : { ...previous, ...patch };
      const pending = { value, reset: Boolean(patch.reset), expiresAt: Date.now() + 10000 };
      this._pendingControlPreferences.set(id, pending);
      this._controlError = "";
      this._render();
      try {
        if (typeof this._hass?.callService !== "function") throw new Error("Home Assistant 尚未连接");
        await this._hass.callService(DOMAIN, "set_3d_control", { control_id: id, ...patch });
      } catch (err) {
        if (this._pendingControlPreferences.get(id) === pending) {
          this._pendingControlPreferences.delete(id);
          this._controlError = `3D 开关设置未保存：${err?.message || "请稍后重试"}`;
        }
      }
      this._render();
      clearTimeout(this._controlRefreshTimer);
      this._controlRefreshTimer = setTimeout(() => this._render(), 10100);
    }

    _renderControlSettings(fp, room) {
      const expanded = this._controlSettingsRooms.has(room.id);
      const entries = [
        { id: `room:${room.id}`, name: "全屋视角 · 房间灯光标记" },
        ...(room.groups3d || []).map((g) => ({ id: `group:${g.id}`, name: `${g.name} · 灯组` })),
        ...(room.lights || []).map((l) => ({ id: `light:${l.entity_id}`, name: l.name })),
        ...(room.ac ? [{ id: `ac:${room.id}`, name: "空调圆环" }] : []),
        ...(room.therm ? [{ id: `heating:${room.id}`, name: "地暖圆环" }] : []),
        ...(room.air ? [{ id: `air:${room.id}`, name: "空气标记" }] : []),
      ];
      const prefs = this._resolveControlPreferences();
      const hiddenCount = entries.filter((item) => prefs[item.id]?.hidden).length;
      return `<div class="fp-control-settings">
        <div class="fp-control-settings-head">
          <button class="light-chip" data-fp-action="control-settings" data-room="${escapeHtml(room.id)}">3D 开关设置${hiddenCount ? ` · ${hiddenCount} 个隐藏` : ""} ${expanded ? "▴" : "▾"}</button>
        </div>
        ${this._controlError ? `<div class="fp-control-error" role="alert">${escapeHtml(this._controlError)}</div>` : ""}
        ${expanded ? `<p class="fp-control-help">长按 0.5 秒后拖动；长按松手可隐藏。隐藏不影响灯光效果，仍可在下方恢复。组内单灯设置在取消合并后生效。</p>
          <div class="fp-control-settings-list">${entries.map((item) => {
            const pref = prefs[item.id] || {};
            return `<div class="fp-control-settings-row"><span>${escapeHtml(item.name)}</span><div style="display:flex;gap:4px;flex-shrink:0;">
              <button class="${pref.hidden ? "is-hidden" : ""}" data-fp-action="control-visible" data-control-target="${escapeHtml(item.id)}" data-hidden="${pref.hidden === true}" aria-label="${escapeHtml(item.name)}：${pref.hidden ? "恢复显示" : "隐藏开关"}">${pref.hidden ? "恢复显示" : "隐藏开关"}</button>
              ${pref.offset_x || pref.offset_y ? `<button data-fp-action="control-reset" data-control-target="${escapeHtml(item.id)}">恢复位置</button>` : ""}
            </div></div>`;
          }).join("")}</div>` : ""}
      </div>`;
    }

    _renderControlMenu() {
      const stage = this._stageEl;
      if (!stage) return;
      stage.querySelector(".fp-control-menu")?.remove();
      if (!this._controlMenu) return;
      const { id, x, y } = this._controlMenu;
      const menu = document.createElement("div");
      menu.className = "fp-control-menu";
      menu.style.left = `${clamp(x, 27, 73)}%`;
      menu.style.top = `${clamp(y + 5, 18, 67)}%`;
      menu.setAttribute("role", "dialog");
      menu.setAttribute("aria-label", "3D 开关设置");
      menu.innerHTML = `<p>长按后拖动可调整位置</p><button data-menu="hide">隐藏开关</button><button data-menu="reset">恢复默认</button><button data-menu="close">关闭</button>`;
      menu.addEventListener("pointerdown", (e) => e.stopPropagation());
      menu.querySelectorAll("[data-menu]").forEach((button) => button.addEventListener("click", (e) => {
        e.stopPropagation();
        if (button.dataset.menu === "hide") this._saveControlPreference(id, { hidden: true });
        else if (button.dataset.menu === "reset") this._saveControlPreference(id, { reset: true });
        else { this._controlMenu = null; this._render(); }
      }));
      stage.appendChild(menu);
    }

    _cancelControlGesture() {
      const gesture = this._controlGesture;
      if (!gesture) return;
      clearTimeout(gesture.timer);
      this._controlGesture = null;
      gesture.cleanup?.();
      gesture.el.classList.remove("is-dragging");
      try { gesture.el.releasePointerCapture?.(gesture.pointerId); } catch (_) { /* detached */ }
    }

    _bindControlDrag(el) {
      if (el._controlDragBound) return;
      el._controlDragBound = true;
      const preventNativeSelection = (e) => e.preventDefault();
      el.addEventListener("contextmenu", preventNativeSelection);
      el.addEventListener("selectstart", preventNativeSelection);
      el.addEventListener("dragstart", preventNativeSelection);
      // Cancel mouse text-selection defaults, not pointer/touch defaults: short
      // taps must still synthesize their normal click on iOS/WKWebView.
      el.addEventListener("mousedown", (e) => {
        if (e.button === 0) e.preventDefault();
      });
      el.addEventListener("pointerdown", (e) => {
        if (e.button !== undefined && e.button !== 0) return;
        if (e.isPrimary === false || this._controlGesture) return;
        e.stopPropagation();
        this._controlMenu = null;
        this._stageEl?.querySelector(".fp-control-menu")?.remove();
        const rect = this._stageEl?.getBoundingClientRect?.();
        if (!rect?.width || !rect?.height) return;
        const id = el.dataset.controlId;
        const pref = this._resolveControlPreferences()[id] || {};
        const startX = parseFloat(el.style.left) || 50;
        const startY = parseFloat(el.style.top) || 50;
        const gesture = {
          el, id, rect, pointerId: e.pointerId, startClientX: e.clientX, startClientY: e.clientY,
          startX, startY, x: startX, y: startY, active: false, moved: false,
          baseX: safeNumber(el.dataset.controlBaseX) ?? startX - (safeNumber(pref.offset_x) || 0),
          baseY: safeNumber(el.dataset.controlBaseY) ?? startY - (safeNumber(pref.offset_y) || 0),
        };
        this._controlGesture = gesture;
        const cancel = () => {
          if (this._controlGesture !== gesture) return;
          el._suppressControlClick = true;
          setTimeout(() => { el._suppressControlClick = false; }, 500);
          this._cancelControlGesture();
          this._render();
        };
        const keydown = (event) => { if (event.key === "Escape") cancel(); };
        window.addEventListener("blur", cancel);
        window.addEventListener("keydown", keydown);
        gesture.cleanup = () => {
          window.removeEventListener("blur", cancel);
          window.removeEventListener("keydown", keydown);
        };
        gesture.timer = setTimeout(() => {
          if (this._controlGesture !== gesture) return;
          gesture.active = true;
          el._suppressControlClick = true;
          el.classList.add("is-dragging");
        }, 500);
        try { el.setPointerCapture?.(e.pointerId); } catch (_) { /* unsupported */ }
      });
      el.addEventListener("pointermove", (e) => {
        const g = this._controlGesture;
        if (!g || g.el !== el || g.pointerId !== e.pointerId) return;
        e.stopPropagation();
        const dx = e.clientX - g.startClientX;
        const dy = e.clientY - g.startClientY;
        if (g.aborted) return;
        if (!g.active) {
          if (Math.hypot(dx, dy) > 8) {
            clearTimeout(g.timer);
            g.aborted = true;
            el._suppressControlClick = true;
          }
          return;
        }
        e.preventDefault();
        if (Math.hypot(dx, dy) > 3) g.moved = true;
        const hasNav = ACTIVE_NAVBARS.size > 0 && !isHaEditMode();
        const maxY = this._isFullscreen ? (!this._fsDrawerCollapsed ? (hasNav ? 58 : 70) : (hasNav ? 78 : 84)) : 84;
        g.x = clamp(g.startX + dx / g.rect.width * 100, Math.max(8, g.baseX - 80), Math.min(92, g.baseX + 80));
        g.y = clamp(g.startY + dy / g.rect.height * 100, Math.max(15, g.baseY - 80), Math.min(maxY, g.baseY + 80));
        el.style.left = `${g.x.toFixed(2)}%`;
        el.style.top = `${g.y.toFixed(2)}%`;
      });
      const finish = (e, cancelled) => {
        const g = this._controlGesture;
        if (!g || g.el !== el || g.pointerId !== e.pointerId) return;
        e.stopPropagation();
        if (g.active || g.aborted || cancelled) {
          e.preventDefault();
          el._suppressControlClick = true;
          setTimeout(() => { el._suppressControlClick = false; }, 500);
        }
        this._cancelControlGesture();
        if (cancelled) { this._render(); return; }
        if (g.active && g.moved) {
          this._saveControlPreference(g.id, {
            offset_x: Number(clamp(g.x - g.baseX, -80, 80).toFixed(2)),
            offset_y: Number(clamp(g.y - g.baseY, -80, 80).toFixed(2)),
          });
        } else if (g.active) {
          this._controlMenu = { id: g.id, x: g.x, y: g.y };
          this._render();
        }
        // Short taps keep their original DOM target so the ordinary click still works.
      };
      el.addEventListener("pointerup", (e) => finish(e, false));
      el.addEventListener("pointercancel", (e) => finish(e, true));
      el.addEventListener("lostpointercapture", (e) => finish(e, true));
    }

    _syncProjectedPositions() {
      if (!this._stageEl || this._controlGesture) return;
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

      // Avoid AC and floor-heating ring overlap when zoomed into a room showing both
      const acRing = overlay.querySelector("[data-proj-ac]");
      const thermRing = overlay.querySelector("[data-proj-room]");
      if (acRing && thermRing && acRing.style.display !== "none" && thermRing.style.display !== "none") {
        const ax = parseFloat(acRing.style.left);
        const ay = parseFloat(acRing.style.top);
        const tx = parseFloat(thermRing.style.left);
        const ty = parseFloat(thermRing.style.top);
        if (Number.isFinite(ax) && Number.isFinite(tx)) {
          const dist = Math.hypot(tx - ax, ty - ay);
          if (dist < 11) {
            const shift = (11 - dist) * 0.55;
            acRing.style.left = `${clamp(ax - shift, 14, 86).toFixed(2)}%`;
            thermRing.style.left = `${clamp(tx + shift, 14, 86).toFixed(2)}%`;
          }
        }
      }

      // Individual & group fixture dials when zoomed: apply lightweight 2D separation so close rings never overlap
      const resolveFixtureProj = (el) => {
        const key = el.dataset.projKey;
        const direct = this._projected.fixtures?.[key];
        if (direct) return direct;
        if (el.dataset.projGroup === "1" && el.dataset.members) {
          const pts = el.dataset.members
            .split(",")
            .map((id) => this._projected.fixtures?.[id])
            .filter((p) => p && p.visible);
          if (pts.length > 0) {
            return {
              x: pts.reduce((s, p) => s + p.x, 0) / pts.length,
              y: pts.reduce((s, p) => s + p.y, 0) / pts.length,
              visible: true,
            };
          }
        }
        return null;
      };
      const fixNodes = [];
      overlay.querySelectorAll("[data-proj-fixture]").forEach((el) => {
        const p = resolveFixtureProj(el);
        if (!p || !p.visible) {
          el.style.display = "none";
          return;
        }
        el.style.display = "";
        fixNodes.push({
          el,
          x: clamp(p.x, 13, 87),
          y: clamp(p.y, 15, maxY),
        });
      });
      if (fixNodes.length > 0) {
        const fixedAnchors = [];
        overlay.querySelectorAll("[data-proj-room], [data-proj-ac]").forEach((el) => {
          if (el.style.display === "none") return;
          const ax = parseFloat(el.style.left);
          const ay = parseFloat(el.style.top);
          if (Number.isFinite(ax) && Number.isFinite(ay)) fixedAnchors.push({ x: ax, y: ay });
        });
        fixNodes.sort((a, b) => a.x - b.x || a.y - b.y);
        const minDist = 9.8;
        const anchorDist = 10.5;
        for (let iter = 0; iter < 4; iter++) {
          for (const n of fixNodes) {
            for (const obs of fixedAnchors) {
              const dx = n.x - obs.x;
              const dy = n.y - obs.y;
              const dist = Math.hypot(dx, dy);
              if (dist < anchorDist) {
                const push = (anchorDist - dist) * 0.55;
                const nx = dist > 0.01 ? dx / dist : 0;
                const ny = dist > 0.01 ? dy / dist : -1;
                n.x = clamp(n.x + nx * push, 13, 87);
                n.y = clamp(n.y + ny * push, 15, maxY);
              }
            }
          }
          for (let i = 0; i < fixNodes.length; i++) {
            for (let j = i + 1; j < fixNodes.length; j++) {
              const a = fixNodes[i];
              const b = fixNodes[j];
              const dx = b.x - a.x;
              const dy = b.y - a.y;
              const dist = Math.hypot(dx, dy);
              if (dist < minDist) {
                const push = (minDist - dist) * 0.52;
                const nx = dist > 0.01 ? dx / dist : 1;
                const ny = dist > 0.01 ? dy / dist : 0;
                a.x = clamp(a.x - nx * push, 13, 87);
                a.y = clamp(a.y - ny * push, 15, maxY);
                b.x = clamp(b.x + nx * push, 13, 87);
                b.y = clamp(b.y + ny * push, 15, maxY);
              }
            }
          }
        }
        for (const n of fixNodes) {
          n.el.style.left = `${n.x.toFixed(2)}%`;
          n.el.style.top = `${n.y.toFixed(2)}%`;
        }
      }
      overlay.querySelectorAll("[data-control-id]").forEach((el) => {
        const id = el.dataset.controlId;
        const x = parseFloat(el.style.left);
        const y = parseFloat(el.style.top);
        if (!Number.isFinite(x) || !Number.isFinite(y)) return;
        el.dataset.controlBaseX = String(x);
        el.dataset.controlBaseY = String(y);
        const pref = this._controlPreferences[id] || {};
        el.style.left = `${clamp(x + (safeNumber(pref.offset_x) || 0), 8, 92).toFixed(2)}%`;
        el.style.top = `${clamp(y + (safeNumber(pref.offset_y) || 0), 15, maxY).toFixed(2)}%`;
      });
    }

    _renderDrawer(fp, room, { showDrawerToggle = false } = {}) {
      if (!room) return "";
      const showLights = Boolean(this._layers.lights);
      const showHeat = Boolean(this._layers.heating);
      const showAir = Boolean(this._layers.air);

      const therm = showHeat ? room.therm : null;
      const air = showAir ? room.air : null;
      const ac = showAir ? room.ac : null;
      const lights = showLights ? room.lights || [] : [];
      const badges = [];
      if (showAir && room.acOn && ac) {
        const isAcHeat = ac.hvac_mode === "heat" || ac.hvac_action === "heating";
        badges.push({ text: isAcHeat ? "空调制热中" : "空调制冷中", color: isAcHeat ? "#f97316" : "#0ea5e9" });
      }
      if (showHeat) {
        if (room.isHeating) badges.push({ text: "地暖加热中", color: "#ff5a36" });
        else if (room.thermOn) badges.push({ text: "地暖保温", color: "#17cea9" });
      }
      if (showAir) {
        if (room.needsVentilation) badges.push({ text: `CO₂ ${room.co2} · 建议通风`, color: "#d97706" });
        if (air?.filter_life != null) badges.push({ text: `滤芯 ${air.filter_life}%`, color: null });
      }

      const drawerRooms = fp.rooms.filter(
        (r) => (r.lights?.length || 0) > 0 || r.therm || r.ac || r.air
      );
      const hasAnySection = Boolean(ac || therm || air || lights.length > 0);

      return `
        <div class="room-drawer">
          <div class="room-strip">
            ${drawerRooms
              .map((r) => {
                const active = r.id === room.id;
                return `
                  <button class="room-chip ${active ? "active" : ""}" data-fp-action="zoom-room" data-room="${escapeHtml(r.id)}">
                    <span>${escapeHtml(r.id)}</span>
                    <span class="chip-dots">
                      ${showAir && r.acOn ? `<span class="chip-dot" style="background:${r.acMode === "heat" ? "#fb923c" : "#38bdf8"};"></span>` : ""}
                      ${showHeat && r.isHeating ? `<span class="chip-dot" style="background:#f97316;"></span>` : ""}
                      ${showAir && (r.needsVentilation ? `<span class="chip-dot" style="background:#f59e0b;"></span>` : r.purifierOn ? `<span class="chip-dot" style="background:#17cea9;"></span>` : "")}
                      ${showLights && r.lightsOn > 0 ? `<span class="chip-dot" style="background:#f5b82e;"></span>` : ""}
                    </span>
                  </button>`;
              })
              .join("")}
          </div>
          <div class="drawer-head">
            <div class="drawer-title">
              <span>${escapeHtml(room.id)}</span>
              ${(showHeat || showAir) && room.temp != null ? `<span style="font-size:12.5px;color:var(--fp-muted);font-weight:600;">${room.temp}°C</span>` : ""}
            </div>
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;justify-content:flex-end;">
              <div class="drawer-badges">
                ${badges
                  .map(
                    (b) =>
                      `<span class="mini-tag" ${b.color ? `style="color:${b.color};"` : ""}>${escapeHtml(b.text)}</span>`
                  )
                  .join("")}
              </div>
              ${
                showDrawerToggle
                  ? `<button class="fp-drawer-hide-btn" data-fp-action="toggle-card-collapse" aria-label="隐藏控制项" title="隐藏控制项">收起 ▴</button>`
                  : ""
              }
            </div>
          </div>

          ${
            !hasAnySection
              ? `<div class="ctrl-sub" style="text-align:center;padding:8px 0;">已在右上角隐藏灯光、地暖与空气图层，勾选即可恢复显示</div>`
              : ""
          }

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
            lights.length > 0
              ? (() => {
                  const groups3d = room.groups3d || [];
                  const groupedSet = new Set(room.groupedEntityIds || []);
                  const renderLightChip = (l) => {
                    const [r, g, b] = getFloorplanLightRgb(l);
                    return `
                      <button class="light-chip ${l.is_on ? "on" : ""}" data-fp-action="toggle-light" data-eid="${escapeHtml(l.entity_id)}">
                        <span class="dot" style="background:${!l.available ? "#9ca3af" : l.is_on ? `rgb(${r},${g},${b})` : "var(--fp-muted)"};"></span>
                        <span>${escapeHtml(l.name)}${!l.available ? " (离线)" : l.is_on && l.brightness_pct ? ` ${l.brightness_pct}%` : ""}</span>
                      </button>`;
                  };
                  if (groups3d.length === 0) {
                    return `<div class="light-chips">${lights.map(renderLightChip).join("")}</div>`;
                  }
                  const ungroupedLights = lights.filter((l) => !groupedSet.has(l.entity_id));
                  const groupedLights = lights.filter((l) => groupedSet.has(l.entity_id));
                  const expanded = this._expandedDrawerRooms.has(room.id);
                  return `
                    <div class="light-chips">
                      ${groups3d
                        .map((grp) => {
                          const [r, g, b] = getFloorplanLightRgb(grp.onMembers?.[0] || grp.members?.[0]);
                          const countTxt = !grp.available ? "离线" : `${grp.onCount}/${grp.memberCount}`;
                          return `
                            <button class="light-chip is-group ${grp.is_on ? "on" : ""}" data-fp-action="toggle-group" data-gid="${escapeHtml(grp.id)}">
                              <span class="dot" style="background:${!grp.available ? "#9ca3af" : grp.is_on ? `rgb(${r},${g},${b})` : "var(--fp-muted)"};"></span>
                              <span>${escapeHtml(grp.name)}</span>
                              <span class="chip-meta">${escapeHtml(countTxt)}</span>
                            </button>`;
                        })
                        .join("")}
                      ${ungroupedLights.map(renderLightChip).join("")}
                      ${
                        groupedLights.length > 0
                          ? `<button class="light-chip chip-expand" data-fp-action="toggle-drawer-lights" data-room="${escapeHtml(room.id)}">${expanded ? "收起单灯 ▴" : `单灯 (${groupedLights.length}) ▾`}</button>`
                          : ""
                      }
                    </div>
                    ${
                      expanded && groupedLights.length > 0
                        ? `<div class="light-chips">${groupedLights.map(renderLightChip).join("")}</div>`
                        : ""
                    }
                  `;
                })()
              : ""
          }
          ${this._renderControlSettings(fp, room)}
        </div>
      `;
    }

    _importFloorplanEditorModule() {
      return import(`/ihome/floorplan-editor.js?v=${CARD_VERSION}`);
    }

    async _renderConfiguredFloorplan() {
      if (this._customElement) { this._customElement.hass = this._hass; return; }
      if (this._customLoading) return;
      const revision = this._customRevision;
      if (this._customFailedRevision === revision) return;
      this._customLoading = true;
      try {
        await this._importFloorplanEditorModule();
        if (revision !== this._customRevision || !this.isConnected) return;
        const child = document.createElement('ihome-configured-floorplan');
        child.setSource(this._config);
        child.hass = this._hass;
        this._customElement = child;
        const host = this._stageEl.querySelector('.fp-webgl-host');
        this._stageEl.classList.add('is-custom-floorplan');
        this._stageEl.classList.remove('night', 'is-fullscreen');
        this._stageEl.style.background = '';
        this._stageEl.style.aspectRatio = '';
        this._stageEl.style.height = '';
        this._stageEl.style.overflow = '';
        if (typeof host.replaceChildren === 'function') host.replaceChildren(child);
        else {
          host.textContent = '';
          host.appendChild(child);
        }
      } catch (e) {
        if (revision !== this._customRevision || !this.isConnected) return;
        this._customFailedRevision = revision;
        const host = this._stageEl?.querySelector('.fp-webgl-host');
        if (host) {
          const box = document.createElement('div');
          box.className = 'fp-custom-error';
          box.setAttribute('role', 'alert');
          const msg = document.createElement('p');
          msg.textContent = `配置器模块加载失败：${e?.message || e}`;
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'fp-custom-retry';
          btn.textContent = '重试加载';
          btn.onclick = () => {
            if (this._customFailedRevision === revision) {
              this._customFailedRevision = null;
              this._renderConfiguredFloorplan();
            }
          };
          box.appendChild(msg);
          box.appendChild(btn);
          if (typeof host.replaceChildren === 'function') host.replaceChildren(box);
          else {
            host.textContent = '';
            host.appendChild(box);
          }
        }
      } finally {
        this._customLoading = false;
        if (
          revision !== this._customRevision &&
          this.isConnected &&
          (this._config.floorplan !== undefined || this._config.floorplan_url !== undefined) &&
          this._customFailedRevision !== this._customRevision
        ) {
          this._renderConfiguredFloorplan();
        }
      }
    }

    _render() {
      if (this._controlGesture) return;
      this._ensureDom();
      const root = this.shadowRoot;
      if (!root) return;
      if (this._config.floorplan !== undefined || this._config.floorplan_url !== undefined) {
        for (const slot of ['.fp-header-slot', '.fp-controls-slot', '.fp-drawer-slot', '.fp-overlay-slot', '.fp-hud-slot']) {
          const element = root.querySelector(slot); if (element) element.innerHTML = '';
        }
        if (this._stageEl) {
          this._stageEl.classList.add('is-custom-floorplan');
          this._stageEl.classList.remove('night', 'is-fullscreen');
          this._stageEl.style.background = '';
          this._stageEl.style.aspectRatio = '';
          this._stageEl.style.height = '';
          this._stageEl.style.overflow = '';
        }
        this._renderConfiguredFloorplan();
        return;
      }

      const showLights = Boolean(this._layers.lights);
      const showHeat = Boolean(this._layers.heating);
      const showAir = Boolean(this._layers.air);
      const showControls = this._layers.controls !== false;
      const soloLights = showLights && !showHeat && !showAir;
      const soloHeat = showHeat && !showLights && !showAir;
      const soloAir = showAir && !showLights && !showHeat;

      const fp = resolveFloorplanState(this._hass, this._optimistic);
      this._controlPreferences = this._resolveControlPreferences();
      const selectedRoom = fp.rooms.find((r) => r.id === this._selectedRoomId) || fp.rooms[0];
      const zoomedRoom = this._zoomedRoomId
        ? fp.rooms.find((r) => r.id === this._zoomedRoomId) || null
        : null;
      const isZoomed = Boolean(zoomedRoom);
      const atmId = resolveAtmosphereId(this._atmosphereOverride, fp.weather?.state, this._isDark());

      const summaryParts = [];
      if ((showHeat || showAir) && fp.avgTemp != null) summaryParts.push(`均温 ${fp.avgTemp}°C`);
      if (showAir && fp.maxPm25 != null) summaryParts.push(`PM2.5 ${fp.maxPm25}`);
      if (showLights) summaryParts.push(fp.lightsOn > 0 ? `${fp.lightsOn} 灯开启` : "灯光全关");
      if (summaryParts.length === 0) summaryParts.push("3D 全屋视图");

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

      // 2. Controls Slot (layer toggles moved to top-right HUD checkboxes)
      const ctrlSlot = root.querySelector(".fp-controls-slot");
      if (ctrlSlot) {
        ctrlSlot.innerHTML = "";
      }

      // 3. Stage & 3D WebGL Canvas (uses direct _stageEl ref so Fullscreen portal reparenting is seamless!)
      const stage = this._stageEl || root.querySelector(".fp-stage");
      const webglHost = stage?.querySelector(".fp-webgl-host");
      const overlaySlot = stage?.querySelector(".fp-overlay-slot");
      const hudSlot = stage?.querySelector(".fp-hud-slot");
      const isFs = this._isFullscreen;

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

      if (this._scene3d) {
        this._scene3d.setAtmosphere(atmId);
        this._scene3d.updateState(fp, this._layers);
      } else if (this._configured) {
        this._init3D();
      }

      // Render Xiaomi-style non-blocking 3D micro-indicators (strictly gated by top-right checkboxes in BOTH overview & zoomed!)
      const hasNav = ACTIVE_NAVBARS.size > 0 && !isHaEditMode();
      const maxY = isFs ? (!this._fsDrawerCollapsed ? (hasNav ? 58 : 70) : (hasNav ? 78 : 84)) : 84;
      const posStyle = (p, fallbackX, fallbackY, minY = 14, minX = 15, maxX = 85) => {
        const x = p ? clamp(p.x, minX, maxX) : fallbackX;
        const y = p ? clamp(p.y, minY, maxY) : fallbackY;
        return `left:${x.toFixed(2)}%;top:${y.toFixed(2)}%;${p && !p.visible ? "display:none;" : ""}`;
      };

      const overlayParts = [];

      if (showControls) {
        // 1. Air Purifier Callouts (only when 空气 + 控制 are checked)
        const airRooms = showAir
          ? fp.rooms.filter((r) => {
              if (!r.air) return false;
              if (isZoomed) return r.id === zoomedRoom.id;
              if (soloAir) return true;
              return Boolean(r.needsVentilation || r.purifierOn);
            })
          : [];
        const visibleAirRooms =
          !isZoomed && showAir && !soloAir
            ? [
                ...airRooms.filter((r) => r.needsVentilation),
                ...airRooms.filter((r) => !r.needsVentilation).slice(0, 1),
              ]
            : airRooms;

        for (const r of visibleAirRooms) {
          const p = this._projected.purifiers?.[r.id];
          const warn = Boolean(r.needsVentilation || (r.pm25 != null && r.pm25 >= 75));
          const text = r.needsVentilation
            ? isZoomed || soloAir
              ? `CO₂ ${r.co2} · 通风`
              : `CO₂ ${r.co2}`
            : r.pm25 != null
            ? r.pm25 <= 35
              ? isZoomed || soloAir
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

        // 2. Active AC Indicators (only when 空气 + 控制 are checked)
        const acRooms = showAir
          ? fp.rooms.filter((r) => {
              if (!r.acOn) return false;
              if (isZoomed) return r.id === zoomedRoom.id;
              return true;
            })
          : [];
        const acShownIds = new Set();
        for (const r of acRooms) {
          acShownIds.add(r.id);
          const p = this._projected.acs?.[r.id] || this._projected.rooms?.[r.id];
          const isAcHeat = r.ac?.hvac_mode === "heat" || r.ac?.hvac_action === "heating";
          const tgtT = safeNumber(r.ac?.target_temperature) ?? r.temp;
          const color = isAcHeat ? "#fb923c" : "#38bdf8";
          const iconSvg = isAcHeat ? ICON_SUN_SM : ICON_SNOW_SM;
          if (isZoomed || soloAir) {
            const pct = tgtT != null ? clamp((tgtT - 16) / 14, 0.15, 1) : 0.5;
            overlayParts.push(
              buildMiRingHtml({
                value: `${tgtT != null ? Math.round(tgtT) : "--"}°`,
                pct,
                color,
                iconSvg,
                label: isZoomed ? `${r.id} 空调` : r.id,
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

        // 3. Heating / Temp Micro-Indicators (only when 地暖 + 控制 are checked)
        const thermRooms = showHeat
          ? fp.rooms.filter((r) => {
              if (!r.therm) return false;
              if (isZoomed) return r.id === zoomedRoom.id;
              if (soloHeat) return true;
              return Boolean(r.isHeating);
            })
          : [];
        const thermShownIds = new Set();
        for (const r of thermRooms) {
          thermShownIds.add(r.id);
          const p = this._projected.rooms?.[r.id];
          const curT = r.temp ?? safeNumber(r.therm.target_temperature);
          const tgtT = safeNumber(r.therm.target_temperature);
          if (soloHeat || isZoomed) {
            const color = r.isHeating ? "#ff5a36" : r.thermOn ? "#17cea9" : "#94a3b8";
            const pct = curT != null ? clamp((curT - 12) / 18, 0.12, 1) : 0.4;
            overlayParts.push(
              buildMiRingHtml({
                value: `${curT != null ? Math.round(curT) : "--"}°`,
                pct: r.thermOn ? pct : 0,
                color,
                iconSvg: ICON_FLAME_SM,
                label: isZoomed && tgtT != null ? `${r.id} 目标 ${tgtT}°` : soloHeat ? r.id : "",
                compact: !isZoomed,
                attrs: `style="${posStyle(p, r.pin.x, r.pin.y, 14, 15, 85)}" data-proj-room="1" data-proj-key="${escapeHtml(r.id)}" data-control-id="heating:${escapeHtml(r.id)}" data-fp-action="zoom-room" data-room="${escapeHtml(r.id)}"`,
              })
            );
          } else {
            const showT = tgtT ?? curT;
            overlayParts.push(
              `<button class="mi-callout" style="${posStyle(p, r.pin.x, r.pin.y, 14, 15, 85)}" data-proj-room="1" data-proj-key="${escapeHtml(r.id)}" data-control-id="heating:${escapeHtml(r.id)}" data-fp-action="zoom-room" data-room="${escapeHtml(r.id)}"><span style="color:#fb923c;display:inline-flex;">${ICON_FLAME_SM}</span><span>${showT != null ? `${showT}°C` : "--"}</span></button>`
            );
          }
        }

        // 4. Lighting Layer Indicators (only when 灯光 + 控制 are checked)
        if (showLights && !isZoomed) {
          if (soloLights || !showHeat) {
            for (const r of fp.rooms) {
              if (!r.lights || r.lights.length === 0) continue;
              if (!soloLights && acShownIds.has(r.id)) continue;
              const onLights = r.lights.filter((l) => l.available && l.is_on);
              const isOn = onLights.length > 0;
              const hasGroups = (r.groups3d?.length || 0) > 0;
              const ctrlTotal = hasGroups ? r.lightControlsTotal : r.lights.length;
              const ctrlOn = hasGroups ? r.lightControlsOn : onLights.length;
              const singleTarget = ctrlTotal === 1 ? (hasGroups ? r.groups3d[0] || onLights[0] : onLights[0]) : null;
              const [cr, cg, cb] = isOn ? getFloorplanLightRgb(onLights[0]) : [100, 116, 139];
              const color = isOn ? `rgb(${cr},${cg},${cb})` : "#64748b";
              const p = this._projected.rooms?.[r.id];
              const val = isOn
                ? ctrlTotal === 1
                  ? singleTarget?.isGroup && singleTarget.onCount < singleTarget.memberCount
                    ? `${singleTarget.onCount}/${singleTarget.memberCount}`
                    : `${singleTarget?.brightness_pct || 100}%`
                  : `${ctrlOn}/${ctrlTotal}`
                : "关";
              const pct = isOn
                ? ctrlTotal === 1
                  ? singleTarget?.isGroup && singleTarget.onCount < singleTarget.memberCount
                    ? clamp(singleTarget.onCount / singleTarget.memberCount, 0.14, 1)
                    : clamp((singleTarget?.brightness_pct || 100) / 100, 0.1, 1)
                  : clamp(ctrlOn / Math.max(1, ctrlTotal), 0.12, 1)
                : 0;
              overlayParts.push(
                buildMiRingHtml({
                  value: val,
                  pct,
                  color,
                  iconSvg: ICON_SUN_SM,
                  label: r.id,
                  compact: true,
                  attrs: `style="${posStyle(p, r.pin.x, r.pin.y, 14, 15, 85)}" data-proj-room="1" data-proj-key="${escapeHtml(r.id)}" data-fp-action="zoom-room" data-room="${escapeHtml(r.id)}"`,
                })
              );
            }
          } else {
            for (const r of fp.rooms) {
              if (!r.lights || r.lights.length === 0 || r.lightsOn <= 0) continue;
              if (thermShownIds.has(r.id) || acShownIds.has(r.id)) continue;
              const onLights = r.lights.filter((l) => l.available && l.is_on);
              const hasGroups = (r.groups3d?.length || 0) > 0;
              const ctrlTotal = hasGroups ? r.lightControlsTotal : r.lights.length;
              const ctrlOn = hasGroups ? r.lightControlsOn : onLights.length;
              const singleTarget = ctrlTotal === 1 ? (hasGroups ? r.groups3d[0] || onLights[0] : onLights[0]) : null;
              const p = this._projected.rooms?.[r.id];
              const val =
                ctrlTotal === 1
                  ? singleTarget?.isGroup && singleTarget.onCount < singleTarget.memberCount
                    ? `${singleTarget.onCount}/${singleTarget.memberCount} 灯`
                    : `${singleTarget?.brightness_pct || 100}%`
                  : `${ctrlOn}/${ctrlTotal} 灯`;
              overlayParts.push(
                `<button class="mi-callout" style="${posStyle(p, r.pin.x, r.pin.y, 14, 15, 85)}" data-proj-room="1" data-proj-key="${escapeHtml(r.id)}" data-fp-action="zoom-room" data-room="${escapeHtml(r.id)}"><span style="color:#fbbf24;display:inline-flex;">${ICON_SUN_SM}</span><span>${escapeHtml(val)}</span></button>`
              );
            }
          }
        } else if (showLights && isZoomed) {
          const groupedSet = new Set(zoomedRoom.groupedEntityIds || []);
          for (const grp of zoomedRoom.groups3d || []) {
            const sampleLight = grp.onMembers?.[0] || grp.members?.[0];
            const [r, g, b] = getFloorplanLightRgb(sampleLight);
            const on = Boolean(grp.available && grp.is_on);
            const color = on ? `rgb(${r},${g},${b})` : "#64748b";
            let val = "关";
            let pct = 0;
            if (!grp.available) {
              val = "离线";
            } else if (on) {
              if (grp.onCount < grp.memberCount) {
                val = `${grp.onCount}/${grp.memberCount}`;
                pct = clamp(grp.onCount / Math.max(1, grp.memberCount), 0.14, 1);
              } else {
                const bri = clamp(grp.brightness_pct || 75, 5, 100);
                val = grp.supports_brightness && grp.brightness_pct ? `${bri}%` : `${grp.onCount}/${grp.memberCount}`;
                pct = grp.supports_brightness && grp.brightness_pct ? bri / 100 : 1;
              }
            }
            const p = this._projected.fixtures?.[grp.projKey];
            overlayParts.push(
              buildMiRingHtml({
                value: val,
                pct,
                color,
                iconSvg: ICON_GROUP_SM,
                label: `${grp.name} · ${grp.memberCount}`,
                compact: false,
                isGroup: true,
                attrs: `style="${posStyle(p, grp.x, grp.y, 15)}" data-proj-fixture="1" data-proj-group="1" data-proj-key="${escapeHtml(grp.projKey)}" data-members="${escapeHtml((grp.memberFixtureIds || grp.entity_ids).join(","))}" data-fp-action="toggle-group" data-gid="${escapeHtml(grp.id)}" title="${escapeHtml(`${grp.name} (${grp.memberCount}盏灯)`)}"`,
              })
            );
          }

          const visibleFixtures = fp.fixtures.filter(
            (f) =>
              !groupedSet.has(f.light.entity_id) &&
              (f.room === zoomedRoom.id ||
                zoomedRoom.lights.some((l) => l.entity_id === f.light.entity_id))
          );
          for (const f of visibleFixtures) {
            const [r, g, b] = getFloorplanLightRgb(f.light);
            const on = Boolean(f.light.available && f.light.is_on);
            const bri = on ? clamp(f.light.brightness_pct || 75, 5, 100) : 0;
            const color = on ? `rgb(${r},${g},${b})` : "#64748b";
            const p = this._projected.fixtures?.[f.id];
            overlayParts.push(
              buildMiRingHtml({
                value: !f.light.available ? "离线" : on ? `${bri}%` : "关",
                pct: on ? bri / 100 : 0,
                color,
                iconSvg: ICON_SUN_SM,
                label: f.light.name,
                compact: false,
                attrs: `style="${posStyle(p, f.x, f.y, 15)}" data-proj-fixture="1" data-proj-key="${escapeHtml(f.id)}" data-fp-action="toggle-light" data-eid="${escapeHtml(f.light.entity_id)}" title="${escapeHtml(f.light.name)}"`,
              })
            );
          }
        }
      }

      if (overlaySlot) {
        overlaySlot.innerHTML = decorateFloorplanControls(overlayParts.join(""), this._controlPreferences);
        if (this._projected && Object.keys(this._projected.fixtures || {}).length > 0) {
          this._syncProjectedPositions();
        }
      }

      if (hudSlot) {
        const outTemp = fp.weather?.temperature != null ? `${Math.round(fp.weather.temperature)}°C` : "";
        const moodBarHtml =
          showControls && !this._hudCollapsed
            ? `<div class="fp-mood-bar">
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
              </div>`
            : "";
        const layerChecksHtml = this._hudCollapsed
          ? `<button class="fp-hud-unfold-btn" data-fp-action="toggle-hud-collapse" aria-label="展开图层与控制选项" title="展开图层与控制选项">${ICON_SLIDERS_SM}</button>`
          : `<div class="fp-layer-checks" role="group" aria-label="显示图层勾选">
              ${[
                { id: "lights", label: "灯光", checked: showLights },
                { id: "heating", label: "地暖", checked: showHeat },
                { id: "air", label: "空气", checked: showAir },
                { id: "controls", label: "控制", checked: showControls },
              ]
                .map(
                  (item) => `
                    <button class="fp-check-btn ${item.checked ? "checked" : ""}" data-fp-action="toggle-layer" data-layer="${item.id}" data-accent="${item.id}" role="checkbox" aria-checked="${item.checked ? "true" : "false"}">
                      <span class="fp-check-box">${item.checked ? ICON_CHECK_SM : ""}</span>
                      <span>${item.label}</span>
                    </button>`
                )
                .join("")}
              <button class="fp-hud-fold-btn" data-fp-action="toggle-hud-collapse" aria-label="收起右上角选项" title="收起右上角选项">${ICON_CHEV_R_SM}</button>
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
                ${layerChecksHtml}
                <button class="fp-fs-close-btn" data-fp-action="toggle-fullscreen" aria-label="收起全屏" title="收起为卡片视图">${ICON_SHRINK}</button>
              </div>
            </div>`
          : `<div class="fp-card-topleft">
              ${leftHudHtml}
              ${moodBarHtml}
            </div>
            <div class="fp-card-topright">
              ${layerChecksHtml}
            </div>
            ${showControls && !isZoomed && !this._hudCollapsed ? `<span class="fp-hint-pill">拖动 360° 旋转 · 点击房间拉近</span>` : ""}
            <button class="fp-fs-btn" data-fp-action="toggle-fullscreen" aria-label="全屏显示" title="全屏显示">${ICON_EXPAND}</button>`;
      }

      // 4. Drawer Slot (normal card) & Collapsible Floating Glass Dock (fullscreen portal)
      const drawerSlot = root.querySelector(".fp-drawer-slot");
      if (drawerSlot) {
        if (!showControls) {
          drawerSlot.innerHTML = "";
        } else if (this._cardDrawerCollapsed) {
          drawerSlot.innerHTML = `
            <div class="fp-card-drawer-bar">
              <button class="fp-drawer-hide-btn" data-fp-action="toggle-card-collapse" aria-label="展开控制项" title="展开控制项">${escapeHtml(selectedRoom?.id || "房间")} · 展开控制项 ▾</button>
            </div>`;
        } else {
          drawerSlot.innerHTML = this._renderDrawer(fp, selectedRoom, { showDrawerToggle: true });
        }
      }

      if (isFs && this._fsPortal?.shadowRoot) {
        const fsPanel = this._fsPortal.shadowRoot.querySelector(".fp-fs-bottom-panel");
        if (fsPanel) {
          fsPanel.style.display = showControls ? "" : "none";
          if (!showControls) {
            fsPanel.innerHTML = "";
          } else {
            fsPanel.classList.toggle("is-collapsed", Boolean(this._fsDrawerCollapsed));
            fsPanel.innerHTML = `
              <div class="fp-fs-dock ${this._fsDrawerCollapsed ? "collapsed" : ""}">
                ${
                  this._fsDrawerCollapsed
                    ? `<div class="fp-fs-dock-bar">
                        <button class="fp-fs-collapse-btn" data-fp-action="toggle-fs-collapse" aria-label="展开房间控制" title="展开房间控制">${escapeHtml(selectedRoom?.id || "房间")} · 控制 ▴</button>
                      </div>`
                    : `<div class="fp-fs-dock-bar">
                        <span class="fp-fs-dock-label">房间控制</span>
                        <button class="fp-fs-collapse-btn" data-fp-action="toggle-fs-collapse" aria-label="收起房间控制" title="收起房间控制">收起 ▾</button>
                      </div>
                      ${this._renderDrawer(fp, selectedRoom)}`
                }
              </div>
            `;
          }
        }
        syncFullscreenAndNavbarPortals();
      }

      this._renderControlMenu();
      this._bindEvents(fp);
    }

    _bindEvents(fp) {
      const roots = [this.shadowRoot];
      if (this._fsPortal?.shadowRoot) roots.push(this._fsPortal.shadowRoot);

      for (const root of roots) {
        if (!root) continue;
        root.querySelectorAll("[data-control-id]").forEach((el) => this._bindControlDrag(el));
        root.querySelectorAll("[data-fp-action]").forEach((el) => {
          el.addEventListener("click", (e) => {
            e.stopPropagation();
            if (el._suppressControlClick) {
              el._suppressControlClick = false;
              e.preventDefault();
              return;
            }
            const act = el.dataset.fpAction;
            if (act === "control-settings") {
              const room = el.dataset.room;
              if (this._controlSettingsRooms.has(room)) this._controlSettingsRooms.delete(room);
              else this._controlSettingsRooms.add(room);
              this._render();
              return;
            }
            if (act === "control-visible") {
              this._saveControlPreference(el.dataset.controlTarget, { hidden: el.dataset.hidden !== "true" });
              return;
            }
            if (act === "control-reset") {
              this._saveControlPreference(el.dataset.controlTarget, { offset_x: 0, offset_y: 0 });
              return;
            }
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
            } else if (act === "toggle-layer") {
              const key = el.dataset.layer;
              if (key && Object.prototype.hasOwnProperty.call(this._layers, key)) {
                this._layers = { ...this._layers, [key]: !this._layers[key] };
                this._render();
              }
            } else if (act === "set-layer") {
              const l = el.dataset.layer;
              this._layers = {
                ...this._layers,
                lights: l === "all" || l === "lights",
                heating: l === "all" || l === "heating",
                air: l === "all" || l === "air",
              };
              this._render();
            } else if (act === "set-atmosphere") {
              this._atmosphereOverride = el.dataset.atm;
              this._scene3d?.setAtmosphere(el.dataset.atm);
              this._render();
            } else if (act === "toggle-fullscreen") {
              this._setFullscreen(!this._isFullscreen, { userInitiated: this._isFullscreen });
            } else if (act === "toggle-fs-collapse") {
              this._fsDrawerCollapsed = !this._fsDrawerCollapsed;
              this._render();
            } else if (act === "toggle-card-collapse") {
              this._cardDrawerCollapsed = !this._cardDrawerCollapsed;
              this._render();
            } else if (act === "toggle-hud-collapse") {
              this._hudCollapsed = !this._hudCollapsed;
              this._render();
            } else if (act === "toggle-light") {
              const eid = el.dataset.eid;
              const fix = fp.fixtures.find((f) => f.light.entity_id === eid);
              const isOn = Boolean(fix?.light?.is_on);
              this._optimistic.set(eid, {
                is_on: !isOn,
                brightness_pct: !isOn ? Math.max(20, fix?.light?.brightness_pct || 80) : 0,
                expiresAt: Date.now() + 3500,
              });
              this._render();
              this._callService("light", isOn ? "turn_off" : "turn_on", { entity_id: eid });
            } else if (act === "toggle-group") {
              const gid = el.dataset.gid;
              const grp = (fp.groups || []).find((g) => g.id === gid);
              if (!grp) return;
              const nextOn = !grp.is_on;
              for (const m of grp.members || []) {
                if (!m.available) continue;
                this._optimistic.set(m.entity_id, {
                  is_on: nextOn,
                  brightness_pct: nextOn ? Math.max(20, m.brightness_pct || 80) : 0,
                  expiresAt: Date.now() + 3500,
                });
              }
              this._render();
              if (fp.ihomeEntryId) {
                this._callService(DOMAIN, "control_light_group", {
                  group_id: grp.id,
                  on: nextOn,
                  entry_id: fp.ihomeEntryId,
                });
              } else {
                const eids = (grp.availableMembers || []).map((m) => m.entity_id);
                if (eids.length) {
                  this._callService("light", nextOn ? "turn_on" : "turn_off", { entity_id: eids });
                }
              }
            } else if (act === "toggle-drawer-lights") {
              const rid = el.dataset.room;
              if (rid) {
                if (this._expandedDrawerRooms.has(rid)) this._expandedDrawerRooms.delete(rid);
                else this._expandedDrawerRooms.add(rid);
                this._render();
              }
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

  // ---------------------------------------------------------------------------
  // 4. Bento Air Conditioner Control Card (<ihome-ac-card>)
  //    Top 1x4 Compact Room Selector Strip + Hero Semicircular Thermostat Dial
  // ---------------------------------------------------------------------------

  const AC_DEBOUNCE_MS = 380;
  const AC_ROOM_PRIORITY = ["客厅", "主卧", "儿童房", "次卧", "书房"];
  const AC_FH_HINTS = ["地暖", "温控器", "wk168", "floor", "underfloor", "radiator", "heating_thermostat"];
  const AC_NAME_HINTS = ["空调", "air_conditioner", "airconditioner", "central_ac", "vrf"];
  const AC_MODE_HINTS = new Set(["cool", "dry", "fan_only"]);
  const AC_MODE_ORDER = ["cool", "heat", "dry", "fan_only", "auto", "heat_cool"];

  const AC_ICON_COOL = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2v20"/><path d="m17 5-5 3-5-3"/><path d="m17 19-5-3-5 3"/><path d="M2 12h20"/><path d="m5 7 3 5-3 5"/><path d="m19 7-3 5 3 5"/></svg>`;
  const AC_ICON_HEAT = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/></svg>`;
  const AC_ICON_DRY = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2.7 6.3 10.6a7 7 0 1 0 11.4 0Z"/></svg>`;
  const AC_ICON_FAN = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.8 12a1.2 1.2 0 1 0 2.4 0 1.2 1.2 0 1 0-2.4 0"/><path d="M12 10.8C12 6.8 15.5 3.5 17.5 5.2c1.8 1.5-.3 5.3-4.3 5.6"/><path d="M13.2 12c4 0 7.3 3.5 5.6 5.5-1.5 1.8-5.3-.3-5.6-4.3"/><path d="M12 13.2c0 4-3.5 7.3-5.5 5.6-1.8-1.5.3-5.3 4.3-5.6"/><path d="M10.8 12c-4 0-7.3-3.5-5.6-5.5 1.5-1.8 5.3.3 5.6 4.3"/></svg>`;
  const AC_ICON_AUTO = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a9 9 0 1 0 9 9"/><path d="M12 7v5l3 2"/><path d="M18 3v4h4"/></svg>`;
  const AC_ICON_CLOCK = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>`;
  const AC_ICON_ARROW_UP_RIGHT = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 17 17 7"/><path d="M8 7h9v9"/></svg>`;
  const AC_SCHED_ACTION_CYCLE = ["cool", "heat", "dry", "fan_only", "off"];

  const AC_MODE_META = {
    cool: {
      label: "制冷",
      runningLabel: "制冷中",
      color: "#0ea5e9",
      rgb: "14, 165, 233",
      grad: "linear-gradient(135deg, #38bdf8 0%, #0284c7 100%)",
      icon: AC_ICON_COOL,
      cls: "is-cool",
    },
    heat: {
      label: "制热",
      runningLabel: "制热中",
      color: "#f97316",
      rgb: "249, 115, 22",
      grad: "linear-gradient(135deg, #fb923c 0%, #ea580c 100%)",
      icon: AC_ICON_HEAT,
      cls: "is-heat",
    },
    dry: {
      label: "除湿",
      runningLabel: "除湿中",
      color: "#14b8a6",
      rgb: "20, 184, 166",
      grad: "linear-gradient(135deg, #2dd4bf 0%, #0d9488 100%)",
      icon: AC_ICON_DRY,
      cls: "is-dry",
    },
    fan_only: {
      label: "送风",
      runningLabel: "送风中",
      color: "#10b981",
      rgb: "16, 185, 129",
      grad: "linear-gradient(135deg, #34d399 0%, #059669 100%)",
      icon: AC_ICON_FAN,
      cls: "is-fan",
    },
    auto: {
      label: "自动",
      runningLabel: "自动",
      color: "#6366f1",
      rgb: "99, 102, 241",
      grad: "linear-gradient(135deg, #818cf8 0%, #4f46e5 100%)",
      icon: AC_ICON_AUTO,
      cls: "is-auto",
    },
    heat_cool: {
      label: "智能",
      runningLabel: "智能",
      color: "#6366f1",
      rgb: "99, 102, 241",
      grad: "linear-gradient(135deg, #818cf8 0%, #4f46e5 100%)",
      icon: AC_ICON_AUTO,
      cls: "is-auto",
    },
    off: {
      label: "关闭",
      runningLabel: "已关闭",
      color: "#9ca3af",
      rgb: "148, 163, 184",
      grad: "none",
      icon: AC_ICON_COOL,
      cls: "is-off",
    },
    unavailable: {
      label: "离线",
      runningLabel: "离线",
      color: "#9ca3af",
      rgb: "148, 163, 184",
      grad: "none",
      icon: AC_ICON_COOL,
      cls: "is-unavailable",
    },
  };

  function formatAcFanLabel(mode) {
    const raw = String(mode ?? "").trim();
    const low = raw.toLowerCase();
    const map = {
      auto: "自动",
      automatic: "自动",
      quiet: "静音",
      silent: "静音",
      sleep: "睡眠",
      low: "低风",
      "low speed": "低风",
      medium: "中风",
      mid: "中风",
      middle: "中风",
      high: "高风",
      "high speed": "高风",
      turbo: "强力",
      strong: "强力",
      diffuse: "柔风",
      focus: "直吹",
    };
    return map[low] || raw;
  }

  function formatAcSwingLabel(mode) {
    const raw = String(mode ?? "").trim();
    const low = raw.toLowerCase();
    const map = {
      off: "关扫风",
      on: "扫风",
      vertical: "上下扫风",
      horizontal: "左右扫风",
      both: "全向扫风",
      "3d": "立体扫风",
      auto: "自动扫风",
    };
    return map[low] || raw;
  }

  function formatAcTemp(val, fallback = "--") {
    const n = safeNumber(val);
    if (n === null) return fallback;
    return Number.isInteger(n) ? `${n}.0` : n.toFixed(1);
  }

  function splitAcHeroTemp(val) {
    const n = safeNumber(val);
    if (n === null) return { intPart: "--", decPart: "" };
    const rounded = Math.round(n * 10) / 10;
    const isInt = Math.abs(rounded - Math.round(rounded)) < 0.01;
    if (isInt) return { intPart: String(Math.round(rounded)), decPart: "" };
    const fixed = rounded.toFixed(1);
    const dot = fixed.indexOf(".");
    return { intPart: fixed.slice(0, dot), decPart: fixed.slice(dot) };
  }

  function clampAcTemp(val, minT = 16, maxT = 30, step = 1) {
    const s = step > 0 ? step : 1;
    const clamped = clamp(val, minT, maxT);
    const stepped = Math.round((clamped - minT) / s) * s + minT;
    return Number(clamp(stepped, minT, maxT).toFixed(1));
  }

  function cleanAcRoomName(area, name, entityId) {
    const a = String(area || "").trim();
    if (a && a !== "全屋") return a;
    const cleaned = String(name || "")
      .replace(/(?:中央空调|风管机|挂机|柜机|空调|air\s*conditioner|\bac\b)\s*$/i, "")
      .trim();
    return cleaned || String(name || "").trim() || String(entityId || "").split(".").pop() || "空调";
  }

  function isAcClimateEntity(entityId, st) {
    if (!entityId || !entityId.startsWith("climate.")) return false;
    const attrs = st?.attributes || {};
    const hay = `${entityId} ${attrs.friendly_name || ""} ${attrs.model || ""} ${attrs.miot_type || ""}`.toLowerCase();
    if (AC_FH_HINTS.some((k) => hay.includes(k))) return false;
    const modes = (attrs.hvac_modes || []).map((m) => String(m).toLowerCase());
    if (modes.some((m) => AC_MODE_HINTS.has(m))) return true;
    return AC_NAME_HINTS.some((k) => hay.includes(k));
  }

  function defaultAcScheduleFrontend() {
    return {
      enabled: false,
      split_weekend: true,
      weekday: [
        { time: "22:00", action: "cool", temperature: 25.0 },
        { time: "07:00", action: "off", temperature: 25.0 },
      ],
      weekend: [
        { time: "22:30", action: "cool", temperature: 25.0 },
        { time: "08:00", action: "off", temperature: 25.0 },
      ],
    };
  }

  function acTimeToMinutes(hhmm) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || "").trim());
    if (!m) return 0;
    return clamp(parseInt(m[1], 10), 0, 23) * 60 + clamp(parseInt(m[2], 10), 0, 59);
  }

  function buildAcTimelineSegments(slots) {
    if (!Array.isArray(slots) || slots.length === 0) return [];
    const sorted = [...slots].sort((a, b) => acTimeToMinutes(a.time) - acTimeToMinutes(b.time));
    const colorOf = (act) => (AC_MODE_META[act] || AC_MODE_META.off).color;
    const segs = [];
    const firstMin = acTimeToMinutes(sorted[0].time);
    const prevSlot = sorted[sorted.length - 1];
    if (firstMin > 0) {
      segs.push({
        startPct: 0,
        widthPct: (firstMin / 1440) * 100,
        action: prevSlot.action,
        temperature: prevSlot.temperature,
        color: prevSlot.action === "off" ? "rgba(148, 163, 184, 0.35)" : colorOf(prevSlot.action),
      });
    }
    for (let i = 0; i < sorted.length; i++) {
      const sMin = acTimeToMinutes(sorted[i].time);
      const eMin = i + 1 < sorted.length ? acTimeToMinutes(sorted[i + 1].time) : 1440;
      if (eMin <= sMin) continue;
      const act = sorted[i].action || "cool";
      segs.push({
        startPct: (sMin / 1440) * 100,
        widthPct: ((eMin - sMin) / 1440) * 100,
        action: act,
        temperature: sorted[i].temperature,
        color: act === "off" ? "rgba(148, 163, 184, 0.35)" : colorOf(act),
      });
    }
    return segs;
  }

  function resolveAcsViewModel(hass, config = {}, optimisticMap = new Map(), localSchedulesMap = new Map()) {
    const now = Date.now();
    const states = hass?.states || {};
    const ov = findLightsOverview(hass);
    const ovAcs = Array.isArray(ov?.attributes?.acs) ? ov.attributes.acs : [];
    const ovSchedules = ov?.attributes?.ac_schedules && typeof ov.attributes.ac_schedules === "object"
      ? ov.attributes.ac_schedules
      : {};

    const rawEntries = [];
    const seen = new Set();

    if (Array.isArray(config.entities) && config.entities.length > 0) {
      for (const item of config.entities) {
        const eid = typeof item === "string" ? item : item?.entity || item?.entity_id;
        if (!eid || seen.has(eid)) continue;
        seen.add(eid);
        const ovMatch = ovAcs.find((a) => a.entity_id === eid);
        rawEntries.push({
          entity_id: eid,
          area: (typeof item === "object" && item?.name) || ovMatch?.area || "",
          name: (typeof item === "object" && item?.name) || ovMatch?.name || "",
          ov: ovMatch || null,
        });
      }
    } else if (ovAcs.length > 0) {
      for (const a of ovAcs) {
        if (!a?.entity_id || seen.has(a.entity_id)) continue;
        seen.add(a.entity_id);
        rawEntries.push({ entity_id: a.entity_id, area: a.area || "", name: a.name || "", ov: a });
      }
    } else {
      for (const [eid, st] of Object.entries(states)) {
        if (!isAcClimateEntity(eid, st) || seen.has(eid)) continue;
        seen.add(eid);
        rawEntries.push({
          entity_id: eid,
          area: "",
          name: st?.attributes?.friendly_name || "",
          ov: null,
        });
      }
    }

    const acs = rawEntries.map((entry) => {
      const eid = entry.entity_id;
      const st = states[eid];
      const attrs = st?.attributes || {};
      const ov = entry.ov || {};

      let stateStr = st ? String(st.state || "").toLowerCase() : String(ov.hvac_mode || "unavailable").toLowerCase();
      let available = st
        ? stateStr !== "unavailable" && stateStr !== "unknown" && stateStr !== ""
        : Boolean(ov.available);
      let isOn = available && stateStr !== "off";
      let hvacMode = available ? stateStr : "unavailable";
      let currentTemp = safeNumber(attrs.current_temperature ?? ov.current_temperature);
      let targetTemp = safeNumber(attrs.temperature ?? ov.target_temperature);
      const minTemp = safeNumber(attrs.min_temp ?? ov.min_temp) ?? 16;
      const maxTemp = safeNumber(attrs.max_temp ?? ov.max_temp) ?? 30;
      const tempStep = safeNumber(attrs.target_temp_step ?? ov.temp_step) ?? 1;
      const humidity = safeNumber(attrs.current_humidity);
      const rawModes = Array.isArray(attrs.hvac_modes) && attrs.hvac_modes.length
        ? attrs.hvac_modes
        : Array.isArray(ov.hvac_modes) && ov.hvac_modes.length
        ? ov.hvac_modes
        : ["off", "cool", "heat", "dry", "fan_only"];
      const hvacModes = Array.from(new Set(rawModes.map((m) => String(m).toLowerCase())));
      let fanMode = attrs.fan_mode ?? ov.fan_mode ?? null;
      const fanModes = Array.isArray(attrs.fan_modes) && attrs.fan_modes.length
        ? attrs.fan_modes.map(String)
        : Array.isArray(ov.fan_modes)
        ? ov.fan_modes.map(String)
        : [];
      let swingMode = attrs.swing_mode ?? ov.swing_mode ?? null;
      const swingModes = Array.isArray(attrs.swing_modes) && attrs.swing_modes.length
        ? attrs.swing_modes.map(String)
        : Array.isArray(ov.swing_modes)
        ? ov.swing_modes.map(String)
        : [];

      const opt = optimisticMap.get(eid);
      if (opt && now <= opt.expiresAt && available) {
        if (typeof opt.is_on === "boolean") isOn = opt.is_on;
        if (typeof opt.hvac_mode === "string") {
          hvacMode = opt.hvac_mode;
          isOn = hvacMode !== "off";
        }
        if (safeNumber(opt.target_temperature) !== null) {
          targetTemp = safeNumber(opt.target_temperature);
        }
        if (typeof opt.fan_mode === "string") fanMode = opt.fan_mode;
        if (typeof opt.swing_mode === "string") swingMode = opt.swing_mode;
      }

      const roomName = cleanAcRoomName(entry.area, entry.name || attrs.friendly_name, eid);

      const baseSched = ovSchedules[eid] || entry.ov?.schedule || defaultAcScheduleFrontend();
      const optSched = localSchedulesMap?.get(eid);
      const schedule =
        optSched && now <= optSched.expiresAt
          ? JSON.parse(JSON.stringify({ ...baseSched, ...optSched.schedule }))
          : JSON.parse(JSON.stringify(baseSched));

      return {
        entity_id: eid,
        room_name: roomName,
        friendly_name: attrs.friendly_name || entry.name || roomName,
        available,
        is_on: isOn,
        hvac_mode: available ? (isOn ? hvacMode : "off") : "unavailable",
        hvac_action: String(attrs.hvac_action || ov.hvac_action || "").toLowerCase() || null,
        current_temperature: currentTemp,
        target_temperature: targetTemp,
        min_temp: minTemp,
        max_temp: maxTemp,
        temp_step: tempStep > 0 ? tempStep : 1,
        humidity,
        hvac_modes: hvacModes,
        fan_mode: fanMode ? String(fanMode) : null,
        fan_modes: fanModes,
        swing_mode: swingMode ? String(swingMode) : null,
        swing_modes: swingModes,
        schedule,
      };
    });

    if (!Array.isArray(config.entities) || config.entities.length === 0) {
      const rank = (name) => {
        const idx = AC_ROOM_PRIORITY.indexOf(name);
        return idx === -1 ? 99 : idx;
      };
      acs.sort((a, b) => rank(a.room_name) - rank(b.room_name) || a.room_name.localeCompare(b.room_name, "zh-Hans-CN"));
    }

    const runningCount = acs.filter((a) => a.available && a.is_on).length;
    const temps = acs.map((a) => a.current_temperature).filter((t) => t !== null);
    const avgTemp = temps.length ? Number((temps.reduce((s, v) => s + v, 0) / temps.length).toFixed(1)) : null;

    return {
      title: config.title || "全屋空调",
      entryId: ov?.attributes?.entry_id || null,
      acs,
      totalCount: acs.length,
      runningCount,
      avgTemp,
    };
  }

  function buildAcArcGeometry({
    currentTemp,
    targetTemp,
    minTemp = 16,
    maxTemp = 30,
    isOn = true,
  }) {
    const width = 320;
    const height = 186;
    const cx = 160;
    const cy = 152;
    const r = 112;
    const startDeg = -180;
    const endDeg = 0;
    const span = Math.max(1, maxTemp - minTemp);

    const toRad = (deg) => (deg * Math.PI) / 180;
    const polar = (rad, deg) => ({
      x: cx + rad * Math.cos(toRad(deg)),
      y: cy + rad * Math.sin(toRad(deg)),
    });
    const tempToDeg = (t) => startDeg + clamp((t - minTemp) / span, 0, 1) * (endDeg - startDeg);

    const trackStart = polar(r, startDeg);
    const trackEnd = polar(r, endDeg);
    const trackPath = `M ${trackStart.x.toFixed(1)} ${trackStart.y.toFixed(1)} A ${r} ${r} 0 0 1 ${trackEnd.x.toFixed(1)} ${trackEnd.y.toFixed(1)}`;

    const safeTarget = safeNumber(targetTemp) ?? 24;
    const safeCurrent = safeNumber(currentTemp);
    const targetDeg = tempToDeg(safeTarget);
    const targetPt = polar(r, targetDeg);

    let currentDot = null;
    let deltaArcPath = null;
    let deltaTemp = null;

    if (safeCurrent !== null) {
      const curDeg = tempToDeg(safeCurrent);
      const curPt = polar(r, curDeg);
      const labelOffsetDeg =
        Math.abs(targetDeg - curDeg) < 16 ? (curDeg <= targetDeg ? -9 : 9) : 0;
      const labelPt = polar(r - 22, clamp(curDeg + labelOffsetDeg, -174, -6));
      currentDot = {
        x: curPt.x,
        y: curPt.y,
        deg: curDeg,
        labelX: labelPt.x,
        labelY: labelPt.y,
        label: `${formatAcTemp(safeCurrent)}°`,
      };
      deltaTemp = Number((safeTarget - safeCurrent).toFixed(1));

      if (isOn && Math.abs(targetDeg - curDeg) >= 2.2) {
        const aDeg = Math.min(curDeg, targetDeg);
        const bDeg = Math.max(curDeg, targetDeg);
        const p1 = polar(r, aDeg);
        const p2 = polar(r, bDeg);
        deltaArcPath = `M ${p1.x.toFixed(1)} ${p1.y.toFixed(1)} A ${r} ${r} 0 0 1 ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
      }
    }

    return {
      width,
      height,
      cx,
      cy,
      r,
      minTemp,
      maxTemp,
      trackPath,
      deltaArcPath,
      deltaTemp,
      targetDot: { x: targetPt.x, y: targetPt.y, deg: targetDeg },
      currentDot,
    };
  }

  const AC_CARD_STYLES = `
    :host {
      display: block;
      --ac-card-bg: var(--ha-card-background, var(--card-background-color, #ffffff));
      --ac-sub-bg: var(--secondary-background-color, #f4f5f7);
      --ac-text: var(--primary-text-color, #111318);
      --ac-muted: var(--secondary-text-color, #6b7280);
      --ac-border: var(--divider-color, rgba(17, 24, 39, 0.08));
      --ac-tick-off: rgba(138, 148, 166, 0.28);
      --ac-ink: #111318;
      --ac-radius-xl: 26px;
      --ac-radius-lg: 22px;
      --ac-radius-pill: 999px;
      font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "PingFang SC", "Segoe UI", Roboto, sans-serif;
    }

    @media (prefers-color-scheme: dark) {
      :host(:not(.force-light)) {
        --ac-card-bg: var(--ha-card-background, var(--card-background-color, #141923));
        --ac-sub-bg: var(--secondary-background-color, #1d2432);
        --ac-text: var(--primary-text-color, #f3f4f6);
        --ac-muted: var(--secondary-text-color, #9ca3af);
        --ac-border: var(--divider-color, rgba(255, 255, 255, 0.08));
        --ac-tick-off: rgba(148, 163, 184, 0.24);
      }
    }

    :host(.is-dark) {
      --ac-card-bg: var(--ha-card-background, var(--card-background-color, #141923));
      --ac-sub-bg: var(--secondary-background-color, #1d2432);
      --ac-text: var(--primary-text-color, #f3f4f6);
      --ac-muted: var(--secondary-text-color, #9ca3af);
      --ac-border: var(--divider-color, rgba(255, 255, 255, 0.08));
      --ac-tick-off: rgba(148, 163, 184, 0.24);
    }

    ha-card {
      display: block;
      padding: 16px;
      border-radius: var(--ha-card-border-radius, var(--ac-radius-xl));
      background: var(--ac-card-bg);
      border: none;
      box-shadow: none;
      color: var(--ac-text);
      box-sizing: border-box;
      overflow: hidden;
    }

    /* Optional Summary Header Banner (off by default) */
    .ac-header-bar {
      display: flex;
      align-items: center;
      gap: 10px;
      margin-bottom: 14px;
    }

    .ac-hub-avatar {
      width: 44px;
      height: 44px;
      border-radius: 50%;
      background: rgba(14, 165, 233, 0.14);
      color: #0ea5e9;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .ac-hub-avatar svg { width: 21px; height: 21px; }

    .ac-summary-banner {
      flex: 1;
      min-width: 0;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 10px 14px 10px 16px;
      border-radius: var(--ac-radius-pill);
      background: linear-gradient(105deg, rgba(14, 165, 233, 0.12) 0%, rgba(56, 189, 248, 0.06) 55%, rgba(249, 115, 22, 0.10) 100%);
    }

    .ac-banner-title { font-size: 15px; font-weight: 700; line-height: 1.2; }
    .ac-banner-sub { margin-top: 2px; font-size: 12px; color: var(--ac-muted); font-variant-numeric: tabular-nums; }
    .ac-banner-pill {
      padding: 6px 12px;
      border-radius: var(--ac-radius-pill);
      background: var(--ac-card-bg);
      font-size: 13px;
      font-weight: 700;
      font-variant-numeric: tabular-nums;
      flex-shrink: 0;
    }

    /* Top Compact Room Selector Strip (1x4 single row) */
    .ac-selector-strip {
      display: grid;
      grid-template-columns: repeat(var(--ac-selector-cols, 4), minmax(0, 1fr));
      gap: 8px;
      margin-bottom: 14px;
    }

    .ac-mini-card {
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
      background: var(--ac-sub-bg);
      color: var(--ac-text);
      font-family: inherit;
      text-align: center;
      cursor: pointer;
      -webkit-tap-highlight-color: transparent;
      box-shadow: inset 0 0 0 1px var(--ac-border);
      transition: transform 0.14s ease, box-shadow 0.18s ease, background 0.2s ease, opacity 0.16s ease;
    }

    .ac-mini-card:active { transform: scale(0.96); }

    .ac-mini-card.is-running {
      background:
        radial-gradient(circle at 50% 0%, rgba(var(--ac-rgb, 14, 165, 233), 0.22) 0%, transparent 72%),
        var(--ac-sub-bg);
      box-shadow: inset 0 0 0 1px rgba(var(--ac-rgb, 14, 165, 233), 0.34);
    }

    .ac-mini-card.is-off { opacity: 0.78; }
    .ac-mini-card.is-unavailable { opacity: 0.54; }

    .ac-mini-card.is-selected {
      opacity: 1;
      transform: translateY(-1px);
      box-shadow:
        0 0 0 2px var(--ac-text),
        0 6px 14px rgba(15, 23, 42, 0.10);
    }

    .ac-mini-card.is-running.is-selected {
      box-shadow:
        0 0 0 2px rgb(var(--ac-rgb, 14, 165, 233)),
        0 6px 16px rgba(var(--ac-rgb, 14, 165, 233), 0.22);
    }

    .ac-mini-name {
      width: 100%;
      font-size: 12px;
      font-weight: 700;
      line-height: 1.2;
      color: var(--ac-text);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .ac-mini-temp {
      font-size: 19px;
      font-weight: 800;
      line-height: 1.1;
      letter-spacing: -0.02em;
      font-variant-numeric: tabular-nums;
      color: var(--ac-text);
    }

    .ac-mini-card.is-running .ac-mini-temp {
      color: rgb(var(--ac-rgb, 14, 165, 233));
    }

    .ac-mini-state {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 4px;
      font-size: 10.5px;
      font-weight: 650;
      line-height: 1.15;
      color: var(--ac-muted);
      white-space: nowrap;
    }

    .ac-mini-card.is-running .ac-mini-state {
      color: rgb(var(--ac-rgb, 14, 165, 233));
    }

    .ac-live-dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      flex-shrink: 0;
      background: rgb(var(--ac-rgb, 14, 165, 233));
      box-shadow: 0 0 0 0 rgba(var(--ac-rgb, 14, 165, 233), 0.55);
      animation: ac-dot-pulse 2s ease-out infinite;
    }

    @keyframes ac-dot-pulse {
      0% { box-shadow: 0 0 0 0 rgba(var(--ac-rgb, 14, 165, 233), 0.55); }
      70% { box-shadow: 0 0 0 5px rgba(var(--ac-rgb, 14, 165, 233), 0); }
      100% { box-shadow: 0 0 0 0 rgba(var(--ac-rgb, 14, 165, 233), 0); }
    }

    @media (prefers-reduced-motion: reduce) {
      .ac-live-dot { animation: none !important; }
    }

    @media (max-width: 390px) {
      .ac-selector-strip { gap: 6px; }
      .ac-mini-card { padding: 9px 4px 8px; border-radius: 15px; }
      .ac-mini-temp { font-size: 17px; }
      .ac-mini-state { font-size: 10px; }
    }

    /* Hero AC Control Card */
    .ac-hero-card {
      padding: 16px 18px 18px;
      border-radius: var(--ac-radius-lg);
      background: var(--ac-sub-bg);
      transition: background 0.25s ease, box-shadow 0.25s ease;
    }

    .ac-hero-card.is-running {
      background:
        radial-gradient(circle at 12% 0%, rgba(var(--ac-rgb, 14, 165, 233), 0.16) 0%, transparent 58%),
        var(--ac-sub-bg);
      box-shadow: inset 0 0 0 1px rgba(var(--ac-rgb, 14, 165, 233), 0.24);
    }

    .ac-hero-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }

    .ac-title-group {
      display: flex;
      align-items: center;
      gap: 11px;
      min-width: 0;
    }

    .ac-emblem {
      width: 38px;
      height: 38px;
      border-radius: 50%;
      background: var(--ac-card-bg);
      color: var(--ac-text);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      transition: background 0.2s ease, color 0.2s ease, box-shadow 0.2s ease;
    }
    .ac-emblem svg { width: 19px; height: 19px; }

    .ac-hero-card.is-running .ac-emblem {
      background: var(--ac-grad);
      color: #ffffff;
      box-shadow: 0 4px 12px rgba(var(--ac-rgb, 14, 165, 233), 0.30);
    }

    .ac-room-btn {
      border: none;
      background: transparent;
      padding: 0;
      text-align: left;
      color: inherit;
      font-family: inherit;
      cursor: pointer;
      min-width: 0;
    }

    .ac-room-name {
      font-size: 16px;
      font-weight: 750;
      line-height: 1.2;
      letter-spacing: -0.01em;
    }

    .ac-room-sub {
      margin-top: 2px;
      font-size: 12px;
      color: var(--ac-muted);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .ac-power-pill {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      border: none;
      border-radius: var(--ac-radius-pill);
      padding: 4px 4px 4px 12px;
      background: var(--ac-card-bg);
      color: var(--ac-text);
      font-size: 12.5px;
      font-weight: 700;
      font-family: inherit;
      cursor: pointer;
      flex-shrink: 0;
      transition: transform 0.12s ease, opacity 0.15s ease;
    }
    .ac-power-pill:active { transform: scale(0.95); }
    .ac-power-pill[disabled] { opacity: 0.45; cursor: not-allowed; }
    .ac-p-dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: var(--ac-muted);
    }
    .ac-hero-card.is-running .ac-p-dot {
      background: rgb(var(--ac-rgb, 14, 165, 233));
    }
    .ac-p-circle {
      width: 28px;
      height: 28px;
      border-radius: 50%;
      background: var(--ac-sub-bg);
      color: var(--ac-muted);
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }
    .ac-hero-card.is-running .ac-p-circle {
      background: var(--ac-ink);
      color: #ffffff;
    }
    :host(.is-dark) .ac-hero-card.is-running .ac-p-circle {
      background: #ffffff;
      color: #111318;
    }
    .ac-p-circle svg { width: 14px; height: 14px; }

    .ac-meta-row {
      margin-top: 10px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }

    .ac-chips {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
    }

    .ac-chip {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 4px 10px;
      border-radius: var(--ac-radius-pill);
      background: var(--ac-card-bg);
      color: var(--ac-muted);
      font-size: 11.5px;
      font-weight: 650;
    }

    .ac-chip.is-mode {
      background: rgba(var(--ac-rgb, 14, 165, 233), 0.15);
      color: rgb(var(--ac-rgb, 14, 165, 233));
    }

    .ac-more-btn {
      width: 30px;
      height: 30px;
      border: none;
      border-radius: 50%;
      background: var(--ac-ink);
      color: #ffffff;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      flex-shrink: 0;
    }
    :host(.is-dark) .ac-more-btn {
      background: rgba(255, 255, 255, 0.12);
      color: #f3f4f6;
    }
    .ac-more-btn svg { width: 14px; height: 14px; }

    /* Semicircular Dial Stage */
    .ac-dial-stage {
      position: relative;
      width: 100%;
      max-width: 320px;
      margin: 6px auto 2px;
      user-select: none;
      -webkit-user-select: none;
    }

    .ac-dial-svg {
      display: block;
      width: 100%;
      height: auto;
      overflow: visible;
      touch-action: pan-y;
    }

    .ac-knob-hit { cursor: grab; touch-action: none; }
    .ac-knob-hit:active { cursor: grabbing; }

    .ac-cur-label {
      font-size: 11.5px;
      font-weight: 700;
      fill: var(--ac-text);
      font-variant-numeric: tabular-nums;
    }

    .ac-axis-text {
      font-size: 10.5px;
      font-weight: 600;
      fill: var(--ac-muted);
      font-variant-numeric: tabular-nums;
    }

    .ac-center-readout {
      position: absolute;
      left: 0;
      right: 0;
      bottom: 22px;
      display: flex;
      flex-direction: column;
      align-items: center;
      pointer-events: none;
    }

    .ac-big-temp {
      display: inline-flex;
      align-items: baseline;
      font-size: 46px;
      font-weight: 800;
      line-height: 1;
      letter-spacing: -0.03em;
      font-variant-numeric: tabular-nums;
      color: var(--ac-text);
    }

    .ac-big-temp.is-dim { opacity: 0.42; }
    .ac-big-dec { font-size: 26px; font-weight: 750; }
    .ac-big-unit { font-size: 26px; font-weight: 700; margin-left: 1px; }

    .ac-temp-caption {
      margin-top: 6px;
      font-size: 12px;
      font-weight: 650;
      color: var(--ac-muted);
      font-variant-numeric: tabular-nums;
    }

    .ac-hero-card.is-running .ac-temp-caption {
      color: rgb(var(--ac-rgb, 14, 165, 233));
    }

    .ac-controls-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin: 4px auto 14px;
      max-width: 280px;
    }

    .ac-step-btn {
      width: 40px;
      height: 40px;
      border: none;
      border-radius: 50%;
      background: var(--ac-card-bg);
      color: var(--ac-text);
      font-size: 20px;
      font-weight: 600;
      line-height: 1;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      font-family: inherit;
      box-shadow: 0 2px 6px rgba(15, 23, 42, 0.06);
      transition: transform 0.12s ease, opacity 0.15s ease;
    }
    .ac-step-btn:active { transform: scale(0.92); }
    .ac-step-btn[disabled] { opacity: 0.35; cursor: not-allowed; }

    .ac-range-hint {
      font-size: 11.5px;
      color: var(--ac-muted);
      text-align: center;
    }

    /* Mode, Fan & Swing Pill Controls */
    .ac-ctrl-group {
      margin-top: 10px;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .ac-ctrl-label {
      font-size: 11px;
      font-weight: 650;
      color: var(--ac-muted);
      padding-left: 4px;
    }

    .ac-pill-bar {
      display: flex;
      align-items: center;
      gap: 5px;
      padding: 4px;
      border-radius: 16px;
      background: var(--ac-card-bg);
      overflow-x: auto;
      scrollbar-width: none;
    }
    .ac-pill-bar::-webkit-scrollbar { display: none; }

    .ac-pill-btn {
      flex: 1;
      min-width: 0;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 4px;
      border: none;
      border-radius: 12px;
      padding: 8px 6px;
      background: transparent;
      color: var(--ac-muted);
      font-size: 12px;
      font-weight: 650;
      font-family: inherit;
      white-space: nowrap;
      cursor: pointer;
      transition: background 0.16s ease, color 0.16s ease, transform 0.12s ease;
    }
    .ac-pill-btn svg { width: 14px; height: 14px; flex-shrink: 0; }
    .ac-pill-btn:active { transform: scale(0.96); }
    .ac-pill-btn[disabled] { opacity: 0.4; cursor: not-allowed; }

    .ac-pill-btn.is-active {
      background: var(--ac-ink);
      color: #ffffff;
    }
    :host(.is-dark) .ac-pill-btn.is-active {
      background: #ffffff;
      color: #111318;
    }
    .ac-pill-btn.is-mode-active {
      background: rgba(var(--btn-rgb, 14, 165, 233), 0.16);
      color: rgb(var(--btn-rgb, 14, 165, 233));
    }

    .ac-empty-state {
      text-align: center;
      padding: 28px 16px;
      color: var(--ac-muted);
      font-size: 13px;
      line-height: 1.5;
    }

    /* Per-room embedded Smart Schedule inside Hero AC Card */
    .room-sched-panel {
      margin-top: 14px;
      border-radius: 16px;
      background: var(--ac-card-bg);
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

    .room-sched-trigger:active { opacity: 0.78; }

    .room-sched-icon {
      width: 28px;
      height: 28px;
      border-radius: 50%;
      background: var(--ac-sub-bg);
      color: var(--ac-muted);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    .room-sched-icon.is-on {
      background: rgba(14, 165, 233, 0.16);
      color: #0ea5e9;
    }

    .room-sched-icon svg { width: 15px; height: 15px; }

    .room-sched-title {
      font-size: 13.5px;
      font-weight: 700;
      color: var(--ac-text);
      white-space: nowrap;
    }

    .room-sched-chevron {
      font-size: 12px;
      line-height: 1;
      color: var(--ac-muted);
      transition: transform 0.18s ease;
    }

    .room-sched-chevron.is-open { transform: rotate(180deg); }

    .bento-switch {
      position: relative;
      width: 40px;
      height: 24px;
      border-radius: var(--ac-radius-pill);
      border: none;
      padding: 0;
      background: rgba(148, 163, 184, 0.36);
      cursor: pointer;
      flex-shrink: 0;
      transition: background 0.2s ease;
    }

    .bento-switch[aria-checked="true"] {
      background: var(--ac-ink);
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

    :host(.is-dark) .bento-switch[aria-checked="true"] {
      background: #f3f4f6;
    }
    :host(.is-dark) .bento-switch[aria-checked="true"] .bento-switch-thumb {
      background: #111318;
    }
    @media (prefers-color-scheme: dark) {
      :host(:not(.force-light)) .bento-switch[aria-checked="true"] { background: #f3f4f6; }
      :host(:not(.force-light)) .bento-switch[aria-checked="true"] .bento-switch-thumb { background: #111318; }
    }

    .ac-sched-drawer {
      padding: 10px 12px 12px;
      border-top: 1px solid var(--ac-border);
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .ac-sched-box {
      padding: 10px 11px;
      border-radius: 16px;
      background: var(--ac-sub-bg);
      display: flex;
      flex-direction: column;
      gap: 9px;
    }

    .ac-sched-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }

    .ac-sched-sub {
      font-size: 11.5px;
      color: var(--ac-muted);
    }

    .ac-seg-pills {
      display: inline-flex;
      gap: 3px;
      padding: 3px;
      border-radius: var(--ac-radius-pill);
      background: var(--ac-card-bg);
    }

    .ac-seg-btn {
      border: none;
      background: transparent;
      color: var(--ac-muted);
      font-size: 11px;
      font-weight: 650;
      padding: 5px 10px;
      border-radius: var(--ac-radius-pill);
      white-space: nowrap;
      cursor: pointer;
      font-family: inherit;
    }

    .ac-seg-btn.is-active {
      background: var(--ac-ink);
      color: #ffffff;
    }
    :host(.is-dark) .ac-seg-btn.is-active {
      background: #f3f4f6;
      color: #111318;
    }

    .ac-timeline-wrap {
      padding: 8px 10px;
      border-radius: 12px;
      background: var(--ac-card-bg);
    }

    .ac-timeline-bar {
      position: relative;
      height: 10px;
      border-radius: var(--ac-radius-pill);
      background: var(--ac-sub-bg);
      overflow: hidden;
    }

    .ac-timeline-seg {
      position: absolute;
      top: 0;
      bottom: 0;
    }

    .ac-timeline-axis {
      margin-top: 5px;
      display: flex;
      justify-content: space-between;
      font-size: 10px;
      color: var(--ac-muted);
      font-variant-numeric: tabular-nums;
    }

    .ac-slot-list {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .ac-slot-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      padding: 7px 9px;
      border-radius: 12px;
      background: var(--ac-card-bg);
    }

    .ac-slot-left,
    .ac-slot-right {
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }

    .ac-slot-time {
      border: none;
      border-radius: 8px;
      padding: 4px 6px;
      background: var(--ac-sub-bg);
      color: var(--ac-text);
      font-size: 12px;
      font-weight: 700;
      font-family: inherit;
      font-variant-numeric: tabular-nums;
    }

    .ac-slot-action {
      border: none;
      border-radius: 999px;
      padding: 4px 9px;
      background: rgba(var(--slot-rgb, 14, 165, 233), 0.14);
      color: rgb(var(--slot-rgb, 14, 165, 233));
      font-size: 11px;
      font-weight: 700;
      cursor: pointer;
      font-family: inherit;
    }

    .ac-slot-action.is-off {
      background: var(--ac-sub-bg);
      color: var(--ac-muted);
    }

    .ac-slot-stepper {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 2px 4px;
      border-radius: 999px;
      background: var(--ac-sub-bg);
      font-size: 12px;
      font-weight: 700;
      font-variant-numeric: tabular-nums;
    }

    .ac-slot-step-btn,
    .ac-slot-del {
      width: 22px;
      height: 22px;
      border: none;
      border-radius: 50%;
      background: var(--ac-card-bg);
      color: var(--ac-text);
      font-size: 14px;
      font-weight: 700;
      line-height: 1;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      font-family: inherit;
    }

    .ac-slot-del {
      background: var(--ac-sub-bg);
      color: var(--ac-muted);
    }
    .ac-slot-del[disabled] { opacity: 0.35; cursor: not-allowed; }

    .ac-sched-footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
    }

    .ac-sched-footer-right {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      margin-left: auto;
    }

    .ac-soft-btn,
    .ac-primary-btn {
      border: none;
      border-radius: 999px;
      padding: 6px 12px;
      font-size: 11.5px;
      font-weight: 650;
      cursor: pointer;
      font-family: inherit;
      white-space: nowrap;
    }

    .ac-soft-btn {
      background: var(--ac-card-bg);
      color: var(--ac-text);
    }

    .ac-primary-btn {
      background: var(--ac-ink);
      color: #ffffff;
    }
    :host(.is-dark) .ac-primary-btn {
      background: #f3f4f6;
      color: #111318;
    }

    .ac-saved-msg {
      font-size: 11.5px;
      font-weight: 650;
      color: #10b981;
    }
  `;

  class IHomeAcCard extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: "open" });
      this._config = { show_header: false };
      this._hass = null;
      this._activeEntityId = null;
      this._optimistic = new Map();
      this._localSchedules = new Map();
      this._tempTimers = new Map();
      this._dragging = null;
      this._schedOpen = false;
      this._schedDayTab = "weekday";
      this._schedDraft = null;
      this._schedDraftEntity = null;
      this._schedSavedFlash = false;
      this._boundClick = this._onShadowClick.bind(this);
      this._boundChange = this._onShadowChange.bind(this);
      this._boundPointerDown = this._onPointerDown.bind(this);
      this._boundPointerMove = this._onPointerMove.bind(this);
      this._boundPointerUp = this._onPointerUp.bind(this);
    }

    static getStubConfig() {
      return {
        type: `custom:${AC_CARD_TAG}`,
        show_header: false,
      };
    }

    setConfig(config) {
      this._config = {
        show_header: false,
        turn_on_on_temp_change: false,
        ...(config || {}),
      };
      this._render();
    }

    getCardSize() {
      return 6;
    }

    set hass(hass) {
      this._hass = hass;
      this._syncThemeClass();
      if (!this._dragging) {
        this._render();
      }
    }

    connectedCallback() {
      this.shadowRoot.addEventListener("click", this._boundClick);
      this.shadowRoot.addEventListener("change", this._boundChange);
      this.shadowRoot.addEventListener("pointerdown", this._boundPointerDown);
      window.addEventListener("pointermove", this._boundPointerMove);
      window.addEventListener("pointerup", this._boundPointerUp);
      window.addEventListener("pointercancel", this._boundPointerUp);
    }

    disconnectedCallback() {
      this.shadowRoot.removeEventListener("click", this._boundClick);
      this.shadowRoot.removeEventListener("change", this._boundChange);
      this.shadowRoot.removeEventListener("pointerdown", this._boundPointerDown);
      window.removeEventListener("pointermove", this._boundPointerMove);
      window.removeEventListener("pointerup", this._boundPointerUp);
      window.removeEventListener("pointercancel", this._boundPointerUp);
      for (const t of this._tempTimers.values()) clearTimeout(t);
      this._tempTimers.clear();
    }

    _syncThemeClass() {
      const dark = this._hass?.themes?.darkMode;
      if (typeof dark === "boolean") {
        this.classList.toggle("is-dark", dark);
        this.classList.toggle("force-light", !dark);
      }
    }

    _setOptimistic(entityId, patch) {
      const prev = this._optimistic.get(entityId) || {};
      this._optimistic.set(entityId, {
        ...prev,
        ...patch,
        expiresAt: Date.now() + 4500,
      });
      this._render();
    }

    _callService(domain, service, data) {
      if (!this._hass?.callService) return Promise.resolve();
      return Promise.resolve(this._hass.callService(domain, service, data)).catch((err) => {
        console.warn(`[iHome AC] service ${domain}.${service} failed:`, err);
      });
    }

    _resolveActiveAc(vm) {
      if (!vm.acs.length) return null;
      if (this._activeEntityId) {
        const hit = vm.acs.find((a) => a.entity_id === this._activeEntityId);
        if (hit) return hit;
      }
      const running = vm.acs.find((a) => a.available && a.is_on);
      const chosen = running || vm.acs.find((a) => a.available) || vm.acs[0];
      this._activeEntityId = chosen.entity_id;
      return chosen;
    }

    _loadSchedDraft(ac) {
      const base = ac?.schedule || defaultAcScheduleFrontend();
      this._schedDraft = JSON.parse(JSON.stringify(base));
      this._schedDraftEntity = ac?.entity_id || null;
      this._schedSavedFlash = false;
    }

    _onShadowChange(event) {
      const target = event?.target;
      if (!target || typeof target.getAttribute !== "function") return;
      const idxStr = target.getAttribute("data-ac-slot-time");
      if (idxStr === null || !this._schedDraft) return;
      const idx = Number(idxStr);
      const dayKey = this._schedDraft.split_weekend ? this._schedDayTab : "weekday";
      const list = this._schedDraft[dayKey];
      if (!Array.isArray(list) || !list[idx]) return;
      const val = String(target.value || "").slice(0, 5);
      if (val) {
        list[idx].time = val;
        list.sort((a, b) => acTimeToMinutes(a.time) - acTimeToMinutes(b.time));
        this._schedSavedFlash = false;
        this._render();
      }
    }

    _onShadowClick(event) {
      const target = event.target;
      if (!target || typeof target.closest !== "function") return;
      const btn = target.closest("[data-ac-action]");
      if (!btn) return;
      const action = btn.getAttribute("data-ac-action");
      const eid = btn.getAttribute("data-entity-id") || this._activeEntityId;
      if (!eid) return;

      const vm = resolveAcsViewModel(this._hass, this._config, this._optimistic, this._localSchedules);
      const ac = vm.acs.find((a) => a.entity_id === eid);

      if (action === "select-room") {
        if (eid !== this._activeEntityId) {
          this._activeEntityId = eid;
          if (this._schedOpen && ac) {
            this._loadSchedDraft(ac);
          }
          this._render();
        }
        return;
      }
      if (action === "more-info") {
        this.dispatchEvent(
          new CustomEvent("hass-more-info", {
            bubbles: true,
            composed: true,
            detail: { entityId: eid },
          })
        );
        return;
      }

      if (action === "toggle-sched-drawer") {
        if (!ac) return;
        this._schedOpen = !this._schedOpen;
        if (this._schedOpen) {
          this._schedDayTab = [0, 6].includes(new Date().getDay()) ? "weekend" : "weekday";
          this._loadSchedDraft(ac);
        }
        this._render();
        return;
      }

      if (action === "toggle-room-sched") {
        if (typeof event.stopPropagation === "function") event.stopPropagation();
        if (!ac) return;
        const nextOn = !Boolean(ac.schedule?.enabled);
        const nextSched = {
          ...(ac.schedule || defaultAcScheduleFrontend()),
          enabled: nextOn,
        };
        this._localSchedules.set(eid, {
          schedule: nextSched,
          expiresAt: Date.now() + 4500,
        });
        if (this._schedDraft && this._schedDraftEntity === eid) {
          this._schedDraft.enabled = nextOn;
        }
        this._render();
        const payload = { entity_id: eid, enabled: nextOn };
        if (vm.entryId) payload.entry_id = vm.entryId;
        this._callService(DOMAIN, "set_ac_schedule", payload);
        return;
      }

      if (action === "sched-toggle-split" && this._schedDraft) {
        this._schedDraft.split_weekend = !this._schedDraft.split_weekend;
        this._schedSavedFlash = false;
        this._render();
        return;
      }
      if (action === "sched-day-tab") {
        this._schedDayTab = btn.getAttribute("data-day") === "weekend" ? "weekend" : "weekday";
        this._render();
        return;
      }
      if (action === "sched-cycle-action" && this._schedDraft) {
        const idx = Number(btn.getAttribute("data-idx"));
        const dayKey = this._schedDraft.split_weekend ? this._schedDayTab : "weekday";
        const slot = this._schedDraft[dayKey]?.[idx];
        if (slot) {
          const curIdx = AC_SCHED_ACTION_CYCLE.indexOf(slot.action || "cool");
          const nextAct = AC_SCHED_ACTION_CYCLE[(curIdx + 1) % AC_SCHED_ACTION_CYCLE.length];
          slot.action = nextAct;
          if (nextAct !== "off" && nextAct !== "fan_only" && safeNumber(slot.temperature) === null) {
            slot.temperature = 25;
          }
          this._schedSavedFlash = false;
          this._render();
        }
        return;
      }
      if (action === "sched-step-temp" && this._schedDraft && ac) {
        const idx = Number(btn.getAttribute("data-idx"));
        const delta = Number(btn.getAttribute("data-delta") || "0");
        const dayKey = this._schedDraft.split_weekend ? this._schedDayTab : "weekday";
        const slot = this._schedDraft[dayKey]?.[idx];
        if (slot) {
          const cur = safeNumber(slot.temperature) ?? 25;
          slot.temperature = clampAcTemp(cur + delta * ac.temp_step, ac.min_temp, ac.max_temp, ac.temp_step);
          this._schedSavedFlash = false;
          this._render();
        }
        return;
      }
      if (action === "sched-del-slot" && this._schedDraft) {
        const idx = Number(btn.getAttribute("data-idx"));
        const dayKey = this._schedDraft.split_weekend ? this._schedDayTab : "weekday";
        const list = this._schedDraft[dayKey];
        if (Array.isArray(list) && list.length > 1) {
          list.splice(idx, 1);
          this._schedSavedFlash = false;
          this._render();
        }
        return;
      }
      if (action === "sched-add-slot" && this._schedDraft) {
        const dayKey = this._schedDraft.split_weekend ? this._schedDayTab : "weekday";
        const list = this._schedDraft[dayKey] || (this._schedDraft[dayKey] = []);
        const last = list[list.length - 1];
        const nextMin = last ? (acTimeToMinutes(last.time) + 120) % 1440 : 1320;
        const hh = String(Math.floor(nextMin / 60)).padStart(2, "0");
        const mm = String(nextMin % 60).padStart(2, "0");
        list.push({ time: `${hh}:${mm}`, action: "cool", temperature: 25.0 });
        list.sort((a, b) => acTimeToMinutes(a.time) - acTimeToMinutes(b.time));
        this._schedSavedFlash = false;
        this._render();
        return;
      }
      if (action === "sched-save" && this._schedDraft && ac) {
        this._schedDraft.enabled = true;
        const nextSched = {
          enabled: true,
          split_weekend: Boolean(this._schedDraft.split_weekend),
          weekday: (this._schedDraft.weekday || []).map((s) => ({ ...s })),
          weekend: this._schedDraft.split_weekend
            ? (this._schedDraft.weekend || []).map((s) => ({ ...s }))
            : (this._schedDraft.weekday || []).map((s) => ({ ...s })),
        };
        this._localSchedules.set(eid, {
          schedule: nextSched,
          expiresAt: Date.now() + 4500,
        });
        const payload = { entity_id: eid, ...nextSched };
        if (vm.entryId) payload.entry_id = vm.entryId;
        this._callService(DOMAIN, "set_ac_schedule", payload);
        this._schedSavedFlash = true;
        this._render();
        setTimeout(() => {
          this._schedSavedFlash = false;
          this._render();
        }, 2200);
        return;
      }

      if (!ac || !ac.available) return;

      if (action === "toggle-power") {
        if (ac.is_on) {
          this._setOptimistic(eid, { is_on: false, hvac_mode: "off" });
          if (ac.hvac_modes.includes("off")) {
            this._callService("climate", "set_hvac_mode", { entity_id: eid, hvac_mode: "off" });
          } else {
            this._callService("climate", "turn_off", { entity_id: eid });
          }
        } else {
          const modes = ac.hvac_modes.filter((m) => m !== "off");
          const preferred = modes.includes("cool")
            ? "cool"
            : modes.includes("heat")
            ? "heat"
            : modes[0] || "cool";
          this._setOptimistic(eid, { is_on: true, hvac_mode: preferred });
          this._callService("climate", "set_hvac_mode", { entity_id: eid, hvac_mode: preferred });
        }
      } else if (action === "step-temp") {
        const delta = Number(btn.getAttribute("data-delta") || "0");
        if (!delta) return;
        const base = safeNumber(ac.target_temperature) ?? safeNumber(ac.current_temperature) ?? 24;
        const next = clampAcTemp(base + delta * ac.temp_step, ac.min_temp, ac.max_temp, ac.temp_step);
        this._queueTemperature(ac, next);
      } else if (action === "set-mode") {
        const mode = btn.getAttribute("data-mode");
        if (!mode) return;
        this._setOptimistic(eid, { is_on: mode !== "off", hvac_mode: mode });
        this._callService("climate", "set_hvac_mode", { entity_id: eid, hvac_mode: mode });
      } else if (action === "set-fan") {
        const fan = btn.getAttribute("data-fan");
        if (!fan) return;
        this._setOptimistic(eid, { fan_mode: fan });
        this._callService("climate", "set_fan_mode", { entity_id: eid, fan_mode: fan });
      } else if (action === "set-swing") {
        const swing = btn.getAttribute("data-swing");
        if (!swing) return;
        this._setOptimistic(eid, { swing_mode: swing });
        this._callService("climate", "set_swing_mode", { entity_id: eid, swing_mode: swing });
      }
    }

    _queueTemperature(ac, nextTemp) {
      const eid = ac.entity_id;
      const patch = { target_temperature: nextTemp };
      if (this._config.turn_on_on_temp_change && !ac.is_on) {
        const modes = ac.hvac_modes.filter((m) => m !== "off");
        patch.is_on = true;
        patch.hvac_mode = modes.includes("cool") ? "cool" : modes[0] || "cool";
      }
      this._setOptimistic(eid, patch);
      if (this._tempTimers.has(eid)) clearTimeout(this._tempTimers.get(eid));
      const timer = setTimeout(() => {
        this._tempTimers.delete(eid);
        if (this._config.turn_on_on_temp_change && !ac.is_on && patch.hvac_mode) {
          this._callService("climate", "set_hvac_mode", { entity_id: eid, hvac_mode: patch.hvac_mode });
        }
        this._callService("climate", "set_temperature", { entity_id: eid, temperature: nextTemp });
      }, AC_DEBOUNCE_MS);
      this._tempTimers.set(eid, timer);
    }

    _onPointerDown(event) {
      const target = event.target;
      if (!target || typeof target.closest !== "function") return;
      const hit = target.closest(".ac-knob-hit");
      if (!hit) return;
      const svg = hit.closest(".ac-dial-svg");
      if (!svg) return;
      const eid = svg.getAttribute("data-dial-entity");
      const vm = resolveAcsViewModel(this._hass, this._config, this._optimistic, this._localSchedules);
      const ac = vm.acs.find((a) => a.entity_id === eid);
      if (!ac || !ac.available) return;
      event.preventDefault();
      this._dragging = { entityId: eid, ac, svg, latestTemp: ac.target_temperature ?? 24 };
      this._updateDrag(event);
    }

    _onPointerMove(event) {
      if (!this._dragging) return;
      this._updateDrag(event);
    }

    _updateDrag(event) {
      const drag = this._dragging;
      if (!drag?.svg?.getBoundingClientRect) return;
      const rect = drag.svg.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const sx = ((event.clientX - rect.left) / rect.width) * 320;
      const sy = ((event.clientY - rect.top) / rect.height) * 186;
      let deg = (Math.atan2(sy - 152, sx - 160) * 180) / Math.PI;
      if (deg > 0) deg = deg > 90 ? -180 : 0;
      const ratio = clamp((deg - -180) / 180, 0, 1);
      const raw = drag.ac.min_temp + ratio * (drag.ac.max_temp - drag.ac.min_temp);
      const next = clampAcTemp(raw, drag.ac.min_temp, drag.ac.max_temp, drag.ac.temp_step);
      if (next !== drag.latestTemp) {
        drag.latestTemp = next;
        this._setOptimistic(drag.entityId, { target_temperature: next });
      }
    }

    _onPointerUp() {
      if (!this._dragging) return;
      const { ac, latestTemp } = this._dragging;
      this._dragging = null;
      this._queueTemperature(ac, latestTemp);
    }

    _renderSelectorStrip(acs, activeId) {
      const cols = Math.max(1, Math.min(4, acs.length));
      const items = acs
        .map((ac) => {
          const modeKey = !ac.available ? "unavailable" : ac.is_on ? ac.hvac_mode : "off";
          const meta = AC_MODE_META[modeKey] || AC_MODE_META.cool;
          const isSelected = ac.entity_id === activeId;
          const isRunning = ac.available && ac.is_on;
          const stateCls = !ac.available ? "is-unavailable" : isRunning ? "is-running" : "is-off";
          const curStr = formatAcTemp(ac.current_temperature, "--");
          const stateHtml = isRunning
            ? `<span class="ac-live-dot" aria-hidden="true"></span><span>${escapeHtml(meta.runningLabel)}</span>`
            : `<span>${escapeHtml(meta.runningLabel)}</span>`;

          return `
            <button
              type="button"
              role="tab"
              class="ac-mini-card ${stateCls} ${isSelected ? "is-selected" : ""}"
              style="--ac-rgb: ${meta.rgb};"
              data-ac-action="select-room"
              data-entity-id="${escapeHtml(ac.entity_id)}"
              aria-selected="${isSelected ? "true" : "false"}"
              aria-label="${escapeHtml(ac.room_name)} ${curStr}°C ${meta.runningLabel}"
            >
              <span class="ac-mini-name">${escapeHtml(ac.room_name)}</span>
              <span class="ac-mini-temp">${curStr}°</span>
              <span class="ac-mini-state">${stateHtml}</span>
            </button>
          `;
        })
        .join("");

      return `<div class="ac-selector-strip" style="--ac-selector-cols: ${cols};" role="tablist" aria-label="选择空调房间">${items}</div>`;
    }

    _renderAcScheduleSection(ac) {
      if (!ac || this._config.show_schedule === false) return "";
      const schedOn = Boolean(ac.schedule?.enabled);
      if (this._schedOpen && (!this._schedDraft || this._schedDraftEntity !== ac.entity_id)) {
        this._loadSchedDraft(ac);
      }

      let drawerHtml = "";
      if (this._schedOpen && this._schedDraft) {
        const draft = this._schedDraft;
        const dayKey = draft.split_weekend ? this._schedDayTab : "weekday";
        const slots = Array.isArray(draft[dayKey]) ? draft[dayKey] : [];
        const segs = buildAcTimelineSegments(slots);

        const dayPillsHtml = draft.split_weekend
          ? `
            <div class="ac-seg-pills">
              <button type="button" class="ac-seg-btn ${this._schedDayTab === "weekday" ? "is-active" : ""}" data-ac-action="sched-day-tab" data-entity-id="${escapeHtml(ac.entity_id)}" data-day="weekday">工作日</button>
              <button type="button" class="ac-seg-btn ${this._schedDayTab === "weekend" ? "is-active" : ""}" data-ac-action="sched-day-tab" data-entity-id="${escapeHtml(ac.entity_id)}" data-day="weekend">周末</button>
            </div>
          `
          : "";

        const slotsHtml = slots
          .map((slot, idx) => {
            const act = slot.action || "cool";
            const isOff = act === "off";
            const hideTemp = isOff || act === "fan_only";
            const mm = AC_MODE_META[act] || AC_MODE_META.cool;
            const tempVal = safeNumber(slot.temperature) ?? 25;
            return `
              <div class="ac-slot-row">
                <div class="ac-slot-left">
                  <input
                    type="time"
                    class="ac-slot-time"
                    value="${escapeHtml(slot.time || "22:00")}"
                    data-ac-slot-time="${idx}"
                  />
                  <button
                    type="button"
                    class="ac-slot-action ${isOff ? "is-off" : ""}"
                    style="--slot-rgb: ${mm.rgb};"
                    data-ac-action="sched-cycle-action"
                    data-entity-id="${escapeHtml(ac.entity_id)}"
                    data-idx="${idx}"
                  >${escapeHtml(mm.label)}</button>
                </div>
                <div class="ac-slot-right">
                  ${
                    hideTemp
                      ? ""
                      : `
                    <div class="ac-slot-stepper">
                      <button type="button" class="ac-slot-step-btn" data-ac-action="sched-step-temp" data-entity-id="${escapeHtml(ac.entity_id)}" data-idx="${idx}" data-delta="-1">−</button>
                      <span>${Math.round(tempVal * 10) / 10}°</span>
                      <button type="button" class="ac-slot-step-btn" data-ac-action="sched-step-temp" data-entity-id="${escapeHtml(ac.entity_id)}" data-idx="${idx}" data-delta="1">+</button>
                    </div>
                  `
                  }
                  <button
                    type="button"
                    class="ac-slot-del"
                    data-ac-action="sched-del-slot"
                    data-entity-id="${escapeHtml(ac.entity_id)}"
                    data-idx="${idx}"
                    title="删除时段"
                    ${slots.length <= 1 ? "disabled" : ""}
                  >×</button>
                </div>
              </div>
            `;
          })
          .join("");

        drawerHtml = `
          <div class="ac-sched-drawer">
            <div class="ac-sched-box">
              <div class="ac-sched-row">
                <span class="ac-sched-sub">区分工作日 / 周末时间表</span>
                <button
                  type="button"
                  class="bento-switch"
                  role="switch"
                  aria-checked="${draft.split_weekend ? "true" : "false"}"
                  data-ac-action="sched-toggle-split"
                  data-entity-id="${escapeHtml(ac.entity_id)}"
                ><span class="bento-switch-thumb"></span></button>
              </div>
              ${dayPillsHtml}
              <div class="ac-timeline-wrap">
                <div class="ac-timeline-bar">
                  ${segs
                    .map(
                      (s) =>
                        `<div class="ac-timeline-seg" style="left:${s.startPct.toFixed(2)}%;width:${s.widthPct.toFixed(2)}%;background:${s.color};"></div>`
                    )
                    .join("")}
                </div>
                <div class="ac-timeline-axis">
                  <span>00:00</span><span>06:00</span><span>12:00</span><span>18:00</span><span>24:00</span>
                </div>
              </div>
              <div class="ac-slot-list">${slotsHtml}</div>
              <div class="ac-sched-footer">
                <button type="button" class="ac-soft-btn" data-ac-action="sched-add-slot" data-entity-id="${escapeHtml(ac.entity_id)}">+ 添加时段</button>
                <div class="ac-sched-footer-right">
                  ${this._schedSavedFlash ? `<span class="ac-saved-msg">✓ 已保存</span>` : ""}
                  <button type="button" class="ac-soft-btn" data-ac-action="toggle-sched-drawer" data-entity-id="${escapeHtml(ac.entity_id)}">收起</button>
                  <button type="button" class="ac-primary-btn" data-ac-action="sched-save" data-entity-id="${escapeHtml(ac.entity_id)}">保存定时</button>
                </div>
              </div>
            </div>
          </div>
        `;
      }

      return `
        <div class="room-sched-panel ${this._schedOpen ? "is-open" : ""}">
          <div class="room-sched-bar">
            <button
              type="button"
              class="room-sched-trigger"
              data-ac-action="toggle-sched-drawer"
              data-entity-id="${escapeHtml(ac.entity_id)}"
              aria-expanded="${this._schedOpen ? "true" : "false"}"
            >
              <span class="room-sched-icon ${schedOn ? "is-on" : ""}" aria-hidden="true">${AC_ICON_CLOCK}</span>
              <span class="room-sched-title">智能定时</span>
              <span class="room-sched-chevron ${this._schedOpen ? "is-open" : ""}" aria-hidden="true">▾</span>
            </button>
            <button
              type="button"
              class="bento-switch"
              role="switch"
              aria-checked="${schedOn ? "true" : "false"}"
              aria-label="${escapeHtml(ac.room_name)}空调智能定时开关"
              data-ac-action="toggle-room-sched"
              data-entity-id="${escapeHtml(ac.entity_id)}"
            ><span class="bento-switch-thumb"></span></button>
          </div>
          ${drawerHtml}
        </div>
      `;
    }

    _renderHero(ac) {
      const modeKey = !ac.available ? "unavailable" : ac.is_on ? ac.hvac_mode : "off";
      const meta = AC_MODE_META[modeKey] || AC_MODE_META.cool;
      const isRunning = ac.available && ac.is_on;
      const disabled = !ac.available;
      const curStr = formatAcTemp(ac.current_temperature, "--");
      const subParts = [`室温 ${curStr}°C`];
      if (ac.humidity !== null) subParts.push(`湿度 ${Math.round(ac.humidity)}%`);

      const geom = buildAcArcGeometry({
        currentTemp: ac.current_temperature,
        targetTemp: ac.target_temperature,
        minTemp: ac.min_temp,
        maxTemp: ac.max_temp,
        isOn: isRunning,
      });

      const heroParts = splitAcHeroTemp(ac.target_temperature);
      const isFanOnly = isRunning && ac.hvac_mode === "fan_only";
      let caption = "已关闭";
      if (!ac.available) {
        caption = "设备离线";
      } else if (isFanOnly) {
        caption = `送风运行${ac.fan_mode ? ` · ${formatAcFanLabel(ac.fan_mode)}` : ""}`;
      } else if (isRunning) {
        if (geom.deltaTemp !== null && Math.abs(geom.deltaTemp) >= 0.5) {
          const sign = geom.deltaTemp > 0 ? "+" : "";
          caption = `${meta.runningLabel} · 差 ${sign}${geom.deltaTemp.toFixed(1)}°C`;
        } else {
          caption = `${meta.runningLabel} · 接近目标`;
        }
      }

      const strokeColor = isRunning ? meta.color : "#9ca3af";
      const deltaSvg =
        isRunning && geom.deltaArcPath
          ? `<path d="${geom.deltaArcPath}" fill="none" stroke="${strokeColor}" stroke-opacity="0.22" stroke-width="12" stroke-linecap="round" />
             <path d="${geom.deltaArcPath}" fill="none" stroke="${strokeColor}" stroke-width="5.5" stroke-linecap="round" />`
          : "";

      const currentDotSvg = geom.currentDot
        ? `<circle cx="${geom.currentDot.x.toFixed(1)}" cy="${geom.currentDot.y.toFixed(1)}" r="4.2" fill="var(--ac-text)" fill-opacity="${isRunning ? "0.88" : "0.5"}" stroke="var(--ac-card-bg)" stroke-width="2" />
           <text class="ac-cur-label" x="${geom.currentDot.labelX.toFixed(1)}" y="${geom.currentDot.labelY.toFixed(1)}" text-anchor="middle" dominant-baseline="central">${escapeHtml(geom.currentDot.label)}</text>`
        : "";

      const targetSvg = ac.available
        ? `${isRunning ? `<circle cx="${geom.targetDot.x.toFixed(1)}" cy="${geom.targetDot.y.toFixed(1)}" r="11" fill="rgba(${meta.rgb}, 0.18)" />` : ""}
           <circle cx="${geom.targetDot.x.toFixed(1)}" cy="${geom.targetDot.y.toFixed(1)}" r="6" fill="var(--ac-card-bg)" stroke="${strokeColor}" stroke-width="3" />
           <circle class="ac-knob-hit" cx="${geom.targetDot.x.toFixed(1)}" cy="${geom.targetDot.y.toFixed(1)}" r="22" fill="transparent" />`
        : "";

      const selectableModes = AC_MODE_ORDER.filter((m) => ac.hvac_modes.includes(m));
      const extraModes = ac.hvac_modes.filter((m) => m !== "off" && !AC_MODE_ORDER.includes(m));
      const allModes = [...selectableModes, ...extraModes];

      const modeBarHtml =
        allModes.length > 0
          ? `
            <div class="ac-ctrl-group">
              <span class="ac-ctrl-label">运行模式</span>
              <div class="ac-pill-bar">
                ${allModes
                  .map((m) => {
                    const mm = AC_MODE_META[m] || { label: m, rgb: "99, 102, 241", icon: AC_ICON_AUTO };
                    const active = isRunning && ac.hvac_mode === m;
                    return `<button type="button" class="ac-pill-btn ${active ? "is-mode-active" : ""}" style="--btn-rgb: ${mm.rgb};" data-ac-action="set-mode" data-entity-id="${escapeHtml(ac.entity_id)}" data-mode="${escapeHtml(m)}" ${disabled ? "disabled" : ""}>${mm.icon}<span>${escapeHtml(mm.label)}</span></button>`;
                  })
                  .join("")}
              </div>
            </div>
          `
          : "";

      const fanBarHtml =
        ac.fan_modes.length > 0
          ? `
            <div class="ac-ctrl-group">
              <span class="ac-ctrl-label">风速档位</span>
              <div class="ac-pill-bar">
                ${ac.fan_modes
                  .map((f) => {
                    const active = isRunning && ac.fan_mode === f;
                    return `<button type="button" class="ac-pill-btn ${active ? "is-active" : ""}" data-ac-action="set-fan" data-entity-id="${escapeHtml(ac.entity_id)}" data-fan="${escapeHtml(f)}" ${disabled ? "disabled" : ""}>${escapeHtml(formatAcFanLabel(f))}</button>`;
                  })
                  .join("")}
              </div>
            </div>
          `
          : "";

      const swingBarHtml =
        ac.swing_modes.length > 1
          ? `
            <div class="ac-ctrl-group">
              <span class="ac-ctrl-label">扫风方向</span>
              <div class="ac-pill-bar">
                ${ac.swing_modes
                  .map((sw) => {
                    const active = isRunning && ac.swing_mode === sw;
                    return `<button type="button" class="ac-pill-btn ${active ? "is-active" : ""}" data-ac-action="set-swing" data-entity-id="${escapeHtml(ac.entity_id)}" data-swing="${escapeHtml(sw)}" ${disabled ? "disabled" : ""}>${escapeHtml(formatAcSwingLabel(sw))}</button>`;
                  })
                  .join("")}
              </div>
            </div>
          `
          : "";

      const canDec = ac.available && !isFanOnly && (ac.target_temperature === null || ac.target_temperature > ac.min_temp);
      const canInc = ac.available && !isFanOnly && (ac.target_temperature === null || ac.target_temperature < ac.max_temp);

      return `
        <div class="ac-hero-card ${meta.cls} ${isRunning ? "is-running" : ""}" style="--ac-rgb: ${meta.rgb}; --ac-grad: ${meta.grad};" data-entity-id="${escapeHtml(ac.entity_id)}">
          <div class="ac-hero-top">
            <div class="ac-title-group">
              <div class="ac-emblem" aria-hidden="true">${meta.icon}</div>
              <button type="button" class="ac-room-btn" data-ac-action="more-info" data-entity-id="${escapeHtml(ac.entity_id)}" title="查看 ${escapeHtml(ac.room_name)} 详情">
                <div class="ac-room-name">${escapeHtml(ac.room_name)}空调</div>
                <div class="ac-room-sub">${escapeHtml(subParts.join(" · "))}</div>
              </button>
            </div>
            <button
              type="button"
              class="ac-power-pill"
              role="switch"
              aria-checked="${isRunning ? "true" : "false"}"
              aria-label="${escapeHtml(ac.room_name)}空调开关"
              data-ac-action="toggle-power"
              data-entity-id="${escapeHtml(ac.entity_id)}"
              ${disabled ? "disabled" : ""}
            >
              <span>${isRunning ? "On" : "Off"}</span>
              <span class="ac-p-dot"></span>
              <span class="ac-p-circle">${ICON_POWER}</span>
            </button>
          </div>

          <div class="ac-meta-row">
            <div class="ac-chips">
              <span class="ac-chip ${isRunning ? "is-mode" : ""}">${isRunning ? `<span class="ac-live-dot" aria-hidden="true"></span>` : ""}${escapeHtml(meta.runningLabel)}</span>
              ${isRunning && ac.fan_mode ? `<span class="ac-chip">风速 ${escapeHtml(formatAcFanLabel(ac.fan_mode))}</span>` : ""}
            </div>
            <button type="button" class="ac-more-btn" data-ac-action="more-info" data-entity-id="${escapeHtml(ac.entity_id)}" title="打开原生详情">${AC_ICON_ARROW_UP_RIGHT}</button>
          </div>

          <div class="ac-dial-stage">
            <svg
              class="ac-dial-svg"
              viewBox="0 0 ${geom.width} ${geom.height}"
              data-dial-entity="${escapeHtml(ac.entity_id)}"
              role="slider"
              aria-label="${escapeHtml(ac.room_name)}空调目标温度"
              aria-valuemin="${geom.minTemp}"
              aria-valuemax="${geom.maxTemp}"
              aria-valuenow="${ac.target_temperature ?? ""}"
            >
              <path d="${geom.trackPath}" fill="none" stroke="var(--ac-tick-off)" stroke-width="5.5" stroke-linecap="round" />
              ${deltaSvg}
              ${targetSvg}
              ${currentDotSvg}
              <text x="48" y="171" class="ac-axis-text" text-anchor="middle">${Math.round(geom.minTemp)}°</text>
              <text x="272" y="171" class="ac-axis-text" text-anchor="middle">${Math.round(geom.maxTemp)}°</text>
            </svg>
            <div class="ac-center-readout">
              <div class="ac-big-temp ${isRunning ? "" : "is-dim"}">${
                isFanOnly
                  ? `<span>送风</span>`
                  : `<span>${heroParts.intPart}</span>${heroParts.decPart ? `<span class="ac-big-dec">${heroParts.decPart}</span>` : ""}${heroParts.intPart !== "--" ? `<span class="ac-big-unit">°</span>` : ""}`
              }</div>
              <div class="ac-temp-caption">${escapeHtml(caption)}</div>
            </div>
          </div>

          <div class="ac-controls-row">
            <button type="button" class="ac-step-btn" aria-label="降低目标温度" data-ac-action="step-temp" data-entity-id="${escapeHtml(ac.entity_id)}" data-delta="-1" ${canDec ? "" : "disabled"}>−</button>
            <span class="ac-range-hint">点按 ± 或拖动半圆弧调温</span>
            <button type="button" class="ac-step-btn" aria-label="升高目标温度" data-ac-action="step-temp" data-entity-id="${escapeHtml(ac.entity_id)}" data-delta="1" ${canInc ? "" : "disabled"}>+</button>
          </div>

          ${modeBarHtml}
          ${fanBarHtml}
          ${swingBarHtml}
          ${this._renderAcScheduleSection(ac)}
        </div>
      `;
    }

    _render() {
      const vm = resolveAcsViewModel(this._hass, this._config, this._optimistic, this._localSchedules);
      const activeAc = this._resolveActiveAc(vm);
      const showHeader = Boolean(this._config.show_header);

      const headerHtml = showHeader
        ? `
          <div class="ac-header-bar">
            <div class="ac-hub-avatar" aria-hidden="true">${AC_ICON_COOL}</div>
            <div class="ac-summary-banner">
              <div>
                <div class="ac-banner-title">${escapeHtml(vm.title)}</div>
                <div class="ac-banner-sub">${vm.runningCount}/${vm.totalCount} 运行中</div>
              </div>
              ${vm.avgTemp !== null ? `<div class="ac-banner-pill">均温 ${formatAcTemp(vm.avgTemp)}°C</div>` : ""}
            </div>
          </div>
        `
        : "";

      this.shadowRoot.innerHTML = `
        <style>${AC_CARD_STYLES}</style>
        <ha-card>
          ${headerHtml}
          ${
            vm.acs.length === 0
              ? `<div class="ac-empty-state"><strong>未检测到空调设备</strong><br/>请确保 Home Assistant 中存在空调 <code>climate</code> 实体，或在卡片配置中指定 <code>entities</code>。</div>`
              : `${this._renderSelectorStrip(vm.acs, activeAc?.entity_id)}${this._renderHero(activeAc)}`
          }
        </ha-card>
      `;
    }
  }

  if (!customElements.get(LIGHT_CARD_TAG)) {
    customElements.define(LIGHT_CARD_TAG, IHomeLightCard);
  }
  if (!customElements.get(AC_CARD_TAG)) {
    customElements.define(AC_CARD_TAG, IHomeAcCard);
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
      name: "iHome 3D 全屋数字孪生视图",
      description: "基于 Three.js 实时渲染的全屋 3D 水晶玻璃数字孪生视图，联动灯光、地暖、空调与空气净化控制",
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
  if (!window.customCards.some((c) => c.type === AC_CARD_TAG)) {
    window.customCards.push({
      type: AC_CARD_TAG,
      name: "iHome Bento 空调控制卡片",
      description: "顶部一行四列房间状态小卡片 + 下方半圆温控大调节卡，支持制冷/制热/除湿/送风模式与风速调节",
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
    getFloorplanLightRgb,
    isIndicatorLight,
    cleanLightName,
    inferLightRoom,
    findLightsOverview,
    resolveLightGroups,
    decorateFloorplanControls,
    floorplanControlId,
    suggestLightGroups,
    resolveLightsViewModel,
    resolveAcsViewModel,
    buildAcArcGeometry,
    buildAcTimelineSegments,
    AC_MODE_META,
    resolveTabBadge,
    matchActiveRoute,
    resolveLightFixturePos,
    resolveLightFixtureSpec,
    resolveFloorplanState,
  };
})();
