import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "../custom_components/ihome/frontend/three.module.min.js";
import {
  HEATING_MANIFOLD,
  IHome3DScene,
  buildHeatingCoil,
  buildHeatingLoopPaths,
} from "../custom_components/ihome/frontend/ihome-3d.js";

function assertOrthogonal(points) {
  for (const [i, point] of points.entries()) {
    assert.equal(point.length, 2);
    assert.ok(point.every(Number.isFinite), `finite point ${i}`);
    if (!i) continue;
    const prev = points[i - 1];
    assert.notDeepEqual(prev, point, `no zero-length segment ${i}`);
    assert.ok(prev[0] === point[0] || prev[1] === point[1], `orthogonal segment ${i}: ${prev} → ${point}`);
  }
}

function crosses(a, b, c, d) {
  const inside = (value, low, high) => value > Math.min(low, high) + 1e-6 && value < Math.max(low, high) - 1e-6;
  if (a[0] === b[0] && c[1] === d[1]) {
    return inside(a[0], c[0], d[0]) && inside(c[1], a[1], b[1]);
  }
  if (a[1] === b[1] && c[0] === d[0]) return crosses(c, d, a, b);
  const overlap = (a1, a2, b1, b2) =>
    Math.min(Math.max(a1, a2), Math.max(b1, b2)) - Math.max(Math.min(a1, a2), Math.min(b1, b2)) > 1e-6;
  if (a[0] === b[0] && c[0] === d[0] && a[0] === c[0]) return overlap(a[1], b[1], c[1], d[1]);
  if (a[1] === b[1] && c[1] === d[1] && a[1] === c[1]) return overlap(a[0], b[0], c[0], d[0]);
  return false;
}

test("four fictional circuits cover the equal demo rooms", () => {
  const loops = buildHeatingLoopPaths();
  assert.equal(loops.length, 4);
  assert.deepEqual(loops.map(({ id, roomId, zones }) => [id, roomId, zones]), [
    ["living-demo", "客厅", ["客厅"]],
    ["master-demo", "主卧", ["主卧"]],
    ["kids-demo", "儿童房", ["儿童房"]],
    ["study-demo", "书房", ["书房"]],
  ]);
  for (const loop of loops) {
    const west = ["客厅", "主卧"].includes(loop.roomId);
    const north = ["主卧", "儿童房"].includes(loop.roomId);
    for (const [x, z] of loop.coil) {
      assert.ok(x >= (west ? -5 : 0) && x <= (west ? 0 : 5));
      assert.ok(z >= (north ? -4 : 0) && z <= (north ? 0 : 4));
    }
  }
});

test("every exact supply → coil → return endpoint joins its own paired header ports", () => {
  const loops = buildHeatingLoopPaths();
  const ports = new Set();
  for (const loop of loops) {
    assert.deepEqual(loop.supply[0], loop.supplyPort);
    assert.deepEqual(loop.supply.at(-1), loop.coil[0]);
    assert.deepEqual(loop.coil.at(-1), loop.return[0]);
    assert.deepEqual(loop.return.at(-1), loop.returnPort);
    assert.deepEqual(loop.points[0], loop.supplyPort);
    assert.deepEqual(loop.points.at(-1), loop.returnPort);
    assert.equal(loop.supplyPort[1], HEATING_MANIFOLD.supplyZ);
    assert.equal(loop.returnPort[1], HEATING_MANIFOLD.returnZ);
    assert.equal(loop.supplyPort[0], loop.returnPort[0]);
    assert.notDeepEqual(loop.supplyPort, loop.returnPort);
    for (const port of [loop.supplyPort, loop.returnPort]) {
      assert.ok(!ports.has(JSON.stringify(port)), "each circuit has a distinct port");
      ports.add(JSON.stringify(port));
    }
    assert.equal(loop.points.length, loop.supply.length + loop.coil.length + loop.return.length - 2);
    assertOrthogonal(loop.supply);
    assertOrthogonal(loop.coil);
    assertOrthogonal(loop.return);
    assertOrthogonal(loop.points);
  }
  assert.equal(ports.size, 8);
});

test("room coils and complete routes do not cross themselves", () => {
  for (const loop of buildHeatingLoopPaths()) {
    for (let i = 1; i < loop.points.length; i++) {
      for (let j = i + 2; j < loop.points.length; j++) {
        assert.ok(!crosses(loop.points[i - 1], loop.points[i], loop.points[j - 1], loop.points[j]), `${loop.id}: segments ${i} and ${j}`);
      }
    }
  }
});

test("interleaved coil returns to entry edge without a stranded central endpoint", () => {
  for (const entry of ["SW", "SE", "NW", "NE"]) {
    const coil = buildHeatingCoil(-3, -5, -1, -1, 0.25, entry);
    assertOrthogonal(coil);
    assert.equal(coil[0][1], coil.at(-1)[1]);
    assert.equal(Math.abs(coil[0][0] - coil.at(-1)[0]), 0.25);
    assert.ok(coil.every(([x, z]) => x >= -3 && x <= -1 && z >= -5 && z <= -1));
  }
});

test("builder produces fresh deterministic data on every call", () => {
  const expected = buildHeatingLoopPaths();
  const modified = buildHeatingLoopPaths();
  modified[0].points[0][0] = 999;
  modified[0].zones.push("test");
  assert.deepEqual(buildHeatingLoopPaths(), expected);
});

test("renderer makes finite continuous pipe meshes and eight header risers", () => {
  const oldDocument = globalThis.document;
  const texts = [];
  globalThis.document = {
    createElement: () => ({ getContext: () => ({ fillText: (text) => texts.push(text) }) }),
  };
  try {
    const scene = Object.create(IHome3DScene.prototype);
    scene.homeGroup = new THREE.Group();
    scene._heatPipes = {};
    scene._pipeFlowTex = new THREE.Texture();
    scene._pipeFlowHaloTex = new THREE.Texture();
    scene._buildHeatingPipes();
    assert.deepEqual(texts, []);
    assert.equal(scene._manifoldGroup.children.some((child) => child.isSprite || child.geometry?.type === "ConeGeometry"), false, "no supply/return labels or arrowheads");
    assert.equal(scene._manifoldGroup.visible, false);
    const risers = scene._manifoldGroup.children.filter((child) =>
      child.geometry?.type === "CylinderGeometry" && child.geometry.parameters.radiusTop === 0.0115);
    assert.equal(risers.length, 8);
    const headers = scene._manifoldGroup.children.filter((child) =>
      child.geometry?.type === "CylinderGeometry" && child.geometry.parameters.radiusTop === 0.028);
    assert.equal(headers.length, 2);
    assert.equal(headers[0].position.z, HEATING_MANIFOLD.supplyZ);
    assert.equal(headers[1].position.z, HEATING_MANIFOLD.returnZ);
    const meshesPerCircuit = 5;
    for (const [roomId, circuitCount] of [["主卧", 1], ["儿童房", 1], ["书房", 1], ["客厅", 1]]) {
      const pipe = scene._heatPipes[roomId];
      assert.equal(pipe.mode, "off");
      assert.equal(pipe.group.children.length, meshesPerCircuit * circuitCount);
      assert.equal(pipe.flowSolidMat.map, scene._pipeFlowTex, "existing moving orange texture retained");
      for (const mesh of pipe.group.children) {
        for (const attribute of Object.values(mesh.geometry.attributes)) {
          assert.ok(attribute.array.every(Number.isFinite));
        }
        assert.equal(mesh.geometry.attributes.color.count, mesh.geometry.attributes.position.count);
      }
    }
  } finally {
    globalThis.document = oldDocument;
  }
});

test("fictional pavilion builds finite geometry, generic air models and weather effects", () => {
  const oldDocument = globalThis.document;
  globalThis.document = {
    createElement: () => ({ getContext: () => ({ strokeText() {}, fillText() {} }) }),
  };
  try {
    const scene = Object.create(IHome3DScene.prototype);
    Object.assign(scene, {
      scene: new THREE.Scene(), _catSleepOverride: false,
      _roomHitMeshes: [], _heatMeshes: {}, _heatPipes: {}, _roomLitBoxes: {},
      _purifierRings: {}, _acUnits: {}, _fixtureNodes: {}, _fixtureLightPool: [],
      _glowTexture: new THREE.Texture(), _sunPatchTex: new THREE.Texture(),
      _frostedRoughTex: new THREE.Texture(), _wallGlowTexture: new THREE.Texture(),
      _roomFloorTexture: new THREE.Texture(), _acBreezeTex: new THREE.Texture(),
      _pipeFlowTex: new THREE.Texture(), _pipeFlowHaloTex: new THREE.Texture(),
      _sunShaftTex: new THREE.Texture(), _skyTextures: {},
    });
    scene._initLighting();
    scene._buildApartmentGeometry();
    scene._initWeatherParticles();
    for (const atmosphere of ["night", "rain", "sunny", "sunset"]) scene.setAtmosphere(atmosphere);
    assert.equal(scene._roomHitMeshes.length, 4);
    assert.equal(Object.keys(scene._acUnits).length, 4);
    assert.equal(Object.keys(scene._purifierRings).length, 4);
    assert.ok(scene._cat.walkTotalLen > 0, "initial cat route uses existing demo nodes");
    scene.scene.traverse((node) => {
      assert.ok(node.position.toArray().every(Number.isFinite));
      for (const attr of Object.values(node.geometry?.attributes || {})) {
        assert.ok(attr.array.every(Number.isFinite));
      }
    });
  } finally {
    globalThis.document = oldDocument;
  }
});
