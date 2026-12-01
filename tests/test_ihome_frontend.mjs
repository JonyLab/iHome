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

test("registers ihome-floorplan-card, ihome-light-card, and ihome-navbar custom elements", () => {
  const { hooks, registry, customCards } = loadInSandbox();
  assert.equal(hooks.CARD_VERSION, "1.2.16");
  assert.equal(hooks.DEFAULT_ROUTES.length, 5);
  assert.equal(hooks.DEFAULT_ROUTES[0].id, "home");
  assert.ok(registry.has("ihome-floorplan-card"));
  assert.ok(registry.has("ihome-light-card"));
  assert.ok(registry.has("ihome-navbar"));
  assert.deepEqual(
    customCards.map((c) => c.type),
    ["ihome-floorplan-card", "ihome-light-card", "ihome-navbar"]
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
      "sensor.iair_overview": { attributes: { running_purifiers: 1, any_alert: true } },
      "sensor.ihome_lights_overview": { attributes: { on_lights: 2 } },
    },
  };
  assert.equal(hooks.resolveTabBadge(hass, "heating").color, "#f97316");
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
  assert.equal(document.documentElement.style.getPropertyValue("--app-header-background-color"), "#1b6dc4");
  const msgCountBeforeExit = externalMessages.length;

  // Navigating away via bottom navbar exits fullscreen, restores status bar color, and fires theme-update
  nav._navigate({ id: "heating", url: "/lovelace/heating" });
  assert.equal(fp._isFullscreen, false);
  assert.equal(getFsPortal(), null);
  assert.equal(getPortal().style.cssText, "");
  assert.equal(document.documentElement.style.getPropertyValue("--app-header-background-color"), "");
  assert.ok(externalMessages.length > msgCountBeforeExit);

  // Returning to home view automatically restores fullscreen and re-syncs sky status bar color
  nav._navigate({ id: "home", url: "/lovelace/default_view" });
  assert.equal(fp._isFullscreen, true);
  assert.ok(getFsPortal());
  assert.equal(document.documentElement.style.getPropertyValue("--app-header-background-color"), "#1b6dc4");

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
  const { CAT_WAYPOINTS, CAT_EDGES, findCatShortestPath, getCatGroundY } = await import(
    "../custom_components/ihome/frontend/ihome-3d.js"
  );
  const allIds = Object.keys(CAT_WAYPOINTS);
  const livingIds = allIds.filter((id) => CAT_WAYPOINTS[id].zone === "living");
  const otherIds = allIds.filter((id) => CAT_WAYPOINTS[id].zone === "other");
  assert.ok(livingIds.length >= 8);
  assert.ok(otherIds.length >= 10);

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

  // On living room rug vs bare floor in kids' room
  assert.ok(Math.abs(getCatGroundY(-3.36, 2.575) - 0.021) < 1e-4);
  assert.equal(getCatGroundY(2.8, -3.7), 0);
});

test("merges duplicate overview sensors, heals Xiaoyan names, and maps all 10 zones & fixtures", () => {
  const { hooks } = loadInSandbox();
  const xiaoyanLights = [
    { entity_id: "light.zhu_wei_she_deng", name: "主卫射", area: "主卧", available: true, is_on: false },
    { entity_id: "light.yi_mao_jian_deng", name: "衣帽间", area: "主卧", available: true, is_on: true },
    { entity_id: "light.you_ce_diao_deng", name: "右侧吊", area: "主卧", available: true, is_on: true },
    { entity_id: "light.chu_fang_deng_zu", name: "灯组", area: "厨房", available: true, is_on: true },
    { entity_id: "light.guo_dao_deng", name: "灯", area: "过道", available: true, is_on: false },
    { entity_id: "light.ka_pei_deng", name: "咖啡", area: "餐厅", available: false, is_on: false },
    { entity_id: "light.ke_wei_kai_guan", name: "客卫开关", area: "次卫", available: true, is_on: false },
    { entity_id: "light.she_deng_3", name: "射", area: "书房", available: true, is_on: false },
    { entity_id: "light.diao_deng", name: "吊", area: "儿童房", available: true, is_on: false },
    { entity_id: "light.ci_xi_deng_01", name: "磁吸灯01", area: "客厅", available: true, is_on: true },
    { entity_id: "light.zuo_she_deng_1", name: "左射灯1", area: "客厅", available: true, is_on: true },
  ];
  const fp = hooks.resolveFloorplanState({
    states: {
      "light.zhu_wei_she_deng": { state: "on", attributes: { friendly_name: "主卫射灯" } },
      "light.yi_mao_jian_deng": { state: "on", attributes: { friendly_name: "衣帽间灯" } },
      "light.you_ce_diao_deng": { state: "on", attributes: { friendly_name: "右侧吊灯" } },
      "light.chu_fang_deng_zu": { state: "on", attributes: { friendly_name: "厨房灯组" } },
      "light.guo_dao_deng": { state: "off", attributes: { friendly_name: "过道灯" } },
      "light.ka_pei_deng": { state: "unavailable", attributes: { friendly_name: "咖啡灯" } },
      "light.ke_wei_kai_guan": { state: "off", attributes: { friendly_name: "客卫开关" } },
      "sensor.ihome_lights_overview": {
        attributes: {
          entry_id: "old_4",
          lights: [{ entity_id: "light.ci_xi_deng_01", name: "磁吸灯01", area: "客厅", available: true, is_on: false }],
        },
      },
      "sensor.ihome_lights_overview_2": {
        attributes: {
          entry_id: "new_29",
          lights: xiaoyanLights,
        },
      },
    },
  });

  assert.equal(fp.totalLights, 11);
  assert.equal(fp.fixtures.length, 11);
  assert.equal(new Set(fp.fixtures.map((f) => f.id)).size, 11);

  const byEid = Object.fromEntries(fp.fixtures.map((f) => [f.id, f]));
  assert.equal(byEid["light.you_ce_diao_deng"].light.name, "右侧吊灯");
  assert.equal(byEid["light.you_ce_diao_deng"].style, "pendant");
  assert.equal(byEid["light.zhu_wei_she_deng"].room, "主卫");
  assert.equal(byEid["light.zhu_wei_she_deng"].light.is_on, true);
  assert.equal(byEid["light.yi_mao_jian_deng"].room, "衣帽间");
  assert.equal(byEid["light.chu_fang_deng_zu"].style, "spot_quad");
  assert.equal(byEid["light.ci_xi_deng_01"].style, "track");
  assert.equal(byEid["light.ka_pei_deng"].light.name, "咖啡灯");
  assert.equal(byEid["light.ka_pei_deng"].light.available, false);

  assert.equal(fp.rooms.length, 10);
  assert.equal(fp.rooms.find((r) => r.id === "主卫").lightsOn, 1);
  assert.equal(fp.rooms.find((r) => r.id === "衣帽间").lightsOn, 1);
  assert.equal(fp.rooms.find((r) => r.id === "厨房").lightsOn, 1);
});
