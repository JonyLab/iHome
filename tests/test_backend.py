"""Unit and integration tests for the iTherm Home Assistant backend."""

from __future__ import annotations

import asyncio
from datetime import datetime, timezone
from pathlib import Path
import sys
import types
import unittest

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))


def _install_ha_stubs() -> dict[str, list]:
    """Install lightweight Home Assistant & voluptuous stubs for integration testing."""
    recorded: dict[str, list] = {
        "extra_js_urls": [],
        "static_paths": [],
        "tracked_callbacks": [],
    }

    # Minimal voluptuous stub
    vol = types.ModuleType("voluptuous")
    vol.Schema = lambda spec: spec
    vol.Required = lambda key, default=None: key
    vol.Optional = lambda key, default=None: key
    vol.Coerce = lambda fn: fn
    sys.modules["voluptuous"] = vol

    # Root homeassistant packages
    ha = types.ModuleType("homeassistant")
    ha_const = types.ModuleType("homeassistant.const")
    ha_const.CONF_NAME = "name"

    class UnitOfTemperature:
        CELSIUS = "°C"

    ha_const.UnitOfTemperature = UnitOfTemperature

    ha_core = types.ModuleType("homeassistant.core")
    ha_core.CALLBACK_TYPE = object
    ha_core.Event = object
    ha_core.HomeAssistant = object
    ha_core.ServiceCall = object
    ha_core.callback = lambda fn: fn

    ha_config_entries = types.ModuleType("homeassistant.config_entries")

    class ConfigEntry:
        def __init__(self, entry_id, title, data, options=None):
            self.entry_id = entry_id
            self.title = title
            self.data = data
            self.options = options or {}
            self._unload_callbacks = []
            self._update_listeners = []

        def async_on_unload(self, cb):
            self._unload_callbacks.append(cb)

        def add_update_listener(self, cb):
            self._update_listeners.append(cb)
            return lambda: None

    class ConfigFlow:
        def __init_subclass__(cls, domain=None, **kwargs):
            cls.domain = domain

        def async_show_form(self, **kwargs):
            return {"type": "form", **kwargs}

        def async_create_entry(self, **kwargs):
            return {"type": "create_entry", **kwargs}

    class OptionsFlow:
        def async_show_form(self, **kwargs):
            return {"type": "form", **kwargs}

        def async_create_entry(self, **kwargs):
            return {"type": "create_entry", **kwargs}

    ha_config_entries.ConfigEntry = ConfigEntry
    ha_config_entries.ConfigFlow = ConfigFlow
    ha_config_entries.OptionsFlow = OptionsFlow

    ha_flow = types.ModuleType("homeassistant.data_entry_flow")
    ha_flow.FlowResult = dict

    # Components
    ha_components = types.ModuleType("homeassistant.components")
    ha_frontend = types.ModuleType("homeassistant.components.frontend")

    def add_extra_js_url(hass, url):
        recorded["extra_js_urls"].append(url)

    ha_frontend.add_extra_js_url = add_extra_js_url

    ha_http = types.ModuleType("homeassistant.components.http")

    class StaticPathConfig:
        def __init__(self, url_path, path, cache_headers=False):
            self.url_path = url_path
            self.path = path
            self.cache_headers = cache_headers

    ha_http.StaticPathConfig = StaticPathConfig

    ha_sensor = types.ModuleType("homeassistant.components.sensor")

    class SensorDeviceClass:
        TEMPERATURE = "temperature"

    class SensorStateClass:
        MEASUREMENT = "measurement"

    class SensorEntity:
        def __init__(self):
            self._remove_callbacks = []
            self.written_states = 0

        def async_on_remove(self, cb):
            self._remove_callbacks.append(cb)

        def async_write_ha_state(self):
            self.written_states += 1

    ha_sensor.SensorDeviceClass = SensorDeviceClass
    ha_sensor.SensorStateClass = SensorStateClass
    ha_sensor.SensorEntity = SensorEntity

    ha_binary_sensor = types.ModuleType("homeassistant.components.binary_sensor")

    class BinarySensorDeviceClass:
        HEAT = "heat"
        RUNNING = "running"

    class BinarySensorEntity(SensorEntity):
        pass

    ha_binary_sensor.BinarySensorDeviceClass = BinarySensorDeviceClass
    ha_binary_sensor.BinarySensorEntity = BinarySensorEntity

    ha_switch = types.ModuleType("homeassistant.components.switch")

    class SwitchEntity(SensorEntity):
        pass

    ha_switch.SwitchEntity = SwitchEntity

    ha_storage = types.ModuleType("homeassistant.helpers.storage")

    class FakeStore:
        def __init__(self, hass, version, key):
            self.key = key
            self._data = None

        async def async_load(self):
            return self._data

        async def async_save(self, data):
            self._data = data

    ha_storage.Store = FakeStore

    ha_util = types.ModuleType("homeassistant.util")
    ha_dt = types.ModuleType("homeassistant.util.dt")
    ha_dt.now = lambda: datetime(2026, 11, 30, 18, 0, tzinfo=timezone.utc)
    ha_dt.as_local = lambda dt: dt
    ha_util.dt = ha_dt

    # Helpers
    ha_helpers = types.ModuleType("homeassistant.helpers")
    ha_cv = types.ModuleType("homeassistant.helpers.config_validation")
    ha_cv.entity_id = str
    ha_cv.boolean = bool
    ha_cv.string = str

    ha_ar = types.ModuleType("homeassistant.helpers.area_registry")
    ha_ar.AreaRegistry = object
    ha_ar.async_get = lambda hass: hass._area_registry

    ha_dr = types.ModuleType("homeassistant.helpers.device_registry")
    ha_dr.DeviceRegistry = object
    ha_dr.DeviceInfo = lambda **kwargs: dict(kwargs)
    ha_dr.async_get = lambda hass: hass._device_registry

    ha_er = types.ModuleType("homeassistant.helpers.entity_registry")
    ha_er.RegistryEntry = object
    ha_er.EntityRegistry = object
    ha_er.async_get = lambda hass: hass._entity_registry
    ha_er.async_entries_for_device = lambda reg, device_id: [
        entry
        for entry in getattr(reg, "_all", {}).values()
        if getattr(entry, "device_id", None) == device_id
    ]

    ha_ep = types.ModuleType("homeassistant.helpers.entity_platform")
    ha_ep.AddEntitiesCallback = object

    ha_event = types.ModuleType("homeassistant.helpers.event")

    def async_track_state_change_event(hass, entity_ids, action):
        recorded["tracked_callbacks"].append((list(entity_ids), action))
        return lambda: None

    def async_track_time_change(hass, action, **kwargs):
        recorded.setdefault("time_callbacks", []).append((action, kwargs))
        return lambda: None

    def async_call_later(hass, delay, action):
        recorded.setdefault("later_callbacks", []).append((delay, action))
        return lambda: None

    ha_event.async_track_state_change_event = async_track_state_change_event
    ha_event.async_track_time_change = async_track_time_change
    ha_event.async_call_later = async_call_later

    ha_selector = types.ModuleType("homeassistant.helpers.selector")
    ha_selector.TextSelector = lambda *a, **k: ("text", a, k)
    ha_selector.EntitySelector = lambda cfg: ("entity", cfg)
    ha_selector.EntitySelectorConfig = lambda **k: k
    ha_selector.NumberSelector = lambda cfg: ("number", cfg)
    ha_selector.NumberSelectorConfig = lambda **k: k

    class NumberSelectorMode:
        BOX = "box"

    ha_selector.NumberSelectorMode = NumberSelectorMode

    ha_helpers.area_registry = ha_ar
    ha_helpers.device_registry = ha_dr
    ha_helpers.entity_registry = ha_er
    ha_helpers.config_validation = ha_cv
    ha_helpers.selector = ha_selector

    modules = {
        "homeassistant": ha,
        "homeassistant.const": ha_const,
        "homeassistant.core": ha_core,
        "homeassistant.config_entries": ha_config_entries,
        "homeassistant.data_entry_flow": ha_flow,
        "homeassistant.components": ha_components,
        "homeassistant.components.frontend": ha_frontend,
        "homeassistant.components.http": ha_http,
        "homeassistant.components.sensor": ha_sensor,
        "homeassistant.components.binary_sensor": ha_binary_sensor,
        "homeassistant.components.switch": ha_switch,
        "homeassistant.helpers": ha_helpers,
        "homeassistant.helpers.config_validation": ha_cv,
        "homeassistant.helpers.area_registry": ha_ar,
        "homeassistant.helpers.device_registry": ha_dr,
        "homeassistant.helpers.entity_registry": ha_er,
        "homeassistant.helpers.entity_platform": ha_ep,
        "homeassistant.helpers.event": ha_event,
        "homeassistant.helpers.selector": ha_selector,
        "homeassistant.helpers.storage": ha_storage,
        "homeassistant.util": ha_util,
        "homeassistant.util.dt": ha_dt,
    }
    for name, mod in modules.items():
        sys.modules[name] = mod

    return recorded


RECORDED = _install_ha_stubs()

from custom_components.itherm.parser import (  # noqa: E402
    aggregate_rooms,
    clamp_temperature,
    clean_room_name,
    is_floor_heating_candidate,
    is_xiaomi_miot_entity,
    parse_room_state,
)


class FakeState:
    def __init__(self, entity_id, state, attributes=None):
        self.entity_id = entity_id
        self.state = state
        self.attributes = attributes or {}
        self.last_updated = datetime(2026, 11, 29, 2, 0, tzinfo=timezone.utc)


class FakeStates:
    def __init__(self, items):
        self._map = {s.entity_id: s for s in items}

    def get(self, entity_id):
        return self._map.get(entity_id)

    def async_all(self, domain=None):
        if domain is None:
            return list(self._map.values())
        prefix = f"{domain}."
        return [s for eid, s in self._map.items() if eid.startswith(prefix)]


class FakeServices:
    def __init__(self):
        self.registered = {}
        self.calls = []

    def async_register(self, domain, service, handler, schema=None):
        self.registered[(domain, service)] = handler

    async def async_call(self, domain, service, data, blocking=False):
        self.calls.append((domain, service, dict(data), blocking))


class FakeHTTP:
    def __init__(self):
        self.static_paths = []

    async def async_register_static_paths(self, configs):
        self.static_paths.extend(configs)


class FakeConfigEntries:
    def __init__(self):
        self.forwarded = []
        self.unloaded = []

    async def async_forward_entry_setups(self, entry, platforms):
        self.forwarded.append((entry.entry_id, list(platforms)))

    async def async_unload_platforms(self, entry, platforms):
        self.unloaded.append((entry.entry_id, list(platforms)))
        return True

    async def async_reload(self, entry_id):
        return True


class FakeHass:
    def __init__(self, states, entities_reg=None, devices_reg=None, areas_reg=None):
        self.data = {}
        self.states = FakeStates(states)
        self.services = FakeServices()
        self.http = FakeHTTP()
        self.config_entries = FakeConfigEntries()

        entities_map = entities_reg or {}
        devices_map = devices_reg or {}
        areas_map = areas_reg or {}

        self._entity_registry = types.SimpleNamespace(
            _all=entities_map,
            async_get=lambda eid: entities_map.get(eid),
        )
        self._device_registry = types.SimpleNamespace(
            async_get=lambda did: devices_map.get(did)
        )
        self._area_registry = types.SimpleNamespace(
            async_get_area=lambda aid: areas_map.get(aid)
        )


class TestParser(unittest.TestCase):
    def test_detects_xiaomi_miot_and_distinguishes_ac_vs_floor_heating(self):
        floor_attrs = {
            "friendly_name": "客厅米家地暖温控器",
            "hvac_modes": ["off", "heat"],
            "miot_type": "urn:miot-spec-v2:device:thermostat:0000A031:xiaomi-fh1:1",
        }
        ac_attrs = {
            "friendly_name": "客厅空调",
            "hvac_modes": ["off", "cool", "heat", "dry", "fan_only"],
            "miot_type": "urn:miot-spec-v2:device:air-conditioner:0000A004:xiaomi-ac1:1",
        }

        self.assertTrue(is_xiaomi_miot_entity("xiaomi_miot", floor_attrs))
        self.assertTrue(
            is_floor_heating_candidate(
                "climate.miot_living_fh",
                floor_attrs["friendly_name"],
                floor_attrs,
                platform="xiaomi_miot",
            )
        )
        self.assertFalse(
            is_floor_heating_candidate(
                "climate.miot_living_ac",
                ac_attrs["friendly_name"],
                ac_attrs,
                platform="xiaomi_miot",
            )
        )

    def test_room_name_resolution_priority(self):
        self.assertEqual(
            clean_room_name("客厅米家地暖温控器", "climate.a", area_name="客厅", custom_name="大厅"),
            "大厅",
        )
        self.assertEqual(
            clean_room_name("客厅米家地暖温控器", "climate.a", area_name="客厅"),
            "客厅",
        )
        self.assertEqual(
            clean_room_name("主卧米家地暖温控器", "climate.a"),
            "主卧",
        )
        # If stripping tokens leaves empty string, fall back to raw friendly_name
        self.assertEqual(
            clean_room_name("地暖温控器", "climate.a"),
            "地暖温控器",
        )

    def test_heating_inference_and_miot_fallback_attrs(self):
        # 1) Explicit hvac_action
        snap_action = parse_room_state(
            entity_id="climate.room1",
            state="heat",
            attributes={
                "friendly_name": "客厅地暖",
                "current_temperature": 21.0,
                "temperature": 24.0,
                "hvac_action": "heating",
                "hvac_modes": ["off", "heat"],
            },
            platform="xiaomi_miot",
        )
        self.assertEqual(snap_action.status, "heating")
        self.assertEqual(snap_action.heating_source, "hvac_action")
        self.assertEqual(snap_action.delta_temperature, 3.0)

        # 2) xiaomi_miot valve attribute when hvac_action missing
        snap_valve = parse_room_state(
            entity_id="climate.room2",
            state="heat",
            attributes={
                "friendly_name": "主卧地暖",
                "thermostat.temperature": 22.5,
                "thermostat.target_temperature": 22.5,
                "environment.relative_humidity": 48,
                "valve_state": "open",
            },
            platform="xiaomi_miot",
        )
        self.assertTrue(snap_valve.is_heating)
        self.assertEqual(snap_valve.heating_source, "miot_attr")
        self.assertEqual(snap_valve.humidity, 48.0)

        # 3) Fallback inferred heating via tolerance
        snap_inferred_heat = parse_room_state(
            entity_id="climate.room3",
            state="heat",
            attributes={
                "friendly_name": "儿童房地暖",
                "current_temperature": 20.5,
                "temperature": 21.5,
            },
            heating_tolerance=0.5,
        )
        self.assertEqual(snap_inferred_heat.status, "heating")
        self.assertEqual(snap_inferred_heat.heating_source, "inferred")

        snap_inferred_idle = parse_room_state(
            entity_id="climate.room4",
            state="heat",
            attributes={
                "friendly_name": "次卧地暖",
                "current_temperature": 21.2,
                "temperature": 21.5,
            },
            heating_tolerance=0.5,
        )
        self.assertEqual(snap_inferred_idle.status, "idle")
        self.assertEqual(snap_inferred_idle.heating_source, "inferred")

    def test_aggregate_rooms_and_clamp(self):
        rooms = [
            parse_room_state(
                entity_id="climate.r1",
                state="heat",
                attributes={"current_temperature": 21.0, "temperature": 24.0, "hvac_action": "heating"},
            ),
            parse_room_state(
                entity_id="climate.r2",
                state="heat",
                attributes={"current_temperature": 23.0, "temperature": 23.0, "hvac_action": "idle"},
            ),
            parse_room_state(
                entity_id="climate.r3",
                state="off",
                attributes={"current_temperature": 19.0, "temperature": 20.0},
            ),
            parse_room_state(
                entity_id="climate.r4",
                state="unavailable",
                attributes={},
            ),
        ]
        summary = aggregate_rooms(rooms)
        self.assertEqual(summary["total_rooms"], 4)
        self.assertEqual(summary["active_rooms"], 2)
        self.assertEqual(summary["heating_rooms"], 1)
        self.assertEqual(summary["idle_rooms"], 1)
        self.assertEqual(summary["off_rooms"], 1)
        self.assertEqual(summary["unavailable_rooms"], 1)
        self.assertTrue(summary["any_heating"])
        self.assertEqual(summary["average_current_temperature"], 21.0)
        self.assertEqual(summary["average_target_temperature"], 23.5)
        self.assertEqual(summary["min_current_temperature"], 19.0)
        self.assertEqual(summary["max_current_temperature"], 23.0)

        self.assertEqual(clamp_temperature(42.0, 5.0, 35.0), 35.0)
        self.assertEqual(clamp_temperature(2.0, 5.0, 35.0), 5.0)
        self.assertEqual(clamp_temperature(23.5, 5.0, 35.0), 23.5)

    def test_wk168_preset_bitmask_heating_detection(self):
        preset_modes_16 = [str(i) for i in range(1, 17)]

        # 1) WK168 preset_mode="9" (manual heating) with tiny delta (21.9 -> 22.0) -> heating via preset_bitmask
        snap_manual_heat = parse_room_state(
            entity_id="climate.suittc_wk168_living",
            state="heat",
            attributes={
                "friendly_name": "客厅地暖",
                "current_temperature": 21.9,
                "temperature": 22.0,
                "preset_mode": "9",
                "preset_modes": preset_modes_16,
            },
            platform="xiaomi_home",
        )
        self.assertTrue(snap_manual_heat.is_heating)
        self.assertEqual(snap_manual_heat.heating_source, "preset_bitmask")
        self.assertEqual(snap_manual_heat.status, "heating")

        # 2) WK168 preset_mode="8" (smart/schedule heating) -> heating via preset_bitmask
        snap_sched_heat = parse_room_state(
            entity_id="climate.suittc_wk168_living",
            state="heat",
            attributes={
                "current_temperature": 22.0,
                "temperature": 22.0,
                "preset_mode": "8",
                "preset_modes": preset_modes_16,
            },
        )
        self.assertTrue(snap_sched_heat.is_heating)
        self.assertEqual(snap_sched_heat.heating_source, "preset_bitmask")
        self.assertEqual(snap_sched_heat.status, "heating")

        # 3) WK168 preset_mode="1" (manual idle) even with 1.0C delta -> idle via preset_bitmask
        snap_idle = parse_room_state(
            entity_id="climate.suittc_wk168_living",
            state="heat",
            attributes={
                "current_temperature": 20.0,
                "temperature": 21.0,
                "preset_mode": "1",
                "preset_modes": preset_modes_16,
            },
        )
        self.assertFalse(snap_idle.is_heating)
        self.assertEqual(snap_idle.heating_source, "preset_bitmask")
        self.assertEqual(snap_idle.status, "idle")

        # 4) WK168 state="off" with stale preset_mode="9" -> off (is_on guard runs first)
        snap_off = parse_room_state(
            entity_id="climate.suittc_wk168_living",
            state="off",
            attributes={
                "current_temperature": 20.0,
                "temperature": 22.0,
                "preset_mode": "9",
                "preset_modes": preset_modes_16,
            },
        )
        self.assertFalse(snap_off.is_heating)
        self.assertEqual(snap_off.heating_source, "off")
        self.assertEqual(snap_off.status, "off")

        # 5) WK168 preset_mode=None -> falls back to inferred
        snap_none = parse_room_state(
            entity_id="climate.suittc_wk168_living",
            state="heat",
            attributes={
                "current_temperature": 20.0,
                "temperature": 21.0,
                "preset_mode": None,
                "preset_modes": preset_modes_16,
            },
        )
        self.assertTrue(snap_none.is_heating)
        self.assertEqual(snap_none.heating_source, "inferred")
        self.assertEqual(snap_none.status, "heating")

        # 6) Detection via device_model="suittc.airrtc.wk168" on a renamed entity
        snap_renamed = parse_room_state(
            entity_id="climate.master_bedroom",
            state="heat",
            attributes={
                "current_temperature": 21.9,
                "temperature": 22.0,
                "preset_mode": "9",
            },
            device_model="suittc.airrtc.wk168",
        )
        self.assertTrue(snap_renamed.is_heating)
        self.assertEqual(snap_renamed.heating_source, "preset_bitmask")
        self.assertEqual(snap_renamed.status, "heating")

        # 7) Detection via 16-element preset_modes ["1".."16"] without wk168 in entity_id or device_model
        snap_by_modes = parse_room_state(
            entity_id="climate.master_bedroom",
            state="heat",
            attributes={
                "current_temperature": 21.9,
                "temperature": 22.0,
                "preset_mode": "9",
                "preset_modes": preset_modes_16,
            },
        )
        self.assertTrue(snap_by_modes.is_heating)
        self.assertEqual(snap_by_modes.heating_source, "preset_bitmask")

        # 8) Non-WK168 entity with preset_mode="9" or "eco" does NOT use preset_bitmask
        snap_other_num = parse_room_state(
            entity_id="climate.generic_thermostat",
            state="heat",
            attributes={
                "current_temperature": 21.9,
                "temperature": 22.0,
                "preset_mode": "9",
                "preset_modes": ["1", "2", "9"],
            },
        )
        self.assertFalse(snap_other_num.is_heating)
        self.assertEqual(snap_other_num.heating_source, "inferred")

        snap_other_eco = parse_room_state(
            entity_id="climate.generic_thermostat",
            state="heat",
            attributes={
                "current_temperature": 20.0,
                "temperature": 22.0,
                "preset_mode": "eco",
                "preset_modes": ["eco", "comfort"],
            },
        )
        self.assertTrue(snap_other_eco.is_heating)
        self.assertEqual(snap_other_eco.heating_source, "inferred")

        # 9) Explicit hvac_action takes precedence over preset_bitmask
        snap_action_wins = parse_room_state(
            entity_id="climate.suittc_wk168_living",
            state="heat",
            attributes={
                "current_temperature": 21.9,
                "temperature": 22.0,
                "hvac_action": "idle",
                "preset_mode": "9",
                "preset_modes": preset_modes_16,
            },
            device_model="suittc.airrtc.wk168",
        )
        self.assertFalse(snap_action_wins.is_heating)
        self.assertEqual(snap_action_wins.heating_source, "hvac_action")
        self.assertEqual(snap_action_wins.status, "idle")

        # 10) Invalid/bool/out-of-range preset_mode values fall back safely
        for bad_preset in (True, False, "-1", "17", "eco"):
            snap_bad = parse_room_state(
                entity_id="climate.suittc_wk168_living",
                state="heat",
                attributes={
                    "current_temperature": 20.0,
                    "temperature": 21.0,
                    "preset_mode": bad_preset,
                },
                device_model="suittc.airrtc.wk168",
            )
            self.assertEqual(snap_bad.heating_source, "inferred")


class TestIntegrationWiring(unittest.IsolatedAsyncioTestCase):
    async def test_setup_discovery_entities_and_services(self):
        RECORDED["extra_js_urls"].clear()
        RECORDED["tracked_callbacks"].clear()
        recorded = RECORDED

        # Import integration modules after HA stubs are installed
        from homeassistant.config_entries import ConfigEntry
        import custom_components.itherm as itherm_init
        from custom_components.itherm.binary_sensor import IThermAnyHeatingBinarySensor
        from custom_components.itherm.config_flow import (
            discover_floor_heating_entities,
            suggest_room_names,
        )
        from custom_components.itherm.const import (
            CONF_ENTITIES,
            CONF_ROOM_NAMES,
            DATA_COORDINATORS,
            DOMAIN,
            SERVICE_SET_ALL_TEMPERATURE,
            SERVICE_SET_ROOM_POWER,
            SERVICE_SET_ROOM_TEMPERATURE,
        )
        from custom_components.itherm.sensor import (
            IThermAverageTemperatureSensor,
            IThermHeatingRoomsSensor,
            IThermOverviewSensor,
        )

        states = [
            FakeState(
                "climate.miot_living_fh",
                "heat",
                {
                    "friendly_name": "客厅米家地暖温控器",
                    "current_temperature": 21.5,
                    "temperature": 24.0,
                    "hvac_action": "heating",
                    "hvac_modes": ["off", "heat"],
                    "min_temp": 10,
                    "max_temp": 30,
                    "miot_type": "urn:miot-spec-v2:device:thermostat:0000A031:xiaomi:1",
                },
            ),
            FakeState(
                "climate.miot_study_fh",
                "off",
                {
                    "friendly_name": "书房米家地暖温控器",
                    "current_temperature": 18.5,
                    "temperature": 20.0,
                    "hvac_modes": ["off", "heat"],
                    "min_temp": 10,
                    "max_temp": 30,
                    "miot_type": "urn:miot-spec-v2:device:thermostat:0000A031:xiaomi:1",
                },
            ),
            FakeState(
                "climate.miot_living_ac",
                "cool",
                {
                    "friendly_name": "客厅空调",
                    "hvac_modes": ["off", "cool", "heat", "dry", "fan_only"],
                    "miot_type": "urn:miot-spec-v2:device:air-conditioner:0000A004:xiaomi:1",
                },
            ),
        ]

        entities_reg = {
            "climate.miot_living_fh": types.SimpleNamespace(
                entity_id="climate.miot_living_fh",
                platform="xiaomi_miot",
                area_id=None,
                device_id="dev_living",
            ),
            "climate.miot_study_fh": types.SimpleNamespace(
                entity_id="climate.miot_study_fh",
                platform="xiaomi_miot",
                area_id="area_study",
                device_id=None,
            ),
            "climate.miot_living_ac": types.SimpleNamespace(
                entity_id="climate.miot_living_ac",
                platform="xiaomi_miot",
                area_id="area_living",
                device_id=None,
            ),
        }
        devices_reg = {
            "dev_living": types.SimpleNamespace(area_id="area_living"),
        }
        areas_reg = {
            "area_living": types.SimpleNamespace(name="客厅"),
            "area_study": types.SimpleNamespace(name="书房"),
        }

        hass = FakeHass(states, entities_reg, devices_reg, areas_reg)

        # Discovery should select only the two floor heating thermostats (excluding AC)
        discovered = discover_floor_heating_entities(hass)
        self.assertEqual(
            discovered, ["climate.miot_living_fh", "climate.miot_study_fh"]
        )

        # Room name suggestions pull from device/entity area registry
        suggestions = suggest_room_names(hass, discovered)
        self.assertEqual(
            suggestions,
            {"climate.miot_living_fh": "客厅", "climate.miot_study_fh": "书房"},
        )

        entry = ConfigEntry(
            entry_id="entry_1",
            title="全屋地暖",
            data={
                CONF_ENTITIES: discovered,
                CONF_ROOM_NAMES: {"climate.miot_living_fh": "大客厅"},
            },
        )

        ok = await itherm_init.async_setup_entry(hass, entry)
        self.assertTrue(ok)
        self.assertEqual(len(hass.http.static_paths), 1)
        self.assertEqual(len(recorded["extra_js_urls"]), 1)

        coordinator = hass.data[DOMAIN][DATA_COORDINATORS]["entry_1"]
        overview = IThermOverviewSensor(coordinator, entry)
        avg_sensor = IThermAverageTemperatureSensor(coordinator, entry)
        heating_sensor = IThermHeatingRoomsSensor(coordinator, entry)
        any_heating = IThermAnyHeatingBinarySensor(coordinator, entry)

        self.assertEqual(overview.native_value, 1)
        self.assertEqual(avg_sensor.native_value, 20.0)
        self.assertEqual(heating_sensor.native_value, 1)
        self.assertTrue(any_heating.is_on)
        self.assertEqual(overview.extra_state_attributes["rooms"][0]["room_name"], "大客厅")
        self.assertEqual(overview.extra_state_attributes["rooms"][1]["room_name"], "书房")

        # Test service: set_room_temperature clamps to [10, 30] and turns on when requested
        temp_handler = hass.services.registered[(DOMAIN, SERVICE_SET_ROOM_TEMPERATURE)]
        await temp_handler(
            types.SimpleNamespace(
                data={
                    "entity_id": "climate.miot_study_fh",
                    "temperature": 40.0,
                    "turn_on": True,
                }
            )
        )
        self.assertEqual(
            hass.services.calls,
            [
                ("climate", "set_hvac_mode", {"entity_id": "climate.miot_study_fh", "hvac_mode": "heat"}, True),
                ("climate", "set_temperature", {"entity_id": "climate.miot_study_fh", "temperature": 30.0}, True),
            ],
        )

        # Test service: set_all_temperature with only_active=True only updates living room
        hass.services.calls.clear()
        all_temp_handler = hass.services.registered[(DOMAIN, SERVICE_SET_ALL_TEMPERATURE)]
        await all_temp_handler(
            types.SimpleNamespace(
                data={"temperature": 22.5, "only_active": True}
            )
        )
        self.assertEqual(
            hass.services.calls,
            [
                ("climate", "set_temperature", {"entity_id": "climate.miot_living_fh", "temperature": 22.5}, True),
            ],
        )

        # Test service: set_room_power off
        hass.services.calls.clear()
        power_handler = hass.services.registered[(DOMAIN, SERVICE_SET_ROOM_POWER)]
        await power_handler(
            types.SimpleNamespace(
                data={"entity_id": "climate.miot_living_fh", "on": False}
            )
        )
        self.assertEqual(
            hass.services.calls,
            [
                ("climate", "set_hvac_mode", {"entity_id": "climate.miot_living_fh", "hvac_mode": "off"}, True),
            ],
        )

        # Unload cleans up coordinator
        unloaded = await itherm_init.async_unload_entry(hass, entry)
        self.assertTrue(unloaded)
        self.assertNotIn("entry_1", hass.data[DOMAIN][DATA_COORDINATORS])

    async def test_lovelace_resource_registration_and_xiaomi_home_sibling_sensors(self):
        from homeassistant.config_entries import ConfigEntry
        import custom_components.itherm as itherm_init
        from custom_components.itherm.const import (
            CONF_ENTITIES,
            DATA_COORDINATORS,
            DOMAIN,
            FRONTEND_RESOURCE_URL,
        )

        # Fake Lovelace storage resource collection (HA 2025+ dataclass shape)
        created_resources = []

        class FakeResources:
            loaded = True

            def async_items(self):
                return list(created_resources)

            async def async_create_item(self, item):
                created_resources.append({"id": "res_1", **item})

            async def async_update_item(self, item_id, item):
                for idx, cur in enumerate(created_resources):
                    if cur["id"] == item_id:
                        created_resources[idx] = {"id": item_id, **item}

        states = [
            # Official xiaomi_home climate without current_temperature/humidity attributes
            FakeState(
                "climate.xiaomi_home_bedroom_fh",
                "heat",
                {
                    "friendly_name": "主卧 温控器 温度控制",
                    "temperature": 23.0,
                    "hvac_modes": ["off", "heat"],
                },
            ),
            FakeState(
                "sensor.xiaomi_home_bedroom_temp",
                "21.5",
                {"device_class": "temperature"},
            ),
            FakeState(
                "sensor.xiaomi_home_bedroom_hum",
                "48",
                {"device_class": "humidity"},
            ),
        ]
        entities_reg = {
            "climate.xiaomi_home_bedroom_fh": types.SimpleNamespace(
                entity_id="climate.xiaomi_home_bedroom_fh",
                platform="xiaomi_home",
                area_id="area_master",
                device_id="dev_master",
            ),
            "sensor.xiaomi_home_bedroom_temp": types.SimpleNamespace(
                entity_id="sensor.xiaomi_home_bedroom_temp",
                platform="xiaomi_home",
                area_id="area_master",
                device_id="dev_master",
            ),
            "sensor.xiaomi_home_bedroom_hum": types.SimpleNamespace(
                entity_id="sensor.xiaomi_home_bedroom_hum",
                platform="xiaomi_home",
                area_id="area_master",
                device_id="dev_master",
            ),
        }
        areas_reg = {"area_master": types.SimpleNamespace(name="主卧")}

        hass = FakeHass(states, entities_reg, {}, areas_reg)
        hass.data["lovelace"] = types.SimpleNamespace(resources=FakeResources())

        entry = ConfigEntry(
            entry_id="entry_xh",
            title="全屋地暖",
            data={CONF_ENTITIES: ["climate.xiaomi_home_bedroom_fh"]},
        )
        ok = await itherm_init.async_setup_entry(hass, entry)
        self.assertTrue(ok)

        # Lovelace storage resource should be auto-created
        self.assertEqual(len(created_resources), 1)
        self.assertEqual(created_resources[0]["url"], FRONTEND_RESOURCE_URL)
        self.assertEqual(created_resources[0]["res_type"], "module")

        # Sibling sensors should enrich missing current_temperature & humidity
        coord = hass.data[DOMAIN][DATA_COORDINATORS]["entry_xh"]
        room = coord.room_snapshots["climate.xiaomi_home_bedroom_fh"]
        self.assertTrue(room.is_xiaomi_miot)
        self.assertEqual(room.current_temperature, 21.5)
        self.assertEqual(room.humidity, 48.0)
        self.assertEqual(room.status, "heating")

    async def test_coordinator_resolves_wk168_device_model_for_renamed_entity(self):
        from homeassistant.config_entries import ConfigEntry
        from custom_components.itherm.const import CONF_ENTITIES
        from custom_components.itherm.coordinator import IThermCoordinator

        states = [
            FakeState(
                "climate.master_bedroom",
                "heat",
                {
                    "friendly_name": "主卧地暖",
                    "current_temperature": 21.9,
                    "temperature": 22.0,
                    "preset_mode": "9",
                    "hvac_modes": ["off", "heat"],
                },
            ),
            FakeState(
                "climate.guest_bedroom",
                "heat",
                {
                    "friendly_name": "次卧地暖",
                    "current_temperature": 20.0,
                    "temperature": 21.5,
                    "preset_mode": "1",
                    "hvac_modes": ["off", "heat"],
                },
            ),
        ]
        entities_reg = {
            "climate.master_bedroom": types.SimpleNamespace(
                entity_id="climate.master_bedroom",
                platform="xiaomi_home",
                area_id="area_master",
                device_id="dev_wk168_master",
            ),
            "climate.guest_bedroom": types.SimpleNamespace(
                entity_id="climate.guest_bedroom",
                platform="xiaomi_home",
                area_id="area_guest",
                device_id="dev_wk168_guest",
            ),
        }
        devices_reg = {
            "dev_wk168_master": types.SimpleNamespace(
                area_id="area_master",
                model="suittc.airrtc.wk168",
            ),
            "dev_wk168_guest": types.SimpleNamespace(
                area_id="area_guest",
                model="suittc.airrtc.wk168",
            ),
        }
        areas_reg = {
            "area_master": types.SimpleNamespace(name="主卧"),
            "area_guest": types.SimpleNamespace(name="次卧"),
        }

        hass = FakeHass(states, entities_reg, devices_reg, areas_reg)
        entry = ConfigEntry(
            entry_id="entry_wk168",
            title="全屋地暖",
            data={CONF_ENTITIES: ["climate.master_bedroom", "climate.guest_bedroom"]},
        )
        coord = IThermCoordinator(hass, entry)
        data = coord.refresh()

        master = coord.room_snapshots["climate.master_bedroom"]
        guest = coord.room_snapshots["climate.guest_bedroom"]
        self.assertTrue(master.is_heating)
        self.assertEqual(master.heating_source, "preset_bitmask")
        self.assertEqual(master.status, "heating")

        self.assertFalse(guest.is_heating)
        self.assertEqual(guest.heating_source, "preset_bitmask")
        self.assertEqual(guest.status, "idle")

        self.assertEqual(data["heating_rooms"], 1)
        self.assertEqual(data["idle_rooms"], 1)

    async def test_smart_schedule_weekday_weekend_override_and_away_eco(self):
        from homeassistant.config_entries import ConfigEntry
        import custom_components.itherm as itherm_init
        from custom_components.itherm.const import (
            CONF_ENTITIES,
            DATA_COORDINATORS,
            DATA_SCHEDULERS,
            DOMAIN,
        )
        from custom_components.itherm.schedule import (
            default_room_schedule,
            evaluate_presence_away,
            resolve_active_slot,
        )

        # Verify kids/elderly room stays warm all day while master bedroom saves energy during workday
        kids_default = default_room_schedule("儿童房")
        master_default = default_room_schedule("主卧")
        living_default = default_room_schedule("客厅")
        self.assertEqual(kids_default["weekday"][0]["temperature"], 21.5)
        self.assertEqual(kids_default["weekday"][1]["temperature"], 21.0)
        self.assertEqual(master_default["weekday"][0]["time"], "06:45")
        self.assertEqual(master_default["weekday"][0]["temperature"], 22.0)
        self.assertEqual(master_default["weekday"][1]["temperature"], 19.0)
        self.assertEqual(master_default["weekday"][3]["time"], "21:15")
        self.assertEqual(living_default["weekday"][1]["temperature"], 21.5)
        from custom_components.itherm.switch import (
            IThermAwayEcoSwitch,
            IThermSmartScheduleSwitch,
        )

        # 1) Pure schedule resolution: weekday, weekend, and midnight wrap-around
        room_sched = {
            "enabled": True,
            "split_weekend": True,
            "weekday": [
                {"time": "06:30", "action": "heat", "temperature": 22.0},
                {"time": "22:30", "action": "off", "temperature": 18.0},
            ],
            "weekend": [
                {"time": "08:00", "action": "heat", "temperature": 23.0},
                {"time": "23:00", "action": "heat", "temperature": 19.5},
            ],
        }
        # Friday 18:00 -> weekday 06:30 heat 22.0
        fri_18 = datetime(2026, 11, 27, 18, 0, tzinfo=timezone.utc)
        res_fri = resolve_active_slot(room_sched, fri_18)
        self.assertEqual(res_fri.active_slot.temperature, 22.0)
        self.assertEqual(res_fri.next_change_time, "22:30")

        # Saturday 02:00 (before weekend 08:00) -> wraps to Friday's last slot (22:30 off)
        sat_02 = datetime(2026, 11, 28, 2, 0, tzinfo=timezone.utc)
        res_sat_early = resolve_active_slot(room_sched, sat_02)
        self.assertEqual(res_sat_early.active_slot.action, "off")
        self.assertEqual(res_sat_early.next_change_time, "08:00")

        # Saturday 10:00 -> weekend 08:00 heat 23.0
        sat_10 = datetime(2026, 11, 28, 10, 0, tzinfo=timezone.utc)
        res_sat_10 = resolve_active_slot(room_sched, sat_10)
        self.assertEqual(res_sat_10.active_slot.temperature, 23.0)

        # Presence evaluation
        self.assertTrue(evaluate_presence_away(["not_home", "work"]))
        self.assertFalse(evaluate_presence_away(["not_home", "home"]))
        self.assertTrue(evaluate_presence_away([], zone_home_state="0"))
        self.assertFalse(evaluate_presence_away([], zone_home_state="1"))

        # 2) Full scheduler runtime: apply slot, manual override pause, auto-resume, away eco
        states = [
            FakeState(
                "climate.living_fh",
                "heat",
                {
                    "friendly_name": "客厅地暖",
                    "current_temperature": 20.0,
                    "temperature": 20.0,
                    "hvac_modes": ["off", "heat"],
                    "min_temp": 5,
                    "max_temp": 35,
                },
            ),
            FakeState("person.alex", "home", {}),
        ]
        hass = FakeHass(states)
        entry = ConfigEntry(
            entry_id="entry_sched",
            title="全屋地暖",
            data={CONF_ENTITIES: ["climate.living_fh"]},
        )
        await itherm_init.async_setup_entry(hass, entry)
        scheduler = hass.data[DOMAIN][DATA_SCHEDULERS]["entry_sched"]
        coordinator = hass.data[DOMAIN][DATA_COORDINATORS]["entry_sched"]

        sched_switch = IThermSmartScheduleSwitch(coordinator, scheduler, entry)
        away_switch = IThermAwayEcoSwitch(coordinator, scheduler, entry)
        self.assertFalse(sched_switch.is_on)

        # Configure living room schedule and turn master switch ON
        await scheduler.async_update_room_schedule(
            "climate.living_fh",
            enabled=True,
            split_weekend=True,
            weekday=room_sched["weekday"],
            weekend=room_sched["weekend"],
            apply_now=False,
        )
        hass.services.calls.clear()
        await sched_switch.async_turn_on()
        self.assertTrue(sched_switch.is_on)
        # Monday 18:00 (from stub dt.now) -> 22.0°C applied
        self.assertTrue(
            any(
                c[1] == "set_temperature" and c[2]["temperature"] == 22.0
                for c in hass.services.calls
            )
        )

        # Simulate manual override outside grace period
        scheduler._last_commanded["climate.living_fh"]["ts"] -= 60.0
        scheduler._handle_climate_change(
            types.SimpleNamespace(
                data={
                    "entity_id": "climate.living_fh",
                    "new_state": FakeState(
                        "climate.living_fh",
                        "heat",
                        {"temperature": 25.0, "hvac_modes": ["off", "heat"]},
                    ),
                }
            )
        )
        payload = scheduler.build_status_payload()
        self.assertTrue(payload["rooms"]["climate.living_fh"]["override_paused"])
        self.assertEqual(payload["rooms"]["climate.living_fh"]["effective_mode"], "override")

        # Evaluating same slot while overridden must NOT fight user
        hass.services.calls.clear()
        applied = await scheduler.async_evaluate_and_apply(
            now=datetime(2026, 11, 30, 18, 5, tzinfo=timezone.utc), force=False
        )
        self.assertEqual(applied, [])

        # Next slot (22:30 off) automatically clears override and turns room off
        applied_next = await scheduler.async_evaluate_and_apply(
            now=datetime(2026, 11, 30, 22, 30, tzinfo=timezone.utc), force=False
        )
        self.assertEqual(applied_next, ["climate.living_fh"])
        self.assertTrue(
            any(
                c[1] == "set_hvac_mode" and c[2]["hvac_mode"] == "off"
                for c in hass.services.calls
            )
        )

        # Away eco mode with 10-min Wi-Fi debounce delay:
        # leaving sets away_pending first, does NOT immediately drop temp until timer fires
        await away_switch.async_turn_on()
        hass.states._map["person.alex"] = FakeState("person.alex", "not_home", {})
        hass.services.calls.clear()
        await scheduler._handle_presence_change(types.SimpleNamespace(data={}))
        self.assertTrue(scheduler.build_status_payload()["away_pending"])
        self.assertFalse(scheduler.build_status_payload()["away_active"])
        self.assertEqual(hass.services.calls, [])

        # Once debounce timer fires, away eco 16.0°C is applied
        await scheduler._handle_away_timer_fired(datetime(2026, 11, 30, 18, 20, tzinfo=timezone.utc))
        self.assertTrue(scheduler.build_status_payload()["away_active"])
        self.assertTrue(
            any(
                c[1] == "set_temperature" and c[2]["temperature"] == 16.0
                for c in hass.services.calls
            )
        )

        # Regression test: async_track_time_change passes UTC `now`; scheduler must convert to local TZ
        from datetime import timedelta
        import homeassistant.util.dt as ha_dt_mod

        tz_cn = timezone(timedelta(hours=8))
        orig_as_local = ha_dt_mod.as_local
        try:
            ha_dt_mod.as_local = lambda dt: dt.astimezone(tz_cn)
            await away_switch.async_turn_off()
            await scheduler.async_update_room_schedule(
                "climate.living_fh",
                enabled=True,
                split_weekend=True,
                weekday=[
                    {"time": "06:45", "action": "heat", "temperature": 22.0},
                    {"time": "08:30", "action": "heat", "temperature": 19.0},
                ],
                weekend=[{"time": "08:00", "action": "heat", "temperature": 22.0}],
                apply_now=False,
            )
            hass.services.calls.clear()
            # 00:30 UTC == 08:30+08:00 Asia/Shanghai -> must trigger 08:30 slot (19.0°C)
            utc_00_30 = datetime(2026, 11, 30, 0, 30, tzinfo=timezone.utc)
            await scheduler._handle_minute_tick(utc_00_30)
            self.assertTrue(
                any(
                    c[1] == "set_temperature" and c[2]["temperature"] == 19.0
                    for c in hass.services.calls
                )
            )
        finally:
            ha_dt_mod.as_local = orig_as_local

    async def test_external_sensor_binding_calibration_and_scheduler_integration(self):
        from custom_components.itherm.calibration import (
            compute_calibrated_panel_temperature,
            infer_desired_target_from_panel,
        )
        from custom_components.itherm.config_flow import (
            _build_external_sensor_field_map,
            _clean_external_sensors_input,
        )
        from custom_components.itherm.const import (
            CONF_ENTITIES,
            CONF_EXTERNAL_SENSORS,
            DATA_CALIBRATORS,
            DATA_COORDINATORS,
            DATA_SCHEDULERS,
            DOMAIN,
            SERVICE_SET_ROOM_TEMPERATURE,
        )
        from homeassistant.config_entries import ConfigEntry
        import custom_components.itherm as itherm_init

        # 1) Pure calibration math checks
        panel_t, offset, active = compute_calibrated_panel_temperature(
            desired_target=21.0,
            external_temp=19.5,
            panel_temp=22.0,
            min_temp=5.0,
            max_temp=35.0,
            temp_step=0.5,
        )
        self.assertEqual((panel_t, offset, active), (23.5, 2.5, True))

        # Cold hallway / warm bedroom -> negative offset
        panel_t2, offset2, active2 = compute_calibrated_panel_temperature(
            desired_target=21.0,
            external_temp=21.5,
            panel_temp=18.0,
            min_temp=5.0,
            max_temp=35.0,
            temp_step=0.5,
        )
        self.assertEqual((panel_t2, offset2, active2), (17.5, -3.5, True))

        # Safety clamp on extreme offset (+10°C -> capped at +6.0°C)
        panel_t3, offset3, active3 = compute_calibrated_panel_temperature(
            desired_target=22.0,
            external_temp=16.0,
            panel_temp=26.0,
            min_temp=5.0,
            max_temp=35.0,
            temp_step=1.0,
        )
        self.assertEqual((panel_t3, offset3, active3), (28.0, 6.0, True))

        # External sensor unavailable -> fallback without offset
        panel_fb, offset_fb, active_fb = compute_calibrated_panel_temperature(
            desired_target=21.0,
            external_temp=None,
            panel_temp=22.0,
        )
        self.assertEqual((panel_fb, offset_fb, active_fb), (21.0, None, False))

        # Inverse wall-panel manual adjustment
        self.assertEqual(
            infer_desired_target_from_panel(
                panel_target=24.5,
                external_temp=19.5,
                panel_temp=22.0,
                temp_step=0.5,
            ),
            22.0,
        )

        # Config flow friendly room-name field map & cleaning helper
        field_map = _build_external_sensor_field_map(
            ["climate.master_fh", "climate.living_fh"],
            {"climate.master_fh": "主卧", "climate.living_fh": "客厅"},
        )
        self.assertEqual(
            field_map,
            {"主卧": "climate.master_fh", "客厅": "climate.living_fh"},
        )
        self.assertEqual(
            _clean_external_sensors_input(
                ["climate.master_fh", "climate.living_fh"],
                {"主卧": "sensor.qingping_master_temp", "客厅": ""},
                field_map=field_map,
            ),
            {"climate.master_fh": "sensor.qingping_master_temp"},
        )

        # 2) Full integration wiring with Qingping external sensor + scheduler
        states = [
            FakeState(
                "climate.master_fh",
                "heat",
                {
                    "friendly_name": "主卧地暖面板",
                    "current_temperature": 22.5,
                    "temperature": 21.0,
                    "hvac_modes": ["off", "heat"],
                    "min_temp": 5,
                    "max_temp": 35,
                    "target_temp_step": 0.5,
                },
            ),
            FakeState(
                "sensor.qingping_master_temp",
                "19.5",
                {"device_class": "temperature", "friendly_name": "主卧青萍温度"},
            ),
            FakeState(
                "sensor.qingping_master_hum",
                "48",
                {"device_class": "humidity", "friendly_name": "主卧青萍湿度"},
            ),
        ]
        entities_reg = {
            "climate.master_fh": types.SimpleNamespace(
                entity_id="climate.master_fh",
                platform="xiaomi_home",
                area_id="area_master",
                device_id="dev_panel",
            ),
            "sensor.qingping_master_temp": types.SimpleNamespace(
                entity_id="sensor.qingping_master_temp",
                platform="xiaomi_home",
                area_id="area_master",
                device_id="dev_qingping",
            ),
            "sensor.qingping_master_hum": types.SimpleNamespace(
                entity_id="sensor.qingping_master_hum",
                platform="xiaomi_home",
                area_id="area_master",
                device_id="dev_qingping",
            ),
        }
        areas_reg = {"area_master": types.SimpleNamespace(name="主卧")}
        hass = FakeHass(states, entities_reg, {}, areas_reg)

        entry = ConfigEntry(
            entry_id="entry_ext_cal",
            title="全屋地暖",
            data={
                CONF_ENTITIES: ["climate.master_fh"],
                CONF_EXTERNAL_SENSORS: {
                    "climate.master_fh": "sensor.qingping_master_temp"
                },
            },
        )
        await itherm_init.async_setup_entry(hass, entry)

        coordinator = hass.data[DOMAIN][DATA_COORDINATORS]["entry_ext_cal"]
        calibrator = hass.data[DOMAIN][DATA_CALIBRATORS]["entry_ext_cal"]
        scheduler = hass.data[DOMAIN][DATA_SCHEDULERS]["entry_ext_cal"]

        # Startup immediately compensates panel: desired 21.0 + offset (22.5 - 19.5 = +3.0) = 24.0
        self.assertTrue(
            any(
                c[1] == "set_temperature"
                and c[2]["entity_id"] == "climate.master_fh"
                and c[2]["temperature"] == 24.0
                for c in hass.services.calls
            )
        )

        # Simulate panel reflecting 24.0
        hass.states._map["climate.master_fh"] = FakeState(
            "climate.master_fh",
            "heat",
            {
                "friendly_name": "主卧地暖面板",
                "current_temperature": 22.5,
                "temperature": 24.0,
                "hvac_modes": ["off", "heat"],
                "min_temp": 5,
                "max_temp": 35,
                "target_temp_step": 0.5,
            },
        )
        coordinator.refresh()
        snap = coordinator.room_snapshots["climate.master_fh"]
        self.assertEqual(snap.current_temperature, 19.5)
        self.assertEqual(snap.panel_temperature, 22.5)
        self.assertEqual(snap.humidity, 48.0)
        self.assertEqual(snap.temperature_source, "external")
        self.assertEqual(snap.target_temperature, 21.0)
        self.assertEqual(snap.panel_target_temperature, 24.0)
        self.assertEqual(snap.temperature_offset, 3.0)
        self.assertTrue(snap.calibration_active)

        # Enable smart schedule expecting 22.0°C at current time
        await scheduler.async_update_room_schedule(
            "climate.master_fh",
            enabled=True,
            split_weekend=False,
            weekday=[{"time": "00:00", "action": "heat", "temperature": 22.0}],
            weekend=[{"time": "00:00", "action": "heat", "temperature": 22.0}],
            apply_now=False,
        )
        hass.services.calls.clear()
        await scheduler.async_update_global_config(enabled=True, apply_now=True)
        # Scheduled 22.0°C + 3.0°C offset -> panel commanded to 25.0°C
        self.assertTrue(
            any(
                c[1] == "set_temperature" and c[2]["temperature"] == 25.0
                for c in hass.services.calls
            )
        )
        self.assertEqual(calibrator.get_desired_target("climate.master_fh"), 22.0)

        # Reflect panel at 25.0°C, expire scheduler grace, then Qingping warms to 20.5°C (offset +2.0)
        hass.states._map["climate.master_fh"] = FakeState(
            "climate.master_fh",
            "heat",
            {
                "friendly_name": "主卧地暖面板",
                "current_temperature": 22.5,
                "temperature": 25.0,
                "hvac_modes": ["off", "heat"],
                "min_temp": 5,
                "max_temp": 35,
                "target_temp_step": 0.5,
            },
        )
        scheduler._last_commanded["climate.master_fh"]["ts"] -= 60.0
        hass.states._map["sensor.qingping_master_temp"] = FakeState(
            "sensor.qingping_master_temp",
            "20.5",
            {"device_class": "temperature"},
        )

        # Inside cooldown -> does not immediately spam panel
        hass.services.calls.clear()
        recal_blocked = await calibrator.async_recalibrate_room(
            "climate.master_fh", force=False
        )
        self.assertFalse(recal_blocked)
        self.assertEqual(hass.services.calls, [])

        # After cooldown passes -> auto-recalibrates panel from 25.0 -> 24.0 (desired stays 22.0)
        calibrator._last_auto_ts["climate.master_fh"] -= 400.0
        recal_ok = await calibrator.async_recalibrate_room(
            "climate.master_fh", force=False
        )
        self.assertTrue(recal_ok)
        self.assertTrue(
            any(
                c[1] == "set_temperature" and c[2]["temperature"] == 24.0
                for c in hass.services.calls
            )
        )

        # Echo from auto-recalibration must NOT pause scheduler into manual override
        panel_after_auto = FakeState(
            "climate.master_fh",
            "heat",
            {
                "friendly_name": "主卧地暖面板",
                "current_temperature": 22.5,
                "temperature": 24.0,
                "hvac_modes": ["off", "heat"],
                "min_temp": 5,
                "max_temp": 35,
                "target_temp_step": 0.5,
            },
        )
        hass.states._map["climate.master_fh"] = panel_after_auto
        scheduler._handle_climate_change(
            types.SimpleNamespace(
                data={"entity_id": "climate.master_fh", "new_state": panel_after_auto}
            )
        )
        self.assertEqual(
            scheduler.build_status_payload()["rooms"]["climate.master_fh"]["effective_mode"],
            "scheduled",
        )

        # Wall-panel manual button press outside grace (24.0 -> 25.5, offset +2.0 => desired 23.5)
        calibrator._last_commanded["climate.master_fh"]["ts"] -= 60.0
        panel_manual = FakeState(
            "climate.master_fh",
            "heat",
            {
                "friendly_name": "主卧地暖面板",
                "current_temperature": 22.5,
                "temperature": 25.5,
                "hvac_modes": ["off", "heat"],
                "min_temp": 5,
                "max_temp": 35,
                "target_temp_step": 0.5,
            },
        )
        hass.states._map["climate.master_fh"] = panel_manual
        wall_evt = types.SimpleNamespace(
            data={
                "entity_id": "climate.master_fh",
                "old_state": panel_after_auto,
                "new_state": panel_manual,
            }
        )
        calibrator._handle_state_change(wall_evt)
        scheduler._handle_climate_change(wall_evt)
        self.assertEqual(calibrator.get_desired_target("climate.master_fh"), 23.5)
        self.assertEqual(
            scheduler.build_status_payload()["rooms"]["climate.master_fh"]["effective_mode"],
            "override",
        )

        # User service call set_room_temperature(21.0) compensates immediately -> 23.0
        hass.services.calls.clear()
        set_temp_handler = hass.services.registered[
            (DOMAIN, SERVICE_SET_ROOM_TEMPERATURE)
        ]
        await set_temp_handler(
            types.SimpleNamespace(
                data={"entity_id": "climate.master_fh", "temperature": 21.0}
            )
        )
        self.assertEqual(calibrator.get_desired_target("climate.master_fh"), 21.0)
        self.assertTrue(
            any(
                c[1] == "set_temperature" and c[2]["temperature"] == 23.0
                for c in hass.services.calls
            )
        )

        # External sensor goes unavailable -> coordinator falls back to panel temperature
        hass.states._map["sensor.qingping_master_temp"] = FakeState(
            "sensor.qingping_master_temp", "unavailable", {"device_class": "temperature"}
        )
        coordinator.refresh()
        snap_fb = coordinator.room_snapshots["climate.master_fh"]
        self.assertEqual(snap_fb.current_temperature, 22.5)
        self.assertEqual(snap_fb.temperature_source, "panel")
        self.assertFalse(snap_fb.calibration_active)

        # Unload cleans up calibrator cleanly
        await itherm_init.async_unload_entry(hass, entry)
        self.assertNotIn("entry_ext_cal", hass.data[DOMAIN][DATA_CALIBRATORS])


class TestThermalModel(unittest.TestCase):
    """Tests for True Radiant thermal inertia learning and decisions."""

    def test_heating_and_cooling_episodes_update_rates_lag_and_overshoot(self):
        from datetime import timedelta
        from custom_components.itherm.thermal_model import (
            RoomThermalModel,
            ThermalEpisodeTracker,
            predict_heat_rate,
        )

        model = RoomThermalModel()
        tracker = ThermalEpisodeTracker()
        t0 = datetime(2026, 12, 1, 6, 0, tzinfo=timezone.utc)

        # Simulate 20 min dead-time lag + 60 min rise from 19.0 -> 20.4°C (1.2°C in 60m after +0.2 lag)
        tracker.observe(
            model,
            now=t0,
            current_temp=19.0,
            target_temp=22.0,
            is_on=True,
            is_heating=True,
            outdoor_temp=5.0,
        )
        tracker.observe(
            model,
            now=t0 + timedelta(minutes=20),
            current_temp=19.2,
            target_temp=22.0,
            is_on=True,
            is_heating=True,
            outdoor_temp=5.0,
        )
        updated = tracker.observe(
            model,
            now=t0 + timedelta(minutes=80),
            current_temp=20.4,
            target_temp=22.0,
            is_on=True,
            is_heating=False,
            outdoor_temp=5.0,
        )
        self.assertTrue(updated)
        self.assertEqual(model.heat_samples, 1)
        self.assertGreater(model.heat_rate_base, 0.65)
        self.assertLess(model.heat_lag_minutes, 25.0)

        # Post-heat overshoot (+0.5°C peak at +25 min) and cooling drop (-0.6°C over 90 min)
        tracker.observe(
            model,
            now=t0 + timedelta(minutes=105),
            current_temp=20.9,
            target_temp=20.0,
            is_on=True,
            is_heating=False,
            outdoor_temp=5.0,
        )
        over_updated = tracker.observe(
            model,
            now=t0 + timedelta(minutes=130),
            current_temp=20.7,
            target_temp=20.0,
            is_on=True,
            is_heating=False,
            outdoor_temp=5.0,
        )
        self.assertTrue(over_updated)
        self.assertGreater(model.overshoot_temp, 0.3)

        cool_updated = tracker.observe(
            model,
            now=t0 + timedelta(minutes=295),
            current_temp=20.1,
            target_temp=20.0,
            is_on=True,
            is_heating=False,
            outdoor_temp=5.0,
        )
        self.assertTrue(cool_updated)
        self.assertEqual(model.cool_samples, 1)

        # Outdoor temperature factor: colder outdoor -> slower predicted heating rate; None -> base rate
        rate_cold = predict_heat_rate(model, current_temp=20.0, outdoor_temp=-5.0)
        rate_mild = predict_heat_rate(model, current_temp=20.0, outdoor_temp=12.0)
        rate_none = predict_heat_rate(model, current_temp=20.0, outdoor_temp=None)
        self.assertLess(rate_cold, rate_mild)
        self.assertEqual(rate_none, round(model.heat_rate_base, 3))

        # Window-open sudden plunge (>=1.0°C in 10 min) corrupts and discards episode
        samples_before = model.heat_samples
        t1 = t0 + timedelta(hours=8)
        tracker.observe(
            model, now=t1, current_temp=19.0, target_temp=22.0, is_on=True, is_heating=True
        )
        tracker.observe(
            model,
            now=t1 + timedelta(minutes=10),
            current_temp=17.5,
            target_temp=22.0,
            is_on=True,
            is_heating=True,
        )
        corrupted = tracker.observe(
            model,
            now=t1 + timedelta(minutes=50),
            current_temp=20.0,
            target_temp=22.0,
            is_on=True,
            is_heating=False,
        )
        self.assertFalse(corrupted)
        self.assertEqual(model.heat_samples, samples_before)

    def test_true_radiant_preheating_cross_midnight_and_coasting_safety(self):
        from custom_components.itherm.schedule import resolve_active_slot
        from custom_components.itherm.thermal_model import (
            MODE_COASTING,
            MODE_PREHEATING,
            RoomThermalModel,
            evaluate_true_radiant,
        )

        room_sched = {
            "enabled": True,
            "split_weekend": True,
            "weekday": [
                {"time": "07:00", "action": "heat", "temperature": 22.0},
                {"time": "22:00", "action": "heat", "temperature": 19.0},
            ],
            "weekend": [
                {"time": "08:00", "action": "heat", "temperature": 22.0},
                {"time": "23:00", "action": "off", "temperature": 18.0},
            ],
        }
        model = RoomThermalModel(
            heat_rate_base=1.0,
            heat_lag_minutes=20.0,
            overshoot_temp=0.4,
            cool_rate_base=0.3,
            heat_samples=6,
            cool_samples=3,
        )

        # Saturday 06:30 looking ahead to weekend 08:00 (90 min away), room at 20.5°C -> needs ~98 min -> preheat!
        sat_morning = datetime(2026, 12, 5, 6, 30)  # Saturday
        resolved = resolve_active_slot(room_sched, sat_morning)
        self.assertEqual(resolved.minutes_until_next, 90)
        decision = evaluate_true_radiant(
            resolved=resolved,
            current_temp=20.5,
            is_heating=False,
            model=model,
            outdoor_temp=5.0,
        )
        self.assertIsNotNone(decision)
        self.assertEqual(decision.mode, MODE_PREHEATING)
        self.assertTrue(decision.want_on)
        self.assertEqual(decision.want_temp, 22.0)
        self.assertEqual(decision.target_slot_time, "08:00")

        # Weekday 21:35 (25 min before 22:00 cooldown 22.0 -> 19.0), room at 22.0°C -> coast early!
        tue_night = datetime(2026, 12, 1, 21, 35)
        resolved_cool = resolve_active_slot(room_sched, tue_night)
        coast = evaluate_true_radiant(
            resolved=resolved_cool,
            current_temp=22.0,
            is_heating=True,
            model=model,
            outdoor_temp=6.0,
            early_off_enabled=True,
        )
        self.assertIsNotNone(coast)
        self.assertEqual(coast.mode, MODE_COASTING)
        self.assertEqual(coast.want_temp, 19.0)

        # Safety guard: if room is already cold (21.2°C < 22.0 - 0.5 comfort floor), MUST NOT coast!
        no_coast = evaluate_true_radiant(
            resolved=resolved_cool,
            current_temp=21.2,
            is_heating=True,
            model=model,
            outdoor_temp=6.0,
            early_off_enabled=True,
            latched_coast_key=resolved_cool.next_slot_key,
        )
        self.assertIsNone(no_coast)


class TestHabitLearner(unittest.TestCase):
    """Tests for Auto-Schedule circular clustering, coalescing, and suppression."""

    def test_coalescing_midnight_clustering_and_distinct_day_guard(self):
        from custom_components.itherm.habit_learner import (
            ManualHabitEvent,
            build_suppression_for_change,
            cluster_habit_events,
            coalesce_manual_event,
            make_manual_event,
            propose_and_apply_cluster,
            LearnedChangeRecord,
        )

        events: list[ManualHabitEvent] = []
        # Rapid nudges on Day 1 (23:45 -> 23:47 -> 23:50) should coalesce to ONE event at 21.0°C
        for m, temp in ((45, 22.0), (47, 21.5), (50, 21.0)):
            coalesce_manual_event(
                events,
                make_manual_event(
                    entity_id="climate.master_fh",
                    now=datetime(2026, 12, 1, 23, m),  # Tue
                    action="heat",
                    temperature=temp,
                ),
            )
        self.assertEqual(len(events), 1)
        self.assertEqual(events[0].temperature, 21.0)

        # Same-day second event must NOT reach 3 distinct days
        coalesce_manual_event(
            events,
            make_manual_event(
                entity_id="climate.master_fh",
                now=datetime(2026, 12, 1, 23, 55),
                action="heat",
                temperature=21.0,
            ),
        )
        ready_1, _ = cluster_habit_events(
            events,
            entity_id="climate.master_fh",
            split_weekend=True,
            now=datetime(2026, 12, 2, 1, 0),
            required_days=3,
        )
        self.assertEqual(ready_1, [])

        # Add Day 2 (00:05 Thu -> wraps across midnight!) and Day 3 (23:55 Thu)
        coalesce_manual_event(
            events,
            make_manual_event(
                entity_id="climate.master_fh",
                now=datetime(2026, 12, 3, 0, 5),  # Thu
                action="heat",
                temperature=21.0,
            ),
        )
        coalesce_manual_event(
            events,
            make_manual_event(
                entity_id="climate.master_fh",
                now=datetime(2026, 12, 4, 23, 55),  # Fri
                action="heat",
                temperature=21.5,
            ),
        )

        ready, _forming = cluster_habit_events(
            events,
            entity_id="climate.master_fh",
            split_weekend=True,
            now=datetime(2026, 12, 5, 0, 10),
            required_days=3,
        )
        self.assertEqual(len(ready), 1)
        cluster = ready[0]
        self.assertEqual(cluster.time_str, "00:00")
        self.assertEqual(cluster.temperature, 21.0)
        self.assertEqual(cluster.distinct_days, 3)

        # Apply to room schedule -> adds learned slot with source="learned"
        base_sched = {
            "enabled": False,
            "split_weekend": True,
            "weekday": [
                {"time": "07:00", "action": "heat", "temperature": 22.0},
                {"time": "21:00", "action": "heat", "temperature": 19.0},
            ],
            "weekend": [{"time": "08:00", "action": "heat", "temperature": 22.0}],
        }
        proposal = propose_and_apply_cluster(base_sched, cluster, room_name="主卧")
        self.assertIsNotNone(proposal)
        updated_sched, change_type, after_slot, summary = proposal
        self.assertEqual(change_type, "add_slot")
        self.assertTrue(updated_sched["enabled"])
        self.assertEqual(after_slot["source"], "learned")
        self.assertIn("主卧", summary)

        # Undo creates 14-day suppression blocking the same cluster
        rec = LearnedChangeRecord(
            id="chg_1",
            timestamp="2026-12-05T00:10:00",
            entity_id="climate.master_fh",
            room_name="主卧",
            day_group="weekday",
            change_type=change_type,
            summary=summary,
            before_schedule=base_sched,
            after_slot=after_slot,
            sample_days=3,
        )
        sup = build_suppression_for_change(rec, datetime(2026, 12, 5, 0, 15))
        ready_after_sup, _ = cluster_habit_events(
            events,
            entity_id="climate.master_fh",
            split_weekend=True,
            now=datetime(2026, 12, 5, 0, 20),
            required_days=3,
            suppressions=[sup],
        )
        self.assertEqual(ready_after_sup, [])


class TestNestLearningIntegration(unittest.IsolatedAsyncioTestCase):
    """End-to-end async integration tests for IThermLearner, switches, services, and undo."""

    async def test_learning_auto_schedule_true_radiant_undo_and_switches(self):
        import custom_components.itherm as itherm_init
        from custom_components.itherm import (
            sensor as itherm_sensor,
            switch as itherm_switch,
        )
        from custom_components.itherm.const import (
            CONF_ENTITIES,
            CONF_ROOM_NAMES,
            DATA_LEARNERS,
            DATA_SCHEDULERS,
            DOMAIN,
            SERVICE_RESET_LEARNING,
            SERVICE_SET_LEARNING_CONFIG,
            SERVICE_UNDO_LEARNED_CHANGE,
        )

        hass = FakeHass(
            states=[
                FakeState(
                    "climate.master_fh",
                    "heat",
                    {
                        "friendly_name": "主卧地暖",
                        "current_temperature": 20.5,
                        "temperature": 19.0,
                        "hvac_action": "idle",
                        "hvac_modes": ["off", "heat"],
                        "min_temp": 5,
                        "max_temp": 35,
                        "target_temp_step": 0.5,
                    },
                ),
                FakeState(
                    "weather.forecast_home",
                    "cloudy",
                    {"temperature": 4.0},
                ),
            ],
            entities_reg={
                "climate.master_fh": types.SimpleNamespace(
                    entity_id="climate.master_fh",
                    platform="xiaomi_miot",
                    area_id=None,
                    device_id=None,
                )
            },
        )
        entry = sys.modules["homeassistant.config_entries"].ConfigEntry(
            entry_id="entry_nest_1",
            title="全屋地暖",
            data={
                CONF_ENTITIES: ["climate.master_fh"],
                CONF_ROOM_NAMES: {"climate.master_fh": "主卧"},
            },
        )

        ok = await itherm_init.async_setup_entry(hass, entry)
        self.assertTrue(ok)
        learner = hass.data[DOMAIN][DATA_LEARNERS]["entry_nest_1"]
        scheduler = hass.data[DOMAIN][DATA_SCHEDULERS]["entry_nest_1"]

        # Verify new Switch entities and OverviewSensor learning payload
        added_switches = []
        await itherm_switch.async_setup_entry(hass, entry, added_switches.extend)
        self.assertEqual(len(added_switches), 4)
        auto_sw = added_switches[2]
        tr_sw = added_switches[3]
        self.assertFalse(auto_sw.is_on)
        self.assertFalse(tr_sw.is_on)

        await auto_sw.async_turn_on()
        await tr_sw.async_turn_on()
        self.assertTrue(learner.auto_schedule_enabled)
        self.assertTrue(learner.true_radiant_enabled)

        added_sensors = []
        await itherm_sensor.async_setup_entry(hass, entry, added_sensors.extend)
        overview = added_sensors[0]
        attrs = overview.extra_state_attributes
        self.assertIn("learning", attrs)
        self.assertEqual(attrs["learning"]["outdoor_temperature"], 4.0)
        self.assertEqual(attrs["learning"]["weather_entity"], "weather.forecast_home")

        # Configure room schedule & trigger True Radiant preheating ahead of 07:00 warmup
        await scheduler.async_update_global_config(enabled=True, apply_now=False)
        await scheduler.async_update_room_schedule(
            "climate.master_fh",
            enabled=True,
            split_weekend=True,
            weekday=[
                {"time": "07:00", "action": "heat", "temperature": 22.0, "label": "起床"},
                {"time": "22:00", "action": "heat", "temperature": 19.0, "label": "夜间"},
            ],
            weekend=[{"time": "08:00", "action": "heat", "temperature": 22.0}],
            apply_now=False,
        )
        # Seed learned heat rate so cold-start cap doesn't block
        learner._thermal_models["climate.master_fh"].heat_samples = 4
        learner._thermal_models["climate.master_fh"].heat_rate_base = 1.0
        learner._thermal_models["climate.master_fh"].heat_lag_minutes = 20.0

        hass.services.calls.clear()
        applied = await scheduler.async_evaluate_and_apply(
            now=datetime(2026, 12, 1, 6, 15, tzinfo=timezone.utc), force=True
        )
        self.assertIn("climate.master_fh", applied)
        self.assertTrue(
            any(
                c[1] == "set_temperature" and c[2]["temperature"] == 22.0
                for c in hass.services.calls
            )
        )
        self.assertEqual(
            scheduler.build_status_payload(
                now=datetime(2026, 12, 1, 6, 15, tzinfo=timezone.utc)
            )["rooms"]["climate.master_fh"]["effective_mode"],
            "preheating",
        )

        # Auto-Schedule: simulate 3 distinct weekday evenings user manually sets 20.5°C at 22:15
        for day in (1, 2, 3):
            await learner.async_record_manual_action(
                "climate.master_fh",
                action="heat",
                temperature=20.5,
                source="service",
                now=datetime(2026, 12, day, 22, 15, tzinfo=timezone.utc),
            )
            learner._last_recorded.clear()  # separate days in monotonic clock

        hist = learner.build_status_payload()["recent_changes"]
        self.assertEqual(len(hist), 1)
        self.assertTrue(hist[0]["can_undo"])
        weekday_slots = scheduler.config["rooms"]["climate.master_fh"]["weekday"]
        learned_slot = [s for s in weekday_slots if s.get("source") == "learned"]
        self.assertEqual(len(learned_slot), 1)
        self.assertEqual(learned_slot[0]["temperature"], 20.5)

        # Service: undo_learned_change restores 19.0°C slot and marks undone
        undo_handler = hass.services.registered[(DOMAIN, SERVICE_UNDO_LEARNED_CHANGE)]
        await undo_handler(types.SimpleNamespace(data={"change_id": hist[0]["id"]}))
        weekday_after_undo = scheduler.config["rooms"]["climate.master_fh"]["weekday"]
        self.assertTrue(
            any(s["time"] == "22:00" and s["temperature"] == 19.0 for s in weekday_after_undo)
        )
        self.assertTrue(learner.build_status_payload()["recent_changes"][0]["undone"])

        # Service: set_learning_config & reset_learning
        cfg_handler = hass.services.registered[(DOMAIN, SERVICE_SET_LEARNING_CONFIG)]
        await cfg_handler(
            types.SimpleNamespace(
                data={"sensitivity": "fast", "max_preheat_minutes": 120}
            )
        )
        self.assertEqual(learner.config["sensitivity"], "fast")
        self.assertEqual(learner.config["max_preheat_minutes"], 120)

        reset_handler = hass.services.registered[(DOMAIN, SERVICE_RESET_LEARNING)]
        await reset_handler(types.SimpleNamespace(data={"scope": "all"}))
        self.assertEqual(learner.build_status_payload()["recent_changes"], [])
        self.assertEqual(learner._thermal_models["climate.master_fh"].heat_samples, 0)

        await itherm_init.async_unload_entry(hass, entry)
        self.assertNotIn("entry_nest_1", hass.data[DOMAIN][DATA_LEARNERS])


class TestSchedulerTargetAlignment(unittest.IsolatedAsyncioTestCase):
    """Automatic rounded targets must not be mistaken for manual intervention."""

    async def _setup_room(self, *, step=1.0, min_temp=0.0, external=False):
        from homeassistant.config_entries import ConfigEntry
        import custom_components.itherm as integration
        from custom_components.itherm.const import (
            CONF_ENTITIES, CONF_EXTERNAL_SENSORS, DATA_SCHEDULERS,
            DATA_COORDINATORS, DATA_CALIBRATORS, DOMAIN,
        )
        eid = "climate.rounded_floor"
        states = [FakeState(eid, "heat", {
            "friendly_name": "客厅地暖", "temperature": 21.0,
            "current_temperature": 22.0, "min_temp": min_temp,
            "max_temp": 35.0, "target_temp_step": step,
            "hvac_modes": ["off", "heat"],
        }), FakeState("sensor.external_room", "20", {})]
        hass = FakeHass(states)
        data = {CONF_ENTITIES: [eid]}
        if external:
            data[CONF_EXTERNAL_SENSORS] = {eid: "sensor.external_room"}
        entry = ConfigEntry(entry_id="alignment_test", title="步长测试", data=data)
        await integration.async_setup_entry(hass, entry)
        domain = hass.data[DOMAIN]
        scheduler = domain[DATA_SCHEDULERS][entry.entry_id]
        coordinator = domain[DATA_COORDINATORS][entry.entry_id]
        calibrator = domain[DATA_CALIBRATORS][entry.entry_id]
        self.addAsyncCleanup(integration.async_unload_entry, hass, entry)
        recorded = []
        learner = types.SimpleNamespace(
            get_active_decision=lambda _: None,
            evaluate_true_radiant_for_room=lambda *args, **kwargs: None,
            clear_true_radiant_latch=lambda _: None,
            record_manual_action_bg=lambda *args, **kwargs: recorded.append((args, kwargs)),
        )
        scheduler.set_learner(learner)
        return hass, eid, scheduler, coordinator, calibrator, learner, recorded

    async def _configure(self, scheduler, eid, temperature):
        await scheduler.async_update_room_schedule(
            eid, enabled=True, split_weekend=False,
            weekday=[{"time": "00:00", "action": "heat", "temperature": temperature},
                     {"time": "23:00", "action": "heat", "temperature": 21.0}],
            apply_now=False,
        )
        scheduler.config["enabled"] = True

    def _report(self, hass, eid, scheduler, *, temperature=None, power=None):
        old = hass.states.get(eid)
        attrs = {**old.attributes, "current_temperature": old.attributes["current_temperature"] + 0.1}
        if temperature is not None:
            attrs["temperature"] = temperature
        new = FakeState(eid, power or old.state, attrs)
        hass.states._map[eid] = new
        scheduler._handle_climate_change(types.SimpleNamespace(data={
            "entity_id": eid, "old_state": old, "new_state": new,
        }))

    async def test_schedule_rounding_after_grace_preserves_real_manual_overrides(self):
        from custom_components.itherm.calibration import align_temperature
        for step, min_t, target in [(1, 0, 18.5), (1, 0, 19.5), (1, 5, 18.5), (0.5, 5, 19.5)]:
            with self.subTest(step=step, min_temp=min_t, target=target):
                hass, eid, scheduler, coordinator, _, _, recorded = await self._setup_room(step=step, min_temp=min_t)
                await self._configure(scheduler, eid, target)
                await scheduler.async_evaluate_and_apply(force=True)
                aligned = align_temperature(target, min_t, 35, step)
                calls = [c for c in hass.services.calls if c[1] == "set_temperature"]
                self.assertEqual(calls[-1][2]["temperature"], aligned)
                self.assertEqual(scheduler._last_commanded[eid]["temp"], aligned)
                self._report(hass, eid, scheduler, temperature=aligned)  # Normal command echo.
                scheduler._last_commanded[eid]["ts"] -= 60
                for _ in range(3):
                    self._report(hass, eid, scheduler)  # Only measured temperature changes.
                self.assertNotIn(eid, scheduler._manual_overrides)
                self.assertEqual(recorded, [])
                self.assertEqual(scheduler.config["rooms"][eid]["weekday"][0]["temperature"], target)
                self._report(hass, eid, scheduler, temperature=aligned + step)
                self.assertIn(eid, scheduler._manual_overrides)
                self.assertEqual(len(recorded), 1)
                await scheduler.async_evaluate_and_apply(now=datetime(2026, 11, 30, 23, 5, tzinfo=timezone.utc))
                self.assertNotIn(eid, scheduler._manual_overrides)  # Next slot resumes normally.
                scheduler._last_commanded[eid]["ts"] -= 60
                self._report(hass, eid, scheduler, power="off")
                self.assertIn(eid, scheduler._manual_overrides)

    async def test_true_radiant_and_away_use_same_executable_target(self):
        for mode, target, aligned in [("coasting", 18.5, 18.0), ("preheating", 19.5, 20.0), ("away", 19.5, 20.0)]:
            with self.subTest(mode=mode):
                hass, eid, scheduler, _, _, learner, recorded = await self._setup_room()
                await self._configure(scheduler, eid, 21.0)
                if mode == "away":
                    scheduler.config.update(away_enabled=True, away_mode="eco_temp", away_temperature=target)
                    scheduler._presence_known = True
                    scheduler._is_away = True
                    scheduler._refresh_presence_flag = lambda **kwargs: None
                else:
                    decision = types.SimpleNamespace(mode=mode, want_on=True, want_temp=target, target_slot_key="next-slot")
                    learner.get_active_decision = lambda _: decision
                    learner.evaluate_true_radiant_for_room = lambda *args, **kwargs: decision
                await scheduler.async_evaluate_and_apply(force=True)
                calls = [c for c in hass.services.calls if c[1] == "set_temperature"]
                self.assertEqual(calls[-1][2]["temperature"], aligned)
                self._report(hass, eid, scheduler, temperature=aligned)
                scheduler._last_commanded[eid]["ts"] -= 60
                self._report(hass, eid, scheduler)
                self.assertNotIn(eid, scheduler._manual_overrides)
                self.assertEqual(recorded, [])
                self._report(hass, eid, scheduler, temperature=aligned + 1)
                self.assertIn(eid, scheduler._manual_overrides)

    async def test_external_calibration_compares_desired_not_compensated_panel(self):
        hass, eid, scheduler, coordinator, cal, _, _ = await self._setup_room(external=True)
        await self._configure(scheduler, eid, 18.5)
        await scheduler.async_evaluate_and_apply(force=True)
        desired = cal.get_desired_target(eid)
        panel = [c for c in hass.services.calls if c[1] == "set_temperature"][-1][2]["temperature"]
        self.assertEqual(desired, 18.0)
        self.assertNotEqual(panel, desired)  # Two-degree external sensor offset.
        self._report(hass, eid, scheduler, temperature=panel)
        scheduler._last_commanded[eid]["ts"] -= 60
        self._report(hass, eid, scheduler)
        self.assertNotIn(eid, scheduler._manual_overrides)
        cal._desired_targets[eid] = desired + 1
        self._report(hass, eid, scheduler, temperature=panel + 1)
        self.assertIn(eid, scheduler._manual_overrides)


if __name__ == "__main__":
    unittest.main()
