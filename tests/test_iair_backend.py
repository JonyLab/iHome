"""Backend unit tests for iAir discovery, dual-adapter purifier control, and automation engine."""

from __future__ import annotations

import asyncio
from datetime import datetime, timedelta, timezone
from pathlib import Path
import sys
import types
import unittest
from unittest.mock import patch

# Install lightweight Home Assistant stubs before importing custom_components.iair
ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))


def _install_ha_stubs() -> None:
    if "voluptuous" not in sys.modules:
        vol = types.ModuleType("voluptuous")
        vol.Schema = lambda s: s
        vol.Required = lambda k, default=None: k
        vol.Optional = lambda k, default=None: k
        vol.All = lambda *args: args[0]
        vol.Coerce = lambda t: t
        vol.Range = lambda **kw: kw
        vol.In = lambda c: c
        sys.modules["voluptuous"] = vol

    if "homeassistant" in sys.modules:
        # Ensure sub-modules needed by iair exist even if another test installed partial stubs
        pass

    def ensure_mod(name: str) -> types.ModuleType:
        if name not in sys.modules:
            mod = types.ModuleType(name)
            sys.modules[name] = mod
        return sys.modules[name]

    ha = ensure_mod("homeassistant")
    core = ensure_mod("homeassistant.core")
    const = ensure_mod("homeassistant.const")
    config_entries = ensure_mod("homeassistant.config_entries")
    data_entry_flow = ensure_mod("homeassistant.data_entry_flow")
    helpers = ensure_mod("homeassistant.helpers")
    event_mod = ensure_mod("homeassistant.helpers.event")
    storage_mod = ensure_mod("homeassistant.helpers.storage")
    cv_mod = ensure_mod("homeassistant.helpers.config_validation")
    ep_mod = ensure_mod("homeassistant.helpers.entity_platform")
    uc_mod = ensure_mod("homeassistant.helpers.update_coordinator")
    er_mod = ensure_mod("homeassistant.helpers.entity_registry")
    dr_mod = ensure_mod("homeassistant.helpers.device_registry")
    ar_mod = ensure_mod("homeassistant.helpers.area_registry")
    util_mod = ensure_mod("homeassistant.util")
    dt_mod = ensure_mod("homeassistant.util.dt")
    comps = ensure_mod("homeassistant.components")
    frontend = ensure_mod("homeassistant.components.frontend")
    http_mod = ensure_mod("homeassistant.components.http")
    sensor_mod = ensure_mod("homeassistant.components.sensor")
    bs_mod = ensure_mod("homeassistant.components.binary_sensor")
    sw_mod = ensure_mod("homeassistant.components.switch")

    def set_if_missing(obj: object, attr: str, value: object) -> None:
        if not hasattr(obj, attr):
            setattr(obj, attr, value)

    set_if_missing(core, "HomeAssistant", object)
    set_if_missing(core, "Event", object)
    set_if_missing(core, "ServiceCall", object)
    set_if_missing(core, "callback", lambda fn: fn)

    class Platform:
        SENSOR = "sensor"
        BINARY_SENSOR = "binary_sensor"
        SWITCH = "switch"

    set_if_missing(const, "Platform", Platform)
    set_if_missing(const.Platform, "SENSOR", "sensor")
    set_if_missing(const.Platform, "BINARY_SENSOR", "binary_sensor")
    set_if_missing(const.Platform, "SWITCH", "switch")

    class ConfigFlow:
        def __init_subclass__(cls, **kwargs):
            super().__init_subclass__()

    class OptionsFlow:
        pass

    set_if_missing(config_entries, "ConfigEntry", object)
    set_if_missing(config_entries, "ConfigFlow", ConfigFlow)
    set_if_missing(config_entries, "OptionsFlow", OptionsFlow)
    set_if_missing(data_entry_flow, "FlowResult", dict)

    set_if_missing(event_mod, "async_track_state_change_event", lambda hass, eids, cb: (lambda: None))
    set_if_missing(event_mod, "async_track_time_change", lambda hass, cb, **kw: (lambda: None))

    class FakeStore:
        def __init__(self, hass, version, key):
            self.key = key
            self._data = None

        async def async_load(self):
            return self._data

        async def async_save(self, data):
            self._data = data

    set_if_missing(storage_mod, "Store", FakeStore)
    set_if_missing(cv_mod, "string", str)
    set_if_missing(cv_mod, "boolean", bool)
    set_if_missing(ep_mod, "AddEntitiesCallback", object)

    class DataUpdateCoordinator:
        def __class_getitem__(cls, _item):
            return cls

        def __init__(self, hass, logger, name, update_interval=None):
            self.hass = hass
            self.name = name
            self.data = None

        async def async_config_entry_first_refresh(self):
            self.data = await self._async_update_data()

        def async_set_updated_data(self, data):
            self.data = data

    class CoordinatorEntity:
        def __class_getitem__(cls, _item):
            return cls

        def __init__(self, coordinator):
            self.coordinator = coordinator

    set_if_missing(uc_mod, "DataUpdateCoordinator", DataUpdateCoordinator)
    set_if_missing(uc_mod, "CoordinatorEntity", CoordinatorEntity)

    set_if_missing(er_mod, "async_get", lambda hass: getattr(hass, "_entity_registry", None))
    set_if_missing(dr_mod, "async_get", lambda hass: getattr(hass, "_device_registry", None))
    set_if_missing(ar_mod, "async_get", lambda hass: getattr(hass, "_area_registry", None))

    SHANGHAI = timezone(timedelta(hours=8))
    set_if_missing(dt_mod, "now", lambda: datetime.now(SHANGHAI))
    set_if_missing(dt_mod, "as_local", lambda dt: dt.astimezone(SHANGHAI) if dt.tzinfo else dt.replace(tzinfo=SHANGHAI))
    set_if_missing(util_mod, "dt", dt_mod)

    set_if_missing(frontend, "add_extra_js_url", lambda hass, url: hass.extra_js.append(url))

    class StaticPathConfig:
        def __init__(self, url_path, path, cache_headers):
            self.url_path = url_path
            self.path = path
            self.cache_headers = cache_headers

    set_if_missing(http_mod, "StaticPathConfig", StaticPathConfig)

    class SensorDeviceClass:
        PM25 = "pm25"
        TEMPERATURE = "temperature"

    class SensorStateClass:
        MEASUREMENT = "measurement"

    class SensorEntity:
        pass

    set_if_missing(sensor_mod, "SensorDeviceClass", SensorDeviceClass)
    set_if_missing(sensor_mod.SensorDeviceClass, "PM25", "pm25")
    set_if_missing(sensor_mod, "SensorStateClass", SensorStateClass)
    set_if_missing(sensor_mod, "SensorEntity", SensorEntity)

    class BinarySensorDeviceClass:
        RUNNING = "running"
        PROBLEM = "problem"

    class BinarySensorEntity:
        pass

    set_if_missing(bs_mod, "BinarySensorDeviceClass", BinarySensorDeviceClass)
    set_if_missing(bs_mod.BinarySensorDeviceClass, "RUNNING", "running")
    set_if_missing(bs_mod.BinarySensorDeviceClass, "PROBLEM", "problem")
    set_if_missing(bs_mod, "BinarySensorEntity", BinarySensorEntity)

    class SwitchEntity:
        pass

    set_if_missing(sw_mod, "SwitchEntity", SwitchEntity)

    set_if_missing(helpers, "area_registry", ar_mod)
    set_if_missing(helpers, "device_registry", dr_mod)
    set_if_missing(helpers, "entity_registry", er_mod)
    set_if_missing(helpers, "config_validation", cv_mod)
    set_if_missing(ha, "config_entries", config_entries)
    set_if_missing(comps, "frontend", frontend)


_install_ha_stubs()

from custom_components.iair import async_setup_entry  # noqa: E402
from custom_components.iair.const import (  # noqa: E402
    CONTROL_TYPE_FAN,
    CONTROL_TYPE_MONITOR_ONLY,
    CONTROL_TYPE_SWITCH_SELECT,
    DOMAIN,
    FRONTEND_RESOURCE_URL,
    VERSION,
)
from custom_components.iair.coordinator import IAirCoordinator  # noqa: E402
from custom_components.iair.engine import IAirAutomationEngine  # noqa: E402
from custom_components.iair.parser import (  # noqa: E402
    aggregate_air_rooms,
    build_room_snapshot,
    discover_air_rooms,
    filter_valid_rooms,
    is_iair_entity,
    sanitize_sensor_value,
)
from custom_components.iair.sensor import IAirMaxPm25Sensor, IAirOverviewSensor  # noqa: E402


class FakeState:
    def __init__(self, entity_id: str, state: str, attributes: dict | None = None):
        self.entity_id = entity_id
        self.state = state
        self.attributes = attributes or {}


class FakeStates:
    def __init__(self, states: list[FakeState]):
        self._map = {s.entity_id: s for s in states}

    def get(self, entity_id: str):
        return self._map.get(entity_id)

    def async_all(self):
        return list(self._map.values())

    def set(self, entity_id: str, state: str, attributes: dict | None = None):
        prev = self._map.get(entity_id)
        attrs = dict(prev.attributes) if prev else {}
        if attributes:
            attrs.update(attributes)
        self._map[entity_id] = FakeState(entity_id, state, attrs)


class FakeServices:
    def __init__(self):
        self.registered: dict[tuple[str, str], object] = {}
        self.calls: list[tuple[str, str, dict]] = []

    def has_service(self, domain: str, service: str) -> bool:
        return (domain, service) in self.registered

    def async_register(self, domain: str, service: str, handler, schema=None):
        self.registered[(domain, service)] = handler

    async def async_call(self, domain: str, service: str, data: dict, blocking=False):
        self.calls.append((domain, service, dict(data)))


class FakeHttp:
    def __init__(self):
        self.static_paths = []

    async def async_register_static_paths(self, configs):
        self.static_paths.extend(configs)


class FakeResources:
    def __init__(self):
        self.loaded = True
        self.items = []

    def async_items(self):
        return list(self.items)

    async def async_create_item(self, item):
        self.items.append({"id": f"res_{len(self.items)+1}", **item})

    async def async_update_item(self, item_id, item):
        for idx, cur in enumerate(self.items):
            if cur["id"] == item_id:
                self.items[idx] = {"id": item_id, **item}


class FakeHass:
    def __init__(self, states: list[FakeState], reg_entities=None, reg_devices=None, reg_areas=None):
        self.states = FakeStates(states)
        self.services = FakeServices()
        self.http = FakeHttp()
        self.extra_js: list[str] = []
        self._lovelace_resources = FakeResources()
        self.data: dict = {"lovelace": types.SimpleNamespace(resources=self._lovelace_resources)}
        self.config_entries = types.SimpleNamespace(
            async_forward_entry_setups=self._forward_setups,
            async_reload=self._reload,
        )
        self._entity_registry = types.SimpleNamespace(entities=reg_entities or {})
        self._device_registry = types.SimpleNamespace(devices=reg_devices or {})
        self._area_registry = types.SimpleNamespace(areas=reg_areas or {})

    async def _forward_setups(self, _entry, _platforms):
        return True

    async def _reload(self, _entry_id):
        return True

    def async_create_task(self, coro):
        return asyncio.ensure_future(coro)


def _build_realistic_hass() -> FakeHass:
    """Build four synthetic xiaomi_home devices for discovery regression coverage.

    IDs 10000005 through 10000008 are deliberately fabricated test identifiers,
    not cloud or hardware IDs. Keep the vendor/region/numeric-ID/model shape to
    exercise canonical MIoT prefix parsing and sensor-to-device pairing.
    """
    areas = {
        "area_kids": types.SimpleNamespace(id="area_kids", name="示例区甲"),
        "area_master": types.SimpleNamespace(id="area_master", name="示例区乙"),
        "area_study": types.SimpleNamespace(id="area_study", name="示例办公区"),
    }
    devices = {
        "dev_5s": types.SimpleNamespace(id="dev_5s", name="示例风机型净化器", name_by_user=None, area_id="area_kids", model="xiaomi.airp.va3"),
        "dev_4lite_m": types.SimpleNamespace(id="dev_4lite_m", name="示例开关型净化器", name_by_user=None, area_id="area_master", model="zhimi.airp.rma3"),
        "dev_qingping": types.SimpleNamespace(id="dev_qingping", name="示例空气检测仪", name_by_user=None, area_id="area_master", model="cgllc.airm.cgdn1"),
        "dev_4lite_s": types.SimpleNamespace(id="dev_4lite_s", name="示例开关型净化器", name_by_user=None, area_id="area_study", model="zhimi.airp.rma3"),
    }
    ent_specs = [
        # 5S (fan.*)
        ("fan.xiaomi_cn_10000007_va3_s_2_air_purifier", "dev_5s", "off", {"preset_mode": "睡眠", "preset_modes": ["自动", "睡眠", "最爱", "手动"], "percentage": 100}),
        ("sensor.xiaomi_cn_10000007_va3_pm2_5_density_p_3_4", "dev_5s", "25", {"device_class": "pm25", "unit_of_measurement": "µg/m³"}),
        ("sensor.xiaomi_cn_10000007_va3_pm10_density_p_3_5", "dev_5s", "1", {"device_class": "pm10"}),
        ("sensor.xiaomi_cn_10000007_va3_hcho_density_p_3_11", "dev_5s", "0.038", {"unit_of_measurement": "mg/m³"}),
        ("sensor.xiaomi_cn_10000007_va3_filter_life_level_p_4_1", "dev_5s", "93", {"unit_of_measurement": "%"}),
        ("sensor.xiaomi_cn_10000007_va3_filter_left_time_p_4_2", "dev_5s", "235", {"unit_of_measurement": "d"}),
        # Example zone B adapter (switch + select)
        ("switch.zhimi_cn_10000005_rma3_on_p_2_1", "dev_4lite_m", "on", {"friendly_name": "示例区乙净化器 开关"}),
        ("select.zhimi_cn_10000005_rma3_mode_p_2_4", "dev_4lite_m", "睡眠", {"options": ["自动", "睡眠", "最爱"]}),
        ("sensor.zhimi_cn_10000005_rma3_pm2_5_density_p_3_4", "dev_4lite_m", "19", {"device_class": "pm25"}),
        ("sensor.zhimi_cn_10000005_rma3_filter_life_level_p_4_1", "dev_4lite_m", "26", {"unit_of_measurement": "%"}),
        ("sensor.zhimi_cn_10000005_rma3_filter_left_time_p_4_4", "dev_4lite_m", "36", {"unit_of_measurement": "d"}),
        # Example zone B co-located monitor
        ("sensor.cgllc_cn_10000006_cgdn1_co2_density_p_3_8", "dev_qingping", "1208", {"device_class": "carbon_dioxide", "unit_of_measurement": "ppm"}),
        ("sensor.cgllc_cn_10000006_cgdn1_pm2_5_density_p_3_4", "dev_qingping", "49", {"device_class": "pm25", "unit_of_measurement": "µg/m³"}),
        ("sensor.cgllc_cn_10000006_cgdn1_pm10_density_p_3_5", "dev_qingping", "47", {"device_class": "pm10"}),
        ("sensor.cgllc_cn_10000006_cgdn1_temperature_p_3_7", "dev_qingping", "21.75", {"device_class": "temperature"}),
        ("sensor.cgllc_cn_10000006_cgdn1_relative_humidity_p_3_1", "dev_qingping", "67", {"device_class": "humidity"}),
        # Example office adapter (switch + select)
        ("switch.zhimi_cn_10000008_rma3_on_p_2_1", "dev_4lite_s", "on", {"friendly_name": "示例办公区净化器 开关"}),
        ("select.zhimi_cn_10000008_rma3_mode_p_2_4", "dev_4lite_s", "自动", {"options": ["自动", "睡眠", "最爱"]}),
        ("sensor.zhimi_cn_10000008_rma3_pm2_5_density_p_3_4", "dev_4lite_s", "5", {"device_class": "pm25"}),
        ("sensor.zhimi_cn_10000008_rma3_filter_life_level_p_4_1", "dev_4lite_s", "34", {"unit_of_measurement": "%"}),
    ]
    states = [FakeState(eid, st, attrs) for eid, _, st, attrs in ent_specs]
    reg_entities = {
        eid: types.SimpleNamespace(entity_id=eid, device_id=dev_id, area_id=None)
        for eid, dev_id, _, _ in ent_specs
    }
    return FakeHass(states, reg_entities=reg_entities, reg_devices=devices, reg_areas=areas)


class TestIAirDiscoveryAndEngine(unittest.TestCase):
    def test_discovers_both_fan_and_switch_select_and_pairs_qingping_in_same_area(self):
        hass = _build_realistic_hass()
        rooms = discover_air_rooms(hass)
        self.assertEqual(len(rooms), 3)

        by_name = {r["name"]: r for r in rooms}
        self.assertIn("示例区甲", by_name)
        self.assertIn("示例区乙", by_name)
        self.assertIn("示例办公区", by_name)

        kids = by_name["示例区甲"]
        self.assertEqual(kids["control_type"], CONTROL_TYPE_FAN)
        self.assertEqual(kids["fan_entity"], "fan.xiaomi_cn_10000007_va3_s_2_air_purifier")
        self.assertEqual(kids["hcho_entity"], "sensor.xiaomi_cn_10000007_va3_hcho_density_p_3_11")

        master = by_name["示例区乙"]
        self.assertEqual(master["control_type"], CONTROL_TYPE_SWITCH_SELECT)
        self.assertEqual(master["switch_entity"], "switch.zhimi_cn_10000005_rma3_on_p_2_1")
        self.assertEqual(master["mode_entity"], "select.zhimi_cn_10000005_rma3_mode_p_2_4")
        # Dedicated Qingping monitor takes priority for CO2 and PM2.5 while keeping purifier filter sensor
        self.assertEqual(master["co2_entity"], "sensor.cgllc_cn_10000006_cgdn1_co2_density_p_3_8")
        self.assertEqual(master["pm25_entity"], "sensor.cgllc_cn_10000006_cgdn1_pm2_5_density_p_3_4")
        self.assertEqual(master["filter_life_entity"], "sensor.zhimi_cn_10000005_rma3_filter_life_level_p_4_1")

        snap = build_room_snapshot(hass, master)
        self.assertEqual(snap["pm25"], 49)
        self.assertEqual(snap["co2"], 1208)
        self.assertTrue(snap["needs_ventilation"])
        self.assertEqual(snap["preset_mode"], "睡眠")

    def test_hysteresis_delay_and_time_slot_preset_switching_with_utc_conversion(self):
        shanghai = timezone(timedelta(hours=8))

        async def run():
            hass = _build_realistic_hass()
            rooms_cfg = discover_air_rooms(hass)
            engine = IAirAutomationEngine(hass, "e1", rooms_cfg)
            await engine.async_load()

            kids_cfg = next(r for r in rooms_cfg if r["name"] == "示例区甲")
            master_cfg = next(r for r in rooms_cfg if r["name"] == "示例区乙")

            # Make kids PM2.5 exceed 35 at 14:00 UTC+8 (passed as 06:00 UTC to verify local TZ conversion!)
            hass.states.set("sensor.xiaomi_cn_10000007_va3_pm2_5_density_p_3_4", "45")
            t0_utc = datetime(2026, 11, 30, 6, 0, tzinfo=timezone.utc)  # 14:00 local -> 白天自动
            snaps = [build_room_snapshot(hass, kids_cfg)]

            # Minute 0: starts debounce timer, does NOT turn on yet (on_delay_minutes = 2)
            actions0 = await engine.async_evaluate_rooms(snaps, now=t0_utc)
            self.assertEqual(actions0, [])

            # Minute 2: debounce elapsed -> turns ON fan.* in 自动 mode!
            t2_utc = t0_utc + timedelta(minutes=2)
            actions2 = await engine.async_evaluate_rooms(snaps, now=t2_utc)
            self.assertEqual(len(actions2), 1)
            self.assertEqual(actions2[0]["preset_mode"], "自动")
            self.assertIn(("fan", "turn_on", {"entity_id": kids_cfg["fan_entity"]}), hass.services.calls)
            self.assertIn(
                ("fan", "set_preset_mode", {"entity_id": kids_cfg["fan_entity"], "preset_mode": "自动"}),
                hass.services.calls,
            )

            # Update fan state to ON/自动, then advance to 22:05 local (14:05 UTC) with mid-band PM2.5 = 25
            hass.states.set(kids_cfg["fan_entity"], "on", {"preset_mode": "自动"})
            hass.states.set("sensor.xiaomi_cn_10000007_va3_pm2_5_density_p_3_4", "25")
            t_night_utc = datetime(2026, 11, 30, 14, 5, tzinfo=timezone.utc)  # 22:05 local -> 夜间睡眠
            hass.services.calls.clear()
            actions_night = await engine.async_evaluate_rooms([build_room_snapshot(hass, kids_cfg)], now=t_night_utc)
            self.assertEqual(len(actions_night), 1)
            self.assertEqual(actions_night[0]["preset_mode"], "睡眠")

            # Master is ALREADY ON and in 睡眠 at 22:05 with PM2.5=49 -> must NOT show bogus pending_state!
            m_dirty = [build_room_snapshot(hass, master_cfg)]
            await engine.async_evaluate_rooms(m_dirty, now=t_night_utc)
            payload_dirty = engine.build_status_payload(m_dirty, now=t_night_utc)
            self.assertIsNone(payload_dirty["room_statuses"][master_cfg["id"]]["pending_state"])

            # Clean hysteresis on example switch adapter (switch + select): PM2.5 drops to 10 -> stays on for 9m, turns OFF at 10m
            hass.states.set("sensor.cgllc_cn_10000006_cgdn1_pm2_5_density_p_3_4", "10")
            hass.services.calls.clear()
            m_snap = [build_room_snapshot(hass, master_cfg)]
            await engine.async_evaluate_rooms(m_snap, now=t_night_utc)
            self.assertEqual(hass.services.calls, [])
            await engine.async_evaluate_rooms(m_snap, now=t_night_utc + timedelta(minutes=10))
            self.assertIn(("switch", "turn_off", {"entity_id": master_cfg["switch_entity"]}), hass.services.calls)

        with patch("custom_components.iair.engine.dt_util.as_local", side_effect=lambda dt: dt.astimezone(shanghai)):
            asyncio.run(run())

    def test_manual_override_pauses_until_next_slot_and_lovelace_resource_registers(self):
        shanghai = timezone(timedelta(hours=8))
        extra_urls: list[str] = []

        async def run():
            hass = _build_realistic_hass()
            rooms_cfg = discover_air_rooms(hass)
            entry = types.SimpleNamespace(
                entry_id="iair_test_1",
                data={"title": "全屋空气质量", "rooms": rooms_cfg},
                options={},
                async_on_unload=lambda fn: None,
                add_update_listener=lambda fn: (lambda: None),
            )
            ok = await async_setup_entry(hass, entry)
            self.assertTrue(ok)
            self.assertEqual(extra_urls, [FRONTEND_RESOURCE_URL])
            self.assertEqual(hass._lovelace_resources.items[0]["url"], FRONTEND_RESOURCE_URL)

            coord = hass.data[DOMAIN]["entries"]["iair_test_1"]
            study_cfg = next(r for r in rooms_cfg if r["name"] == "示例办公区")
            # User manually turns study ON during 23:10 off-slot
            t_late = datetime(2026, 11, 30, 15, 10, tzinfo=timezone.utc)  # 23:10 local
            coord.engine.mark_manual_action(study_cfg["id"], is_on=True, now=t_late)
            hass.services.calls.clear()
            actions = await coord.engine.async_evaluate_rooms(
                [build_room_snapshot(hass, study_cfg)], now=t_late + timedelta(minutes=5)
            )
            # Manual override must prevent auto turn-off!
            self.assertEqual(actions, [])

            # Clearing override immediately enforces the 23:00-08:00 off slot
            coord.engine.clear_manual_override(study_cfg["id"])
            actions2 = await coord.engine.async_evaluate_rooms(
                [build_room_snapshot(hass, study_cfg)], now=t_late + timedelta(minutes=6)
            )
            self.assertEqual(len(actions2), 1)
            self.assertFalse(actions2[0]["turn_on"])

        with (
            patch("custom_components.iair.engine.dt_util.as_local", side_effect=lambda dt: dt.astimezone(shanghai)),
            patch("custom_components.iair.add_extra_js_url", side_effect=lambda _h, u: extra_urls.append(u)),
        ):
            asyncio.run(run())

    def test_sanitizes_sentinel_and_out_of_range_air_sensor_values(self):
        self.assertEqual(VERSION, "1.0.3")

        # Invalid particulate sentinels & negative values -> None
        for metric in ("pm25", "pm10", "purifier_pm25"):
            for bad in (65535, "65535", 65534, "65534", 2000, "2000", 9999, -1, "-1", float("nan"), float("inf")):
                self.assertIsNone(sanitize_sensor_value(metric, bad, digits=0), f"{metric}={bad}")
            for good in (0, 10, 75, 350, 500, 1999):
                self.assertEqual(sanitize_sensor_value(metric, str(good), digits=0), float(good))

        # Other air sensor bounds & sentinel guards
        self.assertIsNone(sanitize_sensor_value("co2", 65535))
        self.assertIsNone(sanitize_sensor_value("co2", 65534))
        self.assertIsNone(sanitize_sensor_value("co2", 50000))
        self.assertIsNone(sanitize_sensor_value("co2", -1))
        self.assertEqual(sanitize_sensor_value("co2", 0), 0.0)
        self.assertEqual(sanitize_sensor_value("co2", 1208), 1208.0)
        self.assertEqual(sanitize_sensor_value("co2", 49999), 49999.0)

        self.assertIsNone(sanitize_sensor_value("hcho", 65535, digits=3))
        self.assertIsNone(sanitize_sensor_value("hcho", 100, digits=3))
        self.assertIsNone(sanitize_sensor_value("hcho", -0.01, digits=3))
        self.assertEqual(sanitize_sensor_value("hcho", "0.038", digits=3), 0.038)

        self.assertIsNone(sanitize_sensor_value("temperature", 65535, digits=1))
        self.assertIsNone(sanitize_sensor_value("temperature", -50.1, digits=1))
        self.assertIsNone(sanitize_sensor_value("temperature", 100.1, digits=1))
        self.assertEqual(sanitize_sensor_value("temperature", -50, digits=1), -50.0)
        self.assertEqual(sanitize_sensor_value("temperature", 23.45, digits=1), 23.4)
        self.assertEqual(sanitize_sensor_value("temperature", 100, digits=1), 100.0)

        self.assertIsNone(sanitize_sensor_value("humidity", 65535, digits=0))
        self.assertIsNone(sanitize_sensor_value("humidity", -1, digits=0))
        self.assertIsNone(sanitize_sensor_value("humidity", 101, digits=0))
        self.assertEqual(sanitize_sensor_value("humidity", 0, digits=0), 0.0)
        self.assertEqual(sanitize_sensor_value("humidity", 100, digits=0), 100.0)

    def test_midea_standby_65535_ignored_by_snapshot_overview_and_engine(self):
        shanghai = timezone(timedelta(hours=8))

        async def run():
            areas = {
                "area_living": types.SimpleNamespace(id="area_living", name="示例区丁"),
                "area_study": types.SimpleNamespace(id="area_study", name="示例办公区"),
            }
            devices = {
                "dev_midea": types.SimpleNamespace(
                    id="dev_midea",
                    name="空气净化器",
                    name_by_user=None,
                    area_id="area_living",
                    model="KJ650F-LM1 PRO",
                ),
                "dev_study": types.SimpleNamespace(
                    id="dev_study",
                    name="示例开关型净化器",
                    name_by_user=None,
                    area_id="area_study",
                    model="zhimi.airp.rma3",
                ),
            }
            ent_specs = [
                ("switch.kong_qi_jing_hua_qi_dian_yuan", "dev_midea", "midea_auto_cloud", "off", {"friendly_name": "空气净化器 电源"}),
                ("sensor.kong_qi_jing_hua_qi_pm2_5", "dev_midea", "midea_auto_cloud", "65535", {"device_class": "pm25", "unit_of_measurement": "µg/m³"}),
                ("sensor.kong_qi_jing_hua_qi_pm10", "dev_midea", "midea_auto_cloud", "65535", {"device_class": "pm10", "unit_of_measurement": "µg/m³"}),
                ("switch.zhimi_cn_10000008_rma3_on_p_2_1", "dev_study", "xiaomi_home", "on", {"friendly_name": "示例办公区净化器 开关"}),
                ("select.zhimi_cn_10000008_rma3_mode_p_2_4", "dev_study", "xiaomi_home", "自动", {"options": ["自动", "睡眠", "最爱"]}),
                ("sensor.zhimi_cn_10000008_rma3_pm2_5_density_p_3_4", "dev_study", "xiaomi_home", "14", {"device_class": "pm25"}),
            ]
            states = [FakeState(eid, st, attrs) for eid, _, _, st, attrs in ent_specs]
            reg_entities = {
                eid: types.SimpleNamespace(entity_id=eid, device_id=dev_id, area_id=None, platform=plat)
                for eid, dev_id, plat, _, _ in ent_specs
            }
            hass = FakeHass(states, reg_entities=reg_entities, reg_devices=devices, reg_areas=areas)

            rooms_cfg = discover_air_rooms(hass)
            by_name = {r["name"]: r for r in rooms_cfg}
            self.assertIn("示例区丁", by_name)
            self.assertIn("示例办公区", by_name)

            living_cfg = by_name["示例区丁"]
            study_cfg = by_name["示例办公区"]

            living_snap = build_room_snapshot(hass, living_cfg)
            study_snap = build_room_snapshot(hass, study_cfg)

            self.assertTrue(living_snap["available"])
            self.assertFalse(living_snap["is_on"])
            self.assertIsNone(living_snap["pm25"])
            self.assertIsNone(living_snap["pm10"])
            self.assertEqual(living_snap["air_level"], 0)
            self.assertEqual(living_snap["air_label"], "未知")
            self.assertNotEqual(living_snap["air_label"], "空气污染")

            summary = aggregate_air_rooms([living_snap, study_snap])
            self.assertEqual(summary["max_pm25"], 14)
            self.assertEqual(summary["average_pm25"], 14)
            self.assertEqual(summary["air_label"], "空气极佳")
            self.assertFalse(summary["any_alert"])

            # When ONLY the standby Midea room exists, overview must not report pollution
            standby_summary = aggregate_air_rooms([living_snap])
            self.assertIsNone(standby_summary["max_pm25"])
            self.assertEqual(standby_summary["air_label"], "未知")
            self.assertFalse(standby_summary["any_alert"])

            # Automation engine must NOT trigger purification on standby 65535
            engine = IAirAutomationEngine(hass, "e_midea", rooms_cfg)
            await engine.async_load()
            t0 = datetime(2026, 11, 30, 6, 0, tzinfo=timezone.utc)  # 14:00 local
            actions0 = await engine.async_evaluate_rooms([living_snap], now=t0)
            actions5 = await engine.async_evaluate_rooms([living_snap], now=t0 + timedelta(minutes=5))
            self.assertEqual(actions0, [])
            self.assertEqual(actions5, [])
            self.assertEqual(hass.services.calls, [])

            # Even if an unsanitized raw 65535 snapshot is passed directly to engine, ignore it
            raw_bad_snap = {**living_snap, "pm25": 65535}
            actions_raw0 = await engine.async_evaluate_rooms([raw_bad_snap], now=t0 + timedelta(minutes=10))
            actions_raw5 = await engine.async_evaluate_rooms([raw_bad_snap], now=t0 + timedelta(minutes=15))
            self.assertEqual(actions_raw0, [])
            self.assertEqual(actions_raw5, [])
            self.assertEqual(hass.services.calls, [])

        with patch("custom_components.iair.engine.dt_util.as_local", side_effect=lambda dt: dt.astimezone(shanghai)):
            asyncio.run(run())

    def test_excludes_self_referential_iair_entities_in_discovery_and_coordinator(self):
        hass = _build_realistic_hass()

        # Add a synthetic Midea purifier (living room) + self-referential iAir entities
        hass._area_registry.areas["area_living"] = types.SimpleNamespace(id="area_living", name="示例区丁")
        hass._device_registry.devices["dev_midea"] = types.SimpleNamespace(
            id="dev_midea",
            name="空气净化器",
            name_by_user=None,
            area_id="area_living",
            model="KJ650F-LM1 PRO",
        )
        hass.states.set("switch.kong_qi_jing_hua_qi_dian_yuan", "on", {"friendly_name": "空气净化器 电源"})
        hass.states.set("sensor.kong_qi_jing_hua_qi_pm2_5", "22", {"device_class": "pm25", "unit_of_measurement": "µg/m³"})
        hass.states.set("sensor.kong_qi_jing_hua_qi_pm10", "30", {"device_class": "pm10", "unit_of_measurement": "µg/m³"})
        for eid in (
            "switch.kong_qi_jing_hua_qi_dian_yuan",
            "sensor.kong_qi_jing_hua_qi_pm2_5",
            "sensor.kong_qi_jing_hua_qi_pm10",
        ):
            hass._entity_registry.entities[eid] = types.SimpleNamespace(
                entity_id=eid, device_id="dev_midea", area_id=None, platform="midea_auto_cloud"
            )

        # Self-referential iAir entities:
        # 1) Registry platform == "iair" with a Chinese pinyin entity_id regression case
        hass.states.set(
            "sensor.quan_wu_kong_qi_zui_gao_pm2_5",
            "49",
            {"device_class": "pm25", "unit_of_measurement": "µg/m³", "friendly_name": "全屋空气最高 PM2.5"},
        )
        hass._entity_registry.entities["sensor.quan_wu_kong_qi_zui_gao_pm2_5"] = types.SimpleNamespace(
            entity_id="sensor.quan_wu_kong_qi_zui_gao_pm2_5",
            device_id=None,
            area_id=None,
            platform=DOMAIN,
            unique_id="entry1_max_pm25",
        )

        # 2) Custom entity_id owned by platform == "iair"
        hass.states.set(
            "sensor.my_home_peak_pm",
            "49",
            {"device_class": "pm25", "unit_of_measurement": "µg/m³", "friendly_name": "室内峰值 PM2.5"},
        )
        hass._entity_registry.entities["sensor.my_home_peak_pm"] = types.SimpleNamespace(
            entity_id="sensor.my_home_peak_pm",
            device_id=None,
            area_id=None,
            platform=DOMAIN,
            unique_id="entry1_custom",
        )

        # 3) Fallback without entity registry entry: marker attribute + overview pattern
        hass.states.set(
            "sensor.custom_marked_pm25",
            "49",
            {"device_class": "pm25", "iair_max_pm25": True, "friendly_name": "全屋峰值"},
        )
        hass.states.set(
            "sensor.iair_overview",
            "空气良",
            {"iair_overview": True, "rooms": [], "automation": {}, "max_pm25": 49, "friendly_name": "全屋空气质量概览"},
        )
        hass.states.set(
            "sensor.quan_wu_kong_qi_overview",
            "空气良",
            {"rooms": [], "automation": {}, "max_pm25": 49, "friendly_name": "全屋空气概览"},
        )

        # Discovery must find four example rooms (示例区甲, 示例区乙, 示例办公区, 示例区丁) and ZERO iAir self-entities
        discovered = discover_air_rooms(hass)
        discovered_names = {r["name"] for r in discovered}
        self.assertEqual(discovered_names, {"示例区甲", "示例区乙", "示例办公区", "示例区丁"})
        for r in discovered:
            self.assertNotEqual(r.get("pm25_entity"), "sensor.quan_wu_kong_qi_zui_gao_pm2_5")
            self.assertNotEqual(r.get("pm25_entity"), "sensor.my_home_peak_pm")
            self.assertNotEqual(r.get("pm25_entity"), "sensor.custom_marked_pm25")

        # Existing saved config containing bogus monitor_only room must be pruned by coordinator & filter_valid_rooms
        legacy_rooms = [
            *discovered,
            {
                "id": "pm2_5",
                "name": "全屋空气最高 PM2.5",
                "control_type": CONTROL_TYPE_MONITOR_ONLY,
                "pm25_entity": "sensor.quan_wu_kong_qi_zui_gao_pm2_5",
            },
            {
                "id": "custom_self",
                "name": "自定义峰值",
                "control_type": CONTROL_TYPE_MONITOR_ONLY,
                "pm25_entity": "sensor.my_home_peak_pm",
            },
        ]
        filtered = filter_valid_rooms(hass, legacy_rooms)
        self.assertEqual(len(filtered), 4)
        self.assertNotIn("pm2_5", {r["id"] for r in filtered})
        self.assertNotIn("custom_self", {r["id"] for r in filtered})

        entry = types.SimpleNamespace(
            entry_id="iair_self_test",
            data={"title": "全屋空气", "rooms": legacy_rooms},
            options={},
        )
        coord = IAirCoordinator(hass, entry)
        self.assertEqual(len(coord.rooms_cfg), 4)
        self.assertNotIn("pm2_5", {r["id"] for r in coord.rooms_cfg})
        self.assertNotIn("custom_self", {r["id"] for r in coord.rooms_cfg})

        # Verify iAir sensor classes emit self-identifying marker attributes
        overview_sensor = IAirOverviewSensor(coord, entry)
        max_pm_sensor = IAirMaxPm25Sensor(coord, entry)
        self.assertTrue(overview_sensor.extra_state_attributes.get("iair_overview"))
        self.assertTrue(max_pm_sensor.extra_state_attributes.get("iair_max_pm25"))
        self.assertTrue(is_iair_entity("sensor.quan_wu_kong_qi_zui_gao_pm2_5"))
        self.assertTrue(is_iair_entity("sensor.iair_overview"))
        self.assertFalse(is_iair_entity("sensor.kong_qi_jing_hua_qi_pm2_5"))


if __name__ == "__main__":
    unittest.main()
