/* iHome 3D Engine — Fictional four-room WebGL demonstration (Three.js r170) */
import * as THREE from "./three.module.min.js";

// ---------------------------------------------------------------------------
// 4 Atmospheric Weather / Time-of-Day Moods (Xiaomi / Apple 3D Smart Home)
// ---------------------------------------------------------------------------

export const ATMOSPHERE_PRESETS = {
  night: {
    id: "night",
    label: "星夜",
    bgCss: "linear-gradient(180deg, #09101c 0%, #162336 52%, #29384e 100%)",
    skyStops: ["#09101c", "#162336", "#2b3d54"],
    shadowColor: 0x040812,
    shadowOpacity: 0.38,
    slabTopColor: 0xa5b4c8,
    slabSideColor: 0x56657a,
    furnitureColor: 0xbac7d8,
    accentWoodColor: 0x8f9eb3,
    wallColor: 0xd8e8ff,
    wallOpacity: 0.16,
    wallFrostRoughness: 0.38,
    wallTransmission: 0.84,
    wallEmissive: 0x2a3b52,
    wallEmissiveIntensity: 0.38,
    edgeColor: 0xdceaff,
    edgeOpacity: 0.48,
    windowBeamColor: 0x8fb4e6,
    windowBeamOpacity: 0.18,
    hemiSky: 0x6f8eb8,
    hemiGround: 0x1a2538,
    hemiIntensity: 0.56,
    sunColor: 0xa4c0e6,
    sunIntensity: 0.50,
    sunPos: [-11, 17, -9],
    fillColor: 0x5c7ca8,
    fillIntensity: 0.30,
    lightBoost: 1.35,
    lanternBoost: 1.0,
    stars: true,
    rain: false,
    sunbeams: false,
    sunbeamOpacity: 0,
    sunWallBounceOpacity: 0,
  },
  rain: {
    id: "rain",
    label: "阴雨",
    bgCss: "linear-gradient(180deg, #4a627d 0%, #6d86a2 52%, #92abc5 100%)",
    skyStops: ["#4a627d", "#6d86a2", "#93acc6"],
    shadowColor: 0x1b2b3d,
    shadowOpacity: 0.26,
    slabTopColor: 0xe0e8f1,
    slabSideColor: 0x8c9eb3,
    furnitureColor: 0xedf2f8,
    accentWoodColor: 0xcfd9e5,
    wallColor: 0xf4f9ff,
    wallOpacity: 0.27,
    wallFrostRoughness: 0.42,
    wallTransmission: 0.80,
    wallEmissive: 0x8ea6c2,
    wallEmissiveIntensity: 0.14,
    edgeColor: 0xffffff,
    edgeOpacity: 0.72,
    windowBeamColor: 0xdbeeff,
    windowBeamOpacity: 0.30,
    hemiSky: 0xd4e4f5,
    hemiGround: 0x687e96,
    hemiIntensity: 1.18,
    sunColor: 0xe6f1fc,
    sunIntensity: 0.96,
    sunPos: [-11, 18, -6],
    fillColor: 0xb2cae4,
    fillIntensity: 0.50,
    lightBoost: 0.92,
    lanternBoost: 0.46,
    stars: false,
    rain: true,
    sunbeams: false,
    sunbeamOpacity: 0,
    sunWallBounceOpacity: 0,
  },
  sunny: {
    id: "sunny",
    label: "晴日",
    bgCss:
      "linear-gradient(180deg, #3f89a6 0%, #3f89a6 8%, rgba(63, 137, 166, 0) 24%), radial-gradient(circle at 16% 24%, rgba(255, 248, 224, 0.44) 0%, rgba(255, 232, 182, 0.17) 25%, rgba(255, 232, 182, 0) 52%), linear-gradient(180deg, #3f89a6 0%, #3f89a6 8%, #73b3c9 54%, #cbe5ec 100%)",
    skyStops: ["#3f89a6", "#73b3c9", "#cbe5ec"],
    skySunGlow: { x: 0.16, y: 0.24, color: [255, 240, 200], coreAlpha: 0.44, haloAlpha: 0.20 },
    shadowColor: 0x22495c,
    shadowOpacity: 0.30,
    slabTopColor: 0xe2eaec,
    slabSideColor: 0x9bb2bc,
    furnitureColor: 0xf4f7f7,
    accentWoodColor: 0xd5dee1,
    wallColor: 0xffffff,
    wallOpacity: 0.28,
    wallFrostRoughness: 0.38,
    wallTransmission: 0.81,
    wallEmissive: 0xd8eaef,
    wallEmissiveIntensity: 0.07,
    edgeColor: 0xfffcf4,
    edgeOpacity: 0.80,
    windowBeamColor: 0xffe4a0,
    windowBeamOpacity: 0.34,
    hemiSky: 0xedf6f8,
    hemiGround: 0x7399aa,
    hemiIntensity: 0.86,
    sunColor: 0xffedc4,
    sunIntensity: 1.52,
    sunPos: [-13, 17, -6],
    fillColor: 0xb9d8e2,
    fillIntensity: 0.28,
    lightBoost: 0.62,
    lanternBoost: 0.24,
    stars: false,
    rain: false,
    sunbeams: true,
    sunbeamOpacity: 0.11,
    sunWallBounceColor: 0xffdf96,
    sunWallBounceOpacity: 0.16,
  },
  sunset: {
    id: "sunset",
    label: "黄昏",
    bgCss: "linear-gradient(180deg, #634525 0%, #634525 8%, #8f6f4d 54%, #be9f80 100%)",
    skyStops: ["#634525", "#8f6f4d", "#be9f80"],
    skySunGlow: { x: 0.16, y: 0.26, color: [255, 206, 146], coreAlpha: 0.38, haloAlpha: 0.15 },
    shadowColor: 0x2f1e0e,
    shadowOpacity: 0.29,
    slabTopColor: 0xeee3d5,
    slabSideColor: 0xa48c74,
    furnitureColor: 0xf8f0e6,
    accentWoodColor: 0xdccbb7,
    wallColor: 0xfff6ea,
    wallOpacity: 0.27,
    wallFrostRoughness: 0.40,
    wallTransmission: 0.80,
    wallEmissive: 0xb88b5a,
    wallEmissiveIntensity: 0.15,
    edgeColor: 0xfff8ee,
    edgeOpacity: 0.74,
    windowBeamColor: 0xffd7a3,
    windowBeamOpacity: 0.48,
    hemiSky: 0xffe0b8,
    hemiGround: 0x73563a,
    hemiIntensity: 0.96,
    sunColor: 0xffcf91,
    sunIntensity: 1.48,
    sunPos: [-14, 13, -5],
    fillColor: 0xe3b888,
    fillIntensity: 0.36,
    lightBoost: 1.05,
    lanternBoost: 0.74,
    stars: false,
    rain: false,
    sunbeams: true,
    sunbeamOpacity: 0.09,
    sunWallBounceColor: 0xffc882,
    sunWallBounceOpacity: 0.20,
  },
};

export function resolveAutoAtmosphere(weatherState, isDarkTheme, hour = new Date().getHours()) {
  const w = String(weatherState || "").toLowerCase();
  if (w.includes("rain") || w.includes("pouring") || w.includes("lightning") || w.includes("snow") || w.includes("hail") || w.includes("fog")) {
    return isDarkTheme && (hour >= 20 || hour < 6) ? "night" : "rain";
  }
  if (hour >= 19 || hour < 6) return "night";
  if (hour >= 17 && hour < 19) return "sunset";
  if (w.includes("cloudy") && !w.includes("partly")) return "rain";
  return isDarkTheme ? "night" : "sunny";
}

// ---------------------------------------------------------------------------
// Synthetic demonstration layout and pure heating-path helpers
// ---------------------------------------------------------------------------

// Fictional demonstration coordinates only. This square four-room layout is not
// derived from a home, architectural drawing, device installation or pipe survey.
export const HEATING_MANIFOLD = Object.freeze({
  x: 0, supplyZ: 0, returnZ: 0.2, pipeY: 0.045,
  supplyY: 0.43, returnY: 0.25, portSpacing: 0.08,
});

function heatingPath(...parts) {
  const points = [];
  for (const rawPoint of parts.flat()) {
    const point = rawPoint.map((value) => +value.toFixed(6));
    const last = points[points.length - 1];
    if (!last || point[0] !== last[0] || point[1] !== last[1]) points.push([...point]);
  }
  return points;
}

// Inward spiral and a parallel outward spiral, joined by a central U-turn.
// Unlike a single inward spiral neither end is left stranded in the room centre.
export function buildHeatingCoil(l, t, r, b, spacing = 0.25, entry = "SW") {
  const inward = [[l, b]];
  let left = l, top = t, right = r, bottom = b;
  for (let guard = 0; guard < 12; guard++) {
    inward.push([left, top], [right, top], [right, bottom - spacing]);
    if (right - left - spacing * 4 < spacing * 3 || bottom - top - spacing * 4 < spacing * 3) break;
    left += spacing * 2;
    top += spacing * 2;
    right -= spacing * 2;
    bottom -= spacing * 2;
    inward.push([left, bottom + spacing]);
  }
  // Offset to the inside of each straight segment; adjacent offsets meet at
  // their orthogonal intersection, leaving an evenly spaced return channel.
  const normals = inward.slice(1).map((p, i) => {
    const dx = p[0] - inward[i][0], dz = p[1] - inward[i][1];
    const length = Math.hypot(dx, dz);
    return [-dz / length, dx / length];
  });
  const outward = inward.map((p, i) => {
    const before = normals[Math.max(0, i - 1)];
    const after = normals[Math.min(normals.length - 1, i)];
    const nx = before[0] || after[0], nz = before[1] || after[1];
    return [p[0] + nx * spacing, p[1] + nz * spacing];
  }).reverse();
  return heatingPath(heatingPath(inward, outward).map(([x, z]) => [
    entry.includes("E") ? l + r - x : x,
    entry.includes("N") ? t + b - z : z,
  ]));
}

export function buildHeatingLoopPaths() {
  const m = HEATING_MANIFOLD;
  const specs = [
    { id: "living-demo", roomId: "客厅", sx: -1, sz: 1 },
    { id: "master-demo", roomId: "主卧", sx: -1, sz: -1 },
    { id: "kids-demo", roomId: "儿童房", sx: 1, sz: -1 },
    { id: "study-demo", roomId: "书房", sx: 1, sz: 1 },
  ];
  return specs.map(({ id, roomId, sx, sz }, i) => {
    const portX = +(m.x + (i - 1.5) * m.portSpacing).toFixed(3);
    const supplyPort = [portX, m.supplyZ];
    const returnPort = [portX, m.returnZ];
    const coil = buildHeatingCoil(0.8, 0.8, 4.2, 3.3, 0.25, sz > 0 ? "NE" : "NW")
      .map(([x, z]) => [sx * x, sz * z]);
    const first = coil[0], last = coil.at(-1);
    const supply = heatingPath([supplyPort, [first[0], m.supplyZ], first]);
    const returnPath = heatingPath([last, [last[0], m.returnZ], returnPort]);
    return { id, roomId, zones: [roomId], supplyPort, returnPort,
      supply, coil, return: returnPath, points: heatingPath(supply, coil, returnPath) };
  });
}

// Four equal, invented demonstration rooms. All coordinates below are metres.
export const ROOM_3D_CONFIG = Object.fromEntries([
  ["客厅", -2.5, 2], ["主卧", -2.5, -2],
  ["儿童房", 2.5, -2], ["书房", 2.5, 2],
].map(([id, x, z]) => {
  const x1 = x - 2.5, x2 = x + 2.5, z1 = z - 2, z2 = z + 2;
  return [id, {
    id, hasHeating: true,
    center: [x, 0.7, z], labelPos: [x, 2.8, z],
    acPos: [x, 2.5, z - 1.7], purifierPos: [x + 1.8, 1.2, z + 1.2],
    camera: { theta: -0.65, phi: 0.8, radius: 9, target: [x, 0.55, z] },
    heatBounds: { x, z, w: 4.6, d: 3.6 },
    litFloor: { x1, x2, z1, z2 },
    litWalls: [[x1, z1, x2, z1], [x2, z1, x2, z2],
      [x2, z2, x1, z2], [x1, z2, x1, z1]],
  }];
}));

const OVERVIEW_CAMERA = {
  theta: -0.65, phi: 0.9, radius: 23, target: [0, 0.25, 0],
};

// Fixtures arrive from the card's synthetic/configured layout; no household map.
const FIXTURE_3D_SPECS = {};

// Connected fictional graph. L_SOFA_M is kept solely as a stable public API ID.
export const CAT_WAYPOINTS = Object.fromEntries([
  ["L_SOFA_M", -2.5, 2, "living", true],
  ["DEMO_LIVING_W", -4, 2, "living", true],
  ["DEMO_LIVING_GATE", -2.5, 0.6, "living", false],
  ["DEMO_CENTRE_W", -2.5, 0, "other", false],
  ["DEMO_MASTER", -2.5, -2, "other", true],
  ["DEMO_CENTRE", 0, 0, "other", false],
  ["DEMO_CENTRE_E", 2.5, 0, "other", false],
  ["DEMO_KIDS", 2.5, -2, "other", true],
  ["DEMO_STUDY", 2.5, 2, "other", true],
].map(([id, x, z, zone, cozy]) => [id, { id, x, z, zone, cozy }]));

export const CAT_EDGES = [
  ["DEMO_LIVING_W", "L_SOFA_M"], ["L_SOFA_M", "DEMO_LIVING_GATE"],
  ["DEMO_LIVING_GATE", "DEMO_CENTRE_W"], ["DEMO_CENTRE_W", "DEMO_MASTER"],
  ["DEMO_CENTRE_W", "DEMO_CENTRE"], ["DEMO_CENTRE", "DEMO_CENTRE_E"],
  ["DEMO_CENTRE_E", "DEMO_KIDS"], ["DEMO_CENTRE_E", "DEMO_STUDY"],
];

const CAT_ADJACENCY = (() => {
  const map = new Map();
  for (const id of Object.keys(CAT_WAYPOINTS)) map.set(id, []);
  for (const [a, b] of CAT_EDGES) {
    if (map.has(a) && map.has(b)) {
      map.get(a).push(b);
      map.get(b).push(a);
    }
  }
  return map;
})();

export function findCatShortestPath(fromId, toId) {
  if (!CAT_WAYPOINTS[fromId] || !CAT_WAYPOINTS[toId]) return [];
  if (fromId === toId) return [fromId];
  const visited = new Set([fromId]);
  const parent = new Map();
  const queue = [fromId];
  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++];
    if (cur === toId) {
      const path = [];
      let p = toId;
      while (p !== undefined) {
        path.push(p);
        p = parent.get(p);
      }
      path.reverse();
      return path;
    }
    for (const next of CAT_ADJACENCY.get(cur) || []) {
      if (!visited.has(next)) {
        visited.add(next);
        parent.set(next, cur);
        queue.push(next);
      }
    }
  }
  return [];
}

// The fictional demonstration has an unobstructed, level floor.
export function getCatGroundY(_x, _z) {
  return 0;
}

export function isCatSleepHour(hour = new Date().getHours()) {
  const h = ((Number(hour) % 24) + 24) % 24;
  return h >= 22 || h < 7;
}

export function normalizeLayerFlags(layer = "all") {
  if (layer && typeof layer === "object") {
    return {
      lights: Boolean(layer.lights),
      heating: Boolean(layer.heating),
      air: Boolean(layer.air),
    };
  }
  if (layer === "none") return { lights: false, heating: false, air: false };
  return {
    lights: layer === "all" || layer === "lights",
    heating: layer === "all" || layer === "heating",
    air: layer === "all" || layer === "air",
  };
}

export function normalizeWarm3DRgb(rgb) {
  if (!Array.isArray(rgb) || rgb.length < 3) return [246, 182, 58];
  const r = Number(rgb[0]) || 0;
  const g = Number(rgb[1]) || 0;
  const b = Number(rgb[2]) || 0;
  if (r >= 220 && r >= g && g > b) {
    return [
      Math.min(255, Math.round(r)),
      Math.min(232, Math.max(145, Math.round(g))),
      Math.min(170, Math.max(42, Math.round(b))),
    ];
  }
  return [246, 182, 58];
}

function createSleepZTexture() {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  ctx.font = "800 76px -apple-system, BlinkMacSystemFont, 'SF Pro Rounded', sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.strokeStyle = "rgba(15, 23, 42, 0.62)";
  ctx.lineWidth = 10;
  ctx.strokeText("z", size / 2, size / 2 + 2);
  ctx.shadowColor = "rgba(147, 197, 253, 0.85)";
  ctx.shadowBlur = 10;
  ctx.fillStyle = "#f8fafc";
  ctx.fillText("z", size / 2, size / 2 + 2);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function createSoftGlowTexture() {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.35, "rgba(255,255,255,0.55)");
  grad.addColorStop(0.7, "rgba(255,255,255,0.14)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

// Feathered volumetric light wash texture (zero hard edge on top or bottom)
function createLightWashTexture() {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  const img = ctx.createImageData(size, size);
  const data = img.data;
  for (let y = 0; y < size; y++) {
    const v = y / (size - 1);
    const vy =
      v < 0.26
        ? (() => {
            const t = v / 0.26;
            return t * t * (3 - 2 * t);
          })()
        : Math.pow(Math.max(0, (1 - v) / 0.74), 1.45);
    for (let x = 0; x < size; x++) {
      const u = x / (size - 1);
      const hx = Math.pow(Math.sin(u * Math.PI), 2.35);
      const idx = (y * size + x) * 4;
      data[idx] = 255;
      data[idx + 1] = 255;
      data[idx + 2] = 255;
      data[idx + 3] = Math.round(255 * hx * vy);
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function createSoftBeamPlaneGeo(w, h, topScale = 0.26) {
  const geo = new THREE.PlaneGeometry(w, h, 1, 8);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const tTop = Math.max(0, Math.min(1, (h * 0.5 - pos.getY(i)) / h));
    pos.setX(i, pos.getX(i) * (topScale + (1 - topScale) * tTop));
  }
  pos.needsUpdate = true;
  return geo;
}

// Seamless ember-red <-> warm orange gradient for actively heating pipes only.
function createPipeFlowTexture() {
  const w = 512;
  const h = 16;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, w, h);
  const grad = ctx.createLinearGradient(0, 0, w, 0);
  grad.addColorStop(0.0, "rgba(220, 58, 30, 0.28)");
  grad.addColorStop(0.28, "rgba(239, 78, 36, 0.40)");
  grad.addColorStop(0.50, "rgba(255, 103, 49, 0.58)");
  grad.addColorStop(0.66, "rgba(255, 122, 56, 0.76)");
  grad.addColorStop(0.78, "rgba(255, 148, 73, 0.88)");
  grad.addColorStop(0.86, "rgba(255, 163, 92, 0.82)");
  grad.addColorStop(0.94, "rgba(244, 86, 39, 0.46)");
  grad.addColorStop(1.0, "rgba(220, 58, 30, 0.28)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

// Companion orange-red aura matching the moving warm orange crest.
function createPipeFlowHaloTexture() {
  const w = 256;
  const h = 16;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  const grad = ctx.createLinearGradient(0, 0, w, 0);
  grad.addColorStop(0.0, "rgba(255, 86, 43, 0.08)");
  grad.addColorStop(0.45, "rgba(255, 104, 49, 0.25)");
  grad.addColorStop(0.72, "rgba(255, 139, 66, 0.85)");
  grad.addColorStop(0.88, "rgba(255, 104, 49, 0.28)");
  grad.addColorStop(1.0, "rgba(255, 86, 43, 0.08)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

function parseHexRgb(hex) {
  const h = String(hex || "#000000").replace("#", "");
  return [
    parseInt(h.slice(0, 2), 16) || 0,
    parseInt(h.slice(2, 4), 16) || 0,
    parseInt(h.slice(4, 6), 16) || 0,
  ];
}

function smoothstep01(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / Math.max(1e-5, edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

// Pure sky sampler: holds top 8% strictly at stops[0] with zero sun-glow bleed & C1 smoothstep ease-in (eliminates iOS status-bar seam & Mach band)
export function sampleSkyPixelRgb(stops, sunGlow, u, v) {
  const s0 = Array.isArray(stops[0]) ? stops[0] : parseHexRgb(stops[0]);
  const s1 = Array.isArray(stops[1]) ? stops[1] : parseHexRgb(stops[1]);
  const s2 = Array.isArray(stops[2]) ? stops[2] : parseHexRgb(stops[2]);

  let r, g, b;
  if (v <= 0.08) {
    [r, g, b] = s0;
  } else if (v <= 0.54) {
    const t = smoothstep01(0.08, 0.54, v);
    r = s0[0] + (s1[0] - s0[0]) * t;
    g = s0[1] + (s1[1] - s0[1]) * t;
    b = s0[2] + (s1[2] - s0[2]) * t;
  } else {
    const t = (v - 0.54) / 0.46;
    r = s1[0] + (s2[0] - s1[0]) * t;
    g = s1[1] + (s2[1] - s1[1]) * t;
    b = s1[2] + (s2[2] - s1[2]) * t;
  }

  if (sunGlow && v > 0.08) {
    const topMask = smoothstep01(0.08, 0.24, v);
    const sx = sunGlow.x ?? 0.16;
    const sy = sunGlow.y ?? 0.24;
    const glowRgb = Array.isArray(sunGlow.color)
      ? sunGlow.color
      : String(sunGlow.color || "255, 240, 200")
          .split(",")
          .map((n) => Number(n.trim()) || 255);
    const coreAlpha = sunGlow.coreAlpha ?? 0.44;
    const haloAlpha = sunGlow.haloAlpha ?? 0.20;

    const d = Math.hypot(u - sx, v - sy) / 0.52;
    if (d < 1) {
      let hr = glowRgb[0];
      let hg = glowRgb[1];
      let hb = glowRgb[2];
      let ha = 0;
      if (d <= 0.18) {
        const k = d / 0.18;
        hr = 255 + (glowRgb[0] - 255) * k;
        hg = 253 + (glowRgb[1] - 253) * k;
        hb = 244 + (glowRgb[2] - 244) * k;
        ha = coreAlpha + (haloAlpha * 1.4 - coreAlpha) * k;
      } else if (d <= 0.45) {
        const k = (d - 0.18) / 0.27;
        ha = haloAlpha * 1.4 + (haloAlpha * 0.55 - haloAlpha * 1.4) * k;
      } else {
        const k = (d - 0.45) / 0.55;
        ha = haloAlpha * 0.55 * (1 - k);
      }
      ha *= topMask;
      r = r * (1 - ha) + hr * ha;
      g = g * (1 - ha) + hg * ha;
      b = b * (1 - ha) + hb * ha;
    }

    const vx = 0.72 - sx;
    const vy = 0.68 - sy;
    const proj = Math.max(0, Math.min(1, ((u - sx) * vx + (v - sy) * vy) / (vx * vx + vy * vy)));
    const wa =
      (proj <= 0.55
        ? haloAlpha * 0.40 + (haloAlpha * 0.10 - haloAlpha * 0.40) * (proj / 0.55)
        : haloAlpha * 0.10 * (1 - (proj - 0.55) / 0.45)) * topMask;
    r = r * (1 - wa) + glowRgb[0] * wa;
    g = g * (1 - wa) + glowRgb[1] * wa;
    b = b * (1 - wa) + glowRgb[2] * wa;
  }

  return [Math.round(r), Math.round(g), Math.round(b)];
}

// Smooth sky gradient texture with top-feathered solar bloom for WebGL frosted-glass transmission
function createSkyBackgroundTexture(stops, sunGlow = null) {
  const parsedStops = stops.map(parseHexRgb);
  const w = sunGlow ? 256 : 16;
  const h = 512;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  const img = ctx.createImageData(w, h);
  const data = img.data;
  for (let y = 0; y < h; y++) {
    const v = y / (h - 1);
    for (let x = 0; x < w; x++) {
      const u = w > 1 ? x / (w - 1) : 0.5;
      const [r, g, b] = sampleSkyPixelRgb(parsedStops, sunGlow, u, v);
      const idx = (y * w + x) * 4;
      data[idx] = r;
      data[idx + 1] = g;
      data[idx + 2] = b;
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// Soft sunlit floor window-light patch with subtle feathered window-mullion banding
function createSunPatchTexture() {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  const img = ctx.createImageData(size, size);
  const data = img.data;
  for (let y = 0; y < size; y++) {
    const v = y / (size - 1);
    const ev = Math.pow(Math.sin(v * Math.PI), 1.45);
    // Gentle soft window mullion shadow dips along window span
    const mullion =
      1.0 -
      0.16 * Math.exp(-Math.pow((v - 0.34) / 0.045, 2)) -
      0.16 * Math.exp(-Math.pow((v - 0.66) / 0.045, 2));
    for (let x = 0; x < size; x++) {
      const u = x / (size - 1);
      // Brighter near the window sill (u near 0.18), gently tapering into the room (u -> 1.0)
      const eu =
        u < 0.16
          ? Math.pow(u / 0.16, 1.35)
          : Math.pow(Math.max(0, 1 - (u - 0.16) / 0.84), 1.35);
      const a = Math.max(0, Math.min(1, eu * ev * mullion));
      const idx = (y * size + x) * 4;
      data[idx] = 255;
      data[idx + 1] = 255;
      data[idx + 2] = 255;
      data[idx + 3] = Math.round(255 * a);
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

// Restrained feathered Tyndall sunlight shaft texture (soft on all 4 edges, delicate sub-rays)
function createSunShaftTexture() {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  const img = ctx.createImageData(size, size);
  const data = img.data;
  for (let y = 0; y < size; y++) {
    const v = y / (size - 1); // 0 = top near window, 1 = bottom near floor
    const vy =
      v < 0.14
        ? Math.pow(v / 0.14, 1.4)
        : Math.pow(Math.max(0, (1 - v) / 0.86), 1.55);
    for (let x = 0; x < size; x++) {
      const u = x / (size - 1);
      const edge = Math.pow(Math.sin(u * Math.PI), 1.85);
      const rays = 0.78 + 0.22 * Math.sin(u * Math.PI * 5.0);
      const a = Math.max(0, Math.min(1, edge * vy * rays));
      const idx = (y * size + x) * 4;
      data[idx] = 255;
      data[idx + 1] = 250;
      data[idx + 2] = 232;
      data[idx + 3] = Math.round(255 * a);
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

// Sandblasted frosted-glass roughness map (gives genuine blurred frosted acrylic texture with heavier frost near base)
function createFrostedRoughnessTexture() {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    const v = y / (size - 1); // 0 = top, 1 = bottom
    // Heavier frosted blur at bottom (0.94) & delicate top rim (0.88), airy frosted mid (0.76)
    const base = v > 0.7 ? 0.78 + (v - 0.7) * 0.65 : v < 0.08 ? 0.88 : 0.76;
    for (let x = 0; x < size; x++) {
      // Smooth grain-free frosted blur (avoids dispersion speckles under magnification)
      const val = Math.max(0, Math.min(255, Math.round(base * 255)));
      const idx = (y * size + x) * 4;
      img.data[idx] = val;
      img.data[idx + 1] = val;
      img.data[idx + 2] = val;
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

// Authentic plump rectangular bed pillow (soft rectangular corners + puffy center dome, NOT oval!)
function createPillowGeo(pw, ph, pd) {
  const geo = new THREE.BoxGeometry(pw, ph, pd, 12, 4, 8);
  const pos = geo.attributes.position;
  const hw = pw / 2;
  const hh = ph / 2;
  const hd = pd / 2;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    const nx = x / hw; // -1..1
    const nz = z / hd; // -1..1
    // Softly round the 4 rectangular corners without turning into an oval
    const cornerDist = Math.max(0, Math.abs(nx) - 0.72) * Math.max(0, Math.abs(nz) - 0.68);
    if (cornerDist > 0) {
      x *= 1 - cornerDist * 0.42;
      z *= 1 - cornerDist * 0.42;
    }
    // Plump pillow loft: fuller in middle, pinched gracefully along perimeter seam
    const domeX = Math.cos(Math.min(1, Math.abs(nx)) * Math.PI * 0.48);
    const domeZ = Math.cos(Math.min(1, Math.abs(nz)) * Math.PI * 0.48);
    const loft = 0.24 + 0.92 * Math.pow(domeX * domeZ, 0.55);
    y *= loft;
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

// Luminous AC breeze fan texture (soft glowing air curtain + delicate flowing streaks like Xiaomi AC!)
function createACBreezeTexture() {
  const w = 128;
  const h = 128;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");

  // Soft wide luminous fan gradient (top = vent mouth, bottom = fading into room air)
  const vGrad = ctx.createLinearGradient(0, 0, 0, h);
  vGrad.addColorStop(0.0, "rgba(255,255,255,0.92)");
  vGrad.addColorStop(0.28, "rgba(255,255,255,0.52)");
  vGrad.addColorStop(0.72, "rgba(255,255,255,0.16)");
  vGrad.addColorStop(1.0, "rgba(255,255,255,0)");
  ctx.fillStyle = vGrad;
  ctx.fillRect(0, 0, w, h);

  // Horizontal feathering so side edges melt smoothly into air
  ctx.globalCompositeOperation = "destination-in";
  const hGrad = ctx.createLinearGradient(0, 0, w, 0);
  hGrad.addColorStop(0.0, "rgba(255,255,255,0)");
  hGrad.addColorStop(0.18, "rgba(255,255,255,0.95)");
  hGrad.addColorStop(0.5, "rgba(255,255,255,1)");
  hGrad.addColorStop(0.82, "rgba(255,255,255,0.95)");
  hGrad.addColorStop(1.0, "rgba(255,255,255,0)");
  ctx.fillStyle = hGrad;
  ctx.fillRect(0, 0, w, h);

  // Add subtle luminous breeze streamlines radiating down from the louver
  ctx.globalCompositeOperation = "source-over";
  ctx.strokeStyle = "rgba(255,255,255,0.42)";
  ctx.lineWidth = 3.2;
  ctx.lineCap = "round";
  for (const frac of [0.24, 0.41, 0.59, 0.76]) {
    ctx.beginPath();
    ctx.moveTo(w * frac, 4);
    ctx.quadraticCurveTo(w * (frac + (frac - 0.5) * 0.22), h * 0.48, w * (frac + (frac - 0.5) * 0.36), h * 0.90);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

// Curved 3D downward-sweeping AC airflow wave geometry
function createCurvedAirflowGeo(width = 0.78, length = 1.05, drop = 0.62) {
  const geo = new THREE.PlaneGeometry(width, length, 8, 12);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y0 = pos.getY(i); // +length/2 (vent) -> -length/2 (tip)
    const t = Math.max(0, Math.min(1, (length / 2 - y0) / length)); // 0 at vent -> 1 at tip
    const spread = 1 + t * 0.45;
    const z = t * length * 0.88;
    const y = -Math.pow(t, 1.35) * drop;
    pos.setXYZ(i, x * spread, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

// Xiaomi-style frosted acrylic glass wall texture (milky frosted base -> crystal clear mid -> delicate frosted top sheen)
function createFrostedGlassWallTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 32;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, "rgba(255,255,255,0.72)");
  grad.addColorStop(0.06, "rgba(255,255,255,0.34)");
  grad.addColorStop(0.45, "rgba(255,255,255,0.26)");
  grad.addColorStop(0.80, "rgba(255,255,255,0.48)");
  grad.addColorStop(1.0, "rgba(255,255,255,0.82)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 32, 256);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

// Bottom-up warm luminous wall gradient texture (iconic Xiaomi lit-room glowing glass cube!)
function createVerticalWallGlowTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  // Top rim delicate warm specular edge -> airy mid-glass -> warm radiant bottom floor bounce
  grad.addColorStop(0.0, "rgba(255,255,255,0.34)");
  grad.addColorStop(0.07, "rgba(255,255,255,0.12)");
  grad.addColorStop(0.45, "rgba(255,255,255,0.22)");
  grad.addColorStop(0.78, "rgba(255,255,255,0.62)");
  grad.addColorStop(1.0, "rgba(255,255,255,0.96)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 256);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

// Smooth full-room interior floor wash texture (fills entire lit room warmly up to its glass walls)
function createRoomFloorGlowTexture() {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "rgba(255,255,255,0.88)";
  ctx.fillRect(0, 0, size, size);
  // Subtle brighter warm center + soft falloff near walls
  const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.08, size / 2, size / 2, size * 0.72);
  grad.addColorStop(0, "rgba(255,255,255,0.35)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

// Smooth chamfered/beveled rounded-rectangle prism (Xiaomi sculptural porcelain furniture!)
function createRoundedBoxGeo(w, h, d, r = 0.08, bevel = 0.025) {
  const b = Math.min(bevel, h * 0.35, w * 0.25, d * 0.25);
  const iw = Math.max(0.02, w - b * 2);
  const id = Math.max(0.02, d - b * 2);
  const cr = Math.min(r, iw * 0.48, id * 0.48);
  const hw = iw / 2;
  const hd = id / 2;

  const shape = new THREE.Shape();
  shape.moveTo(-hw + cr, -hd);
  shape.lineTo(hw - cr, -hd);
  shape.quadraticCurveTo(hw, -hd, hw, -hd + cr);
  shape.lineTo(hw, hd - cr);
  shape.quadraticCurveTo(hw, hd, hw - cr, hd);
  shape.lineTo(-hw + cr, hd);
  shape.quadraticCurveTo(-hw, hd, -hw, hd - cr);
  shape.lineTo(-hw, -hd + cr);
  shape.quadraticCurveTo(-hw, -hd, -hw + cr, -hd);

  const depth = Math.max(0.01, h - b * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: b > 0.002,
    bevelThickness: b,
    bevelSize: b,
    bevelSegments: 3,
    curveSegments: 8,
  });
  geo.rotateX(-Math.PI / 2);
  geo.center();
  return geo;
}

// Soft pleated wave curtain fabric ribbon (matches Xiaomi architectural window drapery)
function createWaveCurtainGeo(len, height, amp = 0.048, waves = 9) {
  const segX = Math.max(24, waves * 6);
  const geo = new THREE.PlaneGeometry(len, height, segX, 1);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const u = (x / len + 0.5) * waves * Math.PI * 2;
    pos.setZ(i, Math.sin(u) * amp);
  }
  geo.computeVertexNormals();
  return geo;
}

export class IHome3DScene {
  constructor(container, { onSelectRoom, onProject } = {}) {
    this.container = container;
    this.onSelectRoom = onSelectRoom || (() => {});
    this.onProject = onProject || (() => {});

    this.width = Math.max(280, container.clientWidth || 380);
    this.height = Math.max(280, container.clientHeight || 380);
    this._disposed = false;
    this._raf = null;
    this._clock = new THREE.Clock();

    // Camera spherical state (current vs smooth spring target)
    this._camCur = {
      theta: OVERVIEW_CAMERA.theta,
      phi: OVERVIEW_CAMERA.phi,
      radius: OVERVIEW_CAMERA.radius,
      target: new THREE.Vector3(...OVERVIEW_CAMERA.target),
    };
    this._camDst = {
      theta: OVERVIEW_CAMERA.theta,
      phi: OVERVIEW_CAMERA.phi,
      radius: OVERVIEW_CAMERA.radius,
      target: new THREE.Vector3(...OVERVIEW_CAMERA.target),
    };

    this._zoomedRoomId = null;
    this._atmosphereId = "night";
    this._latestFpState = null;
    this._layer = "all";
    this._layerFlags = { lights: true, heating: true, air: true };
    this._catSleepOverride = null;

    this._roomHitMeshes = [];
    this._heatMeshes = {};
    this._heatPipes = {};
    this._manifoldGroup = null;
    this._roomLitBoxes = {};
    this._purifierRings = {};
    this._acUnits = {};
    this._fixtureNodes = {};
    this._groupAnchors = [];
    this._rainLines = null;
    this._starPoints = null;
    this._sunGroup = null;
    this._sunShaftMat = null;
    this._sunWallBounceMat = null;
    this._sunMotes = null;
    this._fixtureLightPool = [];
    this._cat = null;

    this._initRenderer();
    this._initLighting();
    this._buildApartmentGeometry();
    this._initWeatherParticles();
    this._bindPointerControls();
    this.setAtmosphere("night");
    this._startLoop();
  }

  _initRenderer() {
    this.scene = new THREE.Scene();
    this.scene.fog = null;

    this.camera = new THREE.PerspectiveCamera(34, this.width / this.height, 1.8, 95);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: "high-performance",
    });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(this.width, this.height);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    this.renderer.transmissionResolutionScale = 0.85;

    this.canvas = this.renderer.domElement;
    this.canvas.style.display = "block";
    this.canvas.style.width = "100%";
    this.canvas.style.height = "100%";
    this.canvas.style.touchAction = "none";
    this.container.appendChild(this.canvas);

    this._skyTextures = {};
    for (const [id, preset] of Object.entries(ATMOSPHERE_PRESETS)) {
      if (preset.skyStops) {
        this._skyTextures[id] = createSkyBackgroundTexture(
          preset.skyStops,
          preset.skySunGlow || null
        );
      }
    }
    this._glowTexture = createSoftGlowTexture();
    this._lightWashTex = createLightWashTexture();
    this._sunPatchTex = createSunPatchTexture();
    this._sunShaftTex = createSunShaftTexture();
    this._pipeFlowTex = createPipeFlowTexture();
    this._pipeFlowHaloTex = createPipeFlowHaloTexture();
    this._acBreezeTex = createACBreezeTexture();
    this._frostedWallTex = createFrostedGlassWallTexture();
    this._frostedRoughTex = createFrostedRoughnessTexture();
    this._wallGlowTexture = createVerticalWallGlowTexture();
    this._roomFloorTexture = createRoomFloorGlowTexture();
  }

  _initLighting() {
    this.hemiLight = new THREE.HemisphereLight(0x6d8bb5, 0x1a2333, 0.7);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xa6c4ec, 0.8);
    this.sunLight.position.set(-10, 16, -8);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.width = 1024;
    this.sunLight.shadow.mapSize.height = 1024;
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 42;
    const d = 11;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.02;
    this.scene.add(this.sunLight);

    this.fillLight = new THREE.DirectionalLight(0x5c7ca8, 0.38);
    this.fillLight.position.set(11, 10, 11);
    this.scene.add(this.fillLight);

    // Dynamic local fixture PointLight pool (bathes furniture, walls & floor beneath active ceiling lights)
    this._fixtureLightPool = [];
    for (let i = 0; i < 4; i++) {
      const pl = new THREE.PointLight(0xffcb80, 0, 5.8, 1.35);
      pl.position.set(0, 1.65, 0);
      this.scene.add(pl);
      this._fixtureLightPool.push(pl);
    }
  }

  _buildApartmentGeometry() {
    // Shared materials (updated live when atmosphere changes!)
    this._matGroundShadow = new THREE.ShadowMaterial({
      color: 0x050a14,
      opacity: 0.32,
    });
    this._matContactShadow = new THREE.MeshBasicMaterial({
      map: this._glowTexture,
      color: 0x050a14,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    this._matWindowBeam = new THREE.MeshBasicMaterial({
      map: this._sunPatchTex,
      color: 0xdbeeff,
      transparent: true,
      opacity: 0.32,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    this._matSlabTop = new THREE.MeshStandardMaterial({
      color: 0xcbd6e4,
      roughness: 0.50,
      metalness: 0.06,
    });
    this._matSlabSide = new THREE.MeshStandardMaterial({
      color: 0x76859b,
      roughness: 0.62,
      metalness: 0.08,
    });
    this._matFurn = new THREE.MeshStandardMaterial({
      color: 0xdde5ef,
      roughness: 0.44,
      metalness: 0.06,
    });
    this._matFurnAccent = new THREE.MeshStandardMaterial({
      color: 0xb4c0d0,
      roughness: 0.52,
      metalness: 0.07,
    });
    this._matRug = new THREE.MeshStandardMaterial({
      color: 0xb4c0d0,
      roughness: 0.78,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    // True real-time Frosted Glass (MeshPhysicalMaterial transmission + roughness Gaussian blur!)
    this._matWallGlass = new THREE.MeshPhysicalMaterial({
      color: 0xeaf2ff,
      transmission: 0.78,
      roughness: 0.44,
      roughnessMap: this._frostedRoughTex,
      thickness: 0.0,
      ior: 1.38,
      reflectivity: 0.48,
      metalness: 0.0,
      transparent: false,
      opacity: 1.0,
      side: THREE.DoubleSide,
    });
    // True-thickness anti-aliased luminous single-line top rim & subtle corner ribs (Xiaomi crystal acrylic style!)
    this._matWallRim = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this._matWallCorner = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this._matWindowFrame = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.30,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    this._matCurtain = new THREE.MeshStandardMaterial({
      color: 0xf4f8ff,
      emissive: 0xdbeafe,
      emissiveIntensity: 0.16,
      transparent: true,
      opacity: 0.82,
      roughness: 0.85,
      metalness: 0.0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this._matDarkAccent = new THREE.MeshStandardMaterial({
      color: 0x3b4758,
      roughness: 0.45,
      metalness: 0.2,
    });
    this._matPlant = new THREE.MeshStandardMaterial({
      color: 0x5da47a,
      roughness: 0.75,
    });

    // Transparent shadow-only ground plane so the rich CSS sky gradient shines through!
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(70, 70), this._matGroundShadow);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.36;
    ground.receiveShadow = true;
    this.scene.add(ground);

    // Soft floating architectural plinth contact shadow (iconic Xiaomi floating-house look)
    const contactShadow = new THREE.Mesh(new THREE.PlaneGeometry(14, 12), this._matContactShadow);
    contactShadow.rotation.x = -Math.PI / 2;
    contactShadow.position.set(0.0, -0.355, 0.0);
    this.scene.add(contactShadow);

    this.homeGroup = new THREE.Group();
    this.scene.add(this.homeGroup);

    // Invented rectangular pavilion: four equal rooms with wide central doors.
    const slab = new THREE.Mesh(new THREE.BoxGeometry(10.3, 0.28, 8.3),
      [this._matSlabSide, this._matSlabSide, this._matSlabTop,
        this._matSlabSide, this._matSlabSide, this._matSlabSide]);
    slab.position.y = -0.14;
    slab.receiveShadow = true;
    this.homeGroup.add(slab);

    const addWall = (x1, z1, x2, z2) => {
      const length = Math.hypot(x2 - x1, z2 - z1);
      const angle = -Math.atan2(z2 - z1, x2 - x1);
      const wall = new THREE.Mesh(new THREE.BoxGeometry(length, 2.4, 0.06), this._matWallGlass);
      wall.position.set((x1 + x2) / 2, 1.2, (z1 + z2) / 2);
      wall.rotation.y = angle;
      wall.receiveShadow = true;
      this.homeGroup.add(wall);
      const rim = new THREE.Mesh(new THREE.BoxGeometry(length, 0.025, 0.07), this._matWallRim);
      rim.position.set(wall.position.x, 2.4, wall.position.z);
      rim.rotation.y = angle;
      this.homeGroup.add(rim);
    };
    for (const segment of [
      [-5, -4, 5, -4], [5, -4, 5, 4], [5, 4, -5, 4], [-5, 4, -5, -4],
      [0, -4, 0, -0.75], [0, 0.75, 0, 4],
      [-5, 0, -3.25, 0], [-1.75, 0, -0.75, 0],
      [0.75, 0, 1.75, 0], [3.25, 0, 5, 0],
    ]) addWall(...segment);

    // Parameterized generic device models, placed by the fictional room recipe.
    const addMesh = (geometry, x, y, z, material, ry = 0, parent = this.homeGroup) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x, y, z);
      mesh.rotation.y = ry;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      parent.add(mesh);
      return mesh;
    };
    const addRounded = (w, h, d, x, y, z, material, r = 0.08, bevel = 0.025, ry = 0, parent = this.homeGroup) =>
      addMesh(createRoundedBoxGeo(w, h, d, r, bevel), x, y, z, material, ry, parent);
    const addWallAC = (roomId, x, y, z, ry = 0) => {
      const g = new THREE.Group();
      g.position.set(x, y, z);
      g.rotation.y = ry;
      addRounded(0.86, 0.26, 0.20, 0, 0, 0, this._matFurn, 0.07, 0.03, 0, g);
      // Dark air outlet louver slot along lower front edge
      const vent = new THREE.Mesh(new THREE.BoxGeometry(0.70, 0.035, 0.03), this._matDarkAccent);
      vent.position.set(0, -0.075, 0.095);
      g.add(vent);

      // Luminous glowing vent lip (icy cyan for cooling, warm coral for heating)
      const glowVentMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const glowVent = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.032, 0.04), glowVentMat);
      glowVent.position.set(0, -0.09, 0.105);
      glowVent.renderOrder = 6;
      g.add(glowVent);

      // Volumetric curved breeze plume sheet billowing down-and-out from AC louver
      const breezeGroup = new THREE.Group();
      breezeGroup.position.set(0, -0.09, 0.09);
      breezeGroup.visible = false;

      const plumeMat = new THREE.MeshBasicMaterial({
        map: this._acBreezeTex,
        color: 0x38bdf8,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const plumeMesh = new THREE.Mesh(createCurvedAirflowGeo(0.76, 1.25, 0.72), plumeMat);
      plumeMesh.renderOrder = 6;
      breezeGroup.add(plumeMesh);

      // 3 animated flowing breeze wave arcs gliding continuously out from the AC!
      const waves = [];
      const waveGeo = createCurvedAirflowGeo(0.72, 0.42, 0.18);
      for (let i = 0; i < 3; i++) {
        const wMat = new THREE.MeshBasicMaterial({
          map: this._acBreezeTex,
          color: 0x7dd3fc,
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const wMesh = new THREE.Mesh(waveGeo, wMat);
        wMesh.renderOrder = 7;
        wMesh.userData = { phase: i / 3 };
        breezeGroup.add(wMesh);
        waves.push(wMesh);
      }

      // Soft local cyan/warm PointLight washing the glass wall & room right beneath the AC
      const acLight = new THREE.PointLight(0x38bdf8, 0, 3.8, 1.5);
      acLight.position.set(0, -0.35, 0.45);
      breezeGroup.add(acLight);

      g.add(breezeGroup);
      this.homeGroup.add(g);
      this._acUnits[roomId] = {
        unitGroup: g,
        group: breezeGroup,
        glowVentMat,
        plumeMat,
        waves,
        acLight,
        active: false,
        isHeat: false,
      };
    };

    const addPurifierTower = (roomId, x, z, isTall = false) => {
      const h = isTall ? 0.80 : 0.64;
      const g = new THREE.Group();
      g.position.set(x, 0, z);
      const body = addRounded(0.29, h, 0.29, 0, h / 2, 0, this._matFurn, 0.08, 0.028, 0, g);
      // Recessed circular dark fan grille on top
      const grille = addMesh(new THREE.CylinderGeometry(0.105, 0.105, 0.015, 22), 0, h + 0.005, 0, this._matDarkAccent, 0, g);
      grille.castShadow = false;
      // Signature circular Mijia OLED screen dot on upper front face
      const oled = new THREE.Mesh(new THREE.CircleGeometry(0.038, 18), this._matDarkAccent);
      oled.position.set(0, h * 0.72, 0.148);
      g.add(oled);
      this.homeGroup.add(g);

      // Soft glowing emerald/amber air plume rising from top vent (Xiaomi "Excellent air" effect)
      const plumeMat = new THREE.MeshBasicMaterial({
        map: this._wallGlowTexture,
        color: 0x17cea9,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const plume = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.11, 0.56, 20, 1, true), plumeMat);
      plume.position.set(x, h + 0.30, z);
      plume.renderOrder = 3;
      this.homeGroup.add(plume);

      // 3 animated rising airflow rings
      const rings = [];
      for (let i = 0; i < 3; i++) {
        const ringGeo = new THREE.RingGeometry(0.13, 0.20, 28);
        const ringMat = new THREE.MeshBasicMaterial({
          color: 0x17cea9,
          transparent: true,
          opacity: 0,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const ring = new THREE.Mesh(ringGeo, ringMat);
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(x, h + 0.15, z);
        ring.userData = { baseY: h + 0.12, phase: i / 3 };
        this.homeGroup.add(ring);
        rings.push(ring);
      }
      this._purifierRings[roomId] = {
        towerGroup: g,
        body,
        plumeMesh: plume,
        rings,
        plumeMat,
        active: false,
        warn: false,
      };
    };

    for (const room of Object.values(ROOM_3D_CONFIG)) {
      addWallAC(room.id, ...room.acPos);
      addPurifierTower(room.id, room.purifierPos[0], room.purifierPos[2]);
    }

    // No furniture, personal objects or installation positions are reproduced.
    this._buildLightFixtures();
    this._buildRoomZones();
    this._buildHeatingPipes();
    this._buildCat();
  }

  _ensureFixtureNode(spec) {
    const key = spec?.id || spec?.kind;
    if (!key) return null;
    const existing = this._fixtureNodes[key];
    if (
      existing &&
      existing.spec.style === (spec.style || spec.kind) &&
      existing.spec.pos[0] === spec.pos[0] &&
      existing.spec.pos[1] === spec.pos[1] &&
      existing.spec.pos[2] === spec.pos[2]
    ) {
      return existing;
    }
    if (existing) {
      this.homeGroup.remove(existing.group);
      delete this._fixtureNodes[key];
    }

    const group = new THREE.Group();
    const [x, y, z] = spec.pos;
    const style = spec.style || spec.kind || "spot";
    const ry = spec.ry || 0;
    const isFurnitureLamp = style === "floor" || style === "desk";

    let bulbMat = null;
    let pointLight = null;
    let washMat = null;
    let haloMat = null;
    let glowGroup = null;

    if (style === "floor") {
      bulbMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0xffb347,
        emissiveIntensity: 0,
        roughness: 0.25,
      });
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.17, 0.035, 22), this._matFurnAccent);
      base.position.set(x, 0.02, z);
      group.add(base);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.024, 1.48, 12), this._matFurnAccent);
      pole.position.set(x, 0.76, z);
      group.add(pole);
      const shade = new THREE.Mesh(new THREE.SphereGeometry(0.15, 22, 18), bulbMat);
      shade.position.set(x, y, z);
      group.add(shade);
      pointLight = new THREE.PointLight(0xffcb80, 0, spec.distance || 6.4, 1.5);
      pointLight.position.set(x, Math.max(0.9, y - 0.15), z);
      group.add(pointLight);
    } else if (style === "desk") {
      bulbMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0xffb347,
        emissiveIntensity: 0,
        roughness: 0.25,
      });
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.13, 0.04, 16), this._matFurn);
      base.position.set(x, 0.76, z);
      group.add(base);
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.38, 10), this._matFurn);
      stem.position.set(x, 0.95, z);
      group.add(stem);
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.04, 0.07), bulbMat);
      bar.position.set(x - 0.08, y, z);
      group.add(bar);
      pointLight = new THREE.PointLight(0xffcb80, 0, spec.distance || 5.8, 1.5);
      pointLight.position.set(x, Math.max(0.9, y - 0.15), z);
      group.add(pointLight);
    } else {
      // Ceiling fixtures render ZERO hardware / dot markers — only feathered volumetric glow when ON
      glowGroup = new THREE.Group();
      glowGroup.visible = false;
      washMat = new THREE.MeshBasicMaterial({
        map: this._lightWashTex,
        color: 0xffcb80,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      });

      if (style === "track") {
        const tLen = Math.max(0.85, (spec.stripLen || 0.85) * 1.15);
        const holder = new THREE.Group();
        holder.position.set(x, Math.max(0.95, y - 0.86), z);
        holder.rotation.y = ry;
        const planeGeo = new THREE.PlaneGeometry(tLen, 1.62);
        const p1 = new THREE.Mesh(planeGeo, washMat);
        p1.rotation.x = 0.24;
        p1.renderOrder = 5;
        holder.add(p1);
        const p2 = new THREE.Mesh(planeGeo, washMat);
        p2.rotation.x = -0.24;
        p2.renderOrder = 5;
        holder.add(p2);
        const cross = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 1.62), washMat);
        cross.rotation.y = Math.PI / 2;
        cross.renderOrder = 5;
        holder.add(cross);
        glowGroup.add(holder);
      } else if (style === "strip") {
        const sLen = Math.max(1.1, (spec.stripLen || 2.6) * 1.04);
        const holder = new THREE.Group();
        holder.position.set(x, Math.max(0.95, y - 0.84), z);
        holder.rotation.y = ry;
        const planeGeo = new THREE.PlaneGeometry(sLen, 1.56);
        const p1 = new THREE.Mesh(planeGeo, washMat);
        p1.rotation.x = 0.18;
        p1.renderOrder = 5;
        holder.add(p1);
        const p2 = new THREE.Mesh(planeGeo, washMat);
        p2.rotation.x = -0.18;
        p2.renderOrder = 5;
        holder.add(p2);
        glowGroup.add(holder);
      } else if (style === "pendant") {
        const beamGeo = createSoftBeamPlaneGeo(0.95, 1.28, 0.24);
        const beamY = Math.max(0.72, y - 0.44);
        for (const ryOff of [0.25, 0.25 + Math.PI / 2]) {
          const beam = new THREE.Mesh(beamGeo, washMat);
          beam.position.set(x, beamY, z);
          beam.rotation.y = ryOff;
          beam.renderOrder = 5;
          glowGroup.add(beam);
        }

        haloMat = new THREE.SpriteMaterial({
          map: this._glowTexture,
          color: 0xffcb80,
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const halo = new THREE.Sprite(haloMat);
        halo.position.set(x, Math.max(0.95, y - 0.06), z);
        halo.scale.set(0.52, 0.52, 1);
        halo.renderOrder = 6;
        glowGroup.add(halo);
      } else {
        // spot, spot_pair, spot_quad — crossed edge-feathered volumetric beams (zero hard cylinder lines!)
        const offsets =
          style === "spot_quad"
            ? [[-0.45, -0.45], [0.45, -0.45], [-0.45, 0.45], [0.45, 0.45]]
            : style === "spot_pair"
            ? [[-0.36, 0], [0.36, 0]]
            : [[0, 0]];
        const sub = new THREE.Group();
        sub.position.set(x, Math.max(0.95, y - 0.86), z);
        sub.rotation.y = ry;
        const beamGeo = createSoftBeamPlaneGeo(1.05, 1.62, 0.26);
        for (const [ox, oz] of offsets) {
          for (const ryOff of [0.25, 0.25 + Math.PI / 2]) {
            const beam = new THREE.Mesh(beamGeo, washMat);
            beam.position.set(ox, 0, oz);
            beam.rotation.y = ryOff;
            beam.renderOrder = 5;
            sub.add(beam);
          }
        }
        glowGroup.add(sub);
      }
      group.add(glowGroup);
    }

    const poolMat = new THREE.MeshBasicMaterial({
      map: this._glowTexture,
      color: 0xffcb80,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -5,
      polygonOffsetUnits: -5,
    });
    const poolRadius = (spec.poolRadius || 1.65) * 0.90;
    const poolW =
      style === "track" || style === "strip"
        ? Math.max(poolRadius * 1.65, (spec.stripLen || 1.1) * 0.98)
        : poolRadius * 1.85;
    const poolD = style === "strip" ? poolRadius * 1.25 : poolRadius * 1.85;
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(poolW, poolD), poolMat);
    pool.rotation.x = -Math.PI / 2;
    pool.rotation.z = ry;
    pool.position.set(...spec.floorPos);
    pool.renderOrder = 5;
    (glowGroup || group).add(pool);

    this.homeGroup.add(group);
    const node = {
      spec: { ...spec, style },
      isFurnitureLamp,
      group,
      glowGroup,
      bulbMat,
      washMat,
      haloMat,
      pointLight,
      poolMat,
    };
    this._fixtureNodes[key] = node;
    return node;
  }

  _buildLightFixtures() {
    for (const [kind, spec] of Object.entries(FIXTURE_3D_SPECS)) {
      this._ensureFixtureNode({ id: kind, style: kind, ...spec });
    }
  }

  _buildRoomZones() {
    const wallH = 2.42;
    for (const room of Object.values(ROOM_3D_CONFIG)) {
      const b = room.heatBounds;
      if (room.hasHeating) {
        // Soft floor-heating glow sheet
        const heatMat = new THREE.MeshBasicMaterial({
          map: this._glowTexture,
          color: 0xff5a36,
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -6,
          polygonOffsetUnits: -6,
        });
        const heatMesh = new THREE.Mesh(new THREE.PlaneGeometry(b.w * 1.05, b.d * 1.05), heatMat);
        heatMesh.rotation.x = -Math.PI / 2;
        heatMesh.position.set(b.x, 0.062, b.z);
        heatMesh.renderOrder = 6;
        this.homeGroup.add(heatMesh);
        this._heatMeshes[room.id] = { mesh: heatMesh, mat: heatMat, active: false };
      }

      // Synthetic room glow enclosure with offset surfaces to avoid Z-fighting
      if (room.litWalls && room.litFloor) {
        const lanternGroup = new THREE.Group();
        lanternGroup.visible = false;

        // 1. Outward FrontSide glowing frosted-glass walls (+/-24mm offset + polygonOffset = zero Z-fighting!)
        const wallGlowMat = new THREE.MeshBasicMaterial({
          map: this._wallGlowTexture,
          color: 0xffc86b,
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          side: THREE.FrontSide,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -6,
          polygonOffsetUnits: -6,
        });

        // 2. Crisp true-thickness glowing golden top bezel rails & deduplicated corner glow ribs
        const rimMat = new THREE.MeshBasicMaterial({
          color: 0xffd778,
          transparent: true,
          opacity: 0,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -5,
          polygonOffsetUnits: -5,
        });
        const yTop = wallH + 0.008;
        const litCornerKeys = new Set();
        const addLitCorner = (px, pz) => {
          const key = `${Math.round(px * 20)},${Math.round(pz * 20)}`;
          if (litCornerKeys.has(key)) return;
          litCornerKeys.add(key);
          const cMesh = new THREE.Mesh(new THREE.BoxGeometry(0.032, wallH, 0.032), rimMat);
          cMesh.position.set(px, wallH / 2, pz);
          cMesh.renderOrder = 5;
          lanternGroup.add(cMesh);
        };

        for (const [x1, z1, x2, z2] of room.litWalls) {
          const dx = x2 - x1;
          const dz = z2 - z1;
          const len = Math.hypot(dx, dz);
          if (len < 0.05) continue;
          const mx = (x1 + x2) / 2;
          const mz = (z1 + z2) / 2;
          const ry = -Math.atan2(dz, dx);
          const nx = -dz / len;
          const nz = dx / len;
          const wallGeo = new THREE.PlaneGeometry(len, wallH);

          const frontPlane = new THREE.Mesh(wallGeo, wallGlowMat);
          frontPlane.position.set(mx + nx * 0.024, wallH / 2, mz + nz * 0.024);
          frontPlane.rotation.y = ry;
          frontPlane.renderOrder = 6;
          lanternGroup.add(frontPlane);

          const backPlane = new THREE.Mesh(wallGeo, wallGlowMat);
          backPlane.position.set(mx - nx * 0.024, wallH / 2, mz - nz * 0.024);
          backPlane.rotation.y = ry + Math.PI;
          backPlane.renderOrder = 6;
          lanternGroup.add(backPlane);

          const rMesh = new THREE.Mesh(new THREE.BoxGeometry(len + 0.04, 0.046, 0.046), rimMat);
          rMesh.position.set(mx, yTop, mz);
          rMesh.rotation.y = ry;
          rMesh.renderOrder = 5;
          lanternGroup.add(rMesh);

          addLitCorner(x1, z1);
          addLitCorner(x2, z2);
        }

        // 3. Soft full-room interior floor wash (warm glow hugging room bounds)
        const { x1: fx1, x2: fx2, z1: fz1, z2: fz2 } = room.litFloor;
        const w = fx2 - fx1;
        const d = fz2 - fz1;
        const fcx = (fx1 + fx2) / 2;
        const fcz = (fz1 + fz2) / 2;
        const floorMat = new THREE.MeshBasicMaterial({
          map: this._roomFloorTexture,
          color: 0xffd794,
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -4,
          polygonOffsetUnits: -4,
        });
        const floorMesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d), floorMat);
        floorMesh.rotation.x = -Math.PI / 2;
        floorMesh.position.set(fcx, 0.048, fcz);
        floorMesh.renderOrder = 4;
        lanternGroup.add(floorMesh);

        // 4. Warm interior room fill light bathing all furniture inside the lit room
        const fillLight = new THREE.PointLight(0xffd28a, 0, Math.max(w, d) * 1.65, 1.4);
        fillLight.position.set(fcx, 1.85, fcz);
        lanternGroup.add(fillLight);

        this.homeGroup.add(lanternGroup);
        this._roomLitBoxes[room.id] = {
          group: lanternGroup,
          wallGlowMat,
          rimMat,
          floorMat,
          fillLight,
          defaultLightPos: [fcx, 1.85, fcz],
        };
      }

      // Invisible raycast plane for direct room clicking in 3D space!
      const hitMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(b.w, b.d),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      hitMesh.rotation.x = -Math.PI / 2;
      hitMesh.position.set(b.x, 0.12, b.z);
      hitMesh.userData = { roomId: room.id };
      this.homeGroup.add(hitMesh);
      this._roomHitMeshes.push(hitMesh);
    }
  }

  // Fictional four-circuit heating demonstration with rounded corners and flow
  _buildHeatingPipes() {
    const yPipe = 0.045;
    // True circular C1 quarter-arc corner fillets (10 segments per 90° bend — silky round corners!)
    const roundOrthogonalPath = (rawPts, cornerRadius = 0.115, arcSteps = 10) => {
      const clean = [];
      for (const p of rawPts) {
        const last = clean[clean.length - 1];
        if (!last || last.distanceTo(p) > 0.005) clean.push(p.clone());
      }
      if (clean.length < 3) return clean;

      const out = [];
      const pushOut = (v) => {
        const last = out[out.length - 1];
        if (!last || last.distanceTo(v) > 0.002) out.push(v);
      };
      pushOut(clean[0]);

      for (let i = 1; i < clean.length - 1; i++) {
        const prev = clean[i - 1];
        const curr = clean[i];
        const next = clean[i + 1];
        const v1 = prev.clone().sub(curr);
        const v2 = next.clone().sub(curr);
        const len1 = v1.length();
        const len2 = v2.length();
        if (len1 < 0.005 || len2 < 0.005) continue;
        const u1 = v1.divideScalar(len1);
        const u2 = v2.divideScalar(len2);
        const dot = u1.dot(u2);
        const R = Math.min(cornerRadius, len1 * 0.45, len2 * 0.45);
        if (R > 0.01 && Math.abs(dot) < 0.15) {
          const cx = curr.x + (u1.x + u2.x) * R;
          const cz = curr.z + (u1.z + u2.z) * R;
          for (let k = 0; k <= arcSteps; k++) {
            const theta = (k / arcSteps) * (Math.PI * 0.5);
            const c = Math.cos(theta);
            const s = Math.sin(theta);
            pushOut(
              new THREE.Vector3(
                cx - u2.x * (R * c) - u1.x * (R * s),
                yPipe,
                cz - u2.z * (R * c) - u1.z * (R * s)
              )
            );
          }
        } else {
          pushOut(curr);
        }
      }
      pushOut(clean[clean.length - 1]);
      return out;
    };

    // Torsion-free horizontal pipe extrusion with arc-length UVs for smooth flowing heat waves
    const createSmoothPipeGeo = (polyPts, radius = 0.0115, radialSegs = 8, wavePeriod = 2.2) => {
      const n = polyPts.length;
      if (n < 2) return new THREE.BufferGeometry();
      const stride = radialSegs + 1;
      const positions = new Float32Array(n * stride * 3);
      const normals = new Float32Array(n * stride * 3);
      const uvs = new Float32Array(n * stride * 2);
      const indices = [];

      let cumLen = 0;
      const tVec = new THREE.Vector3();
      const dPrev = new THREE.Vector3();
      const dNext = new THREE.Vector3();

      for (let i = 0; i < n; i++) {
        const p = polyPts[i];
        if (i > 0) cumLen += p.distanceTo(polyPts[i - 1]);
        if (i === 0) {
          tVec.subVectors(polyPts[1], p);
        } else if (i === n - 1) {
          tVec.subVectors(p, polyPts[n - 2]);
        } else {
          dPrev.subVectors(p, polyPts[i - 1]).normalize();
          dNext.subVectors(polyPts[i + 1], p).normalize();
          tVec.addVectors(dPrev, dNext);
          if (tVec.lengthSq() < 1e-6) tVec.copy(dNext);
        }
        tVec.y = 0;
        if (tVec.lengthSq() < 1e-8) tVec.set(1, 0, 0);
        else tVec.normalize();

        const nxNorm = -tVec.z;
        const nzNorm = tVec.x;
        const uCoord = cumLen / wavePeriod;

        for (let j = 0; j <= radialSegs; j++) {
          const vCoord = j / radialSegs;
          const phi = vCoord * Math.PI * 2;
          const c = Math.cos(phi);
          const s = Math.sin(phi);
          const vxNorm = nxNorm * c;
          const vyNorm = s;
          const vzNorm = nzNorm * c;
          const vIdx = i * stride + j;

          positions[vIdx * 3 + 0] = p.x + vxNorm * radius;
          positions[vIdx * 3 + 1] = p.y + vyNorm * radius;
          positions[vIdx * 3 + 2] = p.z + vzNorm * radius;

          normals[vIdx * 3 + 0] = vxNorm;
          normals[vIdx * 3 + 1] = vyNorm;
          normals[vIdx * 3 + 2] = vzNorm;

          uvs[vIdx * 2 + 0] = uCoord;
          uvs[vIdx * 2 + 1] = vCoord;
        }
      }

      for (let i = 0; i < n - 1; i++) {
        for (let j = 0; j < radialSegs; j++) {
          const a = i * stride + j;
          const b = (i + 1) * stride + j;
          const c = (i + 1) * stride + (j + 1);
          const d = i * stride + (j + 1);
          indices.push(a, b, d, b, c, d);
        }
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
      geo.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
      geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
      geo.setIndex(indices);
      return geo;
    };

    const addRoomPipes = (roomId, loops) => {
      const group = new THREE.Group();
      group.visible = false;
      const mat = new THREE.MeshBasicMaterial({
        color: 0x60a5fa,
        transparent: true,
        opacity: 0.18,
        depthWrite: false,
      });
      const xrayMat = new THREE.MeshBasicMaterial({
        color: 0x60a5fa,
        transparent: true,
        opacity: 0.18,
        depthTest: false,
        depthWrite: false,
      });
      const flowSolidMat = new THREE.MeshBasicMaterial({
        map: this._pipeFlowTex,
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        blending: THREE.NormalBlending,
        toneMapped: false,
        depthTest: true,
        depthWrite: false,
      });
      const flowXrayMat = new THREE.MeshBasicMaterial({
        map: this._pipeFlowTex,
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        blending: THREE.NormalBlending,
        toneMapped: false,
        depthTest: false,
        depthWrite: false,
      });
      const flowHaloMat = new THREE.MeshBasicMaterial({
        map: this._pipeFlowHaloTex,
        color: 0xff6638,
        transparent: true,
        opacity: 0,
        blending: THREE.NormalBlending,
        toneMapped: false,
        depthTest: false,
        depthWrite: false,
      });

      for (const loop of loops) {
        // Round the whole route once, so the connector/coil joins never leave
        // open caps. Arc-length UVs keep the existing orange crest travelling
        // from supply to return, without restarting at room boundaries.
        const pts = loop.points.map(([x, z]) => new THREE.Vector3(x, yPipe, z));
        const smoothPts = roundOrthogonalPath(pts, 0.115, 10);
        const tintGeometry = (geo) => {
          const colors = new Float32Array(geo.attributes.position.count * 3);
          const returnStart = new THREE.Vector3(loop.return[0][0], yPipe, loop.return[0][1]);
          let nearest = 0, nearestDistance = Infinity;
          smoothPts.forEach((p, i) => {
            const distance = p.distanceToSquared(returnStart);
            if (distance < nearestDistance) { nearest = i; nearestDistance = distance; }
          });
          // A modest cooler amber on the final return leg is schematic only;
          // this does not infer or display a measured water temperature.
          for (let i = 0; i < smoothPts.length; i++) {
            const mix = i >= nearest ? 1 : 0;
            for (let j = 0; j < 9; j++) {
              const offset = (i * 9 + j) * 3;
              colors[offset] = 1 - mix * 0.16;
              colors[offset + 1] = 1 - mix * 0.02;
              colors[offset + 2] = 1;
            }
          }
          geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
          return geo;
        };
        const coreGeo = tintGeometry(createSmoothPipeGeo(smoothPts, 0.0115, 8, 4.6));
        for (const [material, order] of [[mat, 6], [xrayMat, 6], [flowSolidMat, 7], [flowXrayMat, 7]]) {
          material.vertexColors = true;
          const mesh = new THREE.Mesh(coreGeo, material);
          mesh.renderOrder = order;
          group.add(mesh);
        }
        flowHaloMat.vertexColors = true;
        const flowHaloGeo = tintGeometry(createSmoothPipeGeo(smoothPts, 0.024, 8, 4.6));
        const flowHalo = new THREE.Mesh(flowHaloGeo, flowHaloMat);
        flowHalo.renderOrder = 6;
        group.add(flowHalo);
      }
      this.homeGroup.add(group);
      this._heatPipes[roomId] = { group, mat, xrayMat, flowSolidMat, flowXrayMat, flowHaloMat, mode: "off" };
    };

    const loops = buildHeatingLoopPaths();
    for (const roomId of ["主卧", "儿童房", "书房", "客厅"]) {
      addRoomPipes(roomId, loops.filter((loop) => loop.roomId === roomId));
    }

    // Minimal paired headers, with eight schematic risers terminating at the
    // exact coordinates used by the continuous floor circuits above.
    const m = HEATING_MANIFOLD;
    const mf = new THREE.Group();
    mf.visible = false;
    const supplyMat = new THREE.MeshBasicMaterial({ color: 0xf47843, transparent: true, opacity: 0.88, depthTest: false });
    const returnMat = new THREE.MeshBasicMaterial({ color: 0xd8a16d, transparent: true, opacity: 0.88, depthTest: false });
    const addTube = (from, to, radius, material) => {
      const direction = new THREE.Vector3().subVectors(to, from);
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, direction.length(), 10), material);
      tube.position.copy(from).add(to).multiplyScalar(0.5);
      tube.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
      tube.renderOrder = 8;
      mf.add(tube);
    };
    for (const [kind, z, y, material] of [
      ["supply", m.supplyZ, m.supplyY, supplyMat], ["return", m.returnZ, m.returnY, returnMat],
    ]) {
      addTube(new THREE.Vector3(m.x - 0.27, y, z), new THREE.Vector3(m.x + 0.27, y, z), 0.028, material);
      for (const loop of loops) {
        const [x] = kind === "supply" ? loop.supplyPort : loop.returnPort;
        addTube(new THREE.Vector3(x, yPipe, z), new THREE.Vector3(x, y, z), 0.0115, material);
        const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.045, 8), material);
        collar.position.set(x, y - 0.04, z);
        collar.renderOrder = 8;
        mf.add(collar);
      }
    }
    this.homeGroup.add(mf);
    this._manifoldGroup = mf;
  }

  // -------------------------------------------------------------------------
  // -------------------------------------------------------------------------
  // Sculptural British Shorthair Silver Shaded Cat + 22:00 Sleep Mode
  // -------------------------------------------------------------------------

  _shouldCatSleep() {
    return this._catSleepOverride !== null ? Boolean(this._catSleepOverride) : isCatSleepHour();
  }

  setCatSleepOverride(val) {
    this._catSleepOverride = val === null || val === undefined ? null : Boolean(val);
    if (this._cat) {
      if (!this._shouldCatSleep() && this._cat.state === "sleep") {
        this._cat.state = "sit";
        this._cat.dwellLeft = 0.35;
      } else if (this._shouldCatSleep() && (this._cat.nodeId === "L_SOFA_M" || this._cat.nodeId === "DEMO_LIVING_W")) {
        this._cat.state = "sleep";
      }
    }
  }

  _buildCat() {
    this._sleepZTex = createSleepZTexture();
    this._matCatSilver = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      emissive: 0xdbeafe,
      emissiveIntensity: 0.14,
      roughness: 0.76,
      metalness: 0.02,
    });
    this._matCatWhite = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      emissive: 0xe2e8f0,
      emissiveIntensity: 0.14,
      roughness: 0.74,
      metalness: 0.01,
    });
    this._matCatNose = new THREE.MeshStandardMaterial({
      color: 0xe07a84,
      emissive: 0xbe123c,
      emissiveIntensity: 0.08,
      roughness: 0.52,
    });
    this._matCatDark = new THREE.MeshStandardMaterial({
      color: 0x273244,
      roughness: 0.58,
      metalness: 0.04,
    });
    this._matCatEarPink = new THREE.MeshStandardMaterial({
      color: 0xe6a4b4,
      roughness: 0.72,
    });
    this._matCatIris = new THREE.MeshStandardMaterial({
      color: 0x10b981,
      emissive: 0x059669,
      emissiveIntensity: 0.24,
      roughness: 0.18,
      metalness: 0.08,
    });
    this._matCatPupil = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.12,
      metalness: 0.10,
    });
    this._matCatCollar = new THREE.MeshStandardMaterial({
      color: 0x64748b,
      emissive: 0x334155,
      emissiveIntensity: 0.10,
      roughness: 0.45,
      metalness: 0.18,
    });
    this._matCatBell = new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      emissive: 0xd97706,
      emissiveIntensity: 0.16,
      roughness: 0.28,
      metalness: 0.42,
    });
    this._matCatEyeHighlight = new THREE.MeshBasicMaterial({ color: 0xffffff });

    const cSnow = new THREE.Color(0xffffff);
    const cPearl = new THREE.Color(0xcbd5e1);
    const cMist = new THREE.Color(0x526071);
    const cTip = new THREE.Color(0x263140);
    const cCharcoal = new THREE.Color(0x18202c);
    const tmpColor = new THREE.Color();

    const paintVertexColors = (geo, colorFn) => {
      const pos = geo.attributes.position;
      const colors = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) {
        const c = colorFn(pos.getX(i), pos.getY(i), pos.getZ(i), i);
        colors[i * 3] = c.r;
        colors[i * 3 + 1] = c.g;
        colors[i * 3 + 2] = c.b;
      }
      geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
      return geo;
    };
    const smoothstep = (e0, e1, v) => {
      const t = Math.max(0, Math.min(1, (v - e0) / Math.max(1e-5, e1 - e0)));
      return t * t * (3 - 2 * t);
    };

    const root = new THREE.Group();
    const shadowMat = new THREE.MeshBasicMaterial({
      map: this._glowTexture,
      color: 0x050a14,
      transparent: true,
      opacity: 0.26,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const shadowMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.50, 0.62), shadowMat);
    shadowMesh.rotation.x = -Math.PI / 2;
    shadowMesh.position.set(0, 0.005, 0);
    shadowMesh.renderOrder = 3;
    root.add(shadowMesh);

    const rig = new THREE.Group();
    root.add(rig);

    const addPart = (geo, mat, parent, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.scale.set(sx, sy, sz);
      m.rotation.set(rx, ry, rz);
      m.castShadow = true;
      m.receiveShadow = true;
      parent.add(m);
      return m;
    };

    const torsoPivot = new THREE.Group();
    torsoPivot.position.set(0, 0.165, 0);
    rig.add(torsoPivot);

    // Torso dorsal cape + spine shading
    const torsoGeo = new THREE.CapsuleGeometry(0.094, 0.185, 12, 20);
    torsoGeo.rotateX(Math.PI / 2);
    paintVertexColors(torsoGeo, (x, y, z) => {
      const dorsal = smoothstep(-0.032, 0.068, y) * (1 - 0.52 * smoothstep(0.04, 0.15, z));
      const spine = smoothstep(0.032, 0.090, y) * smoothstep(0.075, 0.0, Math.abs(x));
      if (dorsal < 0.36) {
        return tmpColor.copy(cSnow).lerp(cPearl, dorsal / 0.36);
      }
      return tmpColor.copy(cPearl).lerp(cMist, (dorsal - 0.36) / 0.64).lerp(cTip, spine * 0.72);
    });
    addPart(torsoGeo, this._matCatSilver, torsoPivot, 0, 0, 0, 1.12, 0.98, 1.0);
    // Snowy plush front chest ruff
    addPart(new THREE.SphereGeometry(0.086, 16, 14), this._matCatWhite, torsoPivot, 0, 0.004, 0.108, 1.04, 0.94, 0.92);

    // Subtle slate-silver collar + tiny golden bell
    addPart(new THREE.TorusGeometry(0.068, 0.011, 10, 22), this._matCatCollar, torsoPivot, 0, 0.044, 0.132, 1.04, 1.0, 1.0, 0.92, 0, 0);
    addPart(new THREE.SphereGeometry(0.018, 12, 10), this._matCatBell, torsoPivot, 0, -0.008, 0.180);

    // Head Pivot — broad apple-round BSH cheeks & short plush muzzle
    const headPivot = new THREE.Group();
    headPivot.position.set(0, 0.080, 0.158);
    torsoPivot.add(headPivot);

    const headGeo = new THREE.SphereGeometry(0.104, 24, 20);
    paintVertexColors(headGeo, (x, y, z) => {
      const faceMask = smoothstep(-0.015, 0.045, y) * (1 - 0.4 * smoothstep(0.02, 0.095, z));
      const crownShade = smoothstep(0.042, 0.098, y) + 0.55 * smoothstep(-0.01, -0.085, z);
      const cheekWhite = smoothstep(0.012, -0.045, y) * smoothstep(0.00, 0.065, z);
      tmpColor.copy(cSnow).lerp(cPearl, Math.min(1, faceMask * 0.95));
      tmpColor.lerp(cMist, Math.min(1, crownShade * 0.72));
      tmpColor.lerp(cTip, smoothstep(0.055, 0.102, y) * 0.45);
      return tmpColor.lerp(cSnow, Math.min(1, cheekWhite));
    });
    addPart(headGeo, this._matCatSilver, headPivot, 0, 0, 0, 1.18, 0.98, 1.0);

    for (const side of [-1, 1]) {
      // Chubby signature British Shorthair jowls & snowy whisker pads
      addPart(new THREE.SphereGeometry(0.048, 14, 12), this._matCatWhite, headPivot, side * 0.056, -0.016, 0.026, 1.12, 0.90, 0.95);
      addPart(new THREE.SphereGeometry(0.030, 12, 10), this._matCatWhite, headPivot, side * 0.024, -0.022, 0.088, 1.06, 0.88, 0.92);
    }

    // Brick-pink nose with dark charcoal nose-leather outline
    addPart(new THREE.SphereGeometry(0.0155, 10, 8), this._matCatDark, headPivot, 0, -0.007, 0.101, 1.32, 0.92, 0.72);
    addPart(new THREE.SphereGeometry(0.0135, 10, 8), this._matCatNose, headPivot, 0, -0.007, 0.104, 1.24, 0.84, 0.72);

    // Expressive big emerald-green awake eyes + curved closed sleeping eyelids
    const openEyes = new THREE.Group();
    const sleepEyes = new THREE.Group();
    sleepEyes.visible = false;
    headPivot.add(openEyes);
    headPivot.add(sleepEyes);

    for (const side of [-1, 1]) {
      // Dark eyeliner rim
      addPart(new THREE.SphereGeometry(0.0205, 14, 12), this._matCatDark, openEyes, side * 0.045, 0.014, 0.081, 1.02, 1.08, 0.58);
      // Emerald green iris
      addPart(new THREE.SphereGeometry(0.0185, 14, 12), this._matCatIris, openEyes, side * 0.045, 0.014, 0.085, 1.0, 1.06, 0.60);
      // Dark pupil
      addPart(new THREE.SphereGeometry(0.0105, 12, 10), this._matCatPupil, openEyes, side * 0.046, 0.014, 0.092, 0.92, 1.05, 0.55);
      // Crisp specular catchlight
      const glint = new THREE.Mesh(new THREE.SphereGeometry(0.0052, 8, 8), this._matCatEyeHighlight);
      glint.position.set(side * 0.050, 0.020, 0.098);
      openEyes.add(glint);

      // Gentle downward U-shaped closed sleeping eyelid arc sitting clearly outside the eye sphere
      const lid = addPart(
        new THREE.TorusGeometry(0.0165, 0.0038, 8, 16, Math.PI * 0.82),
        this._matCatDark,
        sleepEyes,
        side * 0.045,
        0.015,
        0.102,
        1.0,
        0.72,
        1.0,
        0.05,
        side * 0.28,
        Math.PI + 0.12
      );
      lid.castShadow = false;
    }

    // Shorter wide-set rounded BSH ears (silver outer fading to charcoal tip, soft dusty-pink inner)
    const createEar = (side) => {
      const ear = new THREE.Group();
      ear.position.set(side * 0.066, 0.074, -0.006);
      ear.rotation.set(0.14, side * 0.16, side * -0.26);
      const outerGeo = new THREE.ConeGeometry(0.033, 0.054, 14);
      paintVertexColors(outerGeo, (_x, y) => {
        const h = smoothstep(-0.025, 0.024, y);
        return tmpColor.copy(cPearl).lerp(cMist, h * 0.8).lerp(cTip, Math.max(0, (h - 0.55) / 0.45));
      });
      addPart(outerGeo, this._matCatSilver, ear, 0, 0.020, 0, 1.0, 1.0, 0.65);
      addPart(new THREE.ConeGeometry(0.019, 0.036, 10), this._matCatEarPink, ear, 0, 0.017, 0.009, 1.0, 1.0, 0.45);
      headPivot.add(ear);
      return ear;
    };
    const earL = createEar(-1);
    const earR = createEar(1);

    // Thick plush silver-ringed otter tail with charcoal-dark tip ("YXZ" order lets tailRx lay flat before tailRy curls beside flank)
    const tailPivot = new THREE.Group();
    tailPivot.position.set(0, 0.040, -0.168);
    tailPivot.rotation.order = "YXZ";
    torsoPivot.add(tailPivot);

    const tailCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0.048, -0.068),
      new THREE.Vector3(0, 0.148, -0.106),
      new THREE.Vector3(0, 0.228, -0.088),
      new THREE.Vector3(0, 0.255, -0.145),
    ]);
    const tailGeo = new THREE.TubeGeometry(tailCurve, 28, 0.028, 12, false);
    paintVertexColors(tailGeo, (_x, y, z) => {
      const u = Math.max(0, Math.min(1, Math.hypot(y, z) / 0.31));
      if (u > 0.82) return tmpColor.copy(cTip).lerp(cCharcoal, (u - 0.82) / 0.18);
      const ring = 0.5 + 0.5 * Math.sin(u * Math.PI * 8.5);
      return tmpColor.copy(cPearl).lerp(cMist, ring * 0.82).lerp(cTip, smoothstep(0.65, 0.88, u) * 0.5);
    });
    addPart(tailGeo, this._matCatSilver, tailPivot);
    addPart(new THREE.SphereGeometry(0.030, 12, 10), this._matCatDark, tailPivot, 0, 0.255, -0.145);

    // 4 Short sturdy BSH legs + rounded snowy paws resting cleanly at y = 0
    const legGeo = new THREE.CapsuleGeometry(0.028, 0.078, 6, 12);
    const pawGeo = new THREE.SphereGeometry(0.029, 12, 10);
    const createLeg = (x, z) => {
      const leg = new THREE.Group();
      leg.position.set(x, 0.135, z);
      addPart(legGeo, this._matCatWhite, leg, 0, -0.065, 0);
      addPart(pawGeo, this._matCatWhite, leg, 0, -0.115, 0.012, 1.08, 0.72, 1.25);
      rig.add(leg);
      return leg;
    };
    const legFL = createLeg(-0.056, 0.105);
    const legFR = createLeg(0.056, 0.105);
    const legBL = createLeg(-0.060, -0.105);
    const legBR = createLeg(0.060, -0.105);

    // 3 Delicate floating "z" sleep sprites (visible when curled asleep >= 22:00)
    const sleepZzzGroup = new THREE.Group();
    sleepZzzGroup.position.set(0, 0.22, 0.04);
    sleepZzzGroup.visible = false;
    const sleepZSprites = [];
    for (let i = 0; i < 3; i++) {
      const sMat = new THREE.SpriteMaterial({
        map: this._sleepZTex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(sMat);
      sprite.userData = { phase: i / 3 };
      sleepZzzGroup.add(sprite);
      sleepZSprites.push(sprite);
    }
    root.add(sleepZzzGroup);

    this.homeGroup.add(root);

    const startSleep = this._shouldCatSleep();
    this._cat = {
      root,
      shadowMesh,
      shadowMat,
      rig,
      torsoPivot,
      headPivot,
      openEyes,
      sleepEyes,
      sleepZzzGroup,
      sleepZSprites,
      earL,
      earR,
      tailPivot,
      legs: { fl: legFL, fr: legFR, bl: legBL, br: legBR },
      nodeId: "L_SOFA_M",
      state: startSleep ? "sleep" : "walk", // "walk" | "sit" | "loaf" | "sleep"
      dwellLeft: 0,
      walkDist: 0,
      walkTotalLen: 1,
      walkSamples: [],
      walkCumLen: [0],
      targetNodeId: startSleep ? "L_SOFA_M" : "DEMO_LIVING_GATE",
      yaw: startSleep ? 0.62 : 0.72,
      stridePhase: 0,
      pose: startSleep
        ? {
            bodyY: 0.074,
            bodyRx: 0.04,
            bodyRz: 0.12,
            bodyScaleY: 0.94,
            headY: 0.044,
            headZ: 0.136,
            headRx: 0.16,
            headRy: -0.58,
            headRz: 0.20,
            flRx: 1.45,
            frRx: 1.45,
            blRx: -1.45,
            brRx: -1.45,
            flY: 0.075,
            frY: 0.075,
            blY: 0.075,
            brY: 0.075,
            tailRx: -1.12,
            tailRy: 2.22,
            tailRz: 0,
          }
        : {
            bodyY: 0.165,
            bodyRx: 0,
            bodyRz: 0,
            bodyScaleY: 1,
            headY: 0.080,
            headZ: 0.158,
            headRx: 0,
            headRy: 0,
            headRz: 0,
            flRx: 0,
            frRx: 0,
            blRx: 0,
            brRx: 0,
            flY: 0.135,
            frY: 0.135,
            blY: 0.135,
            brY: 0.135,
            tailRx: 0,
            tailRy: 0,
            tailRz: 0,
          },
    };

    const startNode = CAT_WAYPOINTS.L_SOFA_M;
    root.position.set(startNode.x, getCatGroundY(startNode.x, startNode.z), startNode.z);
    if (startSleep) {
      openEyes.visible = false;
      sleepEyes.visible = true;
      sleepZzzGroup.visible = true;
      rig.rotation.y = this._cat.yaw;
      this._updateCat(0.016, 0);
    } else {
      this._startCatRoute(["L_SOFA_M", "DEMO_LIVING_GATE", "DEMO_CENTRE_W", "DEMO_CENTRE"]);
    }
  }

  _buildCatSmoothPath(nodeIds) {
    const raw = nodeIds.map((id) => CAT_WAYPOINTS[id]).filter(Boolean);
    if (raw.length === 0) return { pts: [{ x: 0, z: 0 }], cumLen: [0], totalLen: 0 };
    if (raw.length === 1) return { pts: [{ x: raw[0].x, z: raw[0].z }], cumLen: [0], totalLen: 0 };

    const pts = [{ x: raw[0].x, z: raw[0].z }];
    for (let i = 1; i < raw.length - 1; i++) {
      const p0 = raw[i - 1];
      const p1 = raw[i];
      const p2 = raw[i + 1];
      const d1 = Math.hypot(p1.x - p0.x, p1.z - p0.z);
      const d2 = Math.hypot(p2.x - p1.x, p2.z - p1.z);
      const cornerR = Math.min(0.26, d1 * 0.35, d2 * 0.35);
      if (cornerR < 0.03 || d1 < 0.05 || d2 < 0.05) {
        pts.push({ x: p1.x, z: p1.z });
        continue;
      }
      const ax = p1.x - ((p1.x - p0.x) / d1) * cornerR;
      const az = p1.z - ((p1.z - p0.z) / d1) * cornerR;
      const bx = p1.x + ((p2.x - p1.x) / d2) * cornerR;
      const bz = p1.z + ((p2.z - p1.z) / d2) * cornerR;
      const steps = 8;
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const omt = 1 - t;
        pts.push({
          x: omt * omt * ax + 2 * omt * t * p1.x + t * t * bx,
          z: omt * omt * az + 2 * omt * t * p1.z + t * t * bz,
        });
      }
    }
    const last = raw[raw.length - 1];
    pts.push({ x: last.x, z: last.z });

    const cumLen = [0];
    let totalLen = 0;
    for (let i = 1; i < pts.length; i++) {
      totalLen += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
      cumLen.push(totalLen);
    }
    return { pts, cumLen, totalLen };
  }

  _startCatRoute(nodeIds) {
    if (!this._cat || !Array.isArray(nodeIds) || nodeIds.length < 2) return false;
    const { pts, cumLen, totalLen } = this._buildCatSmoothPath(nodeIds);
    if (totalLen < 0.05) return false;
    this._cat.state = "walk";
    this._cat.walkDist = 0;
    this._cat.walkSamples = pts;
    this._cat.walkCumLen = cumLen;
    this._cat.walkTotalLen = totalLen;
    this._cat.targetNodeId = nodeIds[nodeIds.length - 1];
    const dirX = pts[1].x - pts[0].x;
    const dirZ = pts[1].z - pts[0].z;
    if (Math.hypot(dirX, dirZ) > 1e-4) {
      this._cat.yaw = Math.atan2(dirX, dirZ);
    }
    return true;
  }

  _pickNextCatGoal(currentNodeId) {
    const cur = CAT_WAYPOINTS[currentNodeId] || CAT_WAYPOINTS.L_SOFA_M;
    const allIds = Object.keys(CAT_WAYPOINTS);
    const livingIds = allIds.filter((id) => CAT_WAYPOINTS[id].zone === "living" && id !== currentNodeId);
    const otherIds = allIds.filter((id) => CAT_WAYPOINTS[id].zone !== "living" && id !== currentNodeId);

    // Strongly favor Living Room (~74% stay in living room, ~80% return when exploring elsewhere)
    const stayOrReturnLiving = cur.zone === "living" ? Math.random() < 0.74 : Math.random() < 0.80;
    const pool = stayOrReturnLiving ? livingIds : otherIds;
    if (pool.length === 0) return currentNodeId;

    // Prefer multi-hop strolls or cozy spots in living room so movement feels purposeful
    const weighted = [];
    for (const id of pool) {
      const wp = CAT_WAYPOINTS[id];
      const hops = findCatShortestPath(currentNodeId, id).length - 1;
      const weight = (wp.cozy ? 2 : 1) * (hops >= 2 ? 2 : 1);
      for (let w = 0; w < weight; w++) weighted.push(id);
    }
    return weighted[Math.floor(Math.random() * weighted.length)] || pool[0];
  }

  _startCatTrip(fromId, toId) {
    const path = findCatShortestPath(fromId, toId);
    if (path.length >= 2) {
      return this._startCatRoute(path);
    }
    return false;
  }

  _updateCat(dt, elapsed) {
    const cat = this._cat;
    if (!cat) return;

    const wrapAngle = (a) => {
      let d = a;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      return d;
    };
    const smoothstep = (e0, e1, v) => {
      const t = Math.max(0, Math.min(1, (v - e0) / Math.max(1e-5, e1 - e0)));
      return t * t * (3 - 2 * t);
    };

    const shouldSleep = this._shouldCatSleep();
    let targetYaw = cat.yaw;
    let bodyRoll = 0;
    let walkingSpeed = 0;

    if (cat.state === "sleep") {
      targetYaw = 0.62;
      const yawDiff = wrapAngle(targetYaw - cat.yaw);
      cat.yaw = wrapAngle(cat.yaw + yawDiff * (1 - Math.exp(-3.2 * dt)));
      if (!shouldSleep) {
        cat.state = "sit";
        cat.dwellLeft = 0.6;
      }
    } else if (cat.state === "walk") {
      const total = cat.walkTotalLen;
      const startEase = smoothstep(0, Math.min(0.22, total * 0.45), cat.walkDist);
      const endEase = smoothstep(0, Math.min(0.26, total * 0.45), total - cat.walkDist);
      const speedFactor = 0.28 + 0.72 * Math.min(startEase, endEase);
      walkingSpeed = 0.48 * speedFactor;
      cat.walkDist = Math.min(total, cat.walkDist + walkingSpeed * dt);
      cat.stridePhase += dt * (4.8 + 4.4 * speedFactor);

      // Binary search current segment along corner-filleted polyline
      const cum = cat.walkCumLen;
      const pts = cat.walkSamples;
      let lo = 0;
      let hi = cum.length - 2;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (cum[mid] <= cat.walkDist) lo = mid;
        else hi = mid - 1;
      }
      const segLen = Math.max(1e-5, cum[lo + 1] - cum[lo]);
      const frac = Math.max(0, Math.min(1, (cat.walkDist - cum[lo]) / segLen));
      const pA = pts[lo];
      const pB = pts[lo + 1];
      const px = pA.x + (pB.x - pA.x) * frac;
      const pz = pA.z + (pB.z - pA.z) * frac;
      cat.root.position.set(px, getCatGroundY(px, pz), pz);

      const aheadDist = Math.min(total, cat.walkDist + 0.14);
      let alo = lo;
      while (alo < cum.length - 2 && cum[alo + 1] < aheadDist) alo++;
      const aSeg = Math.max(1e-5, cum[alo + 1] - cum[alo]);
      const aFrac = Math.max(0, Math.min(1, (aheadDist - cum[alo]) / aSeg));
      const ax = pts[alo].x + (pts[alo + 1].x - pts[alo].x) * aFrac;
      const az = pts[alo].z + (pts[alo + 1].z - pts[alo].z) * aFrac;
      const dx = ax - px;
      const dz = az - pz;
      if (Math.hypot(dx, dz) > 0.005) {
        targetYaw = Math.atan2(dx, dz);
      } else if (Math.hypot(pB.x - pA.x, pB.z - pA.z) > 1e-4) {
        targetYaw = Math.atan2(pB.x - pA.x, pB.z - pA.z);
      }

      const yawDiff = wrapAngle(targetYaw - cat.yaw);
      cat.yaw = wrapAngle(cat.yaw + yawDiff * (1 - Math.exp(-8.5 * dt)));
      bodyRoll = Math.max(-0.10, Math.min(0.10, yawDiff * 0.25));

      if (cat.walkDist >= total - 0.002) {
        cat.nodeId = cat.targetNodeId;
        const wp = CAT_WAYPOINTS[cat.nodeId];
        if (shouldSleep) {
          if (cat.nodeId === "L_SOFA_M" || cat.nodeId === "DEMO_LIVING_W") {
            cat.state = "sleep";
            cat.dwellLeft = 0;
          } else if (!this._startCatTrip(cat.nodeId, "L_SOFA_M")) {
            cat.state = "sleep";
          }
        } else if (wp && wp.zone === "living" && wp.cozy && Math.random() < 0.56) {
          cat.state = "loaf";
          cat.dwellLeft = 3.5 + Math.random() * 3.3;
        } else {
          cat.state = "sit";
          cat.dwellLeft = (wp?.zone === "living" ? 2.2 : 1.4) + Math.random() * 2.4;
        }
      }
    } else if (shouldSleep) {
      if (cat.nodeId === "L_SOFA_M" || cat.nodeId === "DEMO_LIVING_W") {
        cat.state = "sleep";
        cat.dwellLeft = 0;
      } else if (!this._startCatTrip(cat.nodeId, "L_SOFA_M")) {
        cat.state = "sleep";
      }
    } else {
      cat.dwellLeft -= dt;
      if (cat.dwellLeft <= 0) {
        const nextId = this._pickNextCatGoal(cat.nodeId);
        if (!this._startCatTrip(cat.nodeId, nextId)) {
          cat.dwellLeft = 1.5;
        }
      }
    }

    cat.rig.rotation.y = cat.yaw;

    // Solve target pose for walk / sit / loaf / sleep & damp smoothly
    const dst = {};
    if (cat.state === "walk") {
      const sA = Math.sin(cat.stridePhase);
      const sB = Math.sin(cat.stridePhase + Math.PI);
      const swing = 0.42;
      const bob = Math.abs(Math.sin(cat.stridePhase)) * 0.011;
      const yawLead = wrapAngle(targetYaw - cat.yaw);
      dst.bodyY = 0.165 + bob;
      dst.bodyRx = 0.02 * Math.cos(cat.stridePhase);
      dst.bodyRz = bodyRoll;
      dst.bodyScaleY = 1.0;
      dst.headY = 0.080;
      dst.headZ = 0.158;
      dst.headRx = -0.05 + 0.03 * Math.sin(elapsed * 2.5);
      dst.headRy = Math.max(-0.45, Math.min(0.45, yawLead * 0.75 + 0.08 * Math.sin(elapsed * 1.4)));
      dst.headRz = bodyRoll * -0.5;
      dst.flRx = sA * swing;
      dst.brRx = sA * swing;
      dst.frRx = sB * swing;
      dst.blRx = sB * swing;
      dst.flY = 0.135 + Math.max(0, -sA) * 0.016;
      dst.brY = 0.135 + Math.max(0, -sA) * 0.016;
      dst.frY = 0.135 + Math.max(0, -sB) * 0.016;
      dst.blY = 0.135 + Math.max(0, -sB) * 0.016;
      dst.tailRx = 0.04 * Math.sin(elapsed * 3.2);
      dst.tailRy = 0.28 * Math.sin(elapsed * 2.6);
      dst.tailRz = 0.18 * Math.cos(elapsed * 2.6);
    } else if (cat.state === "sit") {
      dst.bodyY = 0.148;
      dst.bodyRx = -0.42;
      dst.bodyRz = 0;
      dst.bodyScaleY = 1.0 + 0.025 * Math.sin(elapsed * 2.4);
      dst.headY = 0.082;
      dst.headZ = 0.156;
      dst.headRx = 0.38 + 0.05 * Math.sin(elapsed * 1.3);
      dst.headRy = 0.42 * Math.sin(elapsed * 0.95);
      dst.headRz = 0.08 * Math.sin(elapsed * 0.65);
      dst.flRx = 0.06;
      dst.frRx = 0.06;
      dst.blRx = -1.12;
      dst.brRx = -1.12;
      dst.flY = 0.135;
      dst.frY = 0.135;
      dst.blY = 0.062;
      dst.brY = 0.062;
      dst.tailRx = -0.45;
      dst.tailRy = 0.34 * Math.sin(elapsed * 1.9);
      dst.tailRz = 0.22 * Math.cos(elapsed * 1.9);
    } else if (cat.state === "sleep") {
      const sleepBreath = 0.035 * Math.sin(elapsed * 1.15);
      dst.bodyY = 0.074 + sleepBreath * 0.03;
      dst.bodyRx = 0.04;
      dst.bodyRz = 0.12;
      dst.bodyScaleY = 0.94 + sleepBreath;
      dst.headY = 0.044;
      dst.headZ = 0.136;
      dst.headRx = 0.16 + 0.02 * Math.sin(elapsed * 1.15);
      dst.headRy = -0.58;
      dst.headRz = 0.20;
      dst.flRx = 1.45;
      dst.frRx = 1.45;
      dst.blRx = -1.45;
      dst.brRx = -1.45;
      dst.flY = 0.075;
      dst.frY = 0.075;
      dst.blY = 0.075;
      dst.brY = 0.075;
      dst.tailRx = -1.12;
      dst.tailRy = 2.22 + 0.03 * Math.sin(elapsed * 0.9);
      dst.tailRz = 0;
    } else {
      // loaf / nap
      const breath = 0.045 * Math.sin(elapsed * 1.9);
      dst.bodyY = 0.095 + breath * 0.04;
      dst.bodyRx = 0.04;
      dst.bodyRz = 0;
      dst.bodyScaleY = 1.0 + breath;
      dst.headY = 0.068;
      dst.headZ = 0.152;
      dst.headRx = 0.12 + 0.04 * Math.sin(elapsed * 0.8);
      dst.headRy = 0.24 * Math.sin(elapsed * 0.55);
      dst.headRz = 0.12 * Math.sin(elapsed * 0.42);
      dst.flRx = 1.38;
      dst.frRx = 1.38;
      dst.blRx = -1.38;
      dst.brRx = -1.38;
      dst.flY = 0.092;
      dst.frY = 0.092;
      dst.blY = 0.092;
      dst.brY = 0.092;
      dst.tailRx = -0.68;
      dst.tailRy = 0.26 * Math.sin(elapsed * 1.1);
      dst.tailRz = 0.16 * Math.cos(elapsed * 1.1);
    }

    const damp = 1 - Math.exp(-8.5 * dt);
    const p = cat.pose;
    for (const k of Object.keys(dst)) {
      p[k] += (dst[k] - p[k]) * damp;
    }

    cat.torsoPivot.position.y = p.bodyY;
    cat.torsoPivot.rotation.set(p.bodyRx, 0, p.bodyRz);
    cat.torsoPivot.scale.set(1, p.bodyScaleY, 1);

    cat.headPivot.position.y = p.headY;
    cat.headPivot.position.z = p.headZ;
    cat.headPivot.rotation.set(p.headRx, p.headRy, p.headRz);

    cat.legs.fl.rotation.x = p.flRx;
    cat.legs.fr.rotation.x = p.frRx;
    cat.legs.bl.rotation.x = p.blRx;
    cat.legs.br.rotation.x = p.brRx;
    cat.legs.fl.position.y = p.flY;
    cat.legs.fr.position.y = p.frY;
    cat.legs.bl.position.y = p.blY;
    cat.legs.br.position.y = p.brY;

    cat.tailPivot.rotation.set(p.tailRx, p.tailRy, p.tailRz);

    const isSleeping = cat.state === "sleep";
    if (cat.openEyes) cat.openEyes.visible = !isSleeping;
    if (cat.sleepEyes) cat.sleepEyes.visible = isSleeping;
    if (cat.sleepZzzGroup) {
      cat.sleepZzzGroup.visible = isSleeping;
      if (isSleeping && Array.isArray(cat.sleepZSprites)) {
        for (const sp of cat.sleepZSprites) {
          const prog = (elapsed * 0.36 + sp.userData.phase) % 1;
          sp.position.set(
            0.06 + Math.sin(prog * Math.PI * 2) * 0.032,
            0.05 + prog * 0.25,
            0.06 + prog * 0.04
          );
          const sc = 0.068 + prog * 0.044;
          sp.scale.set(sc, sc, 1);
          sp.material.opacity = Math.sin(prog * Math.PI) * 0.92;
        }
      }
    }

    // Subtle playful ear flicks during idle observation (relaxed during sleep)
    const twitch = isSleeping ? 0 : Math.pow(Math.max(0, Math.sin(elapsed * 3.7)), 14) * 0.18;
    cat.earL.rotation.z = 0.26 + twitch;
    cat.earR.rotation.z = -0.26 - twitch * 0.4;
  }

  _initWeatherParticles() {
    // Subtle twinkling sky stars (for Starry Night mood)
    const starCount = 110;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      starPos[i * 3] = (Math.random() - 0.5) * 44;
      starPos[i * 3 + 1] = 4.5 + Math.random() * 11;
      starPos[i * 3 + 2] = (Math.random() - 0.5) * 44;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute("position", new THREE.BufferAttribute(starPos, 3));
    const starMat = new THREE.PointsMaterial({
      color: 0xdbeafe,
      size: 0.14,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    this._starPoints = new THREE.Points(starGeo, starMat);
    this.scene.add(this._starPoints);

    // Subtle rain streaks (for Rain mood)
    const dropCount = 90;
    const rainPos = new Float32Array(dropCount * 6);
    for (let i = 0; i < dropCount; i++) {
      const rx = (Math.random() - 0.5) * 24;
      const ry = Math.random() * 14;
      const rz = (Math.random() - 0.5) * 24;
      rainPos[i * 6 + 0] = rx;
      rainPos[i * 6 + 1] = ry;
      rainPos[i * 6 + 2] = rz;
      rainPos[i * 6 + 3] = rx - 0.12;
      rainPos[i * 6 + 4] = ry - 0.75;
      rainPos[i * 6 + 5] = rz;
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute("position", new THREE.BufferAttribute(rainPos, 3));
    const rainMat = new THREE.LineBasicMaterial({
      color: 0xd8e8fa,
      transparent: true,
      opacity: 0.35,
    });
    this._rainLines = new THREE.LineSegments(rainGeo, rainMat);
    this._rainLines.visible = false;
    this.scene.add(this._rainLines);

    // Sunny/Sunset sunlight reflections on interior walls + restrained airy window sunbeams + dust motes
    this._sunGroup = new THREE.Group();
    this._sunGroup.visible = false;

    this._sunWallBounceMat = new THREE.MeshBasicMaterial({
      map: this._wallGlowTexture,
      color: 0xffe8b0,
      transparent: true,
      opacity: 0.24,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -5,
      polygonOffsetUnits: -5,
    });
    const addSunWallBounce = (x1, z1, x2, z2, normalOffset = -0.032) => {
      const len = Math.hypot(x2 - x1, z2 - z1);
      if (len < 0.2) return;
      const mx = (x1 + x2) / 2;
      const mz = (z1 + z2) / 2;
      const ry = -Math.atan2(z2 - z1, x2 - x1);
      const nx = -(z2 - z1) / len;
      const nz = (x2 - x1) / len;
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(len, 2.34), this._sunWallBounceMat);
      mesh.position.set(mx + nx * normalOffset, 1.18, mz + nz * normalOffset);
      mesh.rotation.y = ry;
      mesh.renderOrder = 5;
      this._sunGroup.add(mesh);
    };
    // Invented daylight reflections on the simple demonstration partitions.
    addSunWallBounce(0, -3.7, 0, -0.9);
    addSunWallBounce(0, 0.9, 0, 3.7);

    // Decorative light shafts, unrelated to any real window placement.
    this._sunShaftMat = new THREE.MeshBasicMaterial({
      map: this._sunShaftTex,
      color: 0xfff3d1,
      transparent: true,
      opacity: 0.11,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const westWindows = [
      { x: -4.9, z: -2, span: 1.5, reach: 2.4, phase: 0 },
      { x: -4.9, z: 2, span: 1.5, reach: 2.4, phase: 1.5 },
    ];
    this._sunShaftMeshes = [];
    for (const win of westWindows) {
      // Slanted sheet angling from top of window (x, y=2.36) down into the room (x + reach, y=0.08)
      const dx = win.reach;
      const dy = -2.28;
      const dz = 0.42;
      const len = Math.hypot(dx, dy, dz);
      const plane = new THREE.Mesh(
        new THREE.PlaneGeometry(win.span, len),
        this._sunShaftMat
      );
      const start = new THREE.Vector3(win.x + 0.08, 2.36, win.z);
      const end = new THREE.Vector3(win.x + 0.08 + dx, 0.08, win.z + dz);
      const mid = start.clone().add(end).multiplyScalar(0.5);
      const dir = end.clone().sub(start).normalize();
      const side = new THREE.Vector3(0, 0, 1);
      const normal = new THREE.Vector3().crossVectors(side, dir).normalize();
      const orthoSide = new THREE.Vector3().crossVectors(dir, normal).normalize();
      const basis = new THREE.Matrix4().makeBasis(orthoSide, dir.clone().negate(), normal);
      plane.position.copy(mid);
      plane.quaternion.setFromRotationMatrix(basis);
      plane.renderOrder = 6;
      plane.userData.phase = win.phase;
      this._sunGroup.add(plane);
      this._sunShaftMeshes.push(plane);
    }

    // Subtle golden sunlit dust motes drifting softly near the west windows
    const moteCount = 42;
    const motePos = new Float32Array(moteCount * 3);
    const moteSeeds = new Float32Array(moteCount * 4);
    for (let i = 0; i < moteCount; i++) {
      const win = westWindows[i % westWindows.length];
      const bx = win.x + 0.25 + Math.random() * (win.reach * 0.85);
      const by = 0.38 + Math.random() * 1.95;
      const bz = win.z + (Math.random() - 0.5) * win.span;
      motePos[i * 3 + 0] = bx;
      motePos[i * 3 + 1] = by;
      motePos[i * 3 + 2] = bz;
      moteSeeds[i * 4 + 0] = bx;
      moteSeeds[i * 4 + 1] = by;
      moteSeeds[i * 4 + 2] = bz;
      moteSeeds[i * 4 + 3] = Math.random() * Math.PI * 2;
    }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute("position", new THREE.BufferAttribute(motePos, 3));
    const moteMat = new THREE.PointsMaterial({
      map: this._glowTexture,
      color: 0xfff0c4,
      size: 0.16,
      transparent: true,
      opacity: 0.34,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this._sunMotes = new THREE.Points(moteGeo, moteMat);
    this._sunMotes.userData.seeds = moteSeeds;
    this._sunMotes.renderOrder = 7;
    this._sunGroup.add(this._sunMotes);

    this.homeGroup.add(this._sunGroup);
  }

  setAtmosphere(id) {
    const preset = ATMOSPHERE_PRESETS[id] || ATMOSPHERE_PRESETS.night;
    this._atmosphereId = preset.id;
    if (this._skyTextures && this._skyTextures[preset.id]) {
      this.scene.background = this._skyTextures[preset.id];
    }
    if (this._matGroundShadow) {
      this._matGroundShadow.color.setHex(preset.shadowColor);
      this._matGroundShadow.opacity = preset.shadowOpacity;
    }
    if (this._matContactShadow) {
      this._matContactShadow.color.setHex(preset.shadowColor);
      this._matContactShadow.opacity = Math.min(0.4, preset.shadowOpacity * 1.15);
    }
    if (this._matWindowBeam) {
      this._matWindowBeam.color.setHex(preset.windowBeamColor);
      this._matWindowBeam.opacity = preset.windowBeamOpacity;
    }
    this._matSlabTop.color.setHex(preset.slabTopColor);
    this._matSlabSide.color.setHex(preset.slabSideColor);
    this._matFurn.color.setHex(preset.furnitureColor);
    this._matFurnAccent.color.setHex(preset.accentWoodColor);
    if (this._matRug) this._matRug.color.setHex(preset.accentWoodColor);
    this._matWallGlass.color.setHex(preset.wallColor);
    this._matWallGlass.transmission = preset.wallTransmission ?? 0.80;
    this._matWallGlass.roughness = preset.wallFrostRoughness ?? 0.40;
    this._matWallGlass.emissive.setHex(preset.wallEmissive ?? 0x000000);
    this._matWallGlass.emissiveIntensity = preset.wallEmissiveIntensity ?? 0.12;
    if (this._matWallRim) {
      this._matWallRim.color.setHex(preset.edgeColor);
      this._matWallRim.opacity = preset.edgeOpacity;
    }
    if (this._matWallCorner) {
      this._matWallCorner.color.setHex(preset.edgeColor);
      this._matWallCorner.opacity = preset.edgeOpacity * 0.48;
    }
    if (this._matWindowFrame) {
      this._matWindowFrame.color.setHex(preset.edgeColor);
      this._matWindowFrame.opacity = preset.edgeOpacity * 0.38;
    }
    if (this._matCurtain) {
      this._matCurtain.color.setHex(preset.wallColor);
      this._matCurtain.emissive.setHex(preset.edgeColor);
      this._matCurtain.emissiveIntensity = id === "night" ? 0.10 : 0.18;
    }
    const catEmissive = id === "night" ? 0.18 : id === "sunset" ? 0.14 : 0.08;
    if (this._matCatSilver) this._matCatSilver.emissiveIntensity = catEmissive;
    if (this._matCatWhite) this._matCatWhite.emissiveIntensity = catEmissive;
    if (this._cat?.shadowMat) {
      this._cat.shadowMat.color.setHex(preset.shadowColor);
      this._cat.shadowMat.opacity = Math.min(0.36, preset.shadowOpacity * 0.9);
    }

    this.hemiLight.color.setHex(preset.hemiSky);
    this.hemiLight.groundColor.setHex(preset.hemiGround);
    this.hemiLight.intensity = preset.hemiIntensity;
    this.sunLight.color.setHex(preset.sunColor);
    this.sunLight.intensity = preset.sunIntensity;
    this.sunLight.position.set(...preset.sunPos);
    this.fillLight.color.setHex(preset.fillColor);
    this.fillLight.intensity = preset.fillIntensity;

    if (this._starPoints) this._starPoints.visible = Boolean(preset.stars);
    if (this._rainLines) this._rainLines.visible = Boolean(preset.rain);
    if (this._sunGroup) {
      const showSun = Boolean(preset.sunbeams);
      this._sunGroup.visible = showSun;
      if (this._sunShaftMat) {
        this._sunShaftMat.opacity = preset.sunbeamOpacity ?? 0.11;
      }
      if (this._sunWallBounceMat) {
        this._sunWallBounceMat.color.setHex(preset.sunWallBounceColor ?? 0xffe8b0);
        this._sunWallBounceMat.opacity = preset.sunWallBounceOpacity ?? 0.22;
      }
      if (this._sunMotes) {
        this._sunMotes.visible = showSun && preset.id === "sunny";
      }
    }

    // Re-apply device light intensities for new lightBoost
    if (this._latestFpState) {
      this.updateState(this._latestFpState, this._layer);
    }
  }

  focusRoom(roomId) {
    const cfg = ROOM_3D_CONFIG[roomId];
    if (!cfg) {
      this.resetCamera();
      return;
    }
    this._zoomedRoomId = roomId;
    this._camDst.theta = cfg.camera.theta;
    this._camDst.phi = cfg.camera.phi;
    this._camDst.radius = cfg.camera.radius;
    this._camDst.target.set(...cfg.camera.target);
    if (this._latestFpState) {
      this.updateState(this._latestFpState, this._layer);
    }
  }

  resetCamera() {
    this._zoomedRoomId = null;
    this._camDst.theta = OVERVIEW_CAMERA.theta;
    this._camDst.phi = OVERVIEW_CAMERA.phi;
    this._camDst.radius = OVERVIEW_CAMERA.radius;
    this._camDst.target.set(...OVERVIEW_CAMERA.target);
    if (this._latestFpState) {
      this.updateState(this._latestFpState, this._layer);
    }
  }

  updateState(fpState, layer = "all") {
    this._latestFpState = fpState;
    this._layer = layer;
    const flags = normalizeLayerFlags(layer);
    this._layerFlags = flags;
    if (!fpState) return;
    this._groupAnchors = Array.isArray(fpState.groupAnchors) ? fpState.groupAnchors : [];

    const preset = ATMOSPHERE_PRESETS[this._atmosphereId] || ATMOSPHERE_PRESETS.night;
    const { lights: showLights, heating: showHeat, air: showAir } = flags;
    const soloHeat = showHeat && !showLights && !showAir;

    for (const f of fpState.fixtures || []) {
      this._ensureFixtureNode(f);
    }

    // Reset & strictly gate all fixture nodes and room lantern cubes
    for (const node of Object.values(this._fixtureNodes)) {
      node.group.visible = node.isFurnitureLamp ? showLights : false;
      if (node.glowGroup) node.glowGroup.visible = false;
      if (node.pointLight) node.pointLight.intensity = 0;
      if (node.bulbMat) node.bulbMat.emissiveIntensity = 0;
      if (node.washMat) node.washMat.opacity = 0;
      if (node.haloMat) node.haloMat.opacity = 0;
      node.poolMat.opacity = 0;
    }
    for (const box of Object.values(this._roomLitBoxes)) {
      box.group.visible = false;
      box.wallGlowMat.opacity = 0;
      box.rimMat.opacity = 0;
      box.floorMat.opacity = 0;
      box.fillLight.intensity = 0;
      if (box.defaultLightPos) box.fillLight.position.set(...box.defaultLightPos);
    }

    for (const pl of this._fixtureLightPool || []) {
      pl.intensity = 0;
    }

    // Apply live HA lights with per-room energy normalization (prevents floor whiteout when 10+ lights are on!)
    const roomLightAcc = {};
    const activeCeilingLights = [];
    const roomActiveFixtureCount = {};
    if (showLights) {
      for (const f of fpState.fixtures || []) {
        const node = this._ensureFixtureNode(f);
        if (!node || !f.light?.available || !f.light?.is_on) continue;
        const rid = node.spec.room || "_";
        roomActiveFixtureCount[rid] = (roomActiveFixtureCount[rid] || 0) + 1;
      }

      const isDaylight = preset.id === "sunny" || preset.id === "rain";
      const poolBoost = isDaylight ? 0.42 : 0.72;

      for (const f of fpState.fixtures || []) {
        const node = this._ensureFixtureNode(f);
        if (!node || !f.light?.available || !f.light?.is_on) continue;
        const rgb = normalizeWarm3DRgb(f.rgb);
        const color = new THREE.Color(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255);
        const bri = Math.max(0.28, Math.min(1, (f.light.brightness_pct || 75) / 100));
        const rid = node.spec.room || "_";
        const countInRoom = Math.max(1, roomActiveFixtureCount[rid] || 1);
        // Energy conservation scale: 1 light = 1.0, 4 lights = 0.36, 10 lights = 0.18 (never clips floor to white!)
        const roomNorm = 1 / Math.pow(countInRoom, 0.74);

        node.group.visible = true;
        if (node.glowGroup) node.glowGroup.visible = true;
        if (node.pointLight) {
          node.pointLight.color.copy(color);
          node.pointLight.intensity =
            (node.spec.baseIntensity || 2.0) * bri * Math.max(0.55, preset.lightBoost) * (0.5 + 0.5 * roomNorm);
        } else if (Array.isArray(node.spec.pos)) {
          activeCeilingLights.push({
            room: rid,
            pos: node.spec.pos,
            color,
            bri,
            roomNorm,
            priority:
              (this._zoomedRoomId && rid === this._zoomedRoomId ? 10 : 0) + bri,
          });
        }
        if (node.bulbMat) {
          node.bulbMat.emissive.copy(color);
          node.bulbMat.emissiveIntensity = 1.65 * bri;
        }
        if (node.washMat) {
          // Restrained airy volumetric beam: subtle atmospheric hint so walls/floor/furniture carry the light
          const baseWash =
            node.spec.style === "spot_quad" ? 0.038 : node.spec.style === "spot_pair" ? 0.052 : 0.068;
          node.washMat.color.copy(color);
          node.washMat.opacity = Math.min(0.10, baseWash * bri * preset.lightBoost * (0.45 + 0.55 * roomNorm));
        }
        if (node.haloMat) {
          node.haloMat.color.copy(color);
          node.haloMat.opacity = Math.min(0.16, 0.12 * bri * preset.lightBoost);
        }
        node.poolMat.color.copy(color);
        node.poolMat.opacity = Math.min(0.24, 0.24 * bri * poolBoost * roomNorm);

        const roomId = node.spec.room;
        if (roomId) {
          if (!roomLightAcc[roomId]) {
            roomLightAcc[roomId] = { r: 0, g: 0, b: 0, w: 0, maxBri: 0, wx: 0, wz: 0, posW: 0 };
          }
          const acc = roomLightAcc[roomId];
          acc.r += rgb[0] * bri;
          acc.g += rgb[1] * bri;
          acc.b += rgb[2] * bri;
          acc.w += bri;
          acc.maxBri = Math.max(acc.maxBri, bri);
          if (Array.isArray(node.spec.pos)) {
            acc.wx += node.spec.pos[0] * bri;
            acc.wz += node.spec.pos[2] * bri;
            acc.posW += bri;
          }
        }
      }

      // Assign local fixture PointLights with per-room cap so multiple ceiling lights sculpt furniture without blowing out floor
      activeCeilingLights.sort((a, b) => b.priority - a.priority);
      const assignedPerRoom = {};
      const selectedLights = [];
      for (const src of activeCeilingLights) {
        if (selectedLights.length >= (this._fixtureLightPool?.length || 0)) break;
        const already = assignedPerRoom[src.room] || 0;
        const maxForRoom = this._zoomedRoomId && src.room === this._zoomedRoomId ? 2 : 1;
        if (already >= maxForRoom) continue;
        assignedPerRoom[src.room] = already + 1;
        selectedLights.push(src);
      }
      for (let i = 0; i < (this._fixtureLightPool?.length || 0); i++) {
        const pl = this._fixtureLightPool[i];
        const src = selectedLights[i];
        if (!src) {
          pl.intensity = 0;
          continue;
        }
        const sharedDiv = assignedPerRoom[src.room] || 1;
        pl.color.copy(src.color);
        pl.position.set(src.pos[0], Math.min(1.62, Math.max(1.05, src.pos[1] - 0.62)), src.pos[2]);
        pl.intensity = ((isDaylight ? 1.35 : 2.15) * src.bri) / Math.sqrt(sharedDiv);
      }

      // Also catch any room lights from fpState.rooms (even if not in FIXTURE_3D_SPECS)
      for (const room of fpState.rooms || []) {
        if (room.lightsOn > 0 && !roomLightAcc[room.id]) {
          const onLight = (room.lights || []).find((l) => l.is_on);
          const bri = Math.max(0.35, Math.min(1, (onLight?.brightness_pct || 75) / 100));
          roomLightAcc[room.id] = { r: 255 * bri, g: 204 * bri, b: 128 * bri, w: bri, maxBri: bri, wx: 0, wz: 0, posW: 0 };
        }
      }

      // Light up each active room's wall, floor & furniture reflections (balanced warm glow with zero whiteout)
      const lBoost = preset.lanternBoost ?? 0.6;
      for (const [roomId, acc] of Object.entries(roomLightAcc)) {
        const box = this._roomLitBoxes[roomId];
        if (!box || acc.w <= 0) continue;
        // Uniform warm architectural golden-amber reflection across all lit rooms
        const rawR = acc.r / acc.w;
        const rawG = acc.g / acc.w;
        const rawB = acc.b / acc.w;
        const warmMix = 0.22;
        const r = Math.min(255, rawR * (1 - warmMix) + 255 * warmMix);
        const g = Math.min(255, rawG * (1 - warmMix) + 190 * warmMix);
        const b = Math.min(255, rawB * (1 - warmMix) + 78 * warmMix);
        const wallColor = new THREE.Color(r / 255, g / 255, b / 255);
        const rimColor = new THREE.Color(
          Math.min(1, (r / 255) * 0.78 + 0.22),
          Math.min(1, (g / 255) * 0.78 + 0.16),
          Math.min(1, (b / 255) * 0.78 + 0.04)
        );
        const strength = Math.max(0.55, Math.min(1, acc.maxBri)) * lBoost;

        box.group.visible = true;
        box.wallGlowMat.color.copy(wallColor);
        box.wallGlowMat.opacity = Math.min(0.56, 0.50 * strength);
        box.rimMat.color.copy(rimColor);
        box.rimMat.opacity = Math.min(0.92, 0.88 * strength);
        box.floorMat.color.copy(wallColor);
        box.floorMat.opacity = Math.min(0.20, (isDaylight ? 0.14 : 0.20) * strength);
        box.fillLight.color.copy(wallColor);
        box.fillLight.intensity = (isDaylight ? 2.4 : 3.6) * strength;
        if (acc.posW > 0) {
          box.fillLight.position.set(acc.wx / acc.posW, 1.65, acc.wz / acc.posW);
        }
      }
    }

    if (this._manifoldGroup) {
      this._manifoldGroup.visible = showHeat;
    }

    // Apply live floor heating, fictional radiant pipes, air purifiers & AC airflow per room
    for (const room of fpState.rooms || []) {
      const heat = this._heatMeshes[room.id];
      if (heat) {
        heat.mesh.visible = showHeat;
        heat.heating = Boolean(room.isHeating);
        heat.active = Boolean(showHeat && (room.isHeating || (soloHeat && room.thermOn)));
        heat.mat.color.setHex(room.isHeating ? 0xff5a36 : 0x17cea9);
        if (!heat.active) heat.mat.opacity = 0;
      }
      const pipe = this._heatPipes[room.id];
      if (pipe) {
        pipe.group.visible = showHeat;
        if (showHeat) {
          if (room.isHeating) {
            pipe.mode = "heating";
            pipe.mat.opacity = 0;
            pipe.xrayMat.opacity = 0;
            pipe.flowSolidMat.opacity = 0.20;
            pipe.flowXrayMat.opacity = 0.42;
            pipe.flowHaloMat.opacity = 0.12;
          } else if (room.thermOn) {
            const roomLit = Boolean(showLights && room.lightsOn > 0);
            pipe.mode = "standby";
            pipe.mat.color.setHex(0x17cea9);
            pipe.mat.opacity = soloHeat ? 0.18 : roomLit ? 0.05 : 0.10;
            pipe.xrayMat.color.setHex(0x17cea9);
            pipe.xrayMat.opacity = soloHeat ? 0.22 : roomLit ? 0.06 : 0.13;
            pipe.flowSolidMat.opacity = 0;
            pipe.flowXrayMat.opacity = 0;
            pipe.flowHaloMat.opacity = 0;
          } else {
            pipe.mode = "off";
            pipe.mat.color.setHex(0x6495c9);
            pipe.mat.opacity = soloHeat ? 0.08 : 0.04;
            pipe.xrayMat.color.setHex(0x6495c9);
            pipe.xrayMat.opacity = soloHeat ? 0.10 : 0.05;
            pipe.flowSolidMat.opacity = 0;
            pipe.flowXrayMat.opacity = 0;
            pipe.flowHaloMat.opacity = 0;
          }
        }
      }
      const pur = this._purifierRings[room.id];
      if (pur) {
        if (pur.towerGroup) pur.towerGroup.visible = showAir;
        if (pur.plumeMesh) pur.plumeMesh.visible = showAir;
        for (const r of pur.rings) r.visible = showAir;
        pur.active = Boolean(showAir && (room.purifierOn || room.needsVentilation));
        pur.warn = Boolean(room.needsVentilation);
        if (!pur.active) {
          for (const r of pur.rings) r.material.opacity = 0;
          if (pur.plumeMat) pur.plumeMat.opacity = 0;
        }
      }
      const acNode = this._acUnits[room.id];
      if (acNode) {
        if (acNode.unitGroup) acNode.unitGroup.visible = showAir;
        const acOn = Boolean(showAir && room.acOn);
        const mode = String(room.ac?.hvac_mode || "cool").toLowerCase();
        const isHeat = mode === "heat" || room.ac?.hvac_action === "heating";
        acNode.active = acOn;
        acNode.isHeat = isHeat;
        acNode.group.visible = acOn;
        const primaryHex = isHeat ? 0xfb923c : 0x38bdf8;
        const softHex = isHeat ? 0xfdba74 : 0x7dd3fc;
        acNode.glowVentMat.color.setHex(primaryHex);
        acNode.glowVentMat.opacity = acOn ? 0.92 : 0;
        acNode.plumeMat.color.setHex(primaryHex);
        acNode.acLight.color.setHex(primaryHex);
        acNode.acLight.intensity = acOn ? (this._atmosphereId === "night" ? 2.4 : 1.1) : 0;
        for (const w of acNode.waves) {
          w.material.color.setHex(softHex);
          if (!acOn) w.material.opacity = 0;
        }
        if (!acOn) acNode.plumeMat.opacity = 0;
      }
    }
  }

  resize() {
    if (this._disposed) return;
    const rect = this.container.getBoundingClientRect ? this.container.getBoundingClientRect() : null;
    const w = Math.max(200, Math.round((rect && rect.width) || this.container.clientWidth || this.width));
    const h = Math.max(200, Math.round((rect && rect.height) || this.container.clientHeight || this.height));
    if (Math.abs(w - this.width) < 2 && Math.abs(h - this.height) < 2) return;
    this.width = w;
    this.height = h;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  _bindPointerControls() {
    const pointers = new Map();
    let dragStart = null;
    let moved = false;
    let lastPinchDist = null;
    const raycaster = new THREE.Raycaster();

    const onDown = (e) => {
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 1) {
        dragStart = { x: e.clientX, y: e.clientY, lastX: e.clientX, lastY: e.clientY };
        moved = false;
      } else if (pointers.size === 2) {
        const pts = Array.from(pointers.values());
        lastPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        moved = true;
      }
      if (this.canvas.setPointerCapture) {
        try { this.canvas.setPointerCapture(e.pointerId); } catch (_err) {}
      }
    };

    const onMove = (e) => {
      if (!pointers.has(e.pointerId)) return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (pointers.size === 2) {
        const pts = Array.from(pointers.values());
        const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        if (lastPinchDist) {
          const delta = (lastPinchDist - dist) * 0.04;
          this._camDst.radius = Math.max(5.5, Math.min(34, this._camDst.radius + delta));
        }
        lastPinchDist = dist;
        return;
      }

      if (!dragStart) return;
      const dx = e.clientX - dragStart.lastX;
      const dy = e.clientY - dragStart.lastY;
      if (Math.hypot(e.clientX - dragStart.x, e.clientY - dragStart.y) > 5) {
        moved = true;
      }
      dragStart.lastX = e.clientX;
      dragStart.lastY = e.clientY;
      this._camDst.theta -= dx * 0.008;
      this._camDst.phi = Math.max(0.32, Math.min(1.28, this._camDst.phi - dy * 0.0065));
    };

    const onUp = (e) => {
      pointers.delete(e.pointerId);
      if (pointers.size < 2) lastPinchDist = null;
      if (!moved && dragStart && pointers.size === 0) {
        // Click / tap raycast directly onto 3D room floors!
        const rect = this.canvas.getBoundingClientRect();
        const ndc = new THREE.Vector2(
          ((e.clientX - rect.left) / rect.width) * 2 - 1,
          -((e.clientY - rect.top) / rect.height) * 2 + 1
        );
        raycaster.setFromCamera(ndc, this.camera);
        const hits = raycaster.intersectObjects(this._roomHitMeshes, false);
        if (hits.length > 0 && hits[0].object?.userData?.roomId) {
          this.onSelectRoom(hits[0].object.userData.roomId);
        }
      }
      if (pointers.size === 0) dragStart = null;
    };

    const onWheel = (e) => {
      e.preventDefault();
      this._camDst.radius = Math.max(5.5, Math.min(34, this._camDst.radius + e.deltaY * 0.012));
    };

    this.canvas.addEventListener("pointerdown", onDown);
    this.canvas.addEventListener("pointermove", onMove);
    this.canvas.addEventListener("pointerup", onUp);
    this.canvas.addEventListener("pointercancel", onUp);
    this.canvas.addEventListener("wheel", onWheel, { passive: false });

    this._cleanupListeners = () => {
      this.canvas.removeEventListener("pointerdown", onDown);
      this.canvas.removeEventListener("pointermove", onMove);
      this.canvas.removeEventListener("pointerup", onUp);
      this.canvas.removeEventListener("pointercancel", onUp);
      this.canvas.removeEventListener("wheel", onWheel);
    };
  }

  _updateCamera(dt) {
    const k = 1 - Math.exp(-7.5 * Math.min(dt, 0.08));
    this._camCur.theta += (this._camDst.theta - this._camCur.theta) * k;
    this._camCur.phi += (this._camDst.phi - this._camCur.phi) * k;
    this._camCur.radius += (this._camDst.radius - this._camCur.radius) * k;
    this._camCur.target.lerp(this._camDst.target, k);

    const { theta, phi, radius, target } = this._camCur;
    // Compensate horizontal FOV on tall portrait fullscreen screens so the entire apartment stays framed with breathing room
    const aspect = this.width / Math.max(1, this.height);
    const portraitFit = aspect < 0.95 ? 1 / Math.max(0.40, Math.pow(aspect, 0.94)) : 1;
    const effRadius = radius * (this._zoomedRoomId ? 1 + (portraitFit - 1) * 0.42 : portraitFit);
    const portraitYShift = !this._zoomedRoomId && aspect < 0.78 ? -0.55 : 0;

    const sinPhi = Math.sin(phi);
    this.camera.position.set(
      target.x + effRadius * sinPhi * Math.sin(theta),
      target.y + portraitYShift + effRadius * Math.cos(phi),
      target.z + effRadius * sinPhi * Math.cos(theta)
    );
    this.camera.lookAt(target.x, target.y + portraitYShift, target.z);
  }

  _projectAnchors() {
    const v = new THREE.Vector3();
    const projectPoint = (arr) => {
      v.set(arr[0], arr[1], arr[2]).project(this.camera);
      return {
        x: ((v.x + 1) * 0.5) * 100,
        y: ((1 - v.y) * 0.5) * 100,
        visible: v.z >= -1 && v.z <= 1,
      };
    };

    const rooms = {};
    const purifiers = {};
    const acs = {};
    for (const [id, cfg] of Object.entries(ROOM_3D_CONFIG)) {
      rooms[id] = projectPoint(cfg.labelPos);
      if (cfg.purifierPos) {
        purifiers[id] = projectPoint(cfg.purifierPos);
      }
      if (cfg.acPos) {
        acs[id] = projectPoint(cfg.acPos);
      }
    }
    const fixtures = {};
    for (const [id, node] of Object.entries(this._fixtureNodes)) {
      const pos = node.spec?.pos;
      if (!pos) continue;
      fixtures[id] = projectPoint([pos[0], Math.min(2.35, pos[1] + 0.18), pos[2]]);
    }
    for (const anchor of this._groupAnchors || []) {
      const pos = anchor?.pos;
      if (!anchor?.key || !Array.isArray(pos) || pos.length < 3) continue;
      fixtures[anchor.key] = projectPoint([pos[0], Math.min(2.35, pos[1] + 0.18), pos[2]]);
    }
    this.onProject({ rooms, purifiers, acs, fixtures });
  }

  _animateHeating(elapsed, dt) {
    const showHeat = Boolean(this._layerFlags?.heating);
    const soloHeat = Boolean(showHeat && !this._layerFlags?.lights && !this._layerFlags?.air);
    // One smooth three-second breath: orange-red pipes, moving crest and floor
    // aura pulse together. Standby/off must never inherit the heating animation.
    const pulse = Math.sin(elapsed * (Math.PI * 2 / 3));
    for (const h of Object.values(this._heatMeshes)) {
      h.mat.opacity = !showHeat || !h.active ? 0
        : h.heating ? (soloHeat ? 0.36 : 0.24) + (soloHeat ? 0.14 : 0.10) * pulse
        : soloHeat ? 0.22 : 0.14;
    }
    for (const pipe of Object.values(this._heatPipes)) {
      const heating = showHeat && pipe.mode === "heating";
      pipe.flowSolidMat.opacity = heating ? 0.20 + 0.08 * pulse : 0;
      pipe.flowXrayMat.opacity = heating ? 0.42 + 0.16 * pulse : 0;
      pipe.flowHaloMat.opacity = heating ? 0.12 + 0.07 * pulse : 0;
    }
    if (showHeat) {
      const nextOff = ((this._pipeFlowTex?.offset.x || 0) - dt * 0.45) % 1;
      if (this._pipeFlowTex) this._pipeFlowTex.offset.x = nextOff;
      if (this._pipeFlowHaloTex) this._pipeFlowHaloTex.offset.x = nextOff;
    }
  }

  _startLoop() {
    const tick = () => {
      if (this._disposed) return;
      this._raf = requestAnimationFrame(tick);
      const dt = this._clock.getDelta();
      const elapsed = this._clock.elapsedTime;

      this._updateCamera(dt);
      this._updateCat(Math.min(dt, 0.1), elapsed);

      this._animateHeating(elapsed, dt);

      // Animate purifier rising airflow rings + emerald/amber glowing top plume
      for (const p of Object.values(this._purifierRings)) {
        if (!p.active) continue;
        const hex = p.warn ? 0xf59e0b : 0x17cea9;
        if (p.plumeMat) {
          p.plumeMat.color.setHex(hex);
          p.plumeMat.opacity = 0.36 + 0.14 * Math.sin(elapsed * 2.4);
        }
        for (const ring of p.rings) {
          const prog = (elapsed * 0.42 + ring.userData.phase) % 1;
          ring.position.y = ring.userData.baseY + prog * 1.15;
          const sc = 0.85 + prog * 1.65;
          ring.scale.set(sc, sc, 1);
          ring.material.color.setHex(hex);
          ring.material.opacity = Math.sin(prog * Math.PI) * 0.65;
        }
      }

      // Animate AC glowing cold/warm breeze plume & flowing airflow waves
      for (const ac of Object.values(this._acUnits)) {
        if (!ac.active) continue;
        const isNight = this._atmosphereId === "night";
        ac.plumeMat.opacity = (isNight ? 0.56 : 0.42) + 0.12 * Math.sin(elapsed * 2.6);
        for (const w of ac.waves) {
          const prog = (elapsed * 0.62 + w.userData.phase) % 1;
          w.position.set(0, -prog * 0.52, prog * 0.82);
          const sx = 0.88 + prog * 0.36;
          w.scale.set(sx, 0.9 + prog * 0.25, 1);
          w.material.opacity = Math.sin(prog * Math.PI) * (isNight ? 0.72 : 0.52);
        }
      }

      // Animate subtle sunlight shimmer & floating dust motes (Sunny / Sunset mood)
      if (this._sunGroup && this._sunGroup.visible) {
        const preset = ATMOSPHERE_PRESETS[this._atmosphereId] || ATMOSPHERE_PRESETS.sunny;
        if (this._sunShaftMat) {
          const baseOp = preset.sunbeamOpacity ?? 0.11;
          this._sunShaftMat.opacity = baseOp * (0.90 + 0.10 * Math.sin(elapsed * 0.65));
        }
        if (this._sunMotes && this._sunMotes.visible) {
          const attr = this._sunMotes.geometry.attributes.position;
          const seeds = this._sunMotes.userData.seeds;
          for (let i = 0; i < attr.count; i++) {
            const bx = seeds[i * 4 + 0];
            const by = seeds[i * 4 + 1];
            const bz = seeds[i * 4 + 2];
            const ph = seeds[i * 4 + 3];
            attr.setXYZ(
              i,
              bx + Math.sin(elapsed * 0.32 + ph) * 0.18,
              by + Math.sin(elapsed * 0.45 + ph * 1.3) * 0.14,
              bz + Math.cos(elapsed * 0.28 + ph * 0.9) * 0.16
            );
          }
          attr.needsUpdate = true;
        }
      }

      // Animate subtle rain fall
      if (this._rainLines && this._rainLines.visible) {
        const attr = this._rainLines.geometry.attributes.position;
        for (let i = 0; i < attr.count; i += 2) {
          let y0 = attr.getY(i) - dt * 11;
          if (y0 < 0) y0 += 14;
          attr.setY(i, y0);
          attr.setY(i + 1, y0 - 0.75);
        }
        attr.needsUpdate = true;
      }

      this.renderer.render(this.scene, this.camera);
      this._projectAnchors();
    };
    tick();
  }

  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    if (this._raf) cancelAnimationFrame(this._raf);
    if (this._cleanupListeners) this._cleanupListeners();
    const geometries = new Set(), materials = new Set(), textures = new Set();
    this.scene.traverse((object) => {
      if (object.geometry) geometries.add(object.geometry);
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
        if (!material) continue;
        materials.add(material);
        for (const value of Object.values(material)) if (value?.isTexture) textures.add(value);
      }
      object.shadow?.map?.dispose();
    });
    for (const value of Object.values(this)) {
      if (value?.isTexture) textures.add(value);
      if (value?.isMaterial) materials.add(value);
      if (value?.isBufferGeometry) geometries.add(value);
    }
    for (const value of Object.values(this._skyTextures || {})) if (value?.isTexture) textures.add(value);
    for (const texture of textures) texture.dispose();
    for (const material of materials) material.dispose();
    for (const geometry of geometries) geometry.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss?.();
    if (this.canvas && this.canvas.parentNode) {
      this.canvas.parentNode.removeChild(this.canvas);
    }
  }
}
