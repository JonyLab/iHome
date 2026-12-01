/* iHome 3D Engine — Crystal-Glass Architectural WebGL Digital Twin (Three.js r170) */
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
    windowBeamOpacity: 0.36,
    hemiSky: 0xd4e4f5,
    hemiGround: 0x687e96,
    hemiIntensity: 1.18,
    sunColor: 0xe6f1fc,
    sunIntensity: 0.96,
    sunPos: [-11, 18, -6],
    fillColor: 0xb2cae4,
    fillIntensity: 0.52,
    lightBoost: 0.92,
    lanternBoost: 0.42,
    stars: false,
    rain: true,
  },
  sunny: {
    id: "sunny",
    label: "晴日",
    bgCss: "linear-gradient(180deg, #1b6dc4 0%, #509be6 46%, #c2def8 100%)",
    skyStops: ["#1b6dc4", "#529ce6", "#c3dff9"],
    shadowColor: 0x1a4678,
    shadowOpacity: 0.22,
    slabTopColor: 0xedf2f8,
    slabSideColor: 0xa2b6cd,
    furnitureColor: 0xf7faff,
    accentWoodColor: 0xdbe4ef,
    wallColor: 0xffffff,
    wallOpacity: 0.28,
    wallFrostRoughness: 0.40,
    wallTransmission: 0.81,
    wallEmissive: 0xdcecff,
    wallEmissiveIntensity: 0.10,
    edgeColor: 0xffffff,
    edgeOpacity: 0.80,
    windowBeamColor: 0xffffff,
    windowBeamOpacity: 0.45,
    hemiSky: 0xf0f7ff,
    hemiGround: 0x80a8d1,
    hemiIntensity: 1.28,
    sunColor: 0xfffaf0,
    sunIntensity: 1.32,
    sunPos: [-12, 20, -7],
    fillColor: 0xc4e0fc,
    fillIntensity: 0.56,
    lightBoost: 0.78,
    lanternBoost: 0.32,
    stars: false,
    rain: false,
  },
  sunset: {
    id: "sunset",
    label: "黄昏",
    bgCss: "linear-gradient(180deg, #684927 0%, #8f704e 48%, #b79d81 100%)",
    skyStops: ["#634525", "#8f6f4d", "#be9f80"],
    shadowColor: 0x2f1e0e,
    shadowOpacity: 0.28,
    slabTopColor: 0xeee3d5,
    slabSideColor: 0xa48c74,
    furnitureColor: 0xf8f0e6,
    accentWoodColor: 0xdccbb7,
    wallColor: 0xfff6ea,
    wallOpacity: 0.27,
    wallFrostRoughness: 0.42,
    wallTransmission: 0.80,
    wallEmissive: 0xb88b5a,
    wallEmissiveIntensity: 0.16,
    edgeColor: 0xfff8ee,
    edgeOpacity: 0.72,
    windowBeamColor: 0xffd7a3,
    windowBeamOpacity: 0.42,
    hemiSky: 0xffe0b8,
    hemiGround: 0x73563a,
    hemiIntensity: 1.08,
    sunColor: 0xffd299,
    sunIntensity: 1.22,
    sunPos: [-14, 13, -5],
    fillColor: 0xe3b888,
    fillIntensity: 0.48,
    lightBoost: 1.05,
    lanternBoost: 0.72,
    stars: false,
    rain: false,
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
// Exact 1:1 CAD Millimeter Coordinates (13020mm x 13950mm, 1 unit = 1 meter)
// X: West(-6.510) -> East(+6.510)   Z: North(-6.975) -> South(+6.975)
// ---------------------------------------------------------------------------

const CAD_X0 = 6510;
const CAD_Z0 = 6975;
const cx = (mm) => +((mm - CAD_X0) / 1000).toFixed(3);
const cz = (mm) => +((mm - CAD_Z0) / 1000).toFixed(3);

export const ROOM_3D_CONFIG = {
  主卧: {
    id: "主卧",
    hasHeating: true,
    center: [-3.85, 0.7, -4.9],
    labelPos: [-3.85, 2.85, -6.68],
    acPos: [cx(4190), 2.52, cz(2050)],
    camera: { theta: -0.58, phi: 0.76, radius: 7.6, target: [-3.75, 0.55, -4.85] },
    heatBounds: { x: -3.85, z: -4.9, w: 3.35, d: 3.55 },
    litFloor: { x1: cx(820), x2: cx(4435), z1: cz(120), z2: cz(4020) },
    litWalls: [
      [820, 120, 4435, 120],
      [4435, 120, 4435, 2150],
      [4435, 2950, 4435, 4020],
      [4435, 4020, 820, 4020],
      [820, 4020, 820, 3250],
      [820, 3250, 120, 3250],
      [120, 3250, 120, 640],
      [120, 640, 820, 640],
      [820, 640, 820, 120],
    ],
    purifierPos: [-5.15, 1.48, -3.55],
  },
  儿童房: {
    id: "儿童房",
    hasHeating: true,
    center: [2.8, 0.7, -3.7],
    labelPos: [3.09, 2.85, -5.5],
    acPos: [3.09, 2.52, -5.5],
    camera: { theta: -0.78, phi: 0.76, radius: 7.6, target: [2.9, 0.55, -3.65] },
    heatBounds: { x: 2.95, z: -3.7, w: 3.15, d: 3.45 },
    litFloor: { x1: cx(7505), x2: cx(11105), z1: cz(1335), z2: cz(5225) },
    litWalls: [
      [7505, 1335, 11105, 1335],
      [11105, 1335, 11105, 1750],
      [11105, 1750, 11805, 1750],
      [11805, 1750, 11805, 4150],
      [11805, 4150, 11105, 4150],
      [11105, 4150, 11105, 5225],
      [11105, 5225, 9150, 5225],
      [8250, 5225, 7505, 5225],
      [7505, 5225, 7505, 1335],
    ],
    purifierPos: [2.05, 1.65, -2.35],
  },
  书房: {
    id: "书房",
    hasHeating: true,
    center: [-3.5, 0.7, -1.45],
    labelPos: [-3.65, 2.68, -2.92],
    acPos: [-3.65, 2.5, -2.82],
    camera: { theta: -0.62, phi: 0.75, radius: 7.0, target: [-3.45, 0.55, -1.45] },
    heatBounds: { x: -3.5, z: -1.45, w: 3.95, d: 2.6 },
    litFloor: { x1: cx(820), x2: cx(5150), z1: cz(4020), z2: cz(7020) },
    litWalls: [
      [820, 4020, 4435, 4020],
      [4435, 4020, 4435, 5225],
      [4435, 5225, 5150, 5225],
      [5150, 5225, 5150, 5550],
      [5150, 6450, 5150, 7020],
      [5150, 7020, 820, 7020],
      [820, 7020, 820, 6550],
      [820, 6550, 240, 6550],
      [240, 6550, 240, 4320],
      [240, 4320, 820, 4320],
      [820, 4320, 820, 4020],
    ],
    purifierPos: [-5.15, 1.48, -1.45],
  },
  客厅: {
    id: "客厅",
    hasHeating: true,
    center: [-3.1, 0.7, 2.45],
    labelPos: [-3.25, 2.78, 0.1],
    acPos: [cx(1080), 2.52, cz(8650)],
    camera: { theta: -0.58, phi: 0.76, radius: 8.6, target: [-3.05, 0.55, 2.4] },
    heatBounds: { x: -3.05, z: 2.45, w: 4.9, d: 4.35 },
    litFloor: { x1: cx(800), x2: cx(6020), z1: cz(7020), z2: cz(11820) },
    litWalls: [
      [820, 7020, 5150, 7020],
      [6140, 11420, 6140, 11820],
      [6140, 11820, 800, 11820],
      [800, 11820, 800, 11165],
      [800, 11165, 120, 11165],
      [120, 11165, 120, 7660],
      [120, 7660, 820, 7660],
      [820, 7660, 820, 7020],
    ],
    purifierPos: null,
  },
  衣帽间: {
    id: "衣帽间",
    hasHeating: false,
    center: [cx(5970), 0.7, cz(3680)],
    labelPos: [cx(5970), 2.68, cz(3680)],
    acPos: null,
    camera: { theta: -0.62, phi: 0.74, radius: 6.4, target: [cx(5970), 0.55, cz(3680)] },
    heatBounds: { x: cx(5970), z: cz(3680), w: 2.9, d: 2.9 },
    litFloor: { x1: cx(4435), x2: cx(7505), z1: cz(2150), z2: cz(5225) },
    litWalls: [
      [4435, 2950, 4435, 5225],
      [4435, 5225, 5150, 5225],
      [6050, 5225, 7505, 5225],
      [7505, 2150, 7505, 5225],
    ],
    purifierPos: null,
  },
  主卫: {
    id: "主卫",
    hasHeating: false,
    center: [cx(5970), 0.7, cz(1135)],
    labelPos: [cx(5970), 2.68, cz(1135)],
    acPos: null,
    camera: { theta: -0.58, phi: 0.72, radius: 6.0, target: [cx(5970), 0.55, cz(1135)] },
    heatBounds: { x: cx(5970), z: cz(1135), w: 2.9, d: 1.9 },
    litFloor: { x1: cx(4435), x2: cx(7505), z1: cz(120), z2: cz(2150) },
    litWalls: [
      [4435, 120, 7505, 120],
      [7505, 120, 7505, 2150],
      [4435, 120, 4435, 2150],
      [5150, 1550, 6400, 1550],
    ],
    purifierPos: null,
  },
  餐厅: {
    id: "餐厅",
    hasHeating: false,
    center: [cx(7950), 0.7, cz(8750)],
    labelPos: [cx(7950), 2.68, cz(8750)],
    acPos: null,
    camera: { theta: -0.64, phi: 0.76, radius: 7.4, target: [cx(7950), 0.55, cz(8750)] },
    heatBounds: { x: cx(8050), z: cz(8700), w: 3.8, d: 3.1 },
    litFloor: { x1: cx(6050), x2: cx(10150), z1: cz(7020), z2: cz(10370) },
    litWalls: [
      [6050, 7020, 10150, 7020],
      [7280, 10370, 10150, 10370],
      [10150, 7020, 10150, 7750],
      [10150, 9650, 10150, 10370],
    ],
    purifierPos: null,
  },
  厨房: {
    id: "厨房",
    hasHeating: false,
    center: [cx(11520), 0.7, cz(8700)],
    labelPos: [cx(11520), 2.68, cz(8700)],
    acPos: null,
    camera: { theta: -0.72, phi: 0.74, radius: 6.8, target: [cx(11520), 0.55, cz(8700)] },
    heatBounds: { x: cx(11520), z: cz(8700), w: 2.6, d: 3.1 },
    litFloor: { x1: cx(10150), x2: cx(12900), z1: cz(7015), z2: cz(10370) },
    litWalls: [
      [10150, 7020, 12900, 7015],
      [12900, 7015, 12900, 10370],
      [10150, 10370, 11350, 10370],
      [12150, 10370, 12600, 10370],
    ],
    purifierPos: null,
  },
  过道: {
    id: "过道",
    hasHeating: false,
    center: [cx(7100), 0.7, cz(5850)],
    labelPos: [cx(7100), 2.68, cz(5670)],
    acPos: null,
    camera: { theta: -0.64, phi: 0.74, radius: 6.8, target: [cx(7100), 0.55, cz(5850)] },
    heatBounds: { x: cx(7200), z: cz(5670), w: 4.0, d: 0.85 },
    litFloor: { x1: cx(5150), x2: cx(9650), z1: cz(5225), z2: cz(7020) },
    litWalls: [
      [6050, 5225, 8250, 5225],
      [6050, 6120, 7505, 6120],
      [5150, 6450, 5150, 7020],
      [6050, 6120, 6050, 7020],
    ],
    purifierPos: null,
  },
  次卫: {
    id: "次卫",
    hasHeating: false,
    center: [cx(9800), 0.7, cz(6250)],
    labelPos: [cx(9800), 2.68, cz(6250)],
    acPos: null,
    camera: { theta: -0.72, phi: 0.74, radius: 6.2, target: [cx(9800), 0.55, cz(6250)] },
    heatBounds: { x: cx(9800), z: cz(6250), w: 4.2, d: 1.6 },
    litFloor: { x1: cx(7505), x2: cx(12050), z1: cz(5225), z2: cz(7020) },
    litWalls: [
      [9150, 5225, 11105, 5225],
      [11105, 5225, 12050, 5225],
      [12050, 5225, 12050, 7015],
      [7505, 7020, 12050, 7020],
      [7505, 6120, 7505, 7020],
      [9650, 6120, 9650, 7020],
    ],
    purifierPos: null,
  },
};

const OVERVIEW_CAMERA = {
  theta: -0.66,
  phi: 0.87,
  radius: 27.2,
  target: [0.0, 0.25, -0.1],
};

const FIXTURE_3D_SPECS = {};

// ---------------------------------------------------------------------------
// Autonomous 3D Pet Cat Obstacle-Free Waypoint Graph (Primary Habitat: 客厅 ③)
// ---------------------------------------------------------------------------

export const CAT_WAYPOINTS = {
  // --- 客厅 ③ Primary Habitat (cozy = true allows sitting & loafing/napping) ---
  L_SUN_N:     { id: "L_SUN_N",     x: cx(920),   z: cz(9180),  zone: "living", cozy: true  }, // 西侧落地窗光斑北
  L_SUN_S:     { id: "L_SUN_S",     x: cx(920),   z: cz(10250), zone: "living", cozy: true  }, // 西侧落地窗光斑南
  L_SOFA_W:    { id: "L_SOFA_W",    x: cx(1880),  z: cz(8500),  zone: "living", cozy: true  }, // 沙发左前地毯
  L_SOFA_M:    { id: "L_SOFA_M",    x: cx(3150),  z: cz(8500),  zone: "living", cozy: true  }, // 沙发正中地毯
  L_GAP:       { id: "L_GAP",       x: cx(3780),  z: cz(8780),  zone: "living", cozy: false }, // 茶几与贵妃榻宽通道
  L_CENTER_S:  { id: "L_CENTER_S",  x: cx(3350),  z: cz(10350), zone: "living", cozy: true  }, // 茶几南侧暖地毯中心
  L_TV_W:      { id: "L_TV_W",      x: cx(2750),  z: cz(10780), zone: "living", cozy: false }, // 电视柜前西
  L_TV_E:      { id: "L_TV_E",      x: cx(5250),  z: cz(10780), zone: "living", cozy: false }, // 客厅东南开阔区
  L_EAST_N:    { id: "L_EAST_N",    x: cx(5350),  z: cz(8780),  zone: "living", cozy: false }, // 客厅东走廊北
  L_EAST_S:    { id: "L_EAST_S",    x: cx(5350),  z: cz(10150), zone: "living", cozy: true  }, // 客厅东走廊南

  // --- 餐厅 ⑤ / 厨房 ⑦ / 入户 ① & 走廊 / 书房 ④ / 主卧 ⑯ / 儿童房 ⑱ ---
  D_WEST:      { id: "D_WEST",      x: cx(5880),  z: cz(8250),  zone: "other",  cozy: false }, // 餐客厅交界（避开扫地机）
  D_NORTH_W:   { id: "D_NORTH_W",   x: cx(6250),  z: cz(7520),  zone: "other",  cozy: false }, // 餐厅北通道西
  D_NORTH_E:   { id: "D_NORTH_E",   x: cx(9580),  z: cz(7520),  zone: "other",  cozy: false }, // 餐厅北通道东
  D_ISLAND_E:  { id: "D_ISLAND_E",  x: cx(9580),  z: cz(8750),  zone: "other",  cozy: false }, // 岛台东侧厨房门前
  K_CENTER:    { id: "K_CENTER",    x: cx(11150), z: cz(8750),  zone: "other",  cozy: false }, // 厨房中央（经敞开门洞）
  F_ENTRY:     { id: "F_ENTRY",     x: cx(6700),  z: cz(10880), zone: "other",  cozy: false }, // 入户门厅（经入户门洞）
  C_JUNC:      { id: "C_JUNC",      x: cx(5820),  z: cz(7220),  zone: "other",  cozy: false }, // 中央走廊南口
  C_HALL_S:    { id: "C_HALL_S",    x: cx(5600),  z: cz(6750),  zone: "other",  cozy: false }, // 中央走廊南
  C_HALL_M:    { id: "C_HALL_M",    x: cx(5600),  z: cz(6000),  zone: "other",  cozy: false }, // 中央走廊中（书房门外）
  S_DOOR:      { id: "S_DOOR",      x: cx(4550),  z: cz(5800),  zone: "other",  cozy: false }, // 书房门内（经书房门洞）
  S_MID:       { id: "S_MID",       x: cx(2650),  z: cz(5620),  zone: "other",  cozy: false }, // 书房中央过道
  C_HALL_N:    { id: "C_HALL_N",    x: cx(5600),  z: cz(5650),  zone: "other",  cozy: false }, // 主卧套房门外
  M_CLOSET_S:  { id: "M_CLOSET_S",  x: cx(5520),  z: cz(4700),  zone: "other",  cozy: false }, // 衣帽间南（经套房门洞）
  M_CLOSET_N:  { id: "M_CLOSET_N",  x: cx(5520),  z: cz(2550),  zone: "other",  cozy: false }, // 衣帽间北
  M_PASS:      { id: "M_PASS",      x: cx(3950),  z: cz(2550),  zone: "other",  cozy: false }, // 主卧门内（经主卧门洞）
  M_SE:        { id: "M_SE",        x: cx(3850),  z: cz(3520),  zone: "other",  cozy: false }, // 主卧东南角
  M_SOUTH:     { id: "M_SOUTH",     x: cx(2660),  z: cz(3520),  zone: "other",  cozy: false }, // 主卧床尾空地
  C_EAST_HALL: { id: "C_EAST_HALL", x: cx(8820),  z: cz(5670),  zone: "other",  cozy: false }, // 儿童房门外东走廊
  KIDS_DOOR:   { id: "KIDS_DOOR",   x: cx(9080),  z: cz(4620),  zone: "other",  cozy: false }, // 儿童房门内（避开净化器）
  KIDS_OPEN:   { id: "KIDS_OPEN",   x: cx(9250),  z: cz(3920),  zone: "other",  cozy: false }, // 儿童房床尾空地
};

export const CAT_EDGES = [
  // Living Room aisles
  ["L_SUN_N", "L_SUN_S"],
  ["L_SUN_N", "L_SOFA_W"],
  ["L_SOFA_W", "L_SOFA_M"],
  ["L_SOFA_M", "L_GAP"],
  ["L_GAP", "L_EAST_N"],
  ["L_EAST_N", "L_EAST_S"],
  ["L_EAST_S", "L_CENTER_S"],
  ["L_CENTER_S", "L_TV_W"],
  ["L_EAST_S", "L_TV_E"],
  ["L_TV_E", "L_TV_W"],
  // Connections through open CAD doorways & hallways
  ["L_EAST_N", "D_WEST"],
  ["D_WEST", "D_NORTH_W"],
  ["D_NORTH_W", "D_NORTH_E"],
  ["D_NORTH_E", "D_ISLAND_E"],
  ["D_ISLAND_E", "K_CENTER"],
  ["L_TV_E", "F_ENTRY"],
  ["D_NORTH_W", "C_JUNC"],
  ["C_JUNC", "C_HALL_S"],
  ["C_HALL_S", "C_HALL_M"],
  ["C_HALL_M", "S_DOOR"],
  ["S_DOOR", "S_MID"],
  ["C_HALL_M", "C_HALL_N"],
  ["C_HALL_N", "M_CLOSET_S"],
  ["M_CLOSET_S", "M_CLOSET_N"],
  ["M_CLOSET_N", "M_PASS"],
  ["M_PASS", "M_SE"],
  ["M_SE", "M_SOUTH"],
  ["C_HALL_N", "C_EAST_HALL"],
  ["C_EAST_HALL", "KIDS_DOOR"],
  ["KIDS_DOOR", "KIDS_OPEN"],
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

const LIVING_RUG_CX = cx(3150);
const LIVING_RUG_CZ = cz(9550);
const LIVING_RUG_HW = 1.825;
const LIVING_RUG_HD = 1.675;
const LIVING_RUG_R = 0.28;
const LIVING_RUG_TOP_Y = 0.021;

export function getCatGroundY(x, z) {
  const qx = Math.abs(x - LIVING_RUG_CX) - (LIVING_RUG_HW - LIVING_RUG_R);
  const qz = Math.abs(z - LIVING_RUG_CZ) - (LIVING_RUG_HD - LIVING_RUG_R);
  const sd = Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - LIVING_RUG_R;
  if (sd <= -0.03) return LIVING_RUG_TOP_Y;
  if (sd >= 0.03) return 0;
  const t = (0.03 - sd) / 0.06;
  const s = t * t * (3 - 2 * t);
  return LIVING_RUG_TOP_Y * s;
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

// Seamless translucent Yellow <-> Amber <-> Orange gradient texture for flowing floor-heating stream
function createPipeFlowTexture() {
  const w = 512;
  const h = 16;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, w, h);
  const grad = ctx.createLinearGradient(0, 0, w, 0);
  grad.addColorStop(0.0, "rgba(234, 88, 12, 0.28)");
  grad.addColorStop(0.28, "rgba(249, 115, 22, 0.40)");
  grad.addColorStop(0.50, "rgba(251, 146, 60, 0.58)");
  grad.addColorStop(0.66, "rgba(245, 158, 11, 0.76)");
  grad.addColorStop(0.78, "rgba(250, 204, 21, 0.88)");
  grad.addColorStop(0.86, "rgba(253, 224, 71, 0.82)");
  grad.addColorStop(0.94, "rgba(249, 115, 22, 0.46)");
  grad.addColorStop(1.0, "rgba(234, 88, 12, 0.28)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

// Companion soft warm aura texture matching the moving yellow crest
function createPipeFlowHaloTexture() {
  const w = 256;
  const h = 16;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  const grad = ctx.createLinearGradient(0, 0, w, 0);
  grad.addColorStop(0.0, "rgba(255, 180, 32, 0.08)");
  grad.addColorStop(0.45, "rgba(255, 185, 36, 0.25)");
  grad.addColorStop(0.72, "rgba(255, 204, 48, 0.85)");
  grad.addColorStop(0.88, "rgba(255, 185, 36, 0.28)");
  grad.addColorStop(1.0, "rgba(255, 180, 32, 0.08)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

// Smooth vertical sky gradient texture assigned to scene.background so WebGL frosted-glass transmission blurs the true sky!
function createSkyBackgroundTexture(stops) {
  const canvas = document.createElement("canvas");
  canvas.width = 16;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0.0, stops[0]);
  grad.addColorStop(0.48, stops[1]);
  grad.addColorStop(1.0, stops[2]);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 16, 512);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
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

    this._roomHitMeshes = [];
    this._heatMeshes = {};
    this._heatPipes = {};
    this._manifoldGroup = null;
    this._roomLitBoxes = {};
    this._purifierRings = {};
    this._acUnits = {};
    this._fixtureNodes = {};
    this._rainLines = null;
    this._starPoints = null;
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
        this._skyTextures[id] = createSkyBackgroundTexture(preset.skyStops);
      }
    }
    this._glowTexture = createSoftGlowTexture();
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
      map: this._glowTexture,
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
      roughness: 0.78,
      metalness: 0.03,
    });
    this._matSlabSide = new THREE.MeshStandardMaterial({
      color: 0x76859b,
      roughness: 0.7,
      metalness: 0.08,
    });
    this._matFurn = new THREE.MeshStandardMaterial({
      color: 0xdde5ef,
      roughness: 0.65,
      metalness: 0.04,
    });
    this._matFurnAccent = new THREE.MeshStandardMaterial({
      color: 0xb4c0d0,
      roughness: 0.72,
      metalness: 0.05,
    });
    this._matRug = new THREE.MeshStandardMaterial({
      color: 0xb4c0d0,
      roughness: 0.82,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    // True real-time Frosted Glass (MeshPhysicalMaterial transmission + roughness Gaussian blur!)
    this._matWallGlass = new THREE.MeshPhysicalMaterial({
      color: 0xeaf2ff,
      transmission: 0.78,
      roughness: 0.46,
      roughnessMap: this._frostedRoughTex,
      thickness: 0.0,
      ior: 1.35,
      reflectivity: 0.28,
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
    const contactShadow = new THREE.Mesh(new THREE.PlaneGeometry(18.6, 19.8), this._matContactShadow);
    contactShadow.rotation.x = -Math.PI / 2;
    contactShadow.position.set(0.0, -0.355, 0.0);
    this.scene.add(contactShadow);

    this.homeGroup = new THREE.Group();
    this.scene.add(this.homeGroup);

    // 1. Seamless 1-Piece Stepped CAD Polygon Floor Slab (13020mm x 13950mm exact footprint)
    const slabPolyRaw = [
      [700, 0], [7625, 0], [7625, 1215], [11225, 1215], [11225, 1630], [11925, 1630],
      [11925, 4270], [11225, 4270], [11225, 5105], [12170, 5105], [12170, 6895], [13020, 6895],
      [13020, 10490], [12720, 10490], [12720, 13950], [10980, 13950], [10980, 12680], [8407, 12680],
      [8407, 11870], [7380, 11870], [7380, 11460], [6260, 11460], [6260, 11940], [680, 11940],
      [680, 11285], [0, 11285], [0, 7540], [700, 7540], [700, 6670], [120, 6670],
      [120, 4200], [700, 4200], [700, 3370], [0, 3370], [0, 520], [700, 520],
    ];
    const slabShape = new THREE.Shape();
    slabShape.moveTo(cx(slabPolyRaw[0][0]), cz(slabPolyRaw[0][1]));
    for (let i = 1; i < slabPolyRaw.length; i++) {
      slabShape.lineTo(cx(slabPolyRaw[i][0]), cz(slabPolyRaw[i][1]));
    }
    slabShape.closePath();
    const slabGeo = new THREE.ExtrudeGeometry(slabShape, { depth: 0.34, bevelEnabled: false });
    slabGeo.rotateX(Math.PI / 2);
    const slabMesh = new THREE.Mesh(slabGeo, [this._matSlabTop, this._matSlabSide]);
    slabMesh.castShadow = true;
    slabMesh.receiveShadow = true;
    this.homeGroup.add(slabMesh);

    // Helper for Xiaomi-style frosted acrylic crystal walls with crisp true-thickness single top rail & slim corners
    const wallH = 2.42;
    const placedCorners = new Set();
    const addCornerRib = (cx, cz, h) => {
      const key = `${Math.round(cx * 20)},${Math.round(cz * 20)},${Math.round(h * 10)}`;
      if (placedCorners.has(key)) return;
      placedCorners.add(key);
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.026, h, 0.026), this._matWallCorner);
      rib.position.set(cx, h / 2, cz);
      rib.renderOrder = 3;
      this.homeGroup.add(rib);
    };

    const addWall = (x1, z1, x2, z2, h = wallH) => {
      const dx = x2 - x1;
      const dz = z2 - z1;
      const len = Math.hypot(dx, dz);
      if (len < 0.05) return;
      const mx = (x1 + x2) / 2;
      const mz = (z1 + z2) / 2;
      const ry = -Math.atan2(dz, dx);

      // Single translucent frosted-acrylic glass sheet
      const geo = new THREE.PlaneGeometry(len, h);
      const mesh = new THREE.Mesh(geo, this._matWallGlass);
      mesh.position.set(mx, h / 2, mz);
      mesh.rotation.y = ry;
      mesh.renderOrder = 2;
      this.homeGroup.add(mesh);

      // Crisp ~2.5px luminous single-line top bezel rail (smooth anti-aliased 3D bar, never 1px jagged wireframe!)
      const topRail = new THREE.Mesh(new THREE.BoxGeometry(len + 0.032, 0.036, 0.036), this._matWallRim);
      topRail.position.set(mx, h, mz);
      topRail.rotation.y = ry;
      topRail.renderOrder = 3;
      this.homeGroup.add(topRail);

      // Subtle floor-anchoring glass base edge
      const botRail = new THREE.Mesh(new THREE.BoxGeometry(len, 0.022, 0.022), this._matWallCorner);
      botRail.position.set(mx, 0.012, mz);
      botRail.rotation.y = ry;
      botRail.renderOrder = 3;
      this.homeGroup.add(botRail);

      // Deduplicated slim vertical corner ribs
      addCornerRib(x1, z1, h);
      addCornerRib(x2, z2, h);
    };

    // Helper for translucent wave curtains + delicate architectural window mullions (Xiaomi reference style)
    const addWindowCurtain = (x1, z1, x2, z2, insetX = 0.08, insetZ = 0, withCurtains = true) => {
      const dx = x2 - x1;
      const dz = z2 - z1;
      const len = Math.hypot(dx, dz);
      const ry = -Math.atan2(dz, dx);
      const mx = (x1 + x2) / 2;
      const mz = (z1 + z2) / 2;

      // Delicate slim etched-glass mullions on the crystal wall
      const frameGroup = new THREE.Group();
      frameGroup.position.set(mx, 1.18, mz);
      frameGroup.rotation.y = ry;
      const mullionMat = this._matWindowFrame;
      const topBar = new THREE.Mesh(new THREE.BoxGeometry(len, 0.016, 0.016), mullionMat);
      topBar.position.y = 0.96;
      topBar.renderOrder = 3;
      const botBar = new THREE.Mesh(new THREE.BoxGeometry(len, 0.016, 0.016), mullionMat);
      botBar.position.y = -0.96;
      botBar.renderOrder = 3;
      frameGroup.add(topBar, botBar);
      for (const frac of [-0.5, 0, 0.5]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.016, 1.94, 0.016), mullionMat);
        post.position.x = len * frac;
        post.renderOrder = 3;
        frameGroup.add(post);
      }
      this.homeGroup.add(frameGroup);

      if (!withCurtains) return;

      // Two gracefully parted translucent wave curtain panels on left & right of window
      const panelLen = len * 0.28;
      for (const side of [-1, 1]) {
        const cGeo = createWaveCurtainGeo(panelLen, 2.22, 0.045, Math.max(4, Math.round(panelLen * 5)));
        const curtain = new THREE.Mesh(cGeo, this._matCurtain);
        const offsetAlong = side * (len * 0.5 - panelLen * 0.5);
        const ux = dx / len;
        const uz = dz / len;
        curtain.position.set(
          mx + ux * offsetAlong + insetX,
          1.12,
          mz + uz * offsetAlong + insetZ
        );
        curtain.rotation.y = ry;
        curtain.renderOrder = 2;
        this.homeGroup.add(curtain);
      }
    };

    const addPolyline = (pts, h = wallH) => {
      for (let i = 0; i < pts.length - 1; i++) {
        addWall(cx(pts[i][0]), cz(pts[i][1]), cx(pts[i + 1][0]), cz(pts[i + 1][1]), h);
      }
    };

    // 2. Exterior Perimeter Frosted Glass Walls (120mm-inset centerlines leaving ① threshold open)
    addPolyline([
      [820, 120], [7505, 120], [7505, 1335], [11105, 1335], [11105, 1750], [11805, 1750],
      [11805, 4150], [11105, 4150], [11105, 5225], [12050, 5225], [12050, 7015], [12900, 7015],
      [12900, 10370], [12600, 10370], [12600, 13830], [11100, 13830], [11100, 12560], [8527, 12560],
      [8527, 11750], [7380, 11750], [7380, 11420],
    ]);
    addPolyline([
      [6140, 11420], [6140, 11820], [800, 11820], [800, 11165], [120, 11165], [120, 7660],
      [820, 7660], [820, 6550], [240, 6550], [240, 4320], [820, 4320], [820, 3250],
      [120, 3250], [120, 640], [820, 640], [820, 120],
    ]);

    // Window curtains + luminous floor daylight/moonlight shafts (iconic Xiaomi detail!)
    const addWindowBeam = (x, z, w, d) => {
      const beam = new THREE.Mesh(new THREE.PlaneGeometry(w, d), this._matWindowBeam);
      beam.rotation.x = -Math.PI / 2;
      beam.position.set(x, 0.042, z);
      beam.renderOrder = 4;
      this.homeGroup.add(beam);
    };
    addWindowCurtain(cx(120), cz(760), cx(120), cz(3130), 0.2, 0);          // ⑯ 主卧西飘窗
    addWindowBeam(cx(1350), cz(1945), 2.2, 2.4);
    addWindowCurtain(cx(240), cz(4440), cx(240), cz(6430), 0.2, 0);         // ④ 书房西窗
    addWindowBeam(cx(1350), cz(5435), 1.9, 1.9);
    addWindowCurtain(cx(120), cz(7780), cx(120), cz(11045), 0.2, 0);        // ③ 客厅落地窗
    addWindowBeam(cx(1550), cz(9410), 2.6, 3.2);
    addWindowCurtain(cx(11805), cz(1870), cx(11805), cz(4030), -0.2, 0);    // ⑱ 儿童房东飘窗
    addWindowBeam(cx(10450), cz(2950), 2.1, 2.2);
    addWindowCurtain(cx(12900), cz(7650), cx(12900), cz(9650), 0, 0, false);   // ⑦ 厨房东窗
    addWindowCurtain(cx(12050), cz(5500), cx(12050), cz(6700), 0, 0, false);   // ⑪ 公卫东窗
    addWindowCurtain(cx(12600), cz(10650), cx(12600), cz(13550), 0, 0, false); // ⑧ 阳台东窗

    // 3. Interior Partition Glass Walls WITH Real CAD Door Openings
    addWall(cx(820), cz(4020), cx(4435), cz(4020));        // ⑯ 主卧 / ④ 书房
    addWall(cx(4435), cz(120), cx(4435), cz(2150));        // ⑭ 主卫马桶间西墙（留 2150..2950 门洞）
    addWall(cx(4435), cz(2950), cx(4435), cz(5225));       // ⑫ 衣帽间西墙
    addWall(cx(5885), cz(120), cx(5885), cz(1550), 2.25);  // ⑭ / ⑮ 隔断
    addWall(cx(5150), cz(1550), cx(6400), cz(1550), 2.25); // ⑬ 洗手台背墙
    addWall(cx(5150), cz(1550), cx(5150), cz(2150), 2.25); // ⑬ 左壁（4435..5150 为 ⑭ 门洞）
    addWall(cx(6400), cz(1550), cx(6400), cz(2150), 2.25); // ⑬ 右壁
    addWall(cx(7150), cz(2150), cx(7505), cz(2150), 2.25); // ⑮ 淋浴区门垛（6400..7150 留淋浴门）
    addWall(cx(7505), cz(1335), cx(7505), cz(5225));       // ⑫ 衣帽间 / ⑱ 儿童房
    addWall(cx(4435), cz(5225), cx(5150), cz(5225));       // ⑫ 南墙左（5150..6050 留套房门洞）
    addWall(cx(6050), cz(5225), cx(7505), cz(5225));       // ⑫ 南墙右
    addWall(cx(5150), cz(5225), cx(5150), cz(5550));       // ④ 书房东墙北垛（5550..6450 留门洞）
    addWall(cx(5150), cz(6450), cx(5150), cz(7020));       // ④ 书房东墙南垛
    addWall(cx(820), cz(7020), cx(5150), cz(7020));        // ④ 书房 / ③ 客厅
    addWall(cx(7505), cz(5225), cx(8250), cz(5225));       // ⑱ 儿童房南墙西垛（8250..9150 留门洞）
    addWall(cx(9150), cz(5225), cx(11105), cz(5225));      // ⑱ 儿童房南墙东垛
    addWall(cx(6050), cz(6120), cx(7505), cz(6120));       // ⑨ 中央储物柜北墙
    addWall(cx(6050), cz(6120), cx(6050), cz(7020));       // ⑨ 西侧板墙
    addWall(cx(7505), cz(6120), cx(7505), cz(7020));       // ⑨ / ⑩ 分隔墙
    addWall(cx(6050), cz(7020), cx(12050), cz(7020));      // ⑨+⑩+⑪ 南墙（餐厅/厨房北墙）
    addWall(cx(9650), cz(6120), cx(9650), cz(7020), 2.25); // ⑩ / ⑪ 干湿分隔墙（5225..6120 留门洞）
    addWall(cx(10900), cz(6050), cx(10900), cz(7020), 2.15); // ⑪ 淋浴玻璃隔断
    addWall(cx(10150), cz(7020), cx(10150), cz(7750));     // ⑦ 厨房西侧门垛上（7750..9650 敞开推拉门）
    addWall(cx(10150), cz(9650), cx(10150), cz(10370));    // ⑦ 厨房西侧门垛下
    addWall(cx(6140), cz(10020), cx(6140), cz(10370), 2.25); // ① 入户门西垛（6140..7280 留入户门洞）
    addWall(cx(7280), cz(10370), cx(11350), cz(10370));    // ⑥ 餐边柜 / ② 玄关 & ⑦ / ⑧（11350..12150 留阳台门）
    addWall(cx(12150), cz(10370), cx(12600), cz(10370));   // ⑦ / ⑧ 东门垛
    addWall(cx(11100), cz(10370), cx(11100), cz(11150));   // ② 玄关 / ⑧ 阳台（11150..11950 留门洞）
    addWall(cx(11100), cz(11950), cx(11100), cz(12560));   // ② 玄关 / ⑧ 阳台南垛

    // -----------------------------------------------------------------------
    // Sculptural Rounded-Porcelain Furniture Library (Xiaomi Smart Home Style)
    // -----------------------------------------------------------------------
    const addMesh = (geo, x, y, z, mat = this._matFurn, ry = 0, parent = this.homeGroup) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.rotation.y = ry;
      m.castShadow = true;
      m.receiveShadow = true;
      parent.add(m);
      return m;
    };

    const addRounded = (w, h, d, x, y, z, mat = this._matFurn, r = 0.08, bevel = 0.025, ry = 0, parent = this.homeGroup) =>
      addMesh(createRoundedBoxGeo(w, h, d, r, bevel), x, y, z, mat, ry, parent);

    // Iconic Xiaomi rounded wall-mounted AC indoor unit with live luminous cold/warm breeze waves!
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
        group: breezeGroup,
        glowVentMat,
        plumeMat,
        waves,
        acLight,
        active: false,
        isHeat: false,
      };
    };

    // Architectural concealed ceiling ducted AC (风管机 A/S 侧出风口 + A/R 侧回风口)
    const addDuctedAC = (roomId, x, y, z, ry = 0, soffitLen = 2.05, soffitDepth = 0.40) => {
      const g = new THREE.Group();
      g.position.set(x, y, z);
      g.rotation.y = ry;
      addRounded(soffitLen, 0.22, soffitDepth, 0, 0, 0, this._matFurn, 0.04, 0.015, 0, g);

      const frontZ = soffitDepth / 2 + 0.004;
      // Supply linear bar grille (A/S) + inner louver fin
      const supplyX = -soffitLen * 0.16;
      const supplyW = Math.min(1.04, soffitLen * 0.50);
      const supplySlot = new THREE.Mesh(new THREE.BoxGeometry(supplyW, 0.044, 0.018), this._matDarkAccent);
      supplySlot.position.set(supplyX, -0.025, frontZ);
      g.add(supplySlot);
      const fin = new THREE.Mesh(new THREE.BoxGeometry(supplyW - 0.04, 0.009, 0.024), this._matFurn);
      fin.position.set(supplyX, -0.025, frontZ + 0.004);
      g.add(fin);

      // Return linear bar grille (A/R)
      const retX = soffitLen * 0.28;
      const retW = Math.min(0.68, soffitLen * 0.32);
      const retSlot = new THREE.Mesh(new THREE.BoxGeometry(retW, 0.044, 0.018), this._matDarkAccent);
      retSlot.position.set(retX, -0.025, frontZ);
      g.add(retSlot);

      const glowVentMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const glowVent = new THREE.Mesh(new THREE.BoxGeometry(supplyW - 0.04, 0.036, 0.022), glowVentMat);
      glowVent.position.set(supplyX, -0.025, frontZ + 0.008);
      glowVent.renderOrder = 6;
      g.add(glowVent);

      const breezeGroup = new THREE.Group();
      breezeGroup.position.set(supplyX, -0.03, frontZ + 0.016);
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
      const plumeMesh = new THREE.Mesh(createCurvedAirflowGeo(0.98, 1.45, 0.68), plumeMat);
      plumeMesh.renderOrder = 6;
      breezeGroup.add(plumeMesh);

      const waves = [];
      const waveGeo = createCurvedAirflowGeo(0.92, 0.44, 0.16);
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

      const acLight = new THREE.PointLight(0x38bdf8, 0, 4.2, 1.5);
      acLight.position.set(0, -0.35, 0.55);
      breezeGroup.add(acLight);

      g.add(breezeGroup);
      this.homeGroup.add(g);
      this._acUnits[roomId] = {
        group: breezeGroup,
        glowVentMat,
        plumeMat,
        waves,
        acLight,
        active: false,
        isHeat: false,
      };
    };

    // Iconic Xiaomi round robot vacuum with LiDAR turret
    const addRobotVacuum = (x, z) => {
      const g = new THREE.Group();
      g.position.set(x, 0, z);
      const body = addMesh(new THREE.CylinderGeometry(0.18, 0.18, 0.075, 24), 0, 0.038, 0, this._matFurn, 0, g);
      body.castShadow = true;
      addMesh(new THREE.CylinderGeometry(0.055, 0.06, 0.035, 18), 0.02, 0.088, 0, this._matFurnAccent, 0, g);
      const dock = addRounded(0.24, 0.12, 0.10, -0.18, 0.06, 0, this._matFurnAccent, 0.03, 0.015, 0, g);
      dock.castShadow = true;
      this.homeGroup.add(g);
    };

    // Plush sculptural bed with beveled headboard, layered folded duvet, plump pillows & nightstands
    const addBed = (cx, cz, w, d) => {
      const g = new THREE.Group();
      g.position.set(cx, 0, cz);
      // Soft bed frame plinth
      addRounded(w + 0.14, 0.20, d + 0.12, 0, 0.10, 0, this._matFurnAccent, 0.10, 0.025, 0, g);
      // Padded rounded headboard
      addRounded(w + 0.18, 0.96, 0.15, 0, 0.48, -d / 2 - 0.04, this._matFurnAccent, 0.08, 0.035, 0, g);
      // Plush mattress
      addRounded(w, 0.22, d, 0, 0.27, 0.02, this._matFurn, 0.10, 0.04, 0, g);
      // Quilted folded duvet + softly raised folded top lip
      addRounded(w + 0.04, 0.09, d * 0.62, 0, 0.39, d * 0.18, this._matFurn, 0.09, 0.032, 0, g);
      addRounded(w + 0.05, 0.07, 0.22, 0, 0.425, -d * 0.11, this._matFurnAccent, 0.06, 0.025, 0, g);
      // Two plump rectangular pillows with softly pinched corners (authentic bed pillows, NOT oval!)
      const pillowGeo = createPillowGeo(w * 0.40, 0.14, 0.42);
      for (const sx of [-1, 1]) {
        const p = new THREE.Mesh(pillowGeo, this._matFurn);
        p.position.set(sx * w * 0.24, 0.43, -d / 2 + 0.34);
        p.rotation.x = 0.22;
        p.castShadow = true;
        p.receiveShadow = true;
        g.add(p);
      }
      // Sculpted rounded nightstands + tiny cylinder bedside lamps
      for (const sx of [-1, 1]) {
        const nx = sx * (w / 2 + 0.35);
        const nz = -d / 2 + 0.24;
        addRounded(0.44, 0.42, 0.40, nx, 0.21, nz, this._matFurnAccent, 0.07, 0.025, 0, g);
        addMesh(new THREE.CylinderGeometry(0.06, 0.075, 0.16, 16), nx, 0.50, nz, this._matFurn, 0, g);
      }
      this.homeGroup.add(g);
    };

    // Sculptural multi-cushion sofa (armrests + distinct puffy seat cushions + reclined back cushions + throw pillows)
    const addSofa = (cx, cz, w, d, seats = 3, ry = 0) => {
      const g = new THREE.Group();
      g.position.set(cx, 0, cz);
      g.rotation.y = ry;
      // Low beveled base deck
      addRounded(w, 0.18, d, 0, 0.11, 0, this._matFurnAccent, 0.08, 0.025, 0, g);
      // Rounded armrests L & R
      const armW = 0.20;
      for (const sx of [-1, 1]) {
        addRounded(armW, 0.54, d, sx * (w / 2 - armW / 2), 0.30, 0, this._matFurn, 0.08, 0.035, 0, g);
      }
      // Back frame shell
      addRounded(w - armW * 1.4, 0.62, 0.16, 0, 0.38, -d / 2 + 0.09, this._matFurnAccent, 0.07, 0.03, 0, g);
      // Individual puffy seat & backrest cushions
      const innerW = w - armW * 2 - 0.04;
      const cw = innerW / seats;
      for (let i = 0; i < seats; i++) {
        const x = -innerW / 2 + cw * (i + 0.5);
        addRounded(cw - 0.03, 0.18, d - 0.16, x, 0.28, 0.06, this._matFurn, 0.08, 0.04, 0, g);
        const back = addRounded(cw - 0.04, 0.38, 0.19, x, 0.53, -d / 2 + 0.23, this._matFurn, 0.08, 0.045, 0, g);
        back.rotation.x = -0.14;
      }
      // Cozy corner throw pillows
      for (const sx of [-1, 1]) {
        const tp = addRounded(0.26, 0.24, 0.11, sx * (innerW / 2 - 0.18), 0.48, -d / 2 + 0.36, this._matFurnAccent, 0.06, 0.035, sx * -0.35, g);
        tp.rotation.x = -0.22;
      }
      this.homeGroup.add(g);
    };

    // Sculptural rounded lounge armchair
    const addArmchair = (cx, cz, ry = 0) => {
      const g = new THREE.Group();
      g.position.set(cx, 0, cz);
      g.rotation.y = ry;
      addRounded(0.72, 0.22, 0.70, 0, 0.20, 0.02, this._matFurn, 0.16, 0.045, 0, g);
      const back = addRounded(0.68, 0.44, 0.18, 0, 0.48, -0.24, this._matFurnAccent, 0.12, 0.045, 0, g);
      back.rotation.x = -0.16;
      for (const sx of [-1, 1]) {
        addRounded(0.14, 0.34, 0.62, sx * 0.30, 0.35, -0.02, this._matFurn, 0.06, 0.03, 0, g);
      }
      this.homeGroup.add(g);
    };

    // Curved minimalist chair (dining / study) with 4 slender legs & curved shell back
    const addChair = (cx, cz, ry = 0) => {
      const g = new THREE.Group();
      g.position.set(cx, 0, cz);
      g.rotation.y = ry;
      addRounded(0.44, 0.06, 0.42, 0, 0.42, 0, this._matFurn, 0.10, 0.02, 0, g);
      const back = addRounded(0.42, 0.34, 0.06, 0, 0.62, -0.18, this._matFurnAccent, 0.08, 0.02, 0, g);
      back.rotation.x = -0.12;
      const legGeo = new THREE.CylinderGeometry(0.018, 0.014, 0.40, 10);
      for (const [lx, lz] of [[-0.17, -0.16], [0.17, -0.16], [-0.17, 0.16], [0.17, 0.16]]) {
        addMesh(legGeo, lx, 0.20, lz, this._matFurnAccent, 0, g);
      }
      this.homeGroup.add(g);
    };

    // Sculptural desk with slender legs & optional slim floating monitors
    const addDesk = (cx, cz, w, d, monitorOffsets = []) => {
      const g = new THREE.Group();
      g.position.set(cx, 0, cz);
      addRounded(w, 0.055, d, 0, 0.72, 0, this._matFurn, 0.07, 0.018, 0, g);
      const legGeo = new THREE.CylinderGeometry(0.024, 0.018, 0.70, 10);
      for (const [lx, lz] of [
        [-w / 2 + 0.09, -d / 2 + 0.09],
        [w / 2 - 0.09, -d / 2 + 0.09],
        [-w / 2 + 0.09, d / 2 - 0.09],
        [w / 2 - 0.09, d / 2 - 0.09],
      ]) {
        addMesh(legGeo, lx, 0.35, lz, this._matFurnAccent, 0, g);
      }
      for (const ox of monitorOffsets) {
        addRounded(0.62, 0.36, 0.032, ox, 1.00, -d * 0.22, this._matDarkAccent, 0.03, 0.008, 0, g);
        addMesh(new THREE.CylinderGeometry(0.02, 0.025, 0.14, 10), ox, 0.80, -d * 0.24, this._matFurnAccent, 0, g);
        addRounded(0.20, 0.02, 0.12, ox, 0.75, -d * 0.22, this._matFurnAccent, 0.04, 0.006, 0, g);
      }
      this.homeGroup.add(g);
    };

    // Iconic Xiaomi Mijia rounded-square air purifier tower with circular top grille + front OLED + rising rings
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
      this._purifierRings[roomId] = { body, rings, plumeMat };
    };

    // Sculptural porcelain toilet (curved cistern + rounded bowl + lid)
    const addToilet = (x, z, ry = 0) => {
      const g = new THREE.Group();
      g.position.set(x, 0, z);
      g.rotation.y = ry;
      addRounded(0.38, 0.68, 0.18, 0, 0.34, -0.22, this._matFurn, 0.06, 0.025, 0, g);
      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.14, 0.38, 22), this._matFurn);
      bowl.scale.set(1.0, 1.0, 1.25);
      bowl.position.set(0, 0.19, 0.06);
      bowl.castShadow = true;
      bowl.receiveShadow = true;
      g.add(bowl);
      const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.04, 22), this._matFurnAccent);
      lid.scale.set(1.0, 1.0, 1.25);
      lid.position.set(0, 0.40, 0.06);
      g.add(lid);
      this.homeGroup.add(g);
    };

    // Sculptural bathroom vanity with 1 or 2 oval basins + arched chrome faucets
    const addVanity = (x, z, w, d, ry = 0, basins = 1) => {
      const g = new THREE.Group();
      g.position.set(x, 0, z);
      g.rotation.y = ry;
      addRounded(w, 0.66, d, 0, 0.39, 0, this._matFurn, 0.06, 0.025, 0, g);
      const offsets = basins >= 2 ? [-w * 0.25, w * 0.25] : [0];
      for (const ox of offsets) {
        const basin = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.17, 0.08, 22), this._matFurnAccent);
        basin.scale.set(1.25, 1, 0.9);
        basin.position.set(ox, 0.74, 0.02);
        g.add(basin);
        const curve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(ox, 0.72, -d * 0.34),
          new THREE.Vector3(ox, 0.90, -d * 0.32),
          new THREE.Vector3(ox, 0.93, -d * 0.16),
          new THREE.Vector3(ox, 0.87, -d * 0.10),
        ]);
        const faucet = new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.014, 8, false), this._matDarkAccent);
        g.add(faucet);
      }
      this.homeGroup.add(g);
    };

    // --- ⑯ 主卧 Furniture ---
    addBed(cx(2660), cz(1420), 1.9, 2.1);
    addRounded(1.42, 0.34, 0.42, cx(2660), 0.17, cz(2820), this._matFurnAccent, 0.12, 0.035); // bed bench
    addArmchair(cx(660), cz(1620), 0.65); // West bay lounge chair
    addMesh(new THREE.CylinderGeometry(0.22, 0.22, 0.44, 20), cx(520), 0.22, cz(2220), this._matFurn);
    addPurifierTower("主卧", cx(1360), cz(3420), false);
    addDuctedAC("主卧", cx(4210), 2.30, cz(2050), -Math.PI / 2, 1.92, 0.40);

    // --- ⑬ ⑭ ⑮ 主卫 + ⑫ ⑰ 衣帽间 ---
    addToilet(cx(5460), cz(920), -Math.PI / 2); // ⑭ 主卫马桶（朝西）
    addVanity(cx(5775), cz(1850), 1.12, 0.48, 0, 1); // ⑬ 主卫洗手台
    addRounded(0.58, 2.05, 2.18, cx(4760), 1.025, cz(4080), this._matFurnAccent, 0.05, 0.02); // ⑫ 衣帽间西柜
    addRounded(0.56, 2.05, 1.24, cx(7100), 1.025, cz(4475), this._matFurnAccent, 0.05, 0.02); // ⑫ 衣帽间东南柜
    addRounded(1.42, 2.05, 0.44, cx(6665), 1.025, cz(3635), this._matFurnAccent, 0.05, 0.02); // ⑫ 东横向高柜
    addRounded(1.0, 0.06, 0.44, cx(6450), 0.74, cz(3190), this._matFurn, 0.05, 0.015);      // ⑰ 梳妆台桌面
    addChair(cx(6450), cz(2720), 0);

    // --- ⑱ 儿童房 Furniture ---
    addRounded(0.58, 2.05, 3.52, cx(7925), 1.025, cz(3280), this._matFurnAccent, 0.05, 0.02); // 儿童房西衣柜
    addBed(cx(9600), cz(2560), 1.56, 2.0);
    addDesk(cx(10150), cz(4780), 1.35, 0.58, []);
    addChair(cx(10050), cz(4220), 0);
    addRounded(0.52, 0.36, 2.18, cx(11440), 0.18, cz(2950), this._matFurnAccent, 0.06, 0.02); // 东飘窗座垫
    addPurifierTower("儿童房", cx(8560), cz(4620), true);
    addWallAC("儿童房", cx(9600), 1.98, cz(1535), 0);

    // --- ④ 书房 Furniture ---
    addDesk(cx(2660), cz(4480), 3.35, 0.64, [-0.82, 0.82]);
    addChair(cx(1840), cz(5080), Math.PI);
    addChair(cx(3480), cz(5080), Math.PI);
    addSofa(cx(3180), cz(6440), 2.05, 0.84, 2, Math.PI);
    addMesh(new THREE.CylinderGeometry(0.22, 0.22, 0.46, 20), cx(1860), 0.23, cz(6440), this._matFurnAccent);
    addRounded(0.48, 0.36, 2.05, cx(540), 0.18, cz(5435), this._matFurnAccent, 0.05, 0.02); // 书房西窗矮柜
    addPurifierTower("书房", cx(1360), cz(5520), false);
    addWallAC("书房", cx(2860), 1.98, cz(4220), 0);

    // --- ⑨ 中央储物柜 + ⑩ ⑪ 公卫 ---
    addRounded(1.36, 2.12, 0.8, cx(6780), 1.06, cz(6560), this._matFurnAccent, 0.05, 0.02); // ⑨ 中央储物柜
    addVanity(cx(8560), cz(6680), 1.72, 0.5, Math.PI, 2); // ⑩ 公卫干区双台盆
    addToilet(cx(10240), cz(6620), Math.PI);              // ⑪ 公卫马桶

    // --- ③ 客厅 Furniture ---
    const rug = addRounded(3.65, 0.016, 3.35, cx(3150), 0.013, cz(9550), this._matRug, 0.28, 0.005);
    rug.castShadow = false;
    addSofa(cx(3180), cz(7660), 3.25, 0.98, 3, 0);
    addRounded(0.86, 0.28, 0.52, cx(4360), 0.18, cz(8320), this._matFurn, 0.08, 0.03); // 沙发贵妃榻脚凳
    // Round marble centerpiece coffee table + nested side table
    addMesh(new THREE.CylinderGeometry(0.52, 0.52, 0.045, 32), cx(3060), 0.32, cz(9360), this._matFurn);
    addMesh(new THREE.CylinderGeometry(0.26, 0.3, 0.29, 24), cx(3060), 0.15, cz(9360), this._matFurnAccent);
    addMesh(new THREE.CylinderGeometry(0.3, 0.3, 0.04, 28), cx(2480), 0.38, cz(9180), this._matFurnAccent);
    addMesh(new THREE.CylinderGeometry(0.08, 0.12, 0.34, 16), cx(2480), 0.17, cz(9180), this._matFurnAccent);
    addArmchair(cx(1920), cz(10380), 0.72); // 西南休闲单椅
    addMesh(new THREE.CylinderGeometry(0.16, 0.16, 0.42, 18), cx(2140), 0.21, cz(10860), this._matFurn);
    addArmchair(cx(4360), cz(9420), -Math.PI / 2); // 东侧方单椅
    // Full-width 4.85m built-in TV console & wall TV
    addRounded(4.85, 0.38, 0.44, cx(3460), 0.21, cz(11460), this._matFurnAccent, 0.06, 0.025);
    addRounded(1.72, 0.92, 0.045, cx(3180), 0.98, cz(11660), this._matDarkAccent, 0.03, 0.01);
    // 4.0m south & 2.6m north slim architectural ceiling track channels + concealed West bulkhead ducted AC
    addMesh(new THREE.BoxGeometry(4.0, 0.018, 0.030), cx(3460), 2.40, cz(11190), this._matFurnAccent);
    addMesh(new THREE.BoxGeometry(2.6, 0.018, 0.030), cx(3180), 2.40, cz(7520), this._matFurnAccent);
    addDuctedAC("客厅", cx(1040), 2.30, cz(8680), Math.PI / 2, 2.18, 0.42);
    addRobotVacuum(cx(5480), cz(7620));

    // --- ⑤ 餐厅 + ⑥ 餐边柜 + ⑦ 厨房 ---
    addRounded(1.85, 0.06, 0.92, cx(7000), 0.72, cz(8750), this._matFurn, 0.12, 0.02); // 餐桌
    // Dining wave artistic chandelier sculpture
    const dWaveCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(cx(6320), 1.72, cz(8750)),
      new THREE.Vector3(cx(6660), 1.76, cz(8670)),
      new THREE.Vector3(cx(7000), 1.71, cz(8750)),
      new THREE.Vector3(cx(7340), 1.76, cz(8830)),
      new THREE.Vector3(cx(7680), 1.72, cz(8750)),
    ]);
    this.homeGroup.add(new THREE.Mesh(new THREE.TubeGeometry(dWaveCurve, 24, 0.016, 8, false), this._matFurn));
    for (const wx of [cx(6500), cx(7500)]) {
      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.68, 6), this._matDarkAccent);
      cord.position.set(wx, 2.06, cz(8750));
      this.homeGroup.add(cord);
    }
    const dLegGeo = new THREE.CylinderGeometry(0.028, 0.022, 0.7, 12);
    for (const [lx, lz] of [
      [cx(6220), cz(8420)], [cx(7780), cz(8420)],
      [cx(6220), cz(9080)], [cx(7780), cz(9080)],
    ]) {
      addMesh(dLegGeo, lx, 0.35, lz, this._matFurnAccent);
    }
    addRounded(1.22, 0.84, 0.92, cx(8540), 0.42, cz(8750), this._matFurn, 0.08, 0.028); // 岛台
    for (const dx of [cx(6560), cx(7440)]) {
      addChair(dx, cz(8060), 0);
      addChair(dx, cz(9440), Math.PI);
    }
    addMesh(new THREE.CylinderGeometry(0.15, 0.11, 0.24, 20), cx(8720), 0.95, cz(8750), this._matFurnAccent);
    const foliage = new THREE.Mesh(new THREE.IcosahedronGeometry(0.27, 2), this._matPlant);
    foliage.position.set(cx(8720), 1.24, cz(8750));
    foliage.castShadow = true;
    this.homeGroup.add(foliage);
    addRounded(2.68, 0.88, 0.44, cx(8720), 0.44, cz(10080), this._matFurnAccent, 0.05, 0.02); // ⑥ 餐边柜

    // ⑦ 厨房冰箱高柜 + 东水槽台 + 南灶台 + 西南备餐柜
    addRounded(1.82, 2.05, 0.62, cx(11160), 1.025, cz(7420), this._matFurnAccent, 0.05, 0.02);
    addRounded(0.64, 0.86, 3.05, cx(12520), 0.43, cz(8700), this._matFurn, 0.06, 0.025);
    addRounded(2.15, 0.86, 0.64, cx(11480), 0.43, cz(9980), this._matFurn, 0.06, 0.025);
    addRounded(0.68, 0.88, 0.56, cx(10560), 0.44, cz(9980), this._matFurnAccent, 0.05, 0.02);
    addRounded(0.64, 0.024, 0.44, cx(11680), 0.87, cz(9980), this._matDarkAccent, 0.04, 0.008); // 双眼灶台
    for (const bx of [cx(11520), cx(11840)]) {
      const burner = new THREE.Mesh(new THREE.RingGeometry(0.065, 0.09, 20), this._matFurn);
      burner.rotation.x = -Math.PI / 2;
      burner.position.set(bx, 0.885, cz(9980));
      this.homeGroup.add(burner);
    }
    addRounded(0.46, 0.03, 0.54, cx(12500), 0.865, cz(8680), this._matFurnAccent, 0.06, 0.01); // 东侧水槽
    const kCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(cx(12720), 0.86, cz(8680)),
      new THREE.Vector3(cx(12700), 1.12, cz(8680)),
      new THREE.Vector3(cx(12560), 1.16, cz(8680)),
      new THREE.Vector3(cx(12500), 1.08, cz(8680)),
    ]);
    this.homeGroup.add(new THREE.Mesh(new THREE.TubeGeometry(kCurve, 12, 0.015, 8, false), this._matDarkAccent));

    // --- ② 玄关走廊 + ⑧ 生活阳台 ---
    addRounded(3.38, 2.05, 0.46, cx(9280), 1.025, cz(10680), this._matFurnAccent, 0.14, 0.02); // 玄关北鞋柜 ⑨
    addRounded(2.38, 2.05, 0.5, cx(9800), 1.025, cz(12240), this._matFurnAccent, 0.05, 0.02);  // 玄关南储物柜 ⑨
    addRounded(0.64, 0.88, 0.62, cx(11480), 0.44, cz(13350), this._matFurnAccent, 0.05, 0.02); // ⑧ 洗衣烘干一体机
    addVanity(cx(12240), cz(13420), 0.72, 0.52, Math.PI, 1); // ⑧ 阳台洗手池

    // 4. Build Real 3D Light Fixtures (PointLight + Emissive Shade + Soft Floor Light Pool!)
    this._buildLightFixtures();

    // 5. Build Floor-Heating Warm Thermal Glow Planes + Real 6-Loop CAD Spiral PEX Pipes + Invisible Room Hit Zones
    this._buildRoomZones();
    this._buildHeatingPipes();

    // 6. Build Autonomous Cream-and-Ginger 3D Pet Cat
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
    const bulbMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xffb347,
      emissiveIntensity: 0,
      roughness: 0.25,
    });

    let pointLight = null;
    if (style === "floor") {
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
    } else if (style === "pendant") {
      const cordH = Math.max(0.1, 2.40 - y);
      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, cordH, 8), this._matDarkAccent);
      cord.position.set(x, y + cordH / 2, z);
      group.add(cord);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.038, 0.035, 14), this._matDarkAccent);
      cap.position.set(x, y + 0.02, z);
      group.add(cap);
      const shade = new THREE.Mesh(new THREE.SphereGeometry(0.085, 18, 14), bulbMat);
      shade.scale.set(1.1, 0.9, 1.1);
      shade.position.set(x, y - 0.04, z);
      group.add(shade);
    } else if (style === "track") {
      const tLen = spec.stripLen || 0.78;
      const trackHolder = new THREE.Group();
      trackHolder.position.set(x, y, z);
      trackHolder.rotation.y = ry;
      const housing = new THREE.Mesh(new THREE.BoxGeometry(tLen, 0.045, 0.068), this._matDarkAccent);
      trackHolder.add(housing);
      const ledBar = new THREE.Mesh(new THREE.BoxGeometry(Math.max(0.2, tLen - 0.06), 0.025, 0.052), bulbMat);
      ledBar.position.y = -0.018;
      trackHolder.add(ledBar);
      group.add(trackHolder);
    } else if (style === "strip") {
      const sLen = spec.stripLen || 2.8;
      const stripBar = new THREE.Mesh(new THREE.BoxGeometry(sLen, 0.028, 0.045), bulbMat);
      stripBar.position.set(x, y, z);
      stripBar.rotation.y = ry;
      group.add(stripBar);
    } else {
      // spot, spot_pair, spot_quad
      const offsets =
        style === "spot_quad"
          ? [[-0.45, -0.45], [0.45, -0.45], [-0.45, 0.45], [0.45, 0.45]]
          : style === "spot_pair"
          ? [[-0.36, 0], [0.36, 0]]
          : [[0, 0]];
      const sub = new THREE.Group();
      sub.position.set(x, y, z);
      sub.rotation.y = ry;
      const bezelGeo = new THREE.CylinderGeometry(0.068, 0.068, 0.022, 16);
      const coreGeo = new THREE.CylinderGeometry(0.048, 0.052, 0.03, 14);
      for (const [ox, oz] of offsets) {
        const bezel = new THREE.Mesh(bezelGeo, this._matDarkAccent);
        bezel.position.set(ox, 0.008, oz);
        sub.add(bezel);
        const core = new THREE.Mesh(coreGeo, bulbMat);
        core.position.set(ox, 0, oz);
        sub.add(core);
      }
      group.add(sub);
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
    const poolRadius = spec.poolRadius || 1.8;
    const poolW = style === "strip" ? Math.max(poolRadius * 2, spec.stripLen || 2.8) : poolRadius * 2;
    const poolD = style === "strip" ? poolRadius * 1.4 : poolRadius * 2;
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(poolW, poolD), poolMat);
    pool.rotation.x = -Math.PI / 2;
    pool.rotation.z = ry;
    pool.position.set(...spec.floorPos);
    pool.renderOrder = 5;
    group.add(pool);

    this.homeGroup.add(group);
    const node = { spec: { ...spec, style }, group, bulbMat, pointLight, poolMat };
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
          color: 0xf97316,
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

      // Lit-Room Glowing Crystal-Lantern Enclosure (true CAD stepped walls + FrontSide offset to eliminate Z-fighting!)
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

        for (const [x1m, z1m, x2m, z2m] of room.litWalls) {
          const x1 = cx(x1m);
          const z1 = cz(z1m);
          const x2 = cx(x2m);
          const z2 = cz(z2m);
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

  // Exact 6-Loop Rounded-Corner Neat Parallel CAD Radiant Heating Network + Flowing Thermal Stream
  _buildHeatingPipes() {
    const yPipe = 0.045;
    const mfX = 2.85;
    const mfZ = -1.715;

    // Non-overlapping orthogonal spiral builder supporting 5 corner entries for zero hallway crossings
    const makeCleanSpiral = (l, t, r, b, step = 0.25, entryMode = "BR_WEST", leadPts = []) => {
      const pts = [];
      const push = (x, z) => {
        const last = pts[pts.length - 1];
        if (last && Math.abs(last.x - x) < 0.005 && Math.abs(last.z - z) < 0.005) return;
        pts.push(new THREE.Vector3(x, yPipe, z));
      };
      for (const [x, z] of leadPts) push(x, z);

      let xl = l;
      let xt = t;
      let xr = r;
      let xb = b;
      let guard = 0;
      while (xr - xl >= step * 1.1 && xb - xt >= step * 1.1 && guard < 12) {
        if (entryMode === "BR_WEST") {
          push(xl, xb);
          push(xl, xt);
          push(xr, xt);
          push(xr, xb - step);
        } else if (entryMode === "SE_CCW") {
          push(xr, xt);
          push(xl, xt);
          push(xl, xb);
          push(xr - step, xb);
        } else if (entryMode === "NE_CW") {
          push(xr, xb);
          push(xl, xb);
          push(xl, xt);
          push(xr - step, xt);
        } else if (entryMode === "SW_CW") {
          push(xl, xt);
          push(xr, xt);
          push(xr, xb);
          push(xl + step, xb);
        } else {
          // "NW_CCW": enter (xl, xt) moving South
          push(xl, xb);
          push(xr, xb);
          push(xr, xt);
          push(xl + step, xt);
        }
        xl += step;
        xt += step;
        xr -= step;
        xb -= step;
        guard += 1;
      }
      return pts;
    };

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
        color: 0xff9500,
        transparent: true,
        opacity: 0,
        blending: THREE.NormalBlending,
        toneMapped: false,
        depthTest: false,
        depthWrite: false,
      });

      for (const pts of loops) {
        const smoothPts = roundOrthogonalPath(pts, 0.115, 10);
        const coreGeo = createSmoothPipeGeo(smoothPts, 0.0115, 8, 4.6);
        const core = new THREE.Mesh(coreGeo, mat);
        core.renderOrder = 6;
        group.add(core);

        const xray = new THREE.Mesh(coreGeo, xrayMat);
        xray.renderOrder = 6;
        group.add(xray);

        const flowSolid = new THREE.Mesh(coreGeo, flowSolidMat);
        flowSolid.renderOrder = 7;
        group.add(flowSolid);

        const flowXray = new THREE.Mesh(coreGeo, flowXrayMat);
        flowXray.renderOrder = 7;
        group.add(flowXray);

        const flowHaloGeo = createSmoothPipeGeo(smoothPts, 0.024, 8, 4.6);
        const flowHalo = new THREE.Mesh(flowHaloGeo, flowHaloMat);
        flowHalo.renderOrder = 6;
        group.add(flowHalo);
      }
      this.homeGroup.add(group);
      this._heatPipes[roomId] = { group, mat, xrayMat, flowSolidMat, flowXrayMat, flowHaloMat, mode: "off" };
    };

    // Loop 1: 主卧 (90m) — Master Bedroom + Walk-in Closet (zero-crossing parallel CAD trunks)
    addRoomPipes("主卧", [
      makeCleanSpiral(-1.12, -4.65, -0.52, -2.02, 0.22, "SW_CW", [
        [2.7, mfZ],
        [2.7, -1.58],
        [-1.12, -1.58],
        [-1.12, -2.02],
      ]),
      makeCleanSpiral(-5.32, -6.46, -2.42, -3.32, 0.25, "BR_WEST", [
        [2.76, mfZ],
        [2.76, -1.49],
        [-1.24, -1.49],
        [-1.24, -4.48],
        [-2.2, -4.48],
        [-2.2, -3.32],
        [-2.42, -3.32],
      ]),
    ]);

    // Loop 2: 儿童房 (44m) — Kids Room straight north via doorway from 6-way manifold
    addRoomPipes("儿童房", [
      makeCleanSpiral(1.86, -5.26, 4.24, -2.14, 0.25, "SE_CCW", [
        [2.64, mfZ],
        [2.64, -1.92],
        [4.24, -1.92],
        [4.24, -2.14],
      ]),
    ]);

    // Loop 3: 书房 (56m) — Study Room via neat parallel corridor trunk & doorway
    addRoomPipes("书房", [
      makeCleanSpiral(-5.32, -2.56, -1.74, -0.32, 0.24, "BR_WEST", [
        [2.82, mfZ],
        [2.82, -1.39],
        [-1.52, -1.39],
        [-1.52, -0.32],
        [-1.74, -0.32],
      ]),
    ]);

    // Loops 4, 5, 6: 客厅西 (71m) + 客厅中 (77m) + 玄关支路 + 餐厅 (66m) — strictly parallel nested trunks!
    addRoomPipes("客厅", [
      makeCleanSpiral(-5.34, 0.52, -3.28, 4.38, 0.25, "NE_CW", [
        [2.88, mfZ],
        [2.88, -1.29],
        [-1.12, -1.29],
        [-1.12, 0.28],
        [-3.28, 0.28],
        [-3.28, 0.52],
      ]),
      makeCleanSpiral(-3.0, 0.52, -1.0, 4.38, 0.25, "NE_CW", [
        [2.94, mfZ],
        [2.94, -1.19],
        [-1.0, -1.19],
        [-1.0, 0.52],
      ]),
      [
        [3.0, mfZ],
        [3.0, -1.09],
        [-0.86, -1.09],
        [-0.86, 4.08],
        [1.05, 4.08],
        [1.05, 4.3],
        [3.85, 4.3],
        [3.85, 4.58],
        [2.18, 4.58],
        [2.18, 4.86],
        [3.85, 4.86],
      ].map(([x, z]) => new THREE.Vector3(x, yPipe, z)),
      makeCleanSpiral(-0.42, 0.52, 3.24, 2.78, 0.25, "NW_CCW", [
        [3.06, mfZ],
        [3.06, -0.99],
        [-0.72, -0.99],
        [-0.72, 0.52],
        [-0.42, 0.52],
      ]),
    ]);

    // Compact 3D 6-Way Manifold Box (6路分集水器 mounted neatly on 儿童房/客卫 wall)
    const mf = new THREE.Group();
    mf.position.set(mfX, 0.38, mfZ);
    mf.visible = false;
    const mfBodyMat = new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.72 });
    const mfBox = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.11, 0.10), mfBodyMat);
    mf.add(mfBox);
    for (let i = 0; i < 6; i++) {
      const rx = -0.19 + i * 0.076;
      const riser = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.36, 8), mfBodyMat);
      riser.position.set(rx, -0.18, 0);
      mf.add(riser);
    }
    this.homeGroup.add(mf);
    this._manifoldGroup = mf;
  }

  // -------------------------------------------------------------------------
  // Sculptural Cream-and-Ginger Bicolor 3D Pet Cat + Autonomous Navigation
  // -------------------------------------------------------------------------

  _buildCat() {
    this._matCatCream = new THREE.MeshStandardMaterial({
      color: 0xfff7ed,
      emissive: 0xffe8cc,
      emissiveIntensity: 0.16,
      roughness: 0.70,
      metalness: 0.02,
    });
    this._matCatGinger = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xd97706,
      emissiveIntensity: 0.16,
      roughness: 0.68,
      metalness: 0.02,
    });
    this._matCatPink = new THREE.MeshStandardMaterial({
      color: 0xfda4af,
      emissive: 0xfb7185,
      emissiveIntensity: 0.12,
      roughness: 0.65,
      metalness: 0.0,
    });
    this._matCatEye = new THREE.MeshStandardMaterial({
      color: 0x1c1917,
      roughness: 0.16,
      metalness: 0.10,
    });
    this._matCatCollar = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.15,
      roughness: 0.45,
      metalness: 0.08,
    });
    this._matCatBell = new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      emissive: 0xd97706,
      emissiveIntensity: 0.18,
      roughness: 0.30,
      metalness: 0.35,
    });
    this._matCatEyeHighlight = new THREE.MeshBasicMaterial({ color: 0xffffff });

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
    const shadowMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.60), shadowMat);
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

    // Cream torso capsule oriented along +Z (forward)
    const torsoGeo = new THREE.CapsuleGeometry(0.088, 0.19, 10, 18);
    torsoGeo.rotateX(Math.PI / 2);
    addPart(torsoGeo, this._matCatCream, torsoPivot, 0, 0, 0, 1.04, 0.96, 1.0);
    // Soft puffy chest & ginger saddle/rump patches
    addPart(new THREE.SphereGeometry(0.084, 16, 14), this._matCatCream, torsoPivot, 0, 0.010, 0.105, 1.0, 0.95, 0.95);
    addPart(new THREE.SphereGeometry(0.082, 16, 14), this._matCatGinger, torsoPivot, 0, 0.038, -0.015, 1.02, 0.60, 1.26);
    addPart(new THREE.SphereGeometry(0.068, 14, 12), this._matCatGinger, torsoPivot, 0, 0.026, -0.105, 1.0, 0.72, 1.05);

    // Sky-blue collar + golden bell
    addPart(new THREE.TorusGeometry(0.064, 0.013, 10, 22), this._matCatCollar, torsoPivot, 0, 0.044, 0.132, 1.02, 1.0, 1.0, 0.92, 0, 0);
    addPart(new THREE.SphereGeometry(0.019, 12, 10), this._matCatBell, torsoPivot, 0, -0.008, 0.178);

    // Head Pivot
    const headPivot = new THREE.Group();
    headPivot.position.set(0, 0.078, 0.158);
    torsoPivot.add(headPivot);

    addPart(new THREE.SphereGeometry(0.098, 20, 18), this._matCatCream, headPivot, 0, 0, 0, 1.08, 0.96, 0.98);
    // Bicolor ginger forehead cap patches leaving an inverted-V white blaze
    for (const side of [-1, 1]) {
      addPart(
        new THREE.SphereGeometry(0.072, 16, 14),
        this._matCatGinger,
        headPivot,
        side * 0.038,
        0.040,
        -0.008,
        0.86,
        0.72,
        0.92,
        -0.18,
        0,
        side * -0.26
      );
      // Plump muzzle puff
      addPart(new THREE.SphereGeometry(0.030, 12, 10), this._matCatCream, headPivot, side * 0.022, -0.020, 0.082, 1.05, 0.88, 0.92);
      // Glossy dark eye + tiny catchlight
      addPart(new THREE.SphereGeometry(0.016, 12, 10), this._matCatEye, headPivot, side * 0.044, 0.014, 0.080, 0.95, 1.15, 0.65);
      const glint = new THREE.Mesh(new THREE.SphereGeometry(0.0052, 8, 8), this._matCatEyeHighlight);
      glint.position.set(side * 0.047, 0.020, 0.089);
      headPivot.add(glint);
    }
    // Pink nose
    addPart(new THREE.SphereGeometry(0.015, 10, 8), this._matCatPink, headPivot, 0, -0.008, 0.098, 1.25, 0.85, 0.72);

    // Pointed ginger ears with inner pink triangles
    const createEar = (side) => {
      const ear = new THREE.Group();
      ear.position.set(side * 0.058, 0.076, -0.006);
      ear.rotation.set(0.14, side * 0.16, side * -0.24);
      addPart(new THREE.ConeGeometry(0.036, 0.068, 12), this._matCatGinger, ear, 0, 0.024, 0, 1.0, 1.0, 0.65);
      addPart(new THREE.ConeGeometry(0.021, 0.046, 10), this._matCatPink, ear, 0, 0.020, 0.009, 1.0, 1.0, 0.45);
      headPivot.add(ear);
      return ear;
    };
    const earL = createEar(-1);
    const earR = createEar(1);

    // Upright S-curved ginger tail with cream tip puff
    const tailPivot = new THREE.Group();
    tailPivot.position.set(0, 0.042, -0.165);
    torsoPivot.add(tailPivot);

    const tailCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0.048, -0.068),
      new THREE.Vector3(0, 0.148, -0.106),
      new THREE.Vector3(0, 0.228, -0.088),
      new THREE.Vector3(0, 0.255, -0.145),
    ]);
    addPart(new THREE.TubeGeometry(tailCurve, 18, 0.024, 10, false), this._matCatGinger, tailPivot);
    addPart(new THREE.SphereGeometry(0.027, 12, 10), this._matCatCream, tailPivot, 0, 0.255, -0.145);

    // 4 Cream legs + cute rounded white paws resting cleanly at y = 0
    const legGeo = new THREE.CapsuleGeometry(0.026, 0.082, 6, 12);
    const pawGeo = new THREE.SphereGeometry(0.028, 12, 10);
    const createLeg = (x, z) => {
      const leg = new THREE.Group();
      leg.position.set(x, 0.135, z);
      addPart(legGeo, this._matCatCream, leg, 0, -0.065, 0);
      addPart(pawGeo, this._matCatCream, leg, 0, -0.115, 0.012, 1.05, 0.72, 1.25);
      rig.add(leg);
      return leg;
    };
    const legFL = createLeg(-0.054, 0.105);
    const legFR = createLeg(0.054, 0.105);
    const legBL = createLeg(-0.058, -0.105);
    const legBR = createLeg(0.058, -0.105);

    this.homeGroup.add(root);

    this._cat = {
      root,
      shadowMesh,
      shadowMat,
      rig,
      torsoPivot,
      headPivot,
      earL,
      earR,
      tailPivot,
      legs: { fl: legFL, fr: legFR, bl: legBL, br: legBR },
      nodeId: "L_SOFA_M",
      state: "walk", // "walk" | "sit" | "loaf"
      dwellLeft: 0,
      walkDist: 0,
      walkTotalLen: 1,
      walkSamples: [],
      walkCumLen: [0],
      targetNodeId: "L_CENTER_S",
      yaw: 0.72,
      stridePhase: 0,
      pose: {
        bodyY: 0.165,
        bodyRx: 0,
        bodyRz: 0,
        bodyScaleY: 1,
        headY: 0.078,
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
    this._startCatRoute(["L_SOFA_M", "L_GAP", "L_EAST_N", "L_EAST_S", "L_CENTER_S"]);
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

    let targetYaw = cat.yaw;
    let bodyRoll = 0;
    let walkingSpeed = 0;

    if (cat.state === "walk") {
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
        if (wp && wp.zone === "living" && wp.cozy && Math.random() < 0.56) {
          cat.state = "loaf";
          cat.dwellLeft = 3.5 + Math.random() * 3.3;
        } else {
          cat.state = "sit";
          cat.dwellLeft = (wp?.zone === "living" ? 2.2 : 1.4) + Math.random() * 2.4;
        }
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

    // Solve target pose for walk / sit / loaf & damp smoothly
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
      dst.headY = 0.078;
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

    // Subtle playful ear flicks during idle observation
    const twitch = Math.pow(Math.max(0, Math.sin(elapsed * 3.7)), 14) * 0.18;
    cat.earL.rotation.z = 0.24 + twitch;
    cat.earR.rotation.z = -0.24 - twitch * 0.4;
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
    const catEmissive = id === "night" ? 0.22 : id === "sunset" ? 0.16 : 0.10;
    if (this._matCatCream) this._matCatCream.emissiveIntensity = catEmissive;
    if (this._matCatGinger) this._matCatGinger.emissiveIntensity = catEmissive;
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
  }

  resetCamera() {
    this._zoomedRoomId = null;
    this._camDst.theta = OVERVIEW_CAMERA.theta;
    this._camDst.phi = OVERVIEW_CAMERA.phi;
    this._camDst.radius = OVERVIEW_CAMERA.radius;
    this._camDst.target.set(...OVERVIEW_CAMERA.target);
  }

  updateState(fpState, layer = "all") {
    this._latestFpState = fpState;
    this._layer = layer;
    if (!fpState) return;

    const preset = ATMOSPHERE_PRESETS[this._atmosphereId] || ATMOSPHERE_PRESETS.night;
    const showLights = layer === "all" || layer === "lights";
    const showHeat = layer === "all" || layer === "heating";
    const showAir = layer === "all" || layer === "air";

    // Reset all fixture lights & room lantern cubes first
    for (const node of Object.values(this._fixtureNodes)) {
      if (node.pointLight) node.pointLight.intensity = 0;
      node.bulbMat.emissiveIntensity = 0;
      node.poolMat.opacity = 0;
    }
    for (const box of Object.values(this._roomLitBoxes)) {
      box.group.visible = false;
      box.wallGlowMat.opacity = 0;
      box.rimMat.opacity = 0;
      box.floorMat.opacity = 0;
      box.fillLight.intensity = 0;
    }

    // Apply live HA lights + accumulate per-room blended color & intensity for glowing lantern rooms!
    const roomLightAcc = {};
    if (showLights) {
      for (const f of fpState.fixtures || []) {
        const node = this._ensureFixtureNode(f);
        if (!node || !f.light?.available || !f.light?.is_on) continue;
        const rgb = f.rgb || [255, 204, 128];
        const color = new THREE.Color(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255);
        const bri = Math.max(0.28, Math.min(1, (f.light.brightness_pct || 75) / 100));

        if (node.pointLight) {
          node.pointLight.color.copy(color);
          node.pointLight.intensity = (node.spec.baseIntensity || 2.3) * bri * preset.lightBoost;
        }
        node.bulbMat.emissive.copy(color);
        node.bulbMat.emissiveIntensity = 1.85 * bri;
        node.poolMat.color.copy(color);
        node.poolMat.opacity = Math.min(0.42, 0.28 * bri * preset.lightBoost);

        const roomId = node.spec.room;
        if (roomId) {
          if (!roomLightAcc[roomId]) {
            roomLightAcc[roomId] = { r: 0, g: 0, b: 0, w: 0, maxBri: 0 };
          }
          const acc = roomLightAcc[roomId];
          acc.r += rgb[0] * bri;
          acc.g += rgb[1] * bri;
          acc.b += rgb[2] * bri;
          acc.w += bri;
          acc.maxBri = Math.max(acc.maxBri, bri);
        }
      }

      // Also catch any room lights from fpState.rooms (even if not in FIXTURE_3D_SPECS)
      for (const room of fpState.rooms || []) {
        if (room.lightsOn > 0 && !roomLightAcc[room.id]) {
          const onLight = (room.lights || []).find((l) => l.is_on);
          const bri = Math.max(0.35, Math.min(1, (onLight?.brightness_pct || 75) / 100));
          roomLightAcc[room.id] = { r: 255 * bri, g: 204 * bri, b: 128 * bri, w: bri, maxBri: bri };
        }
      }

      // Light up each active room's frosted-glass lantern enclosure (golden walls + crisp luminous rim!)
      const lBoost = preset.lanternBoost ?? 0.6;
      for (const [roomId, acc] of Object.entries(roomLightAcc)) {
        const box = this._roomLitBoxes[roomId];
        if (!box || acc.w <= 0) continue;
        // Preserve vivid RGB lights, while warming white/neutral lamps to Xiaomi golden-amber crystal glow!
        const rawR = acc.r / acc.w;
        const rawG = acc.g / acc.w;
        const rawB = acc.b / acc.w;
        const sat = (Math.max(rawR, rawG, rawB) - Math.min(rawR, rawG, rawB)) / Math.max(1, Math.max(rawR, rawG, rawB));
        const warmMix = sat < 0.35 ? 0.55 : 0.14;
        const r = Math.min(255, rawR * (1 - warmMix) + 255 * warmMix);
        const g = Math.min(255, rawG * (1 - warmMix) + 198 * warmMix);
        const b = Math.min(255, rawB * (1 - warmMix) + 106 * warmMix);
        const wallColor = new THREE.Color(r / 255, g / 255, b / 255);
        const rimColor = new THREE.Color(
          Math.min(1, (r / 255) * 0.78 + 0.22),
          Math.min(1, (g / 255) * 0.78 + 0.16),
          Math.min(1, (b / 255) * 0.78 + 0.04)
        );
        const strength = Math.max(0.55, Math.min(1, acc.maxBri)) * lBoost;

        box.group.visible = true;
        box.wallGlowMat.color.copy(wallColor);
        box.wallGlowMat.opacity = Math.min(0.68, 0.56 * strength);
        box.rimMat.color.copy(rimColor);
        box.rimMat.opacity = Math.min(0.98, 0.96 * strength);
        box.floorMat.color.copy(wallColor);
        box.floorMat.opacity = Math.min(0.46, 0.36 * strength);
        box.fillLight.color.copy(wallColor);
        box.fillLight.intensity = 5.4 * strength;
      }
    }

    const isHeatLayer = layer === "heating";
    if (this._manifoldGroup) {
      this._manifoldGroup.visible = isHeatLayer;
    }

    // Apply live floor heating, 6-loop CAD radiant pipes, air purifiers & wall AC breeze per room
    for (const room of fpState.rooms || []) {
      const heat = this._heatMeshes[room.id];
      if (heat) {
        const showStandbyHeat = isHeatLayer && room.thermOn;
        heat.active = Boolean(showHeat && (room.isHeating || showStandbyHeat));
        heat.mat.color.setHex(room.isHeating ? 0xf97316 : 0x17cea9);
        if (!heat.active) heat.mat.opacity = 0;
      }
      const pipe = this._heatPipes[room.id];
      if (pipe) {
        pipe.group.visible = isHeatLayer;
        if (isHeatLayer) {
          if (room.isHeating) {
            pipe.mode = "heating";
            pipe.mat.opacity = 0;
            pipe.xrayMat.opacity = 0;
            pipe.flowSolidMat.opacity = 0.20;
            pipe.flowXrayMat.opacity = 0.42;
            pipe.flowHaloMat.opacity = 0.12;
          } else if (room.thermOn) {
            pipe.mode = "standby";
            pipe.mat.color.setHex(0x17cea9);
            pipe.mat.opacity = 0.18;
            pipe.xrayMat.color.setHex(0x17cea9);
            pipe.xrayMat.opacity = 0.22;
            pipe.flowSolidMat.opacity = 0;
            pipe.flowXrayMat.opacity = 0;
            pipe.flowHaloMat.opacity = 0;
          } else {
            pipe.mode = "off";
            pipe.mat.color.setHex(0x6495c9);
            pipe.mat.opacity = 0.08;
            pipe.xrayMat.color.setHex(0x6495c9);
            pipe.xrayMat.opacity = 0.10;
            pipe.flowSolidMat.opacity = 0;
            pipe.flowXrayMat.opacity = 0;
            pipe.flowHaloMat.opacity = 0;
          }
        }
      }
      const pur = this._purifierRings[room.id];
      if (pur) {
        pur.active = Boolean(showAir && (room.purifierOn || room.needsVentilation));
        pur.warn = Boolean(room.needsVentilation);
        if (!pur.active) {
          for (const r of pur.rings) r.material.opacity = 0;
          if (pur.plumeMat) pur.plumeMat.opacity = 0;
        }
      }
      const acNode = this._acUnits[room.id];
      if (acNode) {
        const acOn = Boolean((showHeat || showAir) && room.acOn);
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
    this.onProject({ rooms, purifiers, acs, fixtures });
  }

  _startLoop() {
    const tick = () => {
      if (this._disposed) return;
      this._raf = requestAnimationFrame(tick);
      const dt = this._clock.getDelta();
      const elapsed = this._clock.elapsedTime;

      this._updateCamera(dt);
      this._updateCat(Math.min(dt, 0.1), elapsed);

      // Animate floor heating warm breathing pulse & 6-loop CAD radiant pipe thermal glow!
      const isHeatLayer = this._layer === "heating";
      const heatPulse = (isHeatLayer ? 0.36 : 0.24) + (isHeatLayer ? 0.14 : 0.10) * Math.sin(elapsed * 2.0);
      for (const h of Object.values(this._heatMeshes)) {
        if (h.active) h.mat.opacity = heatPulse;
      }
      if (isHeatLayer) {
        const nextOff = ((this._pipeFlowTex?.offset.x || 0) - dt * 0.45) % 1;
        if (this._pipeFlowTex) this._pipeFlowTex.offset.x = nextOff;
        if (this._pipeFlowHaloTex) this._pipeFlowHaloTex.offset.x = nextOff;
      }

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
    this._disposed = true;
    if (this._raf) cancelAnimationFrame(this._raf);
    if (this._cleanupListeners) this._cleanupListeners();
    this.renderer.dispose();
    if (this.canvas && this.canvas.parentNode) {
      this.canvas.parentNode.removeChild(this.canvas);
    }
  }
}
