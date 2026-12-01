import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const CARD_PATH = path.resolve(
  import.meta.dirname,
  "../custom_components/iair/frontend/iair-card.js"
);
const CARD_SOURCE = fs.readFileSync(CARD_PATH, "utf8");

function loadCardInSandbox() {
  const registry = new Map();
  const customCards = [];

  class FakeElement {
    constructor() {
      this.shadowRoot = {
        innerHTML: "",
        querySelectorAll: () => [],
        getElementById: () => null,
      };
      this.classList = {
        _set: new Set(),
        toggle(cls, force) {
          if (force) this._set.add(cls);
          else this._set.delete(cls);
        },
        contains(cls) {
          return this._set.has(cls);
        },
      };
    }
    attachShadow() {
      return this.shadowRoot;
    }
    dispatchEvent() {}
  }

  const sandbox = {
    console: { info() {}, warn() {}, debug() {} },
    HTMLElement: FakeElement,
    CustomEvent: class CustomEvent {
      constructor(type, init) {
        this.type = type;
        this.detail = init?.detail;
      }
    },
    customElements: {
      get: (tag) => registry.get(tag),
      define: (tag, cls) => registry.set(tag, cls),
    },
    document: {
      createElement: (tag) => {
        const Cls = registry.get(tag) || FakeElement;
        return new Cls();
      },
      body: { classList: { contains: () => false } },
    },
    window: { customCards },
    Date,
    Math,
    Number,
    String,
    Array,
    Object,
    Map,
    Set,
    JSON,
    encodeURIComponent,
  };
  sandbox.window.window = sandbox.window;
  vm.runInNewContext(CARD_SOURCE, sandbox);
  return {
    hooks: sandbox.window.__IAIR_TEST_HOOKS__,
    registry,
    customCards,
  };
}

test("registers iair-card and iair-card-editor custom elements", () => {
  const { hooks, registry, customCards } = loadCardInSandbox();
  assert.equal(hooks.CARD_VERSION, "1.0.1");
  assert.ok(registry.has("iair-card"));
  assert.ok(registry.has("iair-card-editor"));
  assert.equal(customCards[0].type, "iair-card");
});

test("OKLCH air quality palette stays clean and vibrant without gray mud", () => {
  const { hooks } = loadCardInSandbox();
  for (const pm of [5, 18, 35, 49, 75, 110]) {
    const style = hooks.getAirQualityStyle(pm);
    const [r, g, b] = style.rgb;
    const chromaSpan = Math.max(r, g, b) - Math.min(r, g, b);
    assert.ok(
      chromaSpan >= 100,
      `PM2.5=${pm} rgb(${r},${g},${b}) should maintain vivid mud-free chroma`
    );
  }
});

test("builds 24h timeline segments correctly across midnight wrap-around", () => {
  const { hooks } = loadCardInSandbox();
  const segs = hooks.buildTimelineSegments([
    { label: "白天自动", start: "07:30", end: "22:00", strategy: "auto_quality", preset: "自动" },
    { label: "夜间睡眠", start: "22:00", end: "07:30", strategy: "auto_quality", preset: "睡眠" },
  ]);
  assert.equal(segs.length, 3);
  const totalWidth = segs.reduce((acc, s) => acc + s.widthPct, 0);
  assert.ok(Math.abs(totalWidth - 100) < 0.05);
  assert.equal(segs[0].kind, "auto");
  assert.equal(segs[1].kind, "sleep");
  assert.equal(segs[2].kind, "sleep");
});

test("builds air gauge geometry and parses both WS and REST history payloads", () => {
  const { hooks } = loadCardInSandbox();
  const gauge = hooks.buildAirGaugeGeometry(49, 120, 35);
  assert.equal(gauge.ticks.length, 44);
  const activeCount = gauge.ticks.filter((t) => t.active).length;
  assert.ok(activeCount >= 16 && activeCount <= 20);

  const nowSec = Math.floor(Date.now() / 1000);
  const wsSeries = hooks.parseHistorySeries(
    { "sensor.pm": [{ s: "22", lu: nowSec - 3600 }, { s: "49", lu: nowSec }] },
    ["sensor.pm"]
  );
  assert.equal(wsSeries["sensor.pm"].length, 2);

  const restSeries = hooks.parseHistorySeries(
    [
      [
        { entity_id: "sensor.pm", state: "15", last_updated: new Date((nowSec - 1800) * 1000).toISOString() },
        { entity_id: "sensor.pm", state: "30", last_updated: new Date(nowSec * 1000).toISOString() },
      ],
    ],
    ["sensor.pm"]
  );
  assert.equal(restSeries["sensor.pm"].length, 2);

  const chart = hooks.buildChartGeometry(
    [{ name: "主卧", color: "#17cea9", points: wsSeries["sensor.pm"] }],
    340,
    155,
    { hours: 24, metric: "pm25", refValue: 35 }
  );
  assert.ok(chart.paths[0].lineD.startsWith("M "));
  assert.ok(typeof chart.refY === "number");
});

test("optimistically toggles purifier mode and saves room rule via iair services", () => {
  const { registry } = loadCardInSandbox();
  const Card = registry.get("iair-card");
  const card = new Card();
  const calls = [];

  card.setConfig({ title: "全屋空气质量" });
  card.hass = {
    states: {
      "sensor.iair_overview": {
        entity_id: "sensor.iair_overview",
        state: "空气良",
        attributes: {
          entry_id: "e1",
          title: "全屋空气质量",
          max_pm25: 49,
          rooms: [
            {
              room_id: "zhu_wo",
              room_name: "主卧",
              has_purifier: true,
              available: true,
              is_on: true,
              preset_mode: "睡眠",
              preset_modes: ["自动", "睡眠", "最爱"],
              pm25: 49,
              co2: 1208,
            },
          ],
          automation: {
            enabled: true,
            managed_rooms: 1,
            config: { enabled: true, rooms: {} },
          },
        },
      },
    },
    callService(domain, service, data) {
      calls.push({ domain, service, data: { ...data } });
    },
  };

  const vmObj = { entryId: "e1", rooms: card._hass.states["sensor.iair_overview"].attributes.rooms };
  card._setRoomMode(vmObj, vmObj.rooms[0], "自动");
  assert.deepEqual(calls[0], {
    domain: "iair",
    service: "set_room_mode",
    data: { room_id: "zhu_wo", preset_mode: "自动", entry_id: "e1" },
  });

  card._openRuleEditor(
    { entryId: "e1", rooms: vmObj.rooms, automation: card._hass.states["sensor.iair_overview"].attributes.automation },
    "zhu_wo"
  );
  card._draftRule.pm25_on = 40;
  card._draftRule.clean_action = "sleep";
  card._saveDraftRule(vmObj);
  assert.equal(calls[1].service, "set_room_rule");
  assert.equal(calls[1].data.pm25_on, 40);
  assert.equal(calls[1].data.clean_action, "sleep");
});
