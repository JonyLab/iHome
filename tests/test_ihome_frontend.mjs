import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const CARD_PATH = path.resolve(
  import.meta.dirname,
  "../custom_components/ihome/frontend/ihome-cards.js"
);
const CARD_SOURCE = fs.readFileSync(CARD_PATH, "utf8");
// All fixtures below are synthetic; numeric model IDs use reserved example values.

function loadInSandbox() {
  const registry = new Map();
  const customCards = [];
  const pushedPaths = [];
  const dispatchedEvents = [];

  class FakeClassList {
    constructor() {
      this._set = new Set();
    }
    add(...cls) {
      for (const c of cls) this._set.add(c);
    }
    remove(...cls) {
      for (const c of cls) this._set.delete(c);
    }
    toggle(c, f) {
      if (f === undefined) {
        if (this._set.has(c)) {
          this._set.delete(c);
          return false;
        }
        this._set.add(c);
        return true;
      }
      if (f) this._set.add(c);
      else this._set.delete(c);
      return Boolean(f);
    }
    contains(c) {
      return this._set.has(c);
    }
  }

  function createMockStyle() {
    const props = new Map();
    return {
      cssText: "",
      overflow: "",
      display: "",
      background: "",
      backgroundColor: "",
      getPropertyValue(k) {
        return props.get(k) || "";
      },
      setProperty(k, v) {
        if (v === "" || v === null || v === undefined) props.delete(k);
        else props.set(k, String(v));
      },
      removeProperty(k) {
        props.delete(k);
      },
    };
  }

  class FakeElement {
    constructor(classes = []) {
      this.id = "";
      this.style = createMockStyle();
      this.dataset = {};
      this.attrs = {};
      this.children = [];
      this.parentNode = null;
      this.isConnected = false;
      this.hidden = false;
      this.classList = new FakeClassList();
      for (const c of classes) this.classList.add(c);
      this._html = "";
      this.shadowRoot = new FakeShadowRoot(this);
    }
    setAttribute(k, v) {
      this.attrs[k] = String(v);
    }
    getAttribute(k) {
      return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null;
    }
    removeAttribute(k) {
      delete this.attrs[k];
    }
    set className(val) {
      this.classList = new FakeClassList();
      for (const c of String(val || "").split(/\s+/).filter(Boolean)) {
        this.classList.add(c);
      }
    }
    get className() {
      return Array.from(this.classList._set).join(" ");
    }
    set innerHTML(val) {
      this._html = String(val || "");
      this.children = [];
      const classRe = /class="([^"]+)"/g;
      let m;
      while ((m = classRe.exec(this._html)) !== null) {
        const el = new FakeElement(m[1].split(/\s+/).filter(Boolean));
        el.parentNode = this;
        this.children.push(el);
      }
    }
    get innerHTML() {
      return this._html;
    }
    attachShadow() {
      return this.shadowRoot;
    }
    appendChild(el) {
      if (el.parentNode && el.parentNode !== this && Array.isArray(el.parentNode.children)) {
        el.parentNode.children = el.parentNode.children.filter((c) => c !== el);
      }
      el.parentNode = this;
      this.children.push(el);
      return el;
    }
    insertBefore(el, ref) {
      if (el.parentNode && el.parentNode !== this && Array.isArray(el.parentNode.children)) {
        el.parentNode.children = el.parentNode.children.filter((c) => c !== el);
      }
      el.parentNode = this;
      const idx = this.children.indexOf(ref);
      if (idx >= 0) this.children.splice(idx, 0, el);
      else this.children.push(el);
      return el;
    }
    remove() {
      if (this.parentNode && Array.isArray(this.parentNode.children)) {
        this.parentNode.children = this.parentNode.children.filter((c) => c !== this);
      }
      if (bodyElements.get(this.id) === this) {
        bodyElements.delete(this.id);
      }
      this.parentNode = null;
      this.isConnected = false;
    }
    querySelector(sel) {
      if (sel.startsWith(".")) {
        const cls = sel.slice(1);
        for (const c of this.children) {
          if (c.classList.contains(cls)) return c;
          const nested = c.querySelector(sel);
          if (nested) return nested;
        }
      }
      return null;
    }
    querySelectorAll() {
      return [];
    }
    addEventListener() {}
    removeEventListener() {}
    dispatchEvent() {}
  }

  class FakeShadowRoot {
    constructor(host) {
      this.host = host;
      this._html = "";
      this.children = [];
    }
    set innerHTML(val) {
      this._html = String(val || "");
      this.children = [];
      const classRe = /class="([^"]+)"/g;
      let m;
      while ((m = classRe.exec(this._html)) !== null) {
        const el = new FakeElement(m[1].split(/\s+/).filter(Boolean));
        el.parentNode = this;
        this.children.push(el);
      }
    }
    get innerHTML() {
      return this._html;
    }
    querySelector(sel) {
      if (sel.startsWith(".")) {
        const cls = sel.slice(1);
        for (const c of this.children) {
          if (c.classList.contains(cls)) return c;
          const nested = c.querySelector(sel);
          if (nested) return nested;
        }
      }
      return null;
    }
    querySelectorAll() {
      return [];
    }
  }

  const bodyElements = new Map();
  let injectedStyle = null;
  const fakeHuiRootShadow = {
    getElementById: (id) => (injectedStyle && injectedStyle.id === id ? injectedStyle : null),
    appendChild(el) {
      el.remove = () => {
        if (injectedStyle === el) injectedStyle = null;
      };
      injectedStyle = el;
    },
  };
  const fakeHaTree = {
    style: createMockStyle(),
    shadowRoot: {
      querySelector: () => ({
        shadowRoot: {
          querySelector: () => ({
            shadowRoot: {
              querySelector: () => ({ shadowRoot: fakeHuiRootShadow }),
            },
          }),
        },
      }),
    },
  };
  const headMetas = [];
  const sandbox = {
    console: { info() {}, warn() {} },
    HTMLElement: FakeElement,
    Event: class Event {
      constructor(type) {
        this.type = type;
      }
    },
    CustomEvent: class CustomEvent {
      constructor(type, init) {
        this.type = type;
        this.detail = init?.detail;
      }
    },
    customElements: {
      get: (t) => registry.get(t),
      define: (t, c) => registry.set(t, c),
    },
    document: {
      documentElement: { style: createMockStyle() },
      head: {
        appendChild(el) {
          el.parentNode = this;
          headMetas.push(el);
        },
      },
      body: {
        style: createMockStyle(),
        classList: { contains: () => false },
        appendChild(el) {
          if (el.id) bodyElements.set(el.id, el);
          el.isConnected = true;
        },
      },
      getElementById: (id) => bodyElements.get(id) || null,
      createElement: () => new FakeElement(),
      // Simulates HA Shadow DOM where light-DOM querySelector finds home-assistant root but NOT nested ihome-navbar
      querySelector: (sel) => (sel === "home-assistant" ? fakeHaTree : null),
      querySelectorAll: (sel) => (sel === 'meta[name="theme-color"]' ? headMetas : []),
    },
    window: {
      customCards,
      _listeners: new Map(),
      location: { pathname: "/lovelace/air", search: "" },
      history: {
        pushState(_s, _t, url) {
          pushedPaths.push(url);
          sandbox.window.location.pathname = url;
        },
      },
      dispatchEvent(ev) {
        dispatchedEvents.push(ev.type);
        const handlers = this._listeners.get(ev.type);
        if (handlers) {
          for (const fn of handlers) fn(ev);
        }
      },
      addEventListener(type, fn) {
        if (!this._listeners.has(type)) this._listeners.set(type, new Set());
        this._listeners.get(type).add(fn);
      },
      removeEventListener(type, fn) {
        this._listeners.get(type)?.delete(fn);
      },
    },
    Date,
    Math,
    Number,
    String,
    Array,
    Object,
    Map,
    Set,
    setTimeout,
    clearTimeout,
  };
  sandbox.window.window = sandbox.window;
  vm.runInNewContext(CARD_SOURCE, sandbox);
  return {
    hooks: sandbox.window.__IHOME_TEST_HOOKS__,
    registry,
    customCards,
    pushedPaths,
    dispatchedEvents,
    window: sandbox.window,
    document: sandbox.document,
    getPortal: () => bodyElements.get("ihome-navbar-portal") || null,
    getFsPortal: () => bodyElements.get("ihome-fullscreen-portal") || null,
    getHiddenTopStyle: () => injectedStyle,
  };
}

test("registers ihome-floorplan-card, ihome-light-card, ihome-ac-card, and ihome-navbar custom elements", () => {
  const { hooks, registry, customCards } = loadInSandbox();
  assert.equal(hooks.CARD_VERSION, "1.2.30");
  assert.equal(hooks.DEFAULT_ROUTES.length, 6);
  assert.equal(hooks.DEFAULT_ROUTES[0].id, "home");
  assert.deepEqual({ ...hooks.DEFAULT_ROUTES[2] }, { id: "ac", label: "空调", icon: "ac", url: "/lovelace/ac" });
  assert.ok(registry.has("ihome-floorplan-card"));
  assert.ok(registry.has("ihome-light-card"));
  assert.ok(registry.has("ihome-ac-card"));
  assert.ok(registry.has("ihome-navbar"));
  assert.deepEqual(
    customCards.map((c) => c.type),
    ["ihome-floorplan-card", "ihome-light-card", "ihome-ac-card", "ihome-navbar"]
  );
});

test("maps 3D floorplan fixtures and merges itherm, iair, ihome, and person states", () => {
  const { hooks } = loadInSandbox();
  const fp = hooks.resolveFloorplanState({
    states: {
      "person.alex": { state: "home", attributes: { friendly_name: "Alex" } },
      // Real HA translates iTherm's overview sensor entity_id (not hardcoded sensor.itherm_overview!)
      "sensor.quan_wu_di_nuan_gai_lan": {
        attributes: {
          itherm_overview: true,
          average_current_temperature: 21.5,
          heating_rooms: 1,
          rooms: [{ entity_id: "climate.living", room_name: "客厅", is_on: true, is_heating: true, current_temperature: 21.5, target_temperature: 23 }],
        },
      },
      "sensor.iair_overview": {
        attributes: {
          max_pm25: 49,
          running_purifiers: 1,
          rooms: [{ room_id: "zhu_wo", room_name: "主卧", has_purifier: true, is_on: true, pm25: 49, co2: 1050, needs_ventilation: true }],
        },
      },
      "sensor.ihome_lights_overview": {
        attributes: {
          on_lights: 2,
          lights: [
            { entity_id: "light.yeelink_cn_10000001_color2_s_2_light", name: "落地灯", area: "客厅", available: true, is_on: true, brightness_pct: 75 },
            { entity_id: "light.yeelink_cn_10000004_lamp4_s_2_light", name: "台灯", area: "儿童房", available: true, is_on: true, brightness_pct: 80 },
          ],
        },
      },
    },
  });
  assert.equal(fp.people.length, 1);
  assert.equal(fp.people[0].is_home, true);
  assert.equal(fp.fixtures.length, 2);
  const living = fp.rooms.find((r) => r.id === "客厅");
  const master = fp.rooms.find((r) => r.id === "主卧");
  assert.equal(living.isHeating, true);
  assert.equal(living.lightsOn, 1);
  assert.equal(master.needsVentilation, true);
  assert.equal(hooks.computeRoomCameraTransform, undefined);
});

test("resolves live bottom tab badges and matches active HA Lovelace routes", () => {
  const { hooks } = loadInSandbox();
  const routes = [
    { id: "heating", url: "/lovelace/default_view" },
    { id: "air", url: "/lovelace/air" },
    { id: "lights", url: "/lovelace/lights" },
    { id: "more", url: "/lovelace/more" },
  ];
  assert.equal(hooks.matchActiveRoute("/lovelace", routes), "heating");
  assert.equal(hooks.matchActiveRoute("/lovelace/air", routes), "air");
  assert.equal(hooks.matchActiveRoute("/lovelace/lights/", routes), "lights");

  const hass = {
    states: {
      "sensor.itherm_overview": { attributes: { heating_rooms: 2, active_rooms: 3 } },
      "climate.living_ac": { state: "cool", attributes: { friendly_name: "客厅空调", hvac_modes: ["off", "cool", "heat"] } },
      "sensor.iair_overview": { attributes: { running_purifiers: 1, any_alert: true } },
      "sensor.ihome_lights_overview": { attributes: { on_lights: 2 } },
    },
  };
  assert.equal(hooks.resolveTabBadge(hass, "heating").color, "#f97316");
  assert.equal(hooks.resolveTabBadge(hass, "ac").count, 1);
  assert.equal(hooks.resolveTabBadge(hass, "air").color, "#f59e0b");
  assert.equal(hooks.resolveTabBadge(hass, "lights").count, 2);
});

test("navbar navigates via pushState + location-changed and light card filters indicators", () => {
  const { hooks, registry, pushedPaths, dispatchedEvents } = loadInSandbox();
  const Navbar = registry.get("ihome-navbar");
  const nav = new Navbar();
  nav.setConfig({});
  nav._navigate({ id: "lights", url: "/lovelace/lights" });
  assert.deepEqual(pushedPaths, ["/lovelace/lights"]);
  assert.deepEqual(dispatchedEvents, ["location-changed"]);

  const vmModel = hooks.resolveLightsViewModel(
    {
      states: {
        "light.lemesh_track": { state: "on", attributes: { friendly_name: "磁吸轨道灯", brightness: 200 } },
        "light.cam_indicator_light": { state: "on", attributes: { friendly_name: "摄像头 指示灯" } },
      },
    },
    {}
  );
  assert.equal(vmModel.lights.length, 1);
  assert.equal(vmModel.lights[0].entity_id, "light.lemesh_track");
});

test("portal navbar survives HA view switches inside Shadow DOM without disappearing", async () => {
  const { registry, getPortal, getHiddenTopStyle } = loadInSandbox();
  const Navbar = registry.get("ihome-navbar");
  const navView1 = new Navbar();
  navView1.setConfig({});
  navView1.connectedCallback();
  assert.ok(getHiddenTopStyle()?.textContent?.includes("sl-tab-group"));

  const navView2 = new Navbar();
  navView2.setConfig({});
  navView2.connectedCallback();

  // Old view unmounts while new view is mounted (inside HA Shadow DOM where querySelector returns null)
  navView1.disconnectedCallback();
  await new Promise((r) => setTimeout(r, 110));
  assert.ok(getPortal()?.shadowRoot?.innerHTML.includes("ihome-nav-dock"));
  assert.ok(getHiddenTopStyle());

  // Leaving dashboard completely (no mounted navbars) cleans up portal AND restores top tabs
  navView2.disconnectedCallback();
  await new Promise((r) => setTimeout(r, 110));
  assert.equal(getPortal()?.shadowRoot?.innerHTML, "");
  assert.equal(getHiddenTopStyle(), null);
});

test("floorplan defaults to fullscreen on home view with bottom navbar visible, and exits on route change or user shrink", async () => {
  const { registry, window, document, getPortal, getFsPortal } = loadInSandbox();
  window.location.pathname = "/lovelace/default_view";

  const Navbar = registry.get("ihome-navbar");
  const nav = new Navbar();
  nav.setConfig({});
  nav.isConnected = true;
  nav.connectedCallback();

  const Floorplan = registry.get("ihome-floorplan-card");
  const fp = new Floorplan();
  assert.equal(Floorplan.getStubConfig().default_fullscreen, true);
  fp._init3D = () => {};
  fp.setConfig({});
  fp.isConnected = true;
  fp.connectedCallback();

  // Automatically enters fullscreen with collapsed layer pill and keeps bottom navbar above it (z-index: 10005)
  assert.equal(fp._isFullscreen, true);
  assert.equal(fp._fsDrawerCollapsed, true);
  const fsPortal = getFsPortal();
  assert.ok(fsPortal);
  assert.ok(fsPortal.shadowRoot.querySelector(".fp-fs-shell").classList.contains("has-navbar"));
  assert.ok(getPortal().style.cssText.includes("z-index:10005"));
  assert.ok(!fp.shadowRoot.innerHTML.includes("toggle-view-mode"));
  assert.ok(!fp.shadowRoot.innerHTML.includes("fp-25d-layer"));
  assert.ok(!fsPortal.shadowRoot.innerHTML.includes("toggle-view-mode"));
  assert.ok(!fsPortal.shadowRoot.innerHTML.includes("fp-25d-layer"));

  // Syncs iOS Companion App native status bar CSS vars & theme-update message to match active fullscreen sky
  const externalMessages = [];
  const fakeHass = {
    themes: { darkMode: true },
    states: {},
    auth: { external: { fireMessage: (msg) => externalMessages.push(msg) } },
  };
  fp.hass = fakeHass;
  fp._atmosphereOverride = "rain";
  fp._render();
  assert.equal(document.documentElement.style.getPropertyValue("--app-header-background-color"), "#4a627d");
  assert.ok(externalMessages.some((m) => m.type === "theme-update"));

  fp._atmosphereOverride = "sunny";
  fp._render();
  assert.equal(document.documentElement.style.getPropertyValue("--app-header-background-color"), "#3f89a6");
  assert.ok(document.getElementById("ihome-status-bar-style")?.textContent?.includes("--app-header-background-color: #3f89a6 !important"));
  // Even if HA theme engine overwrites inline header variable, next hass update immediately re-locks sunny color
  document.documentElement.style.setProperty("--app-header-background-color", "#f1f3f6");
  fp.hass = { ...fakeHass };
  assert.equal(document.documentElement.style.getPropertyValue("--app-header-background-color"), "#3f89a6");
  const msgCountBeforeExit = externalMessages.length;

  // Navigating away via bottom navbar exits fullscreen, restores status bar color, removes lock style, and fires theme-update
  nav._navigate({ id: "heating", url: "/lovelace/heating" });
  assert.equal(fp._isFullscreen, false);
  assert.equal(getFsPortal(), null);
  assert.equal(getPortal().style.cssText, "");
  assert.equal(document.getElementById("ihome-status-bar-style"), null);
  assert.equal(document.documentElement.style.getPropertyValue("--app-header-background-color"), "");
  assert.ok(externalMessages.length > msgCountBeforeExit);

  // Returning to home view automatically restores fullscreen and re-syncs sky status bar color
  nav._navigate({ id: "home", url: "/lovelace/default_view" });
  assert.equal(fp._isFullscreen, true);
  assert.ok(getFsPortal());
  assert.equal(document.documentElement.style.getPropertyValue("--app-header-background-color"), "#3f89a6");

  // User shrinking back to card view stays in card mode across hass updates and restores status bar
  fp._setFullscreen(false, { userInitiated: true });
  assert.equal(fp._isFullscreen, false);
  assert.equal(document.documentElement.style.getPropertyValue("--app-header-background-color"), "");
  fp.hass = { states: {} };
  assert.equal(fp._isFullscreen, false);

  fp.disconnectedCallback();
  nav.disconnectedCallback();
  await new Promise((r) => setTimeout(r, 110));
});

test("3D pet cat waypoint graph is fully connected and weighted toward living room", async () => {
  const {
    CAT_WAYPOINTS,
    CAT_EDGES,
    findCatShortestPath,
    getCatGroundY,
    isCatSleepHour,
    normalizeLayerFlags,
  } = await import("../custom_components/ihome/frontend/ihome-3d.js");
  const allIds = Object.keys(CAT_WAYPOINTS);
  const livingIds = allIds.filter((id) => CAT_WAYPOINTS[id].zone === "living");
  const otherIds = allIds.filter((id) => CAT_WAYPOINTS[id].zone === "other");
  assert.ok(livingIds.length >= 2);
  assert.ok(otherIds.length >= 3);

  for (const [a, b] of CAT_EDGES) {
    assert.ok(CAT_WAYPOINTS[a], `Missing edge start node: ${a}`);
    assert.ok(CAT_WAYPOINTS[b], `Missing edge end node: ${b}`);
  }

  for (const id of allIds) {
    const path = findCatShortestPath("L_SOFA_M", id);
    if (id === "L_SOFA_M") {
      assert.deepEqual(path, ["L_SOFA_M"]);
    } else {
      assert.ok(path.length >= 2, `Expected path from L_SOFA_M to ${id}`);
      assert.equal(path[0], "L_SOFA_M");
      assert.equal(path[path.length - 1], id);
    }
  }

  // The invented demo uses a flat floor, not a private furniture/rug footprint.
  assert.equal(getCatGroundY(-2.5, 2), 0);
  assert.equal(getCatGroundY(2.5, -2), 0);

  // Night sleep schedule (22:00 through 06:59)
  assert.equal(isCatSleepHour(22), true);
  assert.equal(isCatSleepHour(23), true);
  assert.equal(isCatSleepHour(0), true);
  assert.equal(isCatSleepHour(6), true);
  assert.equal(isCatSleepHour(7), false);
  assert.equal(isCatSleepHour(14), false);
  assert.equal(isCatSleepHour(21), false);

  // Layer flag normalization
  assert.deepEqual(normalizeLayerFlags({ lights: false, heating: true, air: false }), {
    lights: false,
    heating: true,
    air: false,
  });
  assert.deepEqual(normalizeLayerFlags("none"), { lights: false, heating: false, air: false });
});

test("merges duplicate sensors and maps generic fixtures into fictional demo rooms", () => {
  const { hooks } = loadInSandbox();
  const demoLights = [
    { entity_id: "light.demo_living", name: "示例落地灯", area: "客厅", available: true, is_on: true },
    { entity_id: "light.demo_master", name: "示例吊灯", area: "主卧", available: true, is_on: false },
    { entity_id: "light.demo_study", name: "示例灯带", area: "书房", available: true, is_on: true },
    { entity_id: "light.demo_kids", name: "示例台灯", area: "儿童房", available: false, is_on: false },
    { entity_id: "light.demo_garage", name: "车库照明", area: "车库", available: true, is_on: true },
  ];
  const hass = { states: {
    "sensor.ihome_old": { attributes: { entry_id: "old", lights: [demoLights[0]] } },
    "sensor.ihome_demo": { attributes: { entry_id: "demo", lights: demoLights } },
  } };
  const fp = hooks.resolveFloorplanState(hass);
  assert.equal(fp.totalLights, 5, "unsupported rooms remain controllable in lighting card");
  assert.equal(fp.fixtures.length, 4, "only demo rooms gain invented 3D coordinates");
  assert.equal(fp.rooms.length, 4);
  assert.equal(new Set(fp.fixtures.map((f) => f.id)).size, 4);
  const byId = Object.fromEntries(fp.fixtures.map((f) => [f.id, f]));
  assert.equal(byId["light.demo_living"].style, "floor");
  assert.equal(byId["light.demo_master"].style, "pendant");
  assert.equal(byId["light.demo_study"].style, "strip");
  assert.equal(byId["light.demo_kids"].style, "desk");
  assert.equal(byId["light.demo_kids"].light.available, false);
  assert.deepEqual(Array.from(byId["light.demo_living"].pos), [-2.5, 1.5, 2]);
  assert.equal(fp.rooms.find((r) => r.id === "客厅").lightsOn, 1);
  const vm = hooks.resolveLightsViewModel(hass, {});
  assert.equal(vm.lights.find((l) => l.entity_id === "light.demo_garage").area, "车库");
  // No device-specific ID alters the demo lattice.
  const alias = hooks.resolveLightFixtureSpec({ ...demoLights[0], entity_id: "light.any_other" });
  assert.deepEqual(Array.from(alias.pos), Array.from(byId["light.demo_living"].pos));
});

test("top-right layer checkboxes filter lights, floor heating, and air in both overview and zoomed views", () => {
  const { registry } = loadInSandbox();
  const Floorplan = registry.get("ihome-floorplan-card");
  const fp = new Floorplan();
  const pushedLayers = [];
  fp._init3D = () => {};
  fp._scene3d = {
    setAtmosphere() {},
    updateState(_state, layers) {
      pushedLayers.push(layers);
    },
    focusRoom() {},
    resetCamera() {},
    resize() {},
    dispose() {},
  };
  fp.setConfig({ default_fullscreen: false });
  fp._stageEl.querySelector = (sel) =>
    (sel.startsWith(".") ? fp.shadowRoot.children.find((c) => c.classList.contains(sel.slice(1))) : null) || null;
  fp.isConnected = true;
  fp.connectedCallback();
  fp.hass = {
    themes: { darkMode: true },
    states: {
      "sensor.itherm_overview": {
        attributes: {
          itherm_overview: true,
          average_current_temperature: 22.0,
          rooms: [
            { entity_id: "climate.living_floor", room_name: "客厅", is_on: true, is_heating: true, current_temperature: 22.0, target_temperature: 24.0 },
          ],
        },
      },
      "sensor.iair_overview": {
        attributes: {
          iair_overview: true,
          max_pm25: 18,
          rooms: [
            { room_id: "master", room_name: "主卧", has_purifier: true, is_on: true, pm25: 18, co2: 640 },
          ],
        },
      },
      "sensor.ihome_lights_overview": {
        attributes: {
          ihome_overview: true,
          lights: [
            { entity_id: "light.ci_xi_deng_01", name: "磁吸灯01", area: "客厅", available: true, is_on: true, brightness_pct: 80 },
            { entity_id: "light.diao_deng_1", name: "吊灯", area: "客厅", available: true, is_on: true, brightness_pct: 90 },
          ],
          acs: [
            { entity_id: "climate.living_ac", area: "客厅", name: "客厅空调", available: true, is_on: true, hvac_mode: "cool", target_temperature: 24 },
          ],
        },
      },
      "climate.living_ac": {
        state: "cool",
        attributes: { friendly_name: "客厅空调", temperature: 24, hvac_modes: ["off", "cool", "heat"] },
      },
    },
  };

  const hudSlot = fp.shadowRoot.querySelector(".fp-hud-slot");
  const overlaySlot = fp.shadowRoot.querySelector(".fp-overlay-slot");
  const drawerSlot = fp.shadowRoot.querySelector(".fp-drawer-slot");

  // Top-right checkboxes replace bottom/top segment tabs and default to all 4 checked
  assert.ok(hudSlot.innerHTML.includes("fp-layer-checks"));
  assert.ok(!fp.shadowRoot.querySelector(".fp-controls-slot").innerHTML.includes("layer-seg"));
  assert.ok(hudSlot.innerHTML.includes('data-layer="lights" data-accent="lights" role="checkbox" aria-checked="true"'));
  assert.ok(hudSlot.innerHTML.includes('data-layer="heating" data-accent="heating" role="checkbox" aria-checked="true"'));
  assert.ok(hudSlot.innerHTML.includes('data-layer="air" data-accent="air" role="checkbox" aria-checked="true"'));
  assert.ok(hudSlot.innerHTML.includes('data-layer="controls" data-accent="controls" role="checkbox" aria-checked="true"'));

  // All checked in overview shows purifier, AC, and heating badges
  assert.ok(overlaySlot.innerHTML.includes("data-proj-purifier"));
  assert.ok(overlaySlot.innerHTML.includes("data-proj-ac"));
  assert.ok(overlaySlot.innerHTML.includes("data-proj-room"));

  // Uncheck 控制 -> pure 3D mode: hides mood bar, stage overlays & drawer while 3D layers stay enabled
  fp._layers = { lights: true, heating: true, air: true, controls: false };
  fp._render();
  assert.ok(hudSlot.innerHTML.includes('data-layer="controls" data-accent="controls" role="checkbox" aria-checked="false"'));
  assert.ok(!hudSlot.innerHTML.includes("fp-mood-bar"));
  assert.equal(overlaySlot.innerHTML, "");
  assert.equal(drawerSlot.innerHTML, "");
  fp._zoomedRoomId = "客厅";
  fp._render();
  assert.equal(overlaySlot.innerHTML, "");
  assert.ok(!overlaySlot.innerHTML.includes("data-proj-fixture"));
  assert.equal(pushedLayers[pushedLayers.length - 1].lights, true);

  // Restore 控制 and check collapsible top-right bar + collapsible card drawer
  fp._zoomedRoomId = null;
  fp._layers = { lights: true, heating: true, air: true, controls: true };
  fp._cardDrawerCollapsed = true;
  fp._hudCollapsed = true;
  fp._render();
  assert.ok(hudSlot.innerHTML.includes("fp-hud-unfold-btn"));
  assert.ok(!hudSlot.innerHTML.includes("fp-layer-checks"));
  assert.ok(drawerSlot.innerHTML.includes("fp-card-drawer-bar"));
  assert.ok(!drawerSlot.innerHTML.includes("room-drawer"));
  // Restore controls & zoomed 客厅 with lights ON -> per-light toggle rings & AC/heating rings shown alongside drawer light chips
  fp._cardDrawerCollapsed = false;
  fp._hudCollapsed = false;
  fp._zoomedRoomId = "客厅";
  fp._render();
  assert.ok(overlaySlot.innerHTML.includes('data-proj-fixture="1"'));
  assert.ok(overlaySlot.innerHTML.includes('data-fp-action="toggle-light"'));
  assert.ok(overlaySlot.innerHTML.includes('data-eid="light.ci_xi_deng_01"'));
  assert.ok(overlaySlot.innerHTML.includes('data-eid="light.diao_deng_1"'));
  assert.ok(overlaySlot.innerHTML.includes("data-proj-ac"));
  assert.ok(overlaySlot.innerHTML.includes("data-proj-room"));
  assert.ok(drawerSlot.innerHTML.includes("light-chips"));
  fp._zoomedRoomId = null;

  // Uncheck 灯光 -> hidden in overview AND zoomed room view
  fp._layers = { lights: false, heating: true, air: true, controls: true };
  fp._render();
  assert.ok(hudSlot.innerHTML.includes('data-layer="lights" data-accent="lights" role="checkbox" aria-checked="false"'));
  assert.ok(!drawerSlot.innerHTML.includes("light-chips"));
  fp._zoomedRoomId = "客厅";
  fp._render();
  assert.ok(!overlaySlot.innerHTML.includes("data-proj-fixture"));
  assert.ok(overlaySlot.innerHTML.includes("data-proj-ac"));
  assert.ok(overlaySlot.innerHTML.includes("data-proj-room"));

  // Uncheck 地暖 -> heating badge & drawer control vanish in both zoomed & overview
  fp._layers = { lights: false, heating: false, air: true, controls: true };
  fp._render();
  assert.ok(!overlaySlot.innerHTML.includes("data-proj-room"));
  assert.ok(!drawerSlot.innerHTML.includes("therm-power"));
  assert.ok(overlaySlot.innerHTML.includes("data-proj-ac"));
  fp._zoomedRoomId = null;
  fp._render();
  assert.ok(!overlaySlot.innerHTML.includes("data-proj-room"));
  assert.ok(overlaySlot.innerHTML.includes("data-proj-purifier"));

  // Uncheck all layer toggles -> both overview and zoomed render zero overlays & empty-layer drawer hint
  fp._layers = { lights: false, heating: false, air: false, controls: true };
  fp._render();
  assert.equal(overlaySlot.innerHTML, "");
  assert.ok(drawerSlot.innerHTML.includes("已在右上角隐藏灯光、地暖与空气图层"));
  fp._zoomedRoomId = "客厅";
  fp._render();
  assert.equal(overlaySlot.innerHTML, "");
  assert.deepEqual(pushedLayers[pushedLayers.length - 1], { lights: false, heating: false, air: false, controls: true });
});

test("ihome-3d.js projects fixture anchors while keeping ceiling fixture hardware hidden", () => {
  const scenePath = path.resolve(
    import.meta.dirname,
    "../custom_components/ihome/frontend/ihome-3d.js"
  );
  const sceneSource = fs.readFileSync(scenePath, "utf8");
  assert.ok(sceneSource.includes("node.group.visible = node.isFurnitureLamp ? showLights : false;"));
  assert.ok(sceneSource.includes("fixtures[id] = projectPoint("));
});

test("3D floorplan lights ignore RGB green/blue colors and keep unified warm glow across Kelvin range", async () => {
  const { hooks } = loadInSandbox();
  const { normalizeWarm3DRgb } = await import("../custom_components/ihome/frontend/ihome-3d.js");

  // Floor lamp in RGB green mode must still resolve to signature warm gold in 3D view
  const rgbFloorRgb = hooks.getFloorplanLightRgb({
    is_on: true,
    color_mode: "rgb",
    rgb_color: [36, 212, 162],
    color_temp_kelvin: null,
  });
  assert.deepEqual(Array.from(rgbFloorRgb), [246, 182, 58]);
  assert.ok(rgbFloorRgb[0] > rgbFloorRgb[1] && rgbFloorRgb[1] > rgbFloorRgb[2]);

  // Across full 1700K..6500K range, 3D floorplan palette stays warm amber -> champagne ivory (never green/cyan)
  for (const k of [1700, 2700, 3500, 4800, 5500, 6500]) {
    const [r, g, b] = hooks.getFloorplanLightRgb({ is_on: true, color_temp_kelvin: k });
    assert.ok(r >= 245 && r > g && g > b, `Expected warm R>G>B for ${k}K, got [${r},${g},${b}]`);
  }

  // Mid-range Kelvin accent passes through warm ivory instead of yellow+blue green
  const ivory = hooks.kelvinToAccentRgb(4900);
  assert.ok(ivory[0] >= ivory[1] && ivory[1] > ivory[2], `Expected warm ivory at 4900K, got [${ivory.join(",")}]`);

  // End-to-end resolveFloorplanState + ihome-3d normalizeWarm3DRgb guard against greenish RGB states
  const fp = hooks.resolveFloorplanState({
    states: {
      "light.yeelink_cn_10000001_color2_s_2_light": {
        state: "on",
        attributes: {
          friendly_name: "客厅 示例落地灯",
          supported_color_modes: ["color_temp", "rgb"],
          color_mode: "rgb",
          rgb_color: [36, 212, 162],
          brightness: 204,
        },
      },
    },
  });
  assert.equal(fp.fixtures.length, 1);
  assert.deepEqual(Array.from(fp.fixtures[0].rgb), [246, 182, 58]);
  assert.deepEqual(normalizeWarm3DRgb([36, 212, 162]), [246, 182, 58]);
});

test("sunny and sunset sky textures hold flat status-bar color across top 8% with zero sun-glow seam", async () => {
  const { ATMOSPHERE_PRESETS, sampleSkyPixelRgb } = await import(
    "../custom_components/ihome/frontend/ihome-3d.js"
  );

  for (const [id, expectedTop] of [
    ["sunny", [63, 137, 166]],
    ["sunset", [99, 69, 37]],
  ]) {
    const preset = ATMOSPHERE_PRESETS[id];
    for (const v of [0, 0.04, 0.08]) {
      for (const u of [0, 0.16, 0.5, 0.95]) {
        assert.deepEqual(
          sampleSkyPixelRgb(preset.skyStops, preset.skySunGlow, u, v),
          expectedTop,
          `Expected seamless top sky color for ${id} at u=${u}, v=${v}`
        );
      }
    }
  }

  // Solar bloom still warms the sky below the feathered top anchor band (at u=0.16, v=0.24)
  const sunnyPreset = ATMOSPHERE_PRESETS.sunny;
  const bloomPixel = sampleSkyPixelRgb(sunnyPreset.skyStops, sunnyPreset.skySunGlow, 0.16, 0.24);
  const farPixel = sampleSkyPixelRgb(sunnyPreset.skyStops, sunnyPreset.skySunGlow, 0.90, 0.24);
  assert.ok(
    bloomPixel[0] > farPixel[0] + 40 && bloomPixel[1] > farPixel[1] + 25,
    `Expected visible solar bloom at (0.16, 0.24), got bloom=[${bloomPixel}] vs far=[${farPixel}]`
  );
});

test("merges duplicate overview groups, resolves group aggregates, and suggests ungrouped families", () => {
  const { hooks } = loadInSandbox();
  const hass = {
    states: {
      "sensor.ihome_lights_overview": {
        attributes: {
          entry_id: "e1",
          lights: [{ entity_id: "light.ci_xi_deng_01", name: "磁吸灯01", area: "客厅", available: true, is_on: true }],
          groups: [{ id: "g1", name: "客厅磁吸灯", area: "客厅", entity_ids: ["light.ci_xi_deng_01", "light.ci_xi_deng_02"], show_in_3d: true }],
        },
      },
      "sensor.ihome_lights_overview_2": {
        attributes: {
          entry_id: "e2",
          lights: [
            { entity_id: "light.ci_xi_deng_01", name: "磁吸灯01", area: "客厅", available: true, is_on: true, supports_brightness: true, brightness_pct: 60, supports_color_temp: true, min_kelvin: 2700, max_kelvin: 6500, color_temp_kelvin: 3200, effect_list: ["阅读", "舒适"] },
            { entity_id: "light.ci_xi_deng_02", name: "磁吸灯02", area: "客厅", available: true, is_on: false, supports_brightness: true, brightness_pct: 0, supports_color_temp: true, min_kelvin: 2600, max_kelvin: 5000, effect_list: ["舒适"] },
            { entity_id: "light.ci_xi_deng_03", name: "磁吸灯03", area: "客厅", available: true, is_on: true, supports_brightness: true, brightness_pct: 100, supports_color_temp: true, min_kelvin: 2700, max_kelvin: 6500, color_temp_kelvin: 4000, supports_rgb: true },
            { entity_id: "light.zuo_she_deng_1", name: "左射灯1", area: "客厅", available: true, is_on: false },
            { entity_id: "light.zhong_she_deng_2", name: "中射灯2", area: "客厅", available: true, is_on: false },
            { entity_id: "light.you_she_deng_3", name: "右射灯3", area: "客厅", available: true, is_on: false },
            { entity_id: "light.zuo_ce_diao_deng", name: "左侧吊灯", area: "主卧", available: true, is_on: false },
            { entity_id: "light.you_ce_diao_deng", name: "右侧吊灯", area: "主卧", available: true, is_on: false },
          ],
          groups: [
            { id: "g1", name: "客厅磁吸灯", area: "客厅", entity_ids: ["light.ci_xi_deng_01", "light.ci_xi_deng_02"], show_in_3d: true },
            { id: "g_ct", name: "客厅混合灯", area: "客厅", entity_ids: ["light.ci_xi_deng_01", "light.ci_xi_deng_03"], show_in_3d: true },
          ],
        },
      },
    },
  };

  const ov = hooks.findLightsOverview(hass);
  assert.equal(ov.attributes.groups.length, 2);

  const vm = hooks.resolveLightsViewModel(hass, {});
  assert.equal(vm.groups.length, 2);
  const g1 = vm.groups.find((g) => g.id === "g1");
  assert.equal(g1.is_on, true);
  assert.equal(g1.onCount, 1);
  assert.equal(g1.memberCount, 2);
  assert.equal(g1.brightness_pct, 60);
  assert.equal(g1.min_kelvin, 2700);
  assert.equal(g1.max_kelvin, 5000);
  assert.deepEqual(g1.effect_list, ["舒适"]);

  const gCt = vm.groups.find((g) => g.id === "g_ct");
  assert.equal(gCt.brightness_pct, 80);
  assert.equal(gCt.color_temp_kelvin, 3600);
  assert.equal(gCt.supports_rgb, true);

  // Without existing groups, suggestions discover 客厅磁吸灯 (3), 客厅射灯 (3), 主卧吊灯 (2)
  const freshSuggestions = hooks.suggestLightGroups(vm.lights, []);
  assert.deepEqual(
    Array.from(freshSuggestions, (s) => `${s.name}:${s.count}`),
    ["客厅磁吸灯:3", "客厅射灯:3", "主卧吊灯:2"]
  );
  // With existing groups already covering 磁吸灯01..03, 客厅磁吸灯 suggestion disappears
  assert.deepEqual(
    Array.from(vm.suggestions, (s) => s.name),
    ["客厅射灯", "主卧吊灯"]
  );
});

test("ihome-light-card renders groups, protects editor focus on hass updates, and invokes group services", () => {
  const { registry } = loadInSandbox();
  const LightCard = registry.get("ihome-light-card");
  const card = new LightCard();
  const calls = [];
  card.setConfig({});
  const hass = {
    themes: { darkMode: false },
    callService(domain, service, data) {
      calls.push({ domain, service, data });
    },
    states: {
      "sensor.ihome_lights_overview": {
        attributes: {
          entry_id: "e1",
          lights: [
            { entity_id: "light.ci_xi_deng_01", name: "磁吸灯01", area: "客厅", available: true, is_on: true, supports_brightness: true, brightness_pct: 70 },
            { entity_id: "light.ci_xi_deng_02", name: "磁吸灯02", area: "客厅", available: true, is_on: false, supports_brightness: true, brightness_pct: 0 },
            { entity_id: "light.luo_di_deng", name: "落地灯", area: "客厅", available: true, is_on: false, supports_brightness: true, brightness_pct: 0 },
          ],
          groups: [
            { id: "g_track", name: "客厅磁吸灯", area: "客厅", entity_ids: ["light.ci_xi_deng_01", "light.ci_xi_deng_02"], show_in_3d: true },
          ],
        },
      },
    },
  };
  card.hass = hass;

  assert.ok(card.shadowRoot.innerHTML.includes('data-action="open-group-mgr"'));
  assert.ok(card.shadowRoot.innerHTML.includes('<span class="grp-cnt">1</span>'));
  assert.ok(card.shadowRoot.innerHTML.includes('data-action="focus-group" data-gid="g_track"'));
  assert.ok(card.shadowRoot.innerHTML.includes('data-action="focus-light" data-eid="light.luo_di_deng"'));
  assert.ok(card.shadowRoot.innerHTML.includes("展开组内 2 盏单灯 ▾"));
  assert.ok(!card.shadowRoot.innerHTML.includes('data-action="focus-light" data-eid="light.ci_xi_deng_01"'));

  // Expanding room reveals grouped single light tiles
  card._expandedAreas.add("客厅");
  card._render();
  assert.ok(card.shadowRoot.innerHTML.includes('data-action="focus-light" data-eid="light.ci_xi_deng_01"'));

  // While editor is open, background hass updates must NOT destroy DOM focus
  card._editor = { mode: "form", id: null, name: "未保存输入", area: "客厅", entityIds: new Set(["light.luo_di_deng"]), showIn3d: true };
  card._render();
  card.shadowRoot._html = "__SENTINEL__";
  card.hass = { ...hass };
  assert.equal(card.shadowRoot._html, "__SENTINEL__");
  card._editor = null;
  card._render();

  const vm = { entryId: "e1", rawGroups: [{ id: "g_track", name: "客厅磁吸灯", area: "客厅", entity_ids: ["light.ci_xi_deng_01", "light.ci_xi_deng_02"], show_in_3d: true }], lights: [] };
  card._saveGroup(vm, { name: "沙发射灯", area: "客厅", entity_ids: ["light.ci_xi_deng_01", "light.luo_di_deng"], show_in_3d: true });
  assert.equal(calls[calls.length - 1].service, "save_light_group");
  assert.equal(calls[calls.length - 1].data.area, "客厅");

  card._toggleGroup({ entryId: "e1" }, { id: "g_track", is_on: true, members: [] });
  assert.equal(calls[calls.length - 1].service, "control_light_group");
  assert.equal(calls[calls.length - 1].data.on, false);

  card._deleteGroup(vm, "g_track");
  assert.equal(calls[calls.length - 1].service, "delete_light_group");
  assert.equal(calls[calls.length - 1].data.group_id, "g_track");
});

test("ihome-floorplan-card consolidates grouped lights in 3D view & drawer while retaining all WebGL fixtures", () => {
  const { registry, hooks } = loadInSandbox();
  const Floorplan = registry.get("ihome-floorplan-card");
  const calls = [];
  const hass = {
    themes: { darkMode: true },
    callService(domain, service, data) {
      calls.push({ domain, service, data });
    },
    states: {
      "sensor.ihome_lights_overview": {
        attributes: {
          ihome_overview: true,
          entry_id: "e1",
          lights: [
            { entity_id: "light.ci_xi_deng_01", name: "磁吸灯01", area: "客厅", available: true, is_on: true, brightness_pct: 80 },
            { entity_id: "light.ci_xi_deng_02", name: "磁吸灯02", area: "客厅", available: true, is_on: false, brightness_pct: 0 },
            { entity_id: "light.ci_xi_deng_03", name: "磁吸灯03", area: "客厅", available: true, is_on: false, brightness_pct: 0 },
            { entity_id: "light.zuo_she_deng_1", name: "左射灯1", area: "客厅", available: true, is_on: false, brightness_pct: 0 },
            { entity_id: "light.zhong_she_deng_2", name: "中射灯2", area: "客厅", available: true, is_on: false, brightness_pct: 0 },
            { entity_id: "light.yeelink_cn_10000001_color2_s_2_light", name: "落地灯", area: "客厅", available: true, is_on: false, brightness_pct: 0 },
          ],
          groups: [
            { id: "g_track", name: "磁吸灯组", area: "客厅", entity_ids: ["light.ci_xi_deng_01", "light.ci_xi_deng_02", "light.ci_xi_deng_03"], show_in_3d: true },
            { id: "g_spot", name: "射灯组", area: "客厅", entity_ids: ["light.zuo_she_deng_1", "light.zhong_she_deng_2"], show_in_3d: true },
          ],
        },
      },
    },
  };

  // All 6 physical fixtures remain in fp.fixtures for 3D WebGL beams, plus 2 groupAnchors at centroids
  const fpState = hooks.resolveFloorplanState(hass);
  assert.equal(fpState.fixtures.length, 6);
  assert.equal(fpState.groupAnchors.length, 2);
  const trackAnchor = fpState.groupAnchors.find((a) => a.groupId === "g_track");
  assert.ok(trackAnchor);
  assert.equal(trackAnchor.memberIds.length, 3);
  const f1 = fpState.fixtures.find((f) => f.id === "light.ci_xi_deng_01");
  const f2 = fpState.fixtures.find((f) => f.id === "light.ci_xi_deng_02");
  const f3 = fpState.fixtures.find((f) => f.id === "light.ci_xi_deng_03");
  assert.ok(Math.abs(trackAnchor.pos[0] - (f1.pos[0] + f2.pos[0] + f3.pos[0]) / 3) < 1e-6);

  const living = fpState.rooms.find((r) => r.id === "客厅");
  assert.equal(living.lightsOn, 1);
  assert.equal(living.lightControlsTotal, 3);
  assert.equal(living.lightControlsOn, 1);

  const fp = new Floorplan();
  fp._init3D = () => {};
  fp.setConfig({ default_fullscreen: false });
  fp._stageEl.querySelector = (sel) =>
    (sel.startsWith(".") ? fp.shadowRoot.children.find((c) => c.classList.contains(sel.slice(1))) : null) || null;
  fp.isConnected = true;
  fp.connectedCallback();
  fp.hass = hass;

  const overlaySlot = fp.shadowRoot.querySelector(".fp-overlay-slot");
  const drawerSlot = fp.shadowRoot.querySelector(".fp-drawer-slot");

  // Overview badge reflects consolidated logical count 1/3 灯 (multi-layer) and 1/3 (soloLights) instead of 1/6
  assert.ok(overlaySlot.innerHTML.includes("1/3 灯"));
  assert.ok(!overlaySlot.innerHTML.includes("1/6"));
  fp._layers = { lights: true, heating: false, air: false, controls: true };
  fp._render();
  assert.ok(overlaySlot.innerHTML.includes(">1/3<"));
  assert.ok(!overlaySlot.innerHTML.includes("1/6"));

  // Zoomed into 客厅: 2 group rings + 1 ungrouped ring = 3 rings total (NOT 6!)
  fp._zoomedRoomId = "客厅";
  fp._render();
  const ringCount = (overlaySlot.innerHTML.match(/class="mi-ring-wrap"/g) || []).length;
  assert.equal(ringCount, 3);
  assert.ok(overlaySlot.innerHTML.includes('data-proj-group="1"'));
  assert.ok(overlaySlot.innerHTML.includes('data-fp-action="toggle-group"'));
  assert.ok(overlaySlot.innerHTML.includes('data-gid="g_track"'));
  assert.ok(overlaySlot.innerHTML.includes('data-gid="g_spot"'));
  assert.ok(overlaySlot.innerHTML.includes('data-eid="light.yeelink_cn_10000001_color2_s_2_light"'));
  assert.ok(!overlaySlot.innerHTML.includes('data-eid="light.ci_xi_deng_01"'));
  assert.ok(!overlaySlot.innerHTML.includes('data-eid="light.zuo_she_deng_1"'));

  // Drawer renders group chips + ungrouped chip + collapsible 单灯 (5) chip
  assert.ok(drawerSlot.innerHTML.includes("磁吸灯组"));
  assert.ok(drawerSlot.innerHTML.includes("射灯组"));
  assert.ok(drawerSlot.innerHTML.includes("落地灯"));
  assert.ok(drawerSlot.innerHTML.includes("单灯 (5) ▾"));
  assert.ok(!drawerSlot.innerHTML.includes('data-eid="light.ci_xi_deng_01"'));

  fp._expandedDrawerRooms.add("客厅");
  fp._render();
  assert.ok(drawerSlot.innerHTML.includes("收起单灯 ▴"));
  assert.ok(drawerSlot.innerHTML.includes('data-eid="light.ci_xi_deng_01"'));

  // ihome-3d.js projects _groupAnchors in _projectAnchors()
  const sceneSource = fs.readFileSync(
    path.resolve(import.meta.dirname, "../custom_components/ihome/frontend/ihome-3d.js"),
    "utf8"
  );
  assert.ok(sceneSource.includes("this._groupAnchors"));
  assert.ok(sceneSource.includes("fixtures[anchor.key] = projectPoint("));
});

test("ihome-ac-card renders 1x4 room selector strip without header, switches room, and controls AC services", async () => {
  const { hooks, registry } = loadInSandbox();
  const AcCard = registry.get("ihome-ac-card");
  assert.ok(AcCard, "ihome-ac-card should be registered");

  const calls = [];
  const hass = {
    states: {
      "climate.living_ac": {
        state: "cool",
        attributes: {
          friendly_name: "客厅空调",
          current_temperature: 26.5,
          temperature: 24,
          min_temp: 16,
          max_temp: 30,
          target_temp_step: 1,
          hvac_modes: ["off", "cool", "heat", "dry", "fan_only"],
          fan_mode: "auto",
          fan_modes: ["auto", "low", "medium", "high"],
        },
      },
      "climate.master_ac": {
        state: "off",
        attributes: {
          friendly_name: "主卧空调",
          current_temperature: 25.0,
          temperature: 25,
          min_temp: 16,
          max_temp: 30,
          hvac_modes: ["off", "cool", "heat", "dry", "fan_only"],
          fan_mode: "low",
          fan_modes: ["auto", "low", "medium", "high"],
        },
      },
      "climate.kids_ac": {
        state: "heat",
        attributes: {
          friendly_name: "儿童房空调",
          current_temperature: 20.5,
          temperature: 23,
          min_temp: 16,
          max_temp: 30,
          hvac_modes: ["off", "cool", "heat", "dry", "fan_only"],
          fan_mode: "medium",
          fan_modes: ["auto", "low", "medium", "high"],
        },
      },
      "climate.study_ac": {
        state: "unavailable",
        attributes: {
          friendly_name: "书房空调",
          hvac_modes: ["off", "cool", "heat"],
        },
      },
      // Floor heating must be ignored by AC auto-discovery
      "climate.suittc_cn_10000099_wk168": {
        state: "auto",
        attributes: {
          friendly_name: "儿童房地暖温控器",
          current_temperature: 20.5,
          temperature: 21,
          hvac_modes: ["off", "auto"],
        },
      },
    },
    callService(domain, service, data) {
      calls.push({ domain, service, data: { ...data } });
      return Promise.resolve();
    },
  };

  const vmModel = hooks.resolveAcsViewModel(hass, {});
  assert.equal(vmModel.totalCount, 4);
  assert.equal(vmModel.runningCount, 2);
  assert.deepEqual(
    Array.from(vmModel.acs, (a) => a.room_name),
    ["客厅", "主卧", "儿童房", "书房"]
  );

  // Navbar badge supports optional "ac" route
  const acBadge = hooks.resolveTabBadge(hass, "ac");
  assert.equal(acBadge.count, 2);

  const card = new AcCard();
  card.setConfig({});
  card.hass = hass;

  const html = card.shadowRoot.innerHTML;
  assert.doesNotMatch(html, /class="ac-header-bar"/);
  assert.match(html, /class="ac-selector-strip" style="--ac-selector-cols: 4;"/);
  const stripIdx = html.indexOf('class="ac-selector-strip"');
  const heroIdx = html.indexOf('class="ac-hero-card');
  assert.ok(stripIdx > 0 && heroIdx > stripIdx);

  // Auto-selects first running AC (客厅)
  assert.match(html, /class="ac-mini-card is-running is-selected"[\s\S]*?data-entity-id="climate\.living_ac"/);
  assert.match(html, /<div class="ac-room-name">客厅空调<\/div>/);

  const mkClickBtn = (attrs) => ({
    closest(sel) {
      return sel === "[data-ac-action]" ? this : null;
    },
    getAttribute(k) {
      return Object.prototype.hasOwnProperty.call(attrs, k) ? attrs[k] : null;
    },
  });

  // Clicking 儿童房 mini card switches hero card below
  card._onShadowClick({
    target: mkClickBtn({ "data-ac-action": "select-room", "data-entity-id": "climate.kids_ac" }),
  });
  const kidsHtml = card.shadowRoot.innerHTML;
  assert.match(kidsHtml, /class="ac-mini-card is-running is-selected"[\s\S]*?data-entity-id="climate\.kids_ac"/);
  assert.match(kidsHtml, /<div class="ac-room-name">儿童房空调<\/div>/);

  // Set mode & fan mode & power toggle
  card._onShadowClick({
    target: mkClickBtn({ "data-ac-action": "set-mode", "data-entity-id": "climate.kids_ac", "data-mode": "dry" }),
  });
  card._onShadowClick({
    target: mkClickBtn({ "data-ac-action": "set-fan", "data-entity-id": "climate.kids_ac", "data-fan": "high" }),
  });
  card._onShadowClick({
    target: mkClickBtn({ "data-ac-action": "toggle-power", "data-entity-id": "climate.kids_ac" }),
  });

  assert.deepEqual(calls[0], {
    domain: "climate",
    service: "set_hvac_mode",
    data: { entity_id: "climate.kids_ac", hvac_mode: "dry" },
  });
  assert.deepEqual(calls[1], {
    domain: "climate",
    service: "set_fan_mode",
    data: { entity_id: "climate.kids_ac", fan_mode: "high" },
  });
  assert.deepEqual(calls[2], {
    domain: "climate",
    service: "set_hvac_mode",
    data: { entity_id: "climate.kids_ac", hvac_mode: "off" },
  });

  // Debounced temp step (+1 twice: 23 -> 25)
  card._onShadowClick({
    target: mkClickBtn({ "data-ac-action": "step-temp", "data-entity-id": "climate.kids_ac", "data-delta": "1" }),
  });
  card._onShadowClick({
    target: mkClickBtn({ "data-ac-action": "step-temp", "data-entity-id": "climate.kids_ac", "data-delta": "1" }),
  });
  assert.equal(calls.length, 3);
  await new Promise((r) => setTimeout(r, 450));
  assert.equal(calls.length, 4);
  assert.deepEqual(calls[3], {
    domain: "climate",
    service: "set_temperature",
    data: { entity_id: "climate.kids_ac", temperature: 25 },
  });

  // Embedded per-room Smart Schedule inside .ac-hero-card: collapsed by default, toggle switch & expandable editor
  const curHtml = card.shadowRoot.innerHTML;
  const heroStart = curHtml.indexOf('class="ac-hero-card');
  const schedPanelIdx = curHtml.indexOf('class="room-sched-panel');
  assert.ok(heroStart > 0 && schedPanelIdx > heroStart);
  assert.match(curHtml, /class="room-sched-title">智能定时/);
  assert.doesNotMatch(curHtml, /class="ac-sched-drawer"/);

  // Toggling switch calls ihome.set_ac_schedule without expanding drawer
  card._onShadowClick({
    target: mkClickBtn({ "data-ac-action": "toggle-room-sched", "data-entity-id": "climate.kids_ac" }),
    stopPropagation() {},
  });
  assert.equal(card._schedOpen, false);
  assert.deepEqual(calls[4], {
    domain: "ihome",
    service: "set_ac_schedule",
    data: { entity_id: "climate.kids_ac", enabled: true },
  });

  // Clicking 智能定时 label expands .ac-sched-drawer inside .ac-hero-card & saves slots
  card._onShadowClick({
    target: mkClickBtn({ "data-ac-action": "toggle-sched-drawer", "data-entity-id": "climate.kids_ac" }),
  });
  assert.equal(card._schedOpen, true);
  assert.match(card.shadowRoot.innerHTML, /class="ac-sched-drawer"/);
  assert.match(card.shadowRoot.innerHTML, /class="ac-timeline-bar"/);

  // Select the weekday explicitly: the default tab follows today's weekday/weekend.
  card._onShadowClick({
    target: mkClickBtn({ "data-ac-action": "sched-day-tab", "data-entity-id": "climate.kids_ac", "data-day": "weekday" }),
  });
  card._onShadowClick({
    target: mkClickBtn({ "data-ac-action": "sched-step-temp", "data-entity-id": "climate.kids_ac", "data-idx": "0", "data-delta": "1" }),
  });
  card._onShadowClick({
    target: mkClickBtn({ "data-ac-action": "sched-save", "data-entity-id": "climate.kids_ac" }),
  });
  assert.equal(calls[5].domain, "ihome");
  assert.equal(calls[5].service, "set_ac_schedule");
  assert.equal(calls[5].data.entity_id, "climate.kids_ac");
  assert.equal(calls[5].data.enabled, true);
  assert.equal(calls[5].data.weekday[0].temperature, 26);
});


test("3D heating pulses orange-red pipes and floor glow without animating standby/off", async () => {
  const { IHome3DScene } = await import("../custom_components/ihome/frontend/ihome-3d.js");
  const material = () => ({ opacity: 0 });
  const pipe = mode => ({ mode, flowSolidMat: material(), flowXrayMat: material(), flowHaloMat: material() });
  const scene = Object.create(IHome3DScene.prototype);
  scene._layerFlags = { heating: true, lights: false, air: false };
  scene._heatMeshes = {
    hot: { active: true, heating: true, mat: material() },
    standby: { active: true, heating: false, mat: material() },
    off: { active: false, heating: false, mat: material() },
  };
  scene._heatPipes = { hot: pipe("heating"), standby: pipe("standby"), off: pipe("off") };
  scene._pipeFlowTex = { offset: { x: 0 } };
  scene._pipeFlowHaloTex = { offset: { x: 0 } };
  scene._animateHeating(0.75, 0.1);
  const peak = scene._heatMeshes.hot.mat.opacity;
  const pipePeak = scene._heatPipes.hot.flowXrayMat.opacity;
  const standby = scene._heatMeshes.standby.mat.opacity;
  scene._animateHeating(2.25, 0.1);
  assert.ok(peak > scene._heatMeshes.hot.mat.opacity + 0.2);
  assert.ok(pipePeak > scene._heatPipes.hot.flowXrayMat.opacity + 0.3);
  assert.ok(scene._heatPipes.hot.flowXrayMat.opacity > 0); // Breath never flashes off.
  assert.equal(scene._heatMeshes.standby.mat.opacity, standby);
  assert.equal(scene._heatMeshes.off.mat.opacity, 0);
  for (const key of ["standby", "off"]) {
    for (const mat of ["flowSolidMat", "flowXrayMat", "flowHaloMat"]) assert.equal(scene._heatPipes[key][mat].opacity, 0);
  }
  assert.equal(scene._pipeFlowTex.offset.x, scene._pipeFlowHaloTex.offset.x);
  assert.ok(scene._pipeFlowTex.offset.x < 0);
  scene._layerFlags.heating = false;
  scene._animateHeating(0.75, 0.1);
  assert.equal(scene._heatMeshes.hot.mat.opacity, 0);
  assert.equal(scene._heatPipes.hot.flowXrayMat.opacity, 0);

  const source = fs.readFileSync(path.resolve("custom_components/ihome/frontend/ihome-3d.js"), "utf8");
  assert.match(source, /room\.isHeating \? 0xff5a36 : 0x17cea9/);
  assert.match(source, /pipe\.mat\.color\.setHex\(0x6495c9\)/);
  const flow = source.slice(source.indexOf("function createPipeFlowTexture"), source.indexOf("function createPipeFlowHaloTexture"));
  const colors = [...flow.matchAll(/rgba\((\d+), (\d+), (\d+),/g)];
  assert.ok(colors.length >= 8);
  for (const [, r, g, b] of colors) {
    assert.ok(Number(r) > Number(g) && Number(g) > Number(b));
    assert.ok(Number(g) < 170); // No yellow/gold crest in heating flow.
  }
});


test("3D preferences hide only projected controls, preserve light physics and expose restore settings", () => {
  const { hooks, registry } = loadInSandbox();
  const source = '<button data-proj-fixture="1" data-eid="light.test" data-fp-action="toggle-light"><svg></svg>灯</button>';
  assert.match(hooks.decorateFloorplanControls(source), /data-control-id="light:light.test"/);
  assert.equal(hooks.decorateFloorplanControls(source, { "light:light.test": { hidden: true } }), "");
  assert.match(hooks.decorateFloorplanControls('<button data-fp-action="toggle-light" data-eid="light.test">抽屉</button>', { "light:light.test": { hidden: true } }), /抽屉/);
  assert.equal(hooks.floorplanControlId(' data-proj-room="1" data-proj-key="客厅" data-control-id="heating:客厅"'), "heating:客厅");
  const fp = new (registry.get("ihome-floorplan-card"))();
  fp._init3D = () => {};
  fp.setConfig({ default_fullscreen: false });
  fp._stageEl.querySelector = (sel) =>
    (sel.startsWith(".") ? fp.shadowRoot.children.find((c) => c.classList.contains(sel.slice(1))) : null) || null;
  const light = { entity_id: "light.test", name: "客厅灯", area: "客厅", available: true, is_on: true, brightness_pct: 80 };
  const hass = { states: { "sensor.ihome": { attributes: {
    ihome_overview: true, lights: [light], groups: [],
    control_preferences: { "light:light.test": { hidden: true, offset_x: 10 } },
  } } } };
  fp._zoomedRoomId = "客厅";
  fp.hass = hass;
  const state = hooks.resolveFloorplanState(hass);
  assert.equal(state.fixtures.length, 1);
  assert.equal(state.fixtures[0].light.is_on, true);
  assert.doesNotMatch(fp.shadowRoot.querySelector(".fp-overlay-slot").innerHTML, /data-eid="light.test"/);
  assert.match(fp.shadowRoot.querySelector(".fp-drawer-slot").innerHTML, /data-eid="light.test"/);
  fp._controlSettingsRooms.add("客厅");
  fp._render();
  const drawer = fp.shadowRoot.querySelector(".fp-drawer-slot").innerHTML;
  assert.match(drawer, /恢复显示/);
  assert.match(drawer, /data-control-target="light:light.test"/);
});

test("3D preference saving preserves fields, handles failure, and reconciles server acknowledgement", async () => {
  const { registry } = loadInSandbox();
  const fp = new (registry.get("ihome-floorplan-card"))();
  fp._render = () => {};
  const attrs = { lights: [], control_preferences: { "light:light.test": { hidden: true, offset_x: 6 } } };
  const calls = [];
  fp._hass = { states: { "sensor.ihome": { attributes: attrs } }, callService: async (...args) => calls.push(args) };
  await fp._saveControlPreference("light:light.test", { offset_y: 12 });
  clearTimeout(fp._controlRefreshTimer);
  assert.equal(calls[0][0], "ihome");
  assert.equal(calls[0][1], "set_3d_control");
  assert.equal(calls[0][2].offset_y, 12);
  assert.equal(fp._resolveControlPreferences()["light:light.test"].hidden, true);
  assert.equal(fp._resolveControlPreferences()["light:light.test"].offset_x, 6);
  attrs.control_preferences["light:light.test"] = { hidden: true, offset_x: 6, offset_y: 12 };
  fp._resolveControlPreferences();
  assert.equal(fp._pendingControlPreferences.size, 0);
  fp._hass.callService = async () => { throw new Error("offline"); };
  await fp._saveControlPreference("light:light.test", { hidden: false });
  clearTimeout(fp._controlRefreshTimer);
  assert.equal(fp._resolveControlPreferences()["light:light.test"].hidden, true);
  assert.match(fp._controlError, /未保存.*offline/);
});

function makeControlElement() {
  const handlers = new Map();
  const classes = new Set();
  return {
    dataset: { controlId: "light:light.test", controlBaseX: "40", controlBaseY: "40" },
    style: { left: "40%", top: "40%" },
    classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c) },
    addEventListener(name, fn) { handlers.set(name, fn); },
    setPointerCapture() {}, releasePointerCapture() {},
    fire(name, data = {}) {
      const e = { pointerId: 1, button: 0, isPrimary: true, clientX: 160, clientY: 320, stopPropagation() {}, preventDefault() { this.prevented = true; }, ...data };
      handlers.get(name)?.(e);
      return e;
    },
  };
}

test("long press moves control within safe bounds and saves offset without toggling light", async () => {
  const { registry } = loadInSandbox();
  const fp = new (registry.get("ihome-floorplan-card"))();
  fp._render = () => {};
  fp._stageEl = { querySelector: () => null, getBoundingClientRect: () => ({ width: 400, height: 800 }) };
  const saves = [];
  fp._saveControlPreference = (id, patch) => saves.push({ id, patch });
  const el = makeControlElement();
  fp._bindControlDrag(el);
  el.fire("pointerdown");
  assert.ok(fp._controlGesture);
  await new Promise((r) => setTimeout(r, 520));
  assert.equal(fp._controlGesture.active, true);
  el.fire("pointermove", { clientX: 200, clientY: 400 });
  assert.equal(el.style.left, "50.00%");
  assert.equal(el.style.top, "50.00%");
  el.fire("pointerup", { clientX: 200, clientY: 400 });
  assert.equal(saves.length, 1);
  assert.equal(saves[0].patch.offset_x, 10);
  assert.equal(saves[0].patch.offset_y, 10);
  assert.equal(el._suppressControlClick, true);
  assert.equal(fp._controlGesture, null);
  assert.equal(el.classList.contains("is-dragging"), false);
});

test("short tap keeps click behavior while early movement and cancel never save position", () => {
  const { registry } = loadInSandbox();
  const fp = new (registry.get("ihome-floorplan-card"))();
  fp._render = () => {};
  fp._stageEl = { querySelector: () => null, getBoundingClientRect: () => ({ width: 400, height: 800 }) };
  const saves = [];
  fp._saveControlPreference = (...args) => saves.push(args);
  const tap = makeControlElement();
  fp._bindControlDrag(tap);
  tap.fire("pointerdown");
  tap.fire("pointerup");
  assert.ok(!tap._suppressControlClick);
  assert.equal(fp._controlGesture, null);
  const swipe = makeControlElement();
  fp._bindControlDrag(swipe);
  swipe.fire("pointerdown");
  swipe.fire("pointermove", { clientX: 180 });
  assert.equal(fp._controlGesture.aborted, true);
  assert.equal(swipe._suppressControlClick, true);
  swipe.fire("pointerup");
  assert.equal(fp._controlGesture, null);
  const cancel = makeControlElement();
  fp._bindControlDrag(cancel);
  cancel.fire("pointerdown");
  cancel.fire("pointercancel");
  assert.equal(fp._controlGesture, null);
  assert.equal(saves.length, 0);
});

test("projected control offset follows its anchor and stays stable across animation frames", () => {
  const { registry } = loadInSandbox();
  const fp = new (registry.get("ihome-floorplan-card"))();
  const el = makeControlElement();
  el.dataset.projKey = "light.test";
  const overlay = {
    querySelector: () => null,
    querySelectorAll: (sel) => ["[data-proj-fixture]", "[data-control-id]"].includes(sel) ? [el] : [],
  };
  fp._stageEl = { querySelector: () => overlay };
  fp._controlPreferences = { "light:light.test": { offset_x: 10, offset_y: 6 } };
  fp._projected = { rooms: {}, fixtures: { "light.test": { x: 40, y: 40, visible: true } } };
  fp._syncProjectedPositions();
  assert.equal(el.style.left, "50.00%");
  assert.equal(el.style.top, "46.00%");
  fp._syncProjectedPositions();
  assert.equal(el.style.left, "50.00%");
  fp._projected.fixtures["light.test"].x = 50;
  fp._syncProjectedPositions();
  assert.equal(el.style.left, "60.00%");
});


test("overlapping 3D writes serialize and failed drag offsets never leak into later hide", async () => {
  const { registry } = loadInSandbox();
  const fp = new (registry.get("ihome-floorplan-card"))();
  fp._render = () => {};
  let rejectFirst;
  const calls = [];
  fp._hass = { states: { "sensor.ihome": { attributes: { lights: [], control_preferences: {} } } },
    callService: (_d, _s, data) => {
      calls.push(data);
      return calls.length === 1 ? new Promise((_resolve, reject) => { rejectFirst = reject; }) : Promise.resolve();
    } };
  const first = fp._saveControlPreference("light:light.test", { offset_x: 15 });
  const second = fp._saveControlPreference("light:light.test", { hidden: true });
  assert.equal(calls.length, 1);
  rejectFirst(new Error("write failed"));
  await first;
  await second;
  clearTimeout(fp._controlRefreshTimer);
  assert.equal(calls.length, 2);
  assert.equal(fp._resolveControlPreferences()["light:light.test"].hidden, true);
  assert.equal(fp._resolveControlPreferences()["light:light.test"].offset_x, undefined);
  assert.equal(fp._controlWriteQueue.size, 0);
});


test("projection pauses throughout hold and position reset preserves hidden setting", async () => {
  const { registry } = loadInSandbox();
  const fp = new (registry.get("ihome-floorplan-card"))();
  const el = makeControlElement();
  el.dataset.projKey = "light.test";
  const overlay = { querySelector: () => null, querySelectorAll: (sel) => ["[data-proj-fixture]", "[data-control-id]"].includes(sel) ? [el] : [] };
  fp._stageEl = { querySelector: () => overlay };
  fp._projected = { rooms: {}, fixtures: { "light.test": { x: 60, y: 60, visible: true } } };
  fp._controlGesture = { active: false };
  fp._syncProjectedPositions();
  assert.equal(el.style.left, "40%");
  fp._controlGesture = null;
  fp._hass = { states: { "sensor.ihome": { attributes: { lights: [], control_preferences: {
    "light:light.test": { hidden: true, offset_x: 10, offset_y: 5 },
  } } } }, callService: async () => {} };
  fp._render = () => {};
  await fp._saveControlPreference("light:light.test", { offset_x: 0, offset_y: 0 });
  clearTimeout(fp._controlRefreshTimer);
  assert.equal(fp._resolveControlPreferences()["light:light.test"].hidden, true);
  assert.equal(fp._resolveControlPreferences()["light:light.test"].offset_x, 0);
});


test("3D long press prevents native label selection without cancelling ordinary pointer taps", () => {
  const { registry } = loadInSandbox();
  const fp = new (registry.get("ihome-floorplan-card"))();
  fp._stageEl = { querySelector: () => null, getBoundingClientRect: () => ({ width: 400, height: 800 }) };
  fp._render = () => {};
  const el = makeControlElement();
  fp._bindControlDrag(el);
  assert.equal(el.fire("selectstart").prevented, true);
  assert.equal(el.fire("contextmenu").prevented, true);
  assert.equal(el.fire("dragstart").prevented, true);
  assert.equal(el.fire("mousedown").prevented, true);
  assert.notEqual(el.fire("pointerdown").prevented, true);
  el.fire("pointerup");
  assert.ok(!el._suppressControlClick);
  assert.match(CARD_SOURCE, /\[data-control-id\], \[data-control-id\] \*\s*\{\s*-webkit-user-select: none;\s*user-select: none;\s*-webkit-touch-callout: none;/);
});
