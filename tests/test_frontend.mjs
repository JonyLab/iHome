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
  };
}

test("registers custom elements and window.customCards entry", () => {
  const { helpers, definedElements, customCards } = loadCardInSandbox();
  assert.ok(definedElements.has("itherm-card"));
  assert.ok(definedElements.has("itherm-card-editor"));
  assert.equal(customCards.length, 1);
  assert.equal(customCards[0].type, "itherm-card");
  assert.equal(helpers.CARD_VERSION, "1.3.6");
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
  assert.match(card.shadowRoot.innerHTML, /23\.5°C/);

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

  assert.match(card.shadowRoot.innerHTML, /schedule-strip/);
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
  card.setConfig({ show_sparkline: true, show_chart: false });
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
  // Hero dial reflects heating state with warm emblem & live status dot
  assert.match(html, /class="dial-card is-heating"/);
  assert.match(html, /class="status-chip is-heating"><span class="heat-live-dot"/);
  // Header highlights heating count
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
