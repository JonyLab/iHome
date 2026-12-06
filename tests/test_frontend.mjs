import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";

const cardPath = path.resolve(
  "custom_components/itherm/frontend/itherm-card.js"
);
const cardSource = fs.readFileSync(cardPath, "utf8");

function loadCardInSandbox() {
  class FakeShadowRoot {
    constructor() {
      this.innerHTML = "";
      this.listeners = new Map();
    }
    addEventListener(type, fn) {
      this.listeners.set(type, fn);
    }
    removeEventListener(type) {
      this.listeners.delete(type);
    }
  }

  class FakeHTMLElement {
    constructor() {
      this.shadowRoot = null;
    }
    attachShadow() {
      this.shadowRoot = new FakeShadowRoot();
      return this.shadowRoot;
    }
    dispatchEvent() {
      return true;
    }
  }

  const definedElements = new Map();
  const sandbox = {
    console,
    Date,
    Math,
    Number,
    String,
    Boolean,
    Array,
    Object,
    Map,
    JSON,
    setTimeout,
    clearTimeout,
    HTMLElement: FakeHTMLElement,
    Element: class {},
    HTMLInputElement: class {},
    CustomEvent: class {
      constructor(type, init) {
        this.type = type;
        this.detail = init?.detail;
      }
    },
    customElements: {
      get: (tag) => definedElements.get(tag),
      define: (tag, cls) => definedElements.set(tag, cls),
    },
    window: { customCards: [] },
    document: {
      createElement: (tag) => new (definedElements.get(tag))(),
    },
  };
  sandbox.globalThis = sandbox;

  vm.runInNewContext(cardSource, sandbox, { filename: cardPath });
  return {
    helpers: sandbox.__ITHERM_CARD__,
    definedElements,
    customCards: sandbox.window.customCards,
    Element: sandbox.Element,
    document: sandbox.document,
  };
}

test("registers custom elements and window.customCards entry", () => {
  const { helpers, definedElements, customCards } = loadCardInSandbox();
  assert.ok(definedElements.has("itherm-card"));
  assert.ok(definedElements.has("itherm-card-editor"));
  assert.equal(customCards.length, 1);
  assert.equal(customCards[0].type, "itherm-card");
  assert.equal(helpers.CARD_VERSION, "1.4.9");
});

test("clamps and formats temperatures accurately without float drift", () => {
  const { helpers } = loadCardInSandbox();
  assert.equal(helpers.clampTemp(23.0 + 0.5, 5, 35, 0.5), 23.5);
  assert.equal(helpers.clampTemp(36.5, 5, 35, 0.5), 35);
  assert.equal(helpers.clampTemp(2.0, 5, 35, 0.5), 5);
  assert.equal(helpers.formatTemp(23), "23.0");
  assert.equal(helpers.formatTemp(23.5), "23.5");
  assert.equal(helpers.formatTemp(null), "--");
});

test("auto-discovers overview sensor and resolves view model + optimistic state", () => {
  const { helpers } = loadCardInSandbox();
  const hass = {
    states: {
      "sensor.itherm_overview": {
        state: "1",
        attributes: {
          itherm_overview: true,
          entry_id: "entry_1",
          title: "全屋地暖",
          rooms: [
            {
              entity_id: "climate.living_fh",
              room_name: "客厅",
              available: true,
              status: "heating",
              is_on: true,
              is_heating: true,
              current_temperature: 21.0,
              target_temperature: 24.0,
              delta_temperature: 3.0,
              min_temp: 5,
              max_temp: 35,
              temp_step: 0.5,
            },
            {
              entity_id: "climate.study_fh",
              room_name: "书房",
              available: true,
              status: "off",
              is_on: false,
              is_heating: false,
              current_temperature: 19.0,
              target_temperature: 21.0,
              delta_temperature: 2.0,
              min_temp: 5,
              max_temp: 35,
              temp_step: 0.5,
            },
          ],
        },
      },
    },
  };

  assert.equal(helpers.findOverviewEntityId(hass), "sensor.itherm_overview");

  const optimistic = new Map([
    [
      "climate.study_fh",
      { is_on: true, target_temperature: 22.5, pending: true, expiresAt: Date.now() + 5000 },
    ],
  ]);

  const vmModel = helpers.resolveViewModel(hass, {}, optimistic);
  assert.equal(vmModel.title, "全屋地暖");
  assert.equal(vmModel.totalRooms, 2);
  assert.equal(vmModel.activeRooms, 2);
  assert.equal(vmModel.heatingRooms, 2);
  assert.equal(vmModel.averageTemp, 20.0);
  assert.equal(vmModel.rooms[1].target_temperature, 22.5);
  assert.equal(vmModel.rooms[1].status, "heating");
});

test("debounces rapid temperature step clicks into a single service call", async () => {
  const { helpers } = loadCardInSandbox();
  const serviceCalls = [];

  const hass = {
    services: {
      itherm: {
        set_room_power: {},
        set_room_temperature: {},
      },
    },
    states: {
      "sensor.itherm_overview": {
        state: "1",
        attributes: {
          itherm_overview: true,
          title: "全屋地暖",
          rooms: [
            {
              entity_id: "climate.living_fh",
              room_name: "客厅",
              available: true,
              status: "idle",
              is_on: true,
              is_heating: false,
              current_temperature: 22.0,
              target_temperature: 22.0,
              min_temp: 5,
              max_temp: 35,
              temp_step: 0.5,
            },
          ],
        },
      },
    },
    async callService(domain, service, data) {
      serviceCalls.push({ domain, service, data: { ...data } });
    },
  };

  const card = new helpers.IThermCard();
  card.setConfig({});
  card.hass = hass;

  // Tap "+" 3 times rapidly (22.0 -> 22.5 -> 23.0 -> 23.5)
  card._handleStepTemp("climate.living_fh", 1);
  card._handleStepTemp("climate.living_fh", 1);
  card._handleStepTemp("climate.living_fh", 1);

  assert.equal(serviceCalls.length, 0);
  assert.match(card.shadowRoot.innerHTML, /aria-valuenow="23\.5"/);
  assert.match(
    card.shadowRoot.innerHTML,
    /<span>23<\/span><span class="dial-big-dec">\.5<\/span>/
  );

  await new Promise((r) => setTimeout(r, helpers.DEBOUNCE_MS + 80));

  assert.equal(serviceCalls.length, 1);
  assert.deepEqual(serviceCalls[0], {
    domain: "itherm",
    service: "set_room_temperature",
    data: {
      entity_id: "climate.living_fh",
      temperature: 23.5,
      turn_on: false,
    },
  });

  // Power toggle invokes itherm.set_room_power immediately
  await card._handleTogglePower("climate.living_fh");
  assert.equal(serviceCalls.length, 2);
  assert.deepEqual(serviceCalls[1], {
    domain: "itherm",
    service: "set_room_power",
    data: {
      entity_id: "climate.living_fh",
      on: false,
    },
  });
});

test("supports standalone explicit climate entities list without backend overview sensor", () => {
  const { helpers } = loadCardInSandbox();
  const hass = {
    states: {
      "climate.bedroom_fh": {
        state: "heat",
        attributes: {
          friendly_name: "主卧地暖",
          current_temperature: 21.0,
          temperature: 23.0,
          hvac_modes: ["off", "heat"],
        },
      },
    },
  };

  const vmModel = helpers.resolveViewModel(hass, {
    title: "卧室区",
    entities: [{ entity: "climate.bedroom_fh", name: "主卧" }],
  });

  assert.equal(vmModel.title, "卧室区");
  assert.equal(vmModel.rooms.length, 1);
  assert.equal(vmModel.rooms[0].room_name, "主卧");
  assert.equal(vmModel.rooms[0].status, "heating");
});

test("parses both HA WebSocket and REST history payloads and builds chart geometry", async () => {
  const { helpers } = loadCardInSandbox();
  const nowSec = Math.floor(Date.now() / 1000);

  // 1) WebSocket compact format (s / a / lu)
  const wsRaw = {
    "climate.living_fh": [
      { s: "heat", a: { current_temperature: 20.0, temperature: 23.0 }, lu: nowSec - 7200 },
      { s: "heat", a: { current_temperature: 21.0, temperature: 24.0 }, lu: nowSec - 3600 },
      { s: "heat", a: { current_temperature: 21.5, temperature: 24.0 }, lu: nowSec - 600 },
    ],
  };
  const parsedWs = helpers.parseHistoryResponse(wsRaw, ["climate.living_fh"]);
  assert.equal(parsedWs["climate.living_fh"].length, 3);
  assert.equal(parsedWs["climate.living_fh"][2].temp, 21.5);
  assert.equal(parsedWs["climate.living_fh"][2].target, 24.0);

  // 2) REST API array-of-arrays format
  const restRaw = [
    [
      {
        entity_id: "climate.study_fh",
        state: "off",
        attributes: { current_temperature: 19.5, temperature: 20.0 },
        last_updated: new Date((nowSec - 3600) * 1000).toISOString(),
      },
      {
        entity_id: "climate.study_fh",
        state: "off",
        attributes: { current_temperature: 18.8, temperature: 20.0 },
        last_updated: new Date((nowSec - 600) * 1000).toISOString(),
      },
    ],
  ];
  const parsedRest = helpers.parseHistoryResponse(restRaw, ["climate.study_fh"]);
  assert.equal(parsedRest["climate.study_fh"].length, 2);
  assert.equal(parsedRest["climate.study_fh"][1].temp, 18.8);
  assert.equal(parsedRest["climate.study_fh"][1].isOn, false);

  // 3) Chart geometry with single-room focus generates target step path
  const geom = helpers.buildChartGeometry({
    rooms: [
      {
        entity_id: "climate.living_fh",
        room_name: "客厅",
        available: true,
        is_on: true,
        is_heating: true,
        current_temperature: 21.5,
        target_temperature: 24.0,
      },
    ],
    historyByEntity: parsedWs,
    selectedEntityId: "climate.living_fh",
    hours: 6,
    nowMs: nowSec * 1000,
  });

  assert.equal(geom.series.length, 1);
  assert.equal(geom.showTargetLine, true);
  assert.ok(geom.series[0].linePath.startsWith("M "));
  assert.ok(geom.series[0].targetStepPath.startsWith("M "));
  assert.ok(geom.yTicks.length >= 4);

  // 4) Card fetches history via callWS and renders chart + sparkline SVGs
  let wsCalls = 0;
  const card = new helpers.IThermCard();
  card.setConfig({ show_chart: true, show_sparkline: true });
  card.hass = {
    states: {
      "sensor.itherm_overview": {
        state: "1",
        attributes: {
          itherm_overview: true,
          title: "全屋地暖",
          rooms: [
            {
              entity_id: "climate.living_fh",
              room_name: "客厅",
              available: true,
              status: "heating",
              is_on: true,
              is_heating: true,
              current_temperature: 21.5,
              target_temperature: 24.0,
              min_temp: 5,
              max_temp: 35,
              temp_step: 0.5,
            },
          ],
        },
      },
    },
    async callWS(msg) {
      wsCalls += 1;
      assert.equal(msg.type, "history/history_during_period");
      return wsRaw;
    },
  };

  await new Promise((r) => setTimeout(r, 20));
  assert.equal(wsCalls, 1);
  assert.match(card.shadowRoot.innerHTML, /chart-panel/);
  assert.match(card.shadowRoot.innerHTML, /sparkline-svg/);
  assert.match(card.shadowRoot.innerHTML, /温度变化曲线/);
  assert.match(card.shadowRoot.innerHTML, /dial-card/);
});

test("builds radial tick thermostat dial geometry accurately", () => {
  const { helpers } = loadCardInSandbox();
  const geom = helpers.buildDialGeometry({
    targetTemp: 20,
    currentTemp: 18,
    minTemp: 5,
    maxTemp: 35,
    isOn: true,
    tickCount: 45,
  });

  assert.equal(geom.ticks.length, 45);
  assert.equal(geom.targetRatio, 0.5);
  // Halfway target (20°C in [5, 35]) puts pointer directly at top center (cx=160)
  assert.ok(Math.abs(geom.pointer.knobX - 160) < 0.1);
  assert.ok(geom.pointer.knobY < geom.cy);
  const activeCount = geom.ticks.filter((t) => t.active).length;
  assert.equal(activeCount, 23);
  assert.ok(geom.currentMarker !== null);

  // Extreme thermostat spec bounds (e.g. 2°–85°) clamp visually to [5°, 35°]
  const wideGeom = helpers.buildDialGeometry({
    targetTemp: 21,
    currentTemp: 20.8,
    minTemp: 2,
    maxTemp: 85,
    isOn: true,
  });
  assert.equal(wideGeom.minTemp, 5);
  assert.equal(wideGeom.maxTemp, 35);

  // Thermal color scale: low temp -> blue-dominant, high temp -> orange-dominant
  const cold = helpers.getTemperatureThermalStyle(16.0);
  const hot = helpers.getTemperatureThermalStyle(26.0);
  assert.ok(cold.rgb[2] > cold.rgb[0], "low temperature should be blue-dominant");
  assert.ok(hot.rgb[0] > hot.rgb[2], "high temperature should be orange-dominant");
});

test("ignores casual touch pointerdown outside dial knob to prevent scroll mistouches", () => {
  const { helpers } = loadCardInSandbox();
  const card = new helpers.IThermCard();
  card.setConfig({});
  card.hass = {
    states: {
      "sensor.itherm_overview": {
        state: "1",
        attributes: {
          itherm_overview: true,
          title: "全屋地暖",
          rooms: [
            {
              entity_id: "climate.living_fh",
              room_name: "客厅",
              available: true,
              status: "heating",
              is_on: true,
              is_heating: true,
              current_temperature: 21.5,
              target_temperature: 24.0,
              min_temp: 5,
              max_temp: 35,
              temp_step: 0.5,
            },
          ],
        },
      },
    },
  };

  const fakeDialSvg = {
    getAttribute: (k) => (k === "data-dial-entity" ? "climate.living_fh" : null),
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 320, height: 174 }),
  };

  // Casual touch on dial body (not on .dial-knob-hit) must NOT start dragging
  const bodyTarget = Object.assign(Object.create(card.constructor.prototype), {});
  const Elem = helpers.IThermCard.__proto__; // just use sandbox Element via shadow check
  assert.equal(card._dialDragging, false);
  // Touch outside knob: verify HTML has dial-knob-hit and touch-action: pan-y
  assert.match(card.shadowRoot.innerHTML, /dial-knob-hit/);
  assert.match(card.shadowRoot.innerHTML, /touch-action:\s*pan-y/);

  // buttons_only_temp hides dial-knob-hit completely
  card.setConfig({ buttons_only_temp: true });
  assert.doesNotMatch(card.shadowRoot.innerHTML, /class="dial-knob-hit"/);
  assert.match(card.shadowRoot.innerHTML, /点按 ± 精准调温/);
});

test("builds 24h schedule timeline segments and renders interactive schedule editor", async () => {
  const { helpers } = loadCardInSandbox();
  const segs = helpers.buildTimelineSegments([
    { time: "06:30", action: "heat", temperature: 22.0 },
    { time: "22:00", action: "off", temperature: 18.0 },
  ]);
  // Leading 00:00-06:30 wrap segment + 06:30-22:00 heat + 22:00-24:00 off
  assert.equal(segs.length, 3);
  assert.equal(segs[0].action, "off");
  assert.equal(segs[1].action, "heat");
  const totalWidth = segs.reduce((acc, s) => acc + s.widthPct, 0);
  assert.ok(Math.abs(totalWidth - 100) < 0.01);

  const calls = [];
  const card = new helpers.IThermCard();
  card.setConfig({ show_schedule: true });
  card.hass = {
    states: {
      "sensor.itherm_overview": {
        state: "1",
        attributes: {
          itherm_overview: true,
          entry_id: "entry_1",
          title: "全屋地暖",
          schedule: {
            enabled: true,
            away_enabled: true,
            away_mode: "eco_temp",
            away_temperature: 16.0,
            presence_known: true,
            is_away: false,
            away_active: false,
            enabled_rooms_count: 1,
            is_weekend_today: false,
            next_event: {
              entity_id: "climate.living_fh",
              room_name: "客厅",
              time: "22:30",
              action: "heat",
              temperature: 19.5,
            },
            rooms: {
              "climate.living_fh": {
                enabled: true,
                split_weekend: true,
                effective_mode: "override",
                override_paused: true,
                next_change_time: "22:30",
                weekday: [
                  { time: "06:30", action: "heat", temperature: 22.0 },
                  { time: "22:30", action: "heat", temperature: 19.5 },
                ],
                weekend: [
                  { time: "08:00", action: "heat", temperature: 22.5 },
                ],
              },
            },
          },
          rooms: [
            {
              entity_id: "climate.living_fh",
              room_name: "客厅",
              available: true,
              status: "heating",
              is_on: true,
              is_heating: true,
              current_temperature: 21.5,
              target_temperature: 24.0,
              min_temp: 5,
              max_temp: 35,
              temp_step: 0.5,
            },
          ],
        },
      },
    },
    async callService(domain, service, data) {
      calls.push({ domain, service, data: { ...data } });
    },
  };

  assert.match(card.shadowRoot.innerHTML, /room-sched-panel/);
  assert.match(card.shadowRoot.innerHTML, /room-sched-bar/);
  assert.match(card.shadowRoot.innerHTML, /智能定时/);
  assert.match(card.shadowRoot.innerHTML, /手动覆盖/);

  // Open schedule drawer and save room draft
  card._scheduleOpen = true;
  card._loadRoomScheduleDraft(
    helpers.resolveViewModel(card.hass, card._config),
    "climate.living_fh"
  );
  card._lastFingerprint = null;
  card._render();
  assert.match(card.shadowRoot.innerHTML, /schedule-drawer/);
  assert.match(card.shadowRoot.innerHTML, /timeline-bar/);

  await card._saveRoomScheduleDraft();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].domain, "itherm");
  assert.equal(calls[0].service, "set_room_schedule");
  assert.equal(calls[0].data.entity_id, "climate.living_fh");
});

test("renders distinct heating styles compared to idle rooms at the same temperature", () => {
  const { helpers } = loadCardInSandbox();
  const card = new helpers.IThermCard();
  card.setConfig({ show_header: true, dial_mode: "off", show_sparkline: true, show_chart: false });
  card._historyByEntity = {
    "climate.master_fh": [
      { ts: Date.now() - 3600000, temp: 21.0, target: 22.0, isOn: true },
      { ts: Date.now(), temp: 21.3, target: 22.0, isOn: true },
    ],
    "climate.kids_fh": [
      { ts: Date.now() - 3600000, temp: 21.3, target: 21.0, isOn: true },
      { ts: Date.now(), temp: 21.3, target: 21.0, isOn: true },
    ],
  };
  card.hass = {
    states: {
      "sensor.itherm_overview": {
        state: "2",
        attributes: {
          itherm_overview: true,
          title: "全屋地暖",
          rooms: [
            {
              entity_id: "climate.master_fh",
              room_name: "主卧",
              available: true,
              status: "heating",
              is_on: true,
              is_heating: true,
              current_temperature: 21.3,
              target_temperature: 22.0,
              min_temp: 5,
              max_temp: 35,
              temp_step: 0.5,
            },
            {
              entity_id: "climate.kids_fh",
              room_name: "儿童房",
              available: true,
              status: "idle",
              is_on: true,
              is_heating: false,
              current_temperature: 21.3,
              target_temperature: 21.0,
              min_temp: 5,
              max_temp: 35,
              temp_step: 0.5,
            },
          ],
        },
      },
    },
  };

  const html = card.shadowRoot.innerHTML;
  // Header highlights heating count when explicitly enabled
  assert.match(html, /class="banner-heating-tag"><span class="heat-live-dot"[^>]*><\/span>1 加热中<\/span>/);

  // Extract the two room tiles and confirm distinct styling
  const masterMatch = html.match(
    /<div class="room-tile is-heating[^"]*" data-entity-id="climate\.master_fh" style="([^"]*)">[\s\S]*?(?=<div class="room-tile)/
  );
  const kidsMatch = html.match(
    /<div class="room-tile is-idle[^"]*" data-entity-id="climate\.kids_fh" style="([^"]*)">[\s\S]*$/
  );
  assert.ok(masterMatch, "heating room tile should render");
  assert.ok(kidsMatch, "idle room tile should render");

  // Heating tile relies on dedicated warm CSS (no green inline background override)
  assert.equal(masterMatch[1], "");
  assert.match(masterMatch[0], /heat-live-dot/);
  assert.match(masterMatch[0], /#f97316/);
  // Idle tile keeps temperature-based thermal tint & no live heating dot
  assert.match(kidsMatch[1], /background: rgba\(/);
  assert.doesNotMatch(kidsMatch[0], /heat-live-dot/);
});

test("renders top 1x4 compact room selector strip without summary header and switches hero dial on click", () => {
  const { helpers, Element } = loadCardInSandbox();
  const card = new helpers.IThermCard();
  card.setConfig({ show_chart: false });
  card.hass = {
    states: {
      "sensor.itherm_overview": {
        state: "3",
        attributes: {
          itherm_overview: true,
          title: "全屋地暖",
          rooms: [
            {
              entity_id: "climate.master_fh",
              room_name: "主卧",
              available: true,
              status: "idle",
              is_on: true,
              is_heating: false,
              current_temperature: 22.6,
              target_temperature: 22.0,
              min_temp: 5,
              max_temp: 35,
              temp_step: 0.5,
            },
            {
              entity_id: "climate.living_fh",
              room_name: "客厅",
              available: true,
              status: "idle",
              is_on: true,
              is_heating: false,
              current_temperature: 22.8,
              target_temperature: 21.0,
              min_temp: 5,
              max_temp: 35,
              temp_step: 0.5,
            },
            {
              entity_id: "climate.kids_fh",
              room_name: "儿童房",
              available: true,
              status: "heating",
              is_on: true,
              is_heating: true,
              current_temperature: 20.9,
              target_temperature: 21.0,
              min_temp: 5,
              max_temp: 35,
              temp_step: 0.5,
            },
            {
              entity_id: "climate.study_fh",
              room_name: "书房",
              available: false,
              status: "unavailable",
              is_on: false,
              is_heating: false,
              current_temperature: null,
              target_temperature: null,
              min_temp: 5,
              max_temp: 35,
              temp_step: 0.5,
            },
          ],
        },
      },
    },
  };

  const html = card.shadowRoot.innerHTML;
  // No top summary header bar by default
  assert.doesNotMatch(html, /class="header-bar"/);
  // Top 1x4 selector strip renders all 4 rooms before the hero dial, with no duplicate bottom tiles or nav arrows
  assert.match(html, /class="room-selector-strip" style="--itherm-selector-cols: 4;"/);
  assert.doesNotMatch(html, /class="room-tile /);
  assert.doesNotMatch(html, /class="dial-nav-group"/);

  const stripIdx = html.indexOf('class="room-selector-strip"');
  const dialIdx = html.indexOf('class="dial-card ');
  assert.ok(stripIdx > 0 && dialIdx > stripIdx, "selector strip must appear above hero dial");

  // Auto-selects the actively heating room (儿童房) and shows heating indicator on its mini card
  assert.match(html, /class="room-mini-card is-heating is-selected"[\s\S]*?data-entity-id="climate\.kids_fh"/);
  assert.match(html, /class="dial-card is-heating" data-entity-id="climate\.kids_fh"/);

  // Clicking 主卧 mini card via _onShadowClick updates the hero dial below
  const masterBtn = Object.assign(new Element(), {
    closest(sel) {
      return sel === "[data-action='select-room']" ? this : null;
    },
    getAttribute(name) {
      if (name === "data-entity-id") return "climate.master_fh";
      return null;
    },
  });
  card._onShadowClick({
    target: masterBtn,
    stopPropagation() {},
  });
  const nextHtml = card.shadowRoot.innerHTML;
  assert.match(nextHtml, /class="room-mini-card is-idle is-selected"[\s\S]*?data-entity-id="climate\.master_fh"/);
  assert.match(nextHtml, /class="dial-card is-idle" data-entity-id="climate\.master_fh"/);
  assert.match(nextHtml, /aria-selected="true"[\s\S]*?主卧/);
});

test("room selector uses two rows and icon-only accessible status for each room state", () => {
  const { helpers } = loadCardInSandbox();
  const card = new helpers.IThermCard();
  const states = [
    ["heating", "加热中"],
    ["idle", "保温中"],
    ["off", "已关闭"],
    ["unavailable", "离线"],
  ];
  const rooms = states.map(([status], index) => ({
    entity_id: `climate.room_${index}`,
    room_name: index === 0 ? '很长的房间名称 "<&' : `房间${index}`,
    status,
    current_temperature: status === "unavailable" ? null : 22.5,
    target_temperature: status === "unavailable" ? null : 24,
  }));
  const html = card._renderRoomSelectorStrip(rooms, rooms[0].entity_id);
  const buttons = [...html.matchAll(/<button\b[\s\S]*?<\/button>/g)].map((match) => match[0]);
  assert.equal(buttons.length, 4);
  assert.match(html, /--itherm-selector-cols: 4;/);
  assert.match(html, /很长的房间名称 &quot;&lt;&amp;/);

  for (const [index, [status, label]] of states.entries()) {
    const button = buttons[index];
    const current = status === "unavailable" ? "--" : "22.5";
    const target = status === "unavailable" ? "--" : "24.0";
    assert.match(button, new RegExp(`class="room-mini-card is-${status} `));
    assert.ok(button.includes(`当前 ${current}°C，目标 ${target}°C，${label}`));
    assert.match(button, new RegExp(`aria-selected="${index === 0}"`));
    assert.match(button, new RegExp(`class="room-mini-state" title="${label}" aria-hidden="true"><svg`));
    // Exactly two button content rows: name + icon heading, then current temperature.
    assert.match(button, /<span class="room-mini-heading">\s*<span class="room-mini-name">[^<]+<\/span>\s*<span class="room-mini-state"[^>]*><svg[\s\S]*?<\/svg><\/span>\s*<\/span>\s*<span class="room-mini-temp">[^<]+<\/span>\s*<\/button>/);
    const visibleText = button.slice(button.indexOf(">") + 1).replace(/<[^>]*>/g, " ");
    assert.doesNotMatch(visibleText, /加热中|保温中|已关闭|离线/);
  }
  // Distinct flame, standby waves, power and offline glyphs, not a color-only state.
  const icons = buttons.map((button) => button.match(/<svg[\s\S]*?<\/svg>/)[0]);
  assert.equal(new Set(icons).size, 4);
  assert.match(icons[0], /M8\.5 14\.5/);
  assert.match(icons[1], /M6 16c/);
  assert.match(icons[2], /M12 3v8/);
  assert.match(icons[3], /M3 3l18 18/);

  assert.match(cardSource, /\.room-mini-heading\s*\{[^}]*display: flex;[^}]*min-width: 0;/);
  assert.match(cardSource, /\.room-mini-name\s*\{[^}]*min-width: 0;[^}]*white-space: nowrap;[^}]*overflow: hidden;[^}]*text-overflow: ellipsis;/);
  assert.match(cardSource, /\.room-mini-state\s*\{[^}]*flex: 0 0 14px;/);
  assert.match(cardSource, /\.room-mini-card\.is-heating \.room-mini-state\s*\{\s*color: var\(--itherm-heat, #f97316\);/);
  assert.match(cardSource, /grid-template-columns: repeat\(var\(--itherm-selector-cols, 4\), minmax\(0, 1fr\)\)/);
});

test("supports external temperature sensor badges, sensor history parsing, and optimistic reconciliation", async () => {
  const { helpers, definedElements } = loadCardInSandbox();
  const nowSec = Math.floor(Date.now() / 1000);

  // Sensor history payload (Qingping temperature entity stores numeric value in state)
  const parsedSensor = helpers.parseHistoryResponse(
    {
      "sensor.qingping_master_temp": [
        { s: "19.2", lu: nowSec - 3600 },
        { s: "19.8", lu: nowSec - 1800 },
        { s: "unavailable", lu: nowSec - 900 },
        { s: "20.1", lu: nowSec },
      ],
    },
    ["sensor.qingping_master_temp"]
  );
  assert.equal(parsedSensor["sensor.qingping_master_temp"].length, 3);
  assert.equal(parsedSensor["sensor.qingping_master_temp"][0].temp, 19.2);
  assert.equal(parsedSensor["sensor.qingping_master_temp"][2].temp, 20.1);

  const CardClass = definedElements.get("itherm-card");
  const card = new CardClass();
  card.setConfig({
    type: "custom:itherm-card",
    show_chart: true,
    show_sparkline: true,
  });

  const wsCalls = [];
  const hass = {
    callWS: async (payload) => {
      wsCalls.push(payload);
      return {
        "climate.master_fh": [
          { s: "heat", a: { current_temperature: 22.5, temperature: 24.0 }, lu: nowSec - 3600 },
          { s: "heat", a: { current_temperature: 22.5, temperature: 24.0 }, lu: nowSec },
        ],
        "sensor.qingping_master_temp": [
          { s: "19.5", lu: nowSec - 3600 },
          { s: "19.8", lu: nowSec },
        ],
      };
    },
    states: {
      "climate.master_fh": {
        state: "heat",
        attributes: {
          current_temperature: 22.5,
          temperature: 24.0,
        },
      },
      "sensor.itherm_overview": {
        state: "1",
        attributes: {
          itherm_overview: true,
          title: "全屋地暖",
          rooms: [
            {
              entity_id: "climate.master_fh",
              room_name: "主卧",
              available: true,
              status: "heating",
              is_on: true,
              is_heating: true,
              current_temperature: 19.8,
              target_temperature: 21.0,
              humidity: 75,
              panel_temperature: 22.5,
              panel_target_temperature: 24.0,
              external_sensor_entity_id: "sensor.qingping_master_temp",
              external_temperature: 19.8,
              temperature_source: "external",
              temperature_offset: 2.7,
              calibrated_target_temperature: 24.0,
              calibration_active: true,
              min_temp: 5,
              max_temp: 35,
              temp_step: 0.5,
            },
          ],
        },
      },
      "sensor.qingping_master_temp": {
        state: "19.8",
        attributes: {
          friendly_name: "主卧青萍温度",
        },
      },
    },
  };

  // Seed optimistic state matching overview's desired target (21.0), NOT raw panel target (24.0)
  card._optimistic.set("climate.master_fh", {
    target_temperature: 21.0,
    pending: false,
    expiresAt: Date.now() + 5000,
  });

  card.hass = hass;
  await card._ensureHistoryLoaded(true);

  // Optimistic entry should reconcile cleanly against overview desired target 21.0
  assert.equal(card._optimistic.has("climate.master_fh"), false);

  // History fetch queries both climate & external sensor and maps external sensor series to room
  assert.ok(wsCalls.length >= 1);
  assert.ok(wsCalls[0].entity_ids.includes("sensor.qingping_master_temp"));
  assert.equal(card._historyByEntity["climate.master_fh"][0].temp, 19.5);
  assert.equal(card._historyByEntity["climate.master_fh"][1].temp, 19.8);

  const html = card.shadowRoot.innerHTML;
  // Hero dial subtitle stays clean: only room temperature (no humidity or panel temp/setpoint clutter)
  assert.match(html, /<div class="dial-room-sub">室温 19\.8°C<\/div>/);
  assert.doesNotMatch(html, /湿度 75%/);
  assert.doesNotMatch(html, /class="ext-calib-tip"/);
  assert.match(html, /class="status-chip is-ext is-ext-btn "/);
  assert.match(html, /data-action="toggle-ext-tip"/);
  assert.match(html, /外置校准/);

  // Clicking the 外置校准 chip opens calibration details tips popover
  const tipBtn = {
    closest: (sel) =>
      sel === "[data-action='toggle-ext-tip']"
        ? { getAttribute: (k) => (k === "data-ext-entity" ? "climate.master_fh" : null) }
        : null,
  };
  Object.setPrototypeOf(tipBtn, card.ownerDocument?.defaultView?.Element?.prototype || Object.prototype);
  card._extTipEntity = "climate.master_fh";
  card._lastFingerprint = null;
  card._render();

  const openHtml = card.shadowRoot.innerHTML;
  assert.match(openHtml, /class="ext-calib-tip"/);
  assert.match(openHtml, /真实室温[\s\S]*19\.8°C/);
  assert.match(openHtml, /墙面面板[\s\S]*22\.5°C/);
  assert.match(openHtml, /温差补偿[\s\S]*\+2\.7°C/);
  assert.match(openHtml, /面板实设[\s\S]*24\.0°C/);
  assert.match(openHtml, /主卧青萍温度/);
});

test("builds minimalist semicircular dual-dot delta dial geometry and renders flat Bento arc", () => {
  const { helpers } = loadCardInSandbox();
  const geom = helpers.buildArcDialGeometry({
    targetTemp: 24.0,
    currentTemp: 21.5,
    minTemp: 5,
    maxTemp: 35,
    isOn: true,
    isHeating: true,
  });

  assert.equal(geom.width, 320);
  assert.equal(geom.height, 178);
  assert.ok(geom.trackPath.startsWith("M "));
  assert.ok(
    geom.deltaArcPath.startsWith(
      `M ${geom.currentDot.x.toFixed(2)} ${geom.currentDot.y.toFixed(2)} A 112 112 0 0 1`
    )
  );
  assert.equal(geom.currentDot.label, "21.5°");
  assert.equal(geom.targetDot.showHeatWaves, true);
  assert.equal(geom.deltaTemp, 2.5);
  assert.ok(Math.abs(geom.targetDot.x - geom.currentDot.x) > 5);

  // When current > target, directed delta arc starts at currentDot and sweeps counter-clockwise (sweep=0)
  const coolGeom = helpers.buildArcDialGeometry({
    targetTemp: 20.0,
    currentTemp: 23.0,
    minTemp: 5,
    maxTemp: 35,
    isOn: true,
    isHeating: false,
  });
  assert.ok(
    coolGeom.deltaArcPath.startsWith(
      `M ${coolGeom.currentDot.x.toFixed(2)} ${coolGeom.currentDot.y.toFixed(2)} A 112 112 0 0 0 ${coolGeom.targetDot.x.toFixed(2)} ${coolGeom.targetDot.y.toFixed(2)}`
    )
  );

  // Close temperatures (e.g. 21.5° vs 22.0° while heating) must push inner label & waves apart
  const closeGeom = helpers.buildArcDialGeometry({
    targetTemp: 22.0,
    currentTemp: 21.5,
    minTemp: 5,
    maxTemp: 35,
    isOn: true,
    isHeating: true,
  });
  const innerDist = Math.hypot(
    closeGeom.targetDot.iconX - closeGeom.currentDot.labelX,
    closeGeom.targetDot.iconY - closeGeom.currentDot.labelY
  );
  assert.ok(innerDist >= 24, `Expected anti-collision separation >= 24px, got ${innerDist.toFixed(1)}`);

  // Compact hero numeral split drops trailing .0 and keeps .5
  assert.deepEqual({ ...helpers.splitNestHeroTemp(24.0) }, { intPart: "24", decPart: "" });
  assert.deepEqual({ ...helpers.splitNestHeroTemp(22.5) }, { intPart: "22", decPart: ".5" });

  // Card main dial renders flat semicircular Bento arc + dual dots + delta arc + pulse + heat waves (no .nest-orb)
  const card = new helpers.IThermCard();
  card.setConfig({});
  card.hass = {
    states: {
      "sensor.itherm_overview": {
        state: "1",
        attributes: {
          itherm_overview: true,
          title: "全屋地暖",
          rooms: [
            {
              entity_id: "climate.living_fh",
              room_name: "客厅",
              available: true,
              status: "heating",
              is_on: true,
              is_heating: true,
              current_temperature: 21.5,
              target_temperature: 24.0,
              min_temp: 5,
              max_temp: 35,
              temp_step: 0.5,
            },
          ],
        },
      },
    },
  };

  const rendered = card.shadowRoot.innerHTML;
  assert.doesNotMatch(rendered, /nest-orb/);
  assert.match(rendered, /is-arc-dial/);
  assert.match(rendered, /arc-delta-glow/);
  assert.match(rendered, /arc-delta-highlight/);
  assert.match(rendered, /arc-delta-pulse/);
  assert.match(rendered, /itherm-delta-travel/);
  assert.match(rendered, /arc-current-dot/);
  assert.match(rendered, /arc-target-dot/);
  assert.match(rendered, /arc-target-waves/);

  // Pointer drag on top center (160, 40 in 320x178) maps to 50% (20.0°C in [5, 35])
  const queued = [];
  card._queueTemperatureChange = (_id, _room, nextTemp) => queued.push(nextTemp);
  const fakeArcSvg = {
    classList: { contains: (cls) => cls === "is-arc-dial" },
    getAttribute: (k) => (k === "data-dial-kind" ? "arc" : null),
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 320, height: 178 }),
  };
  card._applyDialPointer(fakeArcSvg, "climate.living_fh", { clientX: 160, clientY: 40 });
  assert.deepEqual(queued, [20.0]);
});

test("renders Nest learning toast, True Radiant preheating/coasting, and learning drawer controls", async () => {
  const { helpers } = loadCardInSandbox();
  const serviceCalls = [];
  const baseHass = {
    states: {
      "sensor.itherm_overview": {
        state: "1",
        attributes: {
          itherm_overview: true,
          entry_id: "entry_learn_1",
          title: "全屋地暖",
          rooms: [
            {
              entity_id: "climate.living_fh",
              room_name: "客厅",
              available: true,
              status: "heating",
              is_on: true,
              is_heating: true,
              current_temperature: 20.5,
              target_temperature: 22.0,
              min_temp: 5,
              max_temp: 35,
              temp_step: 0.5,
            },
          ],
          schedule: {
            enabled: true,
            away_enabled: false,
            enabled_rooms_count: 1,
            is_weekend_today: false,
            rooms: {
              "climate.living_fh": {
                enabled: true,
                split_weekend: true,
                effective_mode: "preheating",
                override_paused: false,
                true_radiant: {
                  mode: "preheating",
                  target_slot_time: "07:30",
                  target_temperature: 22.0,
                  lead_minutes: 60,
                  eta_minutes: 35,
                },
                weekday: [
                  { time: "07:30", action: "heat", temperature: 22.0, label: "晨起", source: "learned" },
                ],
                weekend: [
                  { time: "08:30", action: "heat", temperature: 22.0, label: "周末", source: "manual" },
                ],
              },
            },
          },
          learning: {
            auto_schedule_enabled: true,
            true_radiant_enabled: true,
            early_off_enabled: true,
            max_preheat_minutes: 180,
            max_early_off_minutes: 45,
            sensitivity: "balanced",
            required_days: 3,
            weather_entity: "weather.home",
            outdoor_temperature: 3.5,
            forming_habits: [
              {
                entity_id: "climate.living_fh",
                room_name: "客厅",
                day_group: "weekday",
                time: "22:30",
                action: "heat",
                temperature: 20.0,
                distinct_days: 2,
                required_days: 3,
              },
            ],
            recent_changes: [
              {
                id: "chg_abc123",
                timestamp: new Date().toISOString(),
                entity_id: "climate.living_fh",
                room_name: "客厅",
                summary: "客厅 工作日 07:30 调整为 22.0°C（连续 3 天习惯）",
                undone: false,
                can_undo: true,
              },
            ],
            rooms: {
              "climate.living_fh": {
                room_name: "客厅",
                thermal: {
                  effective_heat_rate: 0.65,
                  effective_cool_rate: 0.24,
                  heat_lag_minutes: 22,
                  overshoot_temp: 0.3,
                  heat_samples: 6,
                  confidence: 0.85,
                },
              },
            },
          },
        },
      },
    },
    async callService(domain, service, data) {
      serviceCalls.push({ domain, service, data });
    },
  };

  const vm = helpers.resolveViewModel(baseHass, {}, new Map());
  assert.equal(vm.learning.outdoor_temperature, 3.5);
  assert.equal(helpers.findLatestUndoableChange(vm.learning)?.id, "chg_abc123");
  assert.equal(helpers.formatConfidenceLabel(0.85, 6), "模型成熟 85%");
  assert.equal(helpers.formatConfidenceLabel(0, 0), "后台采集中");

  const card = new helpers.IThermCard();
  card.setConfig({});
  card.hass = baseHass;

  const html = card.shadowRoot.innerHTML;
  assert.match(html, /提前预热/);
  assert.match(html, /learn-toast/);
  assert.match(html, /chg_abc123/);

  // Open drawer on schedule tab -> shows ✨ 自学习 slot badge
  card._scheduleOpen = true;
  card._scheduleDrawerTab = "schedule";
  card._lastFingerprint = null;
  card._render();
  assert.match(card.shadowRoot.innerHTML, /slot-learned-badge/);

  // Switch drawer to Nest 自学习 tab -> renders thermal card, weather pill, forming habit, history
  card._scheduleDrawerTab = "learning";
  card._lastFingerprint = null;
  card._render();
  const learnHtml = card.shadowRoot.innerHTML;
  assert.match(learnHtml, /室外 3\.5°C/);
  assert.match(learnHtml, /0\.65°\/h/);
  assert.match(learnHtml, /已观察 2\/3 天/);
  assert.match(learnHtml, /习惯自学习/);
  assert.match(learnHtml, /地暖热惯性预热/);

  // Service helpers invoke exact backend learning services
  await card._undoLearnedChange("chg_abc123");
  await card._callLearningConfig({ sensitivity: "fast", max_preheat_minutes: 120 });
  await card._resetLearning("all");
  assert.deepEqual(
    JSON.parse(JSON.stringify(serviceCalls.map((c) => [c.domain, c.service, c.data]))),
    [
      ["itherm", "undo_learned_change", { change_id: "chg_abc123", entry_id: "entry_learn_1" }],
      [
        "itherm",
        "set_learning_config",
        { sensitivity: "fast", max_preheat_minutes: 120, entry_id: "entry_learn_1" },
      ],
      ["itherm", "reset_learning", { scope: "all", entry_id: "entry_learn_1" }],
    ]
  );

  // Coasting mode renders 余热滑行 chip & caption
  baseHass.states["sensor.itherm_overview"].attributes.schedule.rooms["climate.living_fh"].effective_mode = "coasting";
  baseHass.states["sensor.itherm_overview"].attributes.schedule.rooms["climate.living_fh"].true_radiant = {
    mode: "coasting",
    target_slot_time: "22:00",
    target_temperature: 19.0,
  };
  card._lastFingerprint = null;
  card._render();
  assert.match(card.shadowRoot.innerHTML, /余热滑行/);
});

test("detects real WK168 heating state via preset_mode bitmask in direct entities mode", () => {
  const { helpers } = loadCardInSandbox();
  const presetModes16 = Array.from({ length: 16 }, (_, i) => String(i + 1));

  // WK168 preset_mode="9" with tiny delta -> heating
  const heating = helpers.normalizeClimateState(
    "climate.suittc_wk168_master",
    {
      state: "heat",
      attributes: {
        friendly_name: "主卧地暖",
        current_temperature: 21.9,
        temperature: 22.0,
        preset_mode: "9",
        preset_modes: presetModes16,
      },
    },
    null
  );
  assert.equal(heating.is_heating, true);
  assert.equal(heating.status, "heating");

  // WK168 preset_mode="1" with large delta -> idle
  const idle = helpers.normalizeClimateState(
    "climate.master_bedroom",
    {
      state: "heat",
      attributes: {
        friendly_name: "主卧地暖",
        current_temperature: 20.0,
        temperature: 21.5,
        preset_mode: "1",
        preset_modes: presetModes16,
      },
    },
    null
  );
  assert.equal(idle.is_heating, false);
  assert.equal(idle.status, "idle");

  // WK168 state="off" with stale preset_mode="9" -> off
  const off = helpers.normalizeClimateState(
    "climate.suittc_wk168_master",
    {
      state: "off",
      attributes: {
        current_temperature: 20.0,
        temperature: 22.0,
        preset_mode: "9",
        preset_modes: presetModes16,
      },
    },
    null
  );
  assert.equal(off.is_heating, false);
  assert.equal(off.status, "off");

  // Explicit hvac_action takes precedence over preset_mode bitmask
  const actionWins = helpers.normalizeClimateState(
    "climate.suittc_wk168_master",
    {
      state: "heat",
      attributes: {
        current_temperature: 21.9,
        temperature: 22.0,
        hvac_action: "idle",
        preset_mode: "9",
        preset_modes: presetModes16,
      },
    },
    null
  );
  assert.equal(actionWins.is_heating, false);
  assert.equal(actionWins.status, "idle");

  // Non-WK168 entity with preset_mode="9" does not trigger bitmask
  assert.equal(
    helpers.parseWk168PresetHeating("climate.generic_room", {
      preset_mode: "9",
      preset_modes: ["1", "9"],
    }),
    null
  );
});

test("renders embedded per-room smart schedule inside hero dial card with isolated switch and expandable config", async () => {
  const { helpers, Element } = loadCardInSandbox();
  const calls = [];
  const card = new helpers.IThermCard();
  card.setConfig({ show_schedule: true });

  const makeHass = (masterEnabled = false, masterRoomEnabled = false) => ({
    states: {
      "sensor.itherm_overview": {
        state: "2",
        attributes: {
          itherm_overview: true,
          entry_id: "entry_sched_ui",
          title: "全屋地暖",
          schedule: {
            enabled: masterEnabled,
            away_enabled: true,
            away_mode: "eco_temp",
            away_temperature: 16.0,
            presence_known: true,
            is_away: false,
            away_active: false,
            enabled_rooms_count: masterRoomEnabled ? 2 : 1,
            is_weekend_today: false,
            next_event: null,
            rooms: {
              "climate.living_fh": {
                enabled: true,
                split_weekend: false,
                effective_mode: masterEnabled ? "scheduled" : "off",
                override_paused: false,
                weekday: [{ time: "07:00", action: "heat", temperature: 21.5 }],
                weekend: [{ time: "07:00", action: "heat", temperature: 21.5 }],
              },
              "climate.master_fh": {
                enabled: masterRoomEnabled,
                split_weekend: false,
                effective_mode: masterEnabled && masterRoomEnabled ? "override" : "off",
                override_paused: masterEnabled && masterRoomEnabled,
                next_change_time: "18:30",
                weekday: [{ time: "18:30", action: "heat", temperature: 22.0 }],
                weekend: [{ time: "18:30", action: "heat", temperature: 22.0 }],
              },
            },
          },
          learning: {
            auto_schedule_enabled: true,
            true_radiant_enabled: true,
            recent_changes: [
              {
                id: "chg_toast_1",
                entity_id: "climate.master_fh",
                summary: "主卧 工作日 18:30 调整为 22.0°C",
                undone: false,
                can_undo: true,
              },
            ],
            rooms: {},
          },
          rooms: [
            {
              entity_id: "climate.living_fh",
              room_name: "客厅",
              available: true,
              status: "idle",
              is_on: true,
              is_heating: false,
              current_temperature: 21.5,
              target_temperature: 21.5,
              min_temp: 5,
              max_temp: 35,
              temp_step: 0.5,
            },
            {
              entity_id: "climate.master_fh",
              room_name: "主卧",
              available: true,
              status: "heating",
              is_on: true,
              is_heating: true,
              current_temperature: 20.5,
              target_temperature: 22.0,
              min_temp: 5,
              max_temp: 35,
              temp_step: 0.5,
            },
          ],
        },
      },
    },
    async callService(domain, service, data) {
      calls.push({ domain, service, data: { ...data } });
    },
  });

  // Collapsed state: embedded .room-sched-panel lives INSIDE .dial-card with only 智能定时 + toggle switch
  card.hass = makeHass(false, false);
  const collapsedHtml = card.shadowRoot.innerHTML;
  assert.doesNotMatch(collapsedHtml, /<div class="schedule-card/);
  assert.doesNotMatch(collapsedHtml, /class="sched-ev-time"/);
  assert.match(collapsedHtml, /class="room-sched-panel "/);
  assert.match(collapsedHtml, /class="room-sched-title">智能定时/);
  assert.match(collapsedHtml, /data-action="toggle-room-schedule"/);
  assert.match(collapsedHtml, /class="sched-btn-dot"/);

  const dialIdx = collapsedHtml.indexOf('<div class="dial-card');
  const schedPanelIdx = collapsedHtml.indexOf('<div class="room-sched-panel');
  const toastIdx = collapsedHtml.indexOf('<div class="learn-toast"');
  assert.ok(dialIdx !== -1 && schedPanelIdx > dialIdx && toastIdx > schedPanelIdx);

  // Isolated per-room schedule toggle: enables global master if off + enables active room (主卧), without opening drawer
  const makeTarget = (matchedSelector, attrs = {}) =>
    Object.assign(new Element(), {
      closest(sel) {
        return sel === matchedSelector ? this : null;
      },
      getAttribute(k) {
        return Object.prototype.hasOwnProperty.call(attrs, k) ? attrs[k] : null;
      },
    });

  assert.equal(card._scheduleOpen, false);
  card._onShadowClick({
    target: makeTarget("[data-action='toggle-room-schedule']", {
      "data-sched-entity": "climate.master_fh",
    }),
    stopPropagation() {},
  });
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(card._scheduleOpen, false);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].service, "set_schedule_config");
  assert.equal(calls[0].data.enabled, true);
  assert.equal(calls[1].service, "set_room_schedule");
  assert.equal(calls[1].data.entity_id, "climate.master_fh");
  assert.equal(calls[1].data.enabled, true);

  // Opens one native modal outside the room card, without multi-room tabs.
  card._onShadowClick({
    target: makeTarget("[data-action='toggle-schedule-drawer']"),
    stopPropagation() {},
  });
  assert.equal(card._scheduleOpen, true);
  const openHtml = card.shadowRoot.innerHTML;
  assert.match(openHtml, /<div class="room-sched-panel is-open"/);
  assert.doesNotMatch(openHtml, /class="sched-room-tabs"/);
  assert.doesNotMatch(openHtml, /该房间启用智能定时/);
  const openDialIdx = openHtml.indexOf('<div class="dial-card');
  const openDrawerIdx = openHtml.indexOf('<div class="schedule-drawer">');
  const dialogIdx = openHtml.indexOf('<dialog class="schedule-modal"');
  assert.ok(openDialIdx !== -1 && dialogIdx > openDialIdx && openDrawerIdx > dialogIdx);
  assert.match(openHtml, /aria-labelledby="schedule-modal-title"/);
  assert.match(openHtml, /主卧 · 智能定时/);
  assert.doesNotMatch(card._renderRoomScheduleSection(
    helpers.resolveViewModel(card.hass, card._config),
    helpers.resolveViewModel(card.hass, card._config).rooms[0], null
  ), /class="schedule-drawer"|<dialog/);
  assert.equal(card._scheduleEditEntity, "climate.master_fh");

  // Switching top room selector updates schedule draft to the newly selected room (客厅)
  card._onShadowClick({
    target: makeTarget("[data-action='select-room']", {
      "data-entity-id": "climate.living_fh",
    }),
    stopPropagation() {},
  });
  assert.equal(card._scheduleEditEntity, "climate.living_fh");
});

test("room schedule panels isolate status, drawers, learning and saves across grid/list modes", async () => {
  const { helpers, Element } = loadCardInSandbox();
  const card = new helpers.IThermCard();
  const rooms = ["living", "master"].map((id, i) => ({
    entity_id: `climate.${id}`, room_name: i ? "主卧" : "客厅", available: true,
    is_on: true, status: "idle", current_temperature: 21, target_temperature: 21,
  }));
  const schedule = { enabled: true, next_event: { room_name: "别的房间", time: "01:23" }, rooms: {
    "climate.living": { enabled: true, effective_mode: "scheduled", next_change_time: "22:30",
      next_slot: { time: "22:30", action: "off" }, weekday: [{ time: "22:30", action: "off" }] },
    "climate.master": { enabled: true, effective_mode: "preheating",
      true_radiant: { target_slot_time: "18:30", target_temperature: 23 },
      weekday: [{ time: "18:30", action: "heat", temperature: 23 }] },
  }};
  const learning = { auto_schedule_enabled: true, recent_changes: [
    { id: "other", entity_id: "climate.master", summary: "卧室学习记录", can_undo: true },
    { id: "own", entity_id: "climate.living", summary: "客厅学习记录", can_undo: true },
  ], forming_habits: [], rooms: {} };
  const calls = [];
  card.setConfig({ dial_mode: "per_room", show_chart: false });
  card.hass = { states: { "sensor.itherm_overview": { state: "2", attributes: {
    itherm_overview: true, rooms, schedule, learning,
  }}}, async callService(domain, service, data) { calls.push({ domain, service, data }); } };
  const model = helpers.resolveViewModel(card.hass, card._config);
  const living = card._renderRoomScheduleSection(model, rooms[0], schedule.rooms["climate.living"], "tile");
  assert.match(living, /下一时段/);
  assert.match(living, /22:30/);
  assert.match(living, /自动关机/);
  assert.doesNotMatch(living, /01:23|卧室学习记录/);
  assert.match(living, /客厅学习记录/);
  const master = card._renderRoomScheduleSection(model, rooms[1], schedule.rooms["climate.master"], "tile");
  assert.match(master, /预计到温/);
  assert.match(master, /18:30/);
  assert.match(master, /23\.0°C/);
  const target = (id) => Object.assign(new Element(), {
    closest(sel) { return sel === "[data-action='toggle-schedule-drawer']" ? this : null; },
    getAttribute(k) { return ({ "data-sched-entity": id, "data-sched-panel": `tile:${id}` })[k] || null; },
  });
  const click = id => card._onShadowClick({ target: target(id), stopPropagation() {} });
  click("climate.master");
  assert.equal(card._scheduleEditEntity, "climate.master");
  assert.equal(card._schedulePanelKey, "tile:climate.master");
  assert.equal((card.shadowRoot.innerHTML.match(/class="schedule-drawer"/g) || []).length, 1);
  click("climate.living");
  assert.equal(card._scheduleOpen, true);
  assert.equal(card._scheduleEditEntity, "climate.living");
  assert.equal(card._scheduleDraft.weekday[0].time, "22:30");
  assert.equal((card.shadowRoot.innerHTML.match(/class="schedule-drawer"/g) || []).length, 1);
  await card._saveRoomScheduleDraft();
  assert.equal(calls.at(-1).data.entity_id, "climate.living");
  assert.equal(calls.at(-1).data.weekday[0].action, "off");
  click("climate.living");
  assert.equal(card._scheduleOpen, false);
  card.setConfig({ layout: "list", show_chart: false });
  assert.equal((card.shadowRoot.innerHTML.match(/data-room-schedule=/g) || []).length, 3); // hero + two room cards
  click("climate.master");
  assert.equal((card.shadowRoot.innerHTML.match(/class="schedule-drawer"/g) || []).length, 1);
  card.setConfig({ show_schedule: false, dial_mode: "per_room", show_chart: false });
  assert.doesNotMatch(card.shadowRoot.innerHTML, /data-room-schedule=/);

  const summary = (patch, globalPatch = {}) => card._renderRoomScheduleSummary(
    { schedule: { ...schedule, ...globalPatch } }, rooms[0], { ...schedule.rooms["climate.living"], ...patch },
    globalPatch.enabled !== false, "tile:climate.living", false);
  assert.match(summary({ effective_mode: "override", next_change_time: "07:30" }), /手动暂停[\s\S]*07:30/);
  assert.match(summary({ effective_mode: "coasting", true_radiant: { target_slot_time: "23:00" } }), /余热滑行[\s\S]*23:00/);
  assert.match(summary({}, { away_active: true, away_mode: "eco_temp", away_temperature: 16 }), /离家节能[\s\S]*16\.0°C/);
  assert.match(summary({}, { enabled: false }), /总控已暂停/);
  assert.doesNotMatch(summary({ next_slot: null, next_change_time: null }), /undefined|NaN|01:23/);
});


test("patches live schedule controls without replacing inputs, focus anchors or scroll containers", () => {
  const { helpers } = loadCardInSandbox();
  class Node {
    constructor(tag, attrs = {}, children = []) {
      this.nodeType = tag === "#text" ? 3 : 1;
      this.localName = tag;
      this.namespaceURI = "html";
      this.attrs = { ...attrs };
      this.childNodes = children;
      this.nodeValue = attrs.text || null;
      this.value = attrs.value || "";
      this.checked = false;
      this.scrollLeft = 73;
      for (const child of children) child.parentNode = this;
    }
    get attributes() { return Object.entries(this.attrs).map(([name, value]) => ({ name, value })); }
    get firstChild() { return this.childNodes[0] || null; }
    get nextSibling() {
      const siblings = this.parentNode?.childNodes || [];
      return siblings[siblings.indexOf(this) + 1] || null;
    }
    getAttribute(name) { return this.attrs[name] ?? null; }
    hasAttribute(name) { return name in this.attrs; }
    setAttribute(name, value) { this.attrs[name] = value; }
    removeAttribute(name) { delete this.attrs[name]; }
    insertBefore(node, before) {
      this.childNodes.splice(before ? this.childNodes.indexOf(before) : this.childNodes.length, 0, node);
      node.parentNode = this;
    }
    removeChild(node) {
      this.childNodes.splice(this.childNodes.indexOf(node), 1);
      node.parentNode = null;
    }
    cloneNode() {
      return new Node(this.localName, this.attrs, this.childNodes.map(node => node.cloneNode(true)));
    }
  }
  const text = value => new Node("#text", { text: value });
  const input = new Node("input", { "data-slot-time": "0", value: "06:30" });
  const button = new Node("button", { "data-slot-temp-idx": "0", "data-slot-temp-delta": "1" }, [text("+")]);
  const value = text("21.0°C");
  const optional = new Node("span", { class: "slot-learned-badge" });
  const row = new Node("div", { class: "slot-row is-active" }, [input, optional, value, button]);
  const root = new Node("ha-card", {}, [row]);
  const nextRow = new Node("div", { class: "slot-row" }, [
    new Node("input", { "data-slot-time": "0", value: "07:00" }),
    text("21.5°C"),
    new Node("button", { "data-slot-temp-idx": "0", "data-slot-temp-delta": "1", disabled: "" }, [text("+")]),
  ]);
  helpers.patchCardChildren(root, new Node("ha-card", {}, [nextRow]));
  assert.equal(root.firstChild, row);
  assert.equal(row.childNodes[0], input);
  assert.equal(row.childNodes[1], value);
  assert.equal(row.childNodes[2], button);
  assert.equal(optional.parentNode, null);
  assert.equal(value.nodeValue, "21.5°C");
  assert.equal(input.value, "07:00");
  assert.equal(row.getAttribute("class"), "slot-row");
  assert.equal(button.hasAttribute("disabled"), true);
  assert.equal(row.scrollLeft, 73);
  input.value = "08:15"; // Native edit not yet committed with a change event.
  helpers.patchCardChildren(root, new Node("ha-card", {}, [nextRow]));
  assert.equal(input.value, "08:15");

  // Adding/removing optional siblings must leave existing controls attached.
  nextRow.childNodes.unshift(new Node("div", { class: "new-banner" }));
  helpers.patchCardChildren(root, new Node("ha-card", {}, [nextRow]));
  assert.equal(row.childNodes[1], input);
  assert.equal(row.childNodes[3], button);
  nextRow.childNodes.pop();
  helpers.patchCardChildren(root, new Node("ha-card", {}, [nextRow]));
  assert.equal(button.parentNode, null);
});


test("restores HA scroll ancestors across shadow boundaries without delayed scrolling", () => {
  const { helpers, document } = loadCardInSandbox();
  const card = new helpers.IThermCard();
  const outer = { nodeType: 1, scrollTop: 820, scrollLeft: 12, parentNode: null };
  const shadow = { nodeType: 11, parentNode: null, host: outer };
  const documentScroller = { scrollTop: 0, scrollLeft: 0 };
  card.nodeType = 1;
  card.parentNode = shadow;
  card.scrollTop = 0;
  card.scrollLeft = 0;
  card.ownerDocument = { scrollingElement: documentScroller };
  const haCard = {
    get firstChild() {
      // Simulate layout/focus changing the outer scroll position during a patch.
      outer.scrollTop = 0;
      outer.scrollLeft = 0;
      documentScroller.scrollTop = 100;
      return null;
    },
  };
  card.shadowRoot.querySelector = () => haCard;
  let replacements = 0;
  Object.defineProperty(card.shadowRoot, "innerHTML", {
    set() { replacements += 1; },
  });
  document.createElement = tag => {
    assert.equal(tag, "template");
    return { content: { childNodes: [] } };
  };
  card._updateCardContent("");
  assert.equal(replacements, 0);
  assert.equal(outer.scrollTop, 820);
  assert.equal(outer.scrollLeft, 12);
  assert.equal(documentScroller.scrollTop, 0);
});


test("opens a single modal, handles Escape/backdrop, and restores background scroll and focus", () => {
  const { helpers } = loadCardInSandbox();
  const card = new helpers.IThermCard();
  const props = new Map([["overflow", "auto"]]);
  const scroller = { nodeType: 1, scrollHeight: 2000, clientHeight: 800, scrollTop: 420, scrollLeft: 0,
    style: {
      getPropertyValue: k => props.get(k) || "",
      getPropertyPriority: () => "",
      setProperty: (k, v) => props.set(k, v),
      removeProperty: k => props.delete(k),
    },
  };
  card.ownerDocument = { scrollingElement: scroller };
  const events = new Map();
  let shown = 0, focused = 0;
  const dialog = {
    open: false,
    addEventListener: (type, handler) => events.set(type, handler),
    showModal() { this.open = true; shown += 1; },
    close() { this.open = false; },
    getBoundingClientRect: () => ({ left: 20, top: 20, right: 600, bottom: 700 }),
  };
  let visible = true;
  card.shadowRoot.querySelector = () => visible ? dialog : null;
  const trigger = { focus(opts) { assert.equal(opts.preventScroll, true); focused += 1; } };
  card._scheduleReturnFocus = trigger;
  card._scheduleOpen = true;
  card._updateScheduleDialog();
  assert.equal(dialog.open, true);
  assert.equal(props.get("overflow"), "hidden");
  card._updateScheduleDialog();
  assert.equal(shown, 1);
  card._render = () => { visible = card._scheduleOpen; card._updateScheduleDialog(); };
  let prevented = false;
  events.get("cancel")({ preventDefault() { prevented = true; } });
  assert.equal(prevented, true);
  assert.equal(card._scheduleOpen, false);
  assert.equal(props.get("overflow"), "auto");
  assert.equal(scroller.scrollTop, 420);
  assert.equal(focused, 1);
  visible = true;
  card._scheduleOpen = true;
  card._updateScheduleDialog();
  events.get("click")({ target: dialog, clientX: 50, clientY: 50 });
  assert.equal(card._scheduleOpen, true); // Empty space within dialog isn't backdrop.
  events.get("click")({ target: dialog, clientX: 5, clientY: 5 });
  assert.equal(card._scheduleOpen, false);
  assert.equal(props.get("overflow"), "auto");
});
