"""Backend unit tests for iHome lighting discovery, indicator filtering, scenes, and resource registration."""

from __future__ import annotations

import asyncio
from datetime import datetime, timedelta, timezone
from pathlib import Path
import sys
import types
import unittest
from unittest.mock import AsyncMock, patch

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

# Reuse shared HA stub installer cleanly
import tests.test_iair_backend as _iair_stubs  # noqa: E402, F401

from custom_components.ihome import (  # noqa: E402
    _resolve_coordinator,
    async_load_ac_schedules,
    async_load_control_preferences,
    async_load_light_groups,
    async_set_3d_control,
    async_setup_entry,
)
from custom_components.ihome.const import (  # noqa: E402
    DOMAIN,
    FRONTEND_RESOURCE_URL,
    FRONTEND_URL_PATH,
    HOME_3D_URL_PATH,
    SERVICE_SET_AC_SCHEDULE,
    SERVICE_SET_3D_CONTROL,
    STORAGE_KEY_CONTROL_PREFERENCES,
    THREE_JS_URL_PATH,
)
from custom_components.ihome.parser import (  # noqa: E402
    clean_light_name,
    discover_room_acs,
    discover_room_lights,
    infer_light_zone,
    normalize_ac_state,
    normalize_light_state,
)


def _build_realistic_light_hass():
    """Build synthetic illumination, indicator, AC, and heating fixtures.

    IDs 10000001 through 10000013 are deliberately fabricated test identifiers,
    not cloud or hardware IDs. Vendor/model tokens retain discovery coverage;
    room names are generic examples, not a private household inventory.
    """
    areas = {
        "ke_ting": types.SimpleNamespace(id="ke_ting", name="客厅"),
        "er_tong_fang": types.SimpleNamespace(id="er_tong_fang", name="儿童房"),
        "shu_fang": types.SimpleNamespace(id="shu_fang", name="书房"),
    }
    devices = {
        "d_track": types.SimpleNamespace(id="d_track", area_id="ke_ting"),
        "d_spot": types.SimpleNamespace(id="d_spot", area_id="ke_ting"),
        "d_floor": types.SimpleNamespace(id="d_floor", area_id="ke_ting"),
        "d_desk": types.SimpleNamespace(id="d_desk", area_id="er_tong_fang"),
        "d_cam": types.SimpleNamespace(id="d_cam", area_id="ke_ting"),
        "d_ac": types.SimpleNamespace(id="d_ac", area_id="shu_fang"),
    }
    specs = [
        # 4 real room illumination lights
        ("light.lemesh_cn_10000002_wy0d02_s_2_light", "d_track", "on", {"friendly_name": "磁吸轨道灯 灯", "supported_color_modes": ["color_temp"], "brightness": 204, "min_color_temp_kelvin": 2700, "max_color_temp_kelvin": 6500, "color_temp_kelvin": 4000, "effect_list": ["日光", "温馨"]}),
        ("light.lemesh_cn_10000003_wy0c15_s_2_light", "d_spot", "off", {"friendly_name": "射灯 灯光", "supported_color_modes": ["color_temp"], "min_color_temp_kelvin": 2700, "max_color_temp_kelvin": 6500}),
        ("light.yeelink_cn_10000001_color2_s_2_light", "d_floor", "off", {"friendly_name": "落地灯 灯", "supported_color_modes": ["color_temp", "rgb"], "min_color_temp_kelvin": 1700, "max_color_temp_kelvin": 6500}),
        ("light.yeelink_cn_10000004_lamp4_s_2_light", "d_desk", "off", {"friendly_name": "台灯 Light", "supported_color_modes": ["color_temp"], "min_color_temp_kelvin": 2600, "max_color_temp_kelvin": 5000, "effect_list": ["Reading", "Anti-blue"]}),
        # 5 indicator LEDs that MUST be filtered out!
        ("light.chuangmi_cn_10000011_066a01_s_3_indicator_light", "d_cam", "on", {"friendly_name": "儿童房摄像头 指示灯"}),
        ("light.chuangmi_cn_10000012_029a02_s_3_indicator_light", "d_cam", "on", {"friendly_name": "客厅摄像头 指示灯"}),
        ("light.cuco_cn_10000013_v3_s_13_indicator_light", "d_ac", "on", {"friendly_name": "智能插座 指示灯"}),
        ("light.xiaomi_cn_10000009_m4_s_6_indicator_light", "d_ac", "off", {"friendly_name": "书房空调 指示灯"}),
        ("light.xiaomi_cn_10000010_m9_s_6_indicator_light", "d_desk", "off", {"friendly_name": "次卧空调 指示灯"}),
        # 2 real AC climate entities + 1 floor heating thermostat that MUST NOT be classified as AC
        ("climate.xiaomi_cn_10000009_m4_s_2_air_conditioner", "d_ac", "cool", {"friendly_name": "书房空调", "hvac_modes": ["off", "cool", "heat", "dry", "fan_only"], "temperature": 23.0, "current_temperature": 25.0}),
        ("climate.xiaomi_cn_10000010_m9_s_2_air_conditioner", "d_desk", "off", {"friendly_name": "空调", "hvac_modes": ["off", "cool", "heat"], "temperature": 24.0}),
        ("climate.living_floor_heating", "d_track", "heat", {"friendly_name": "客厅地暖温控器", "hvac_modes": ["off", "heat"], "temperature": 22.0}),
    ]
    states = [_iair_stubs.FakeState(eid, st, attrs) for eid, _, st, attrs in specs]
    reg_entities = {
        eid: types.SimpleNamespace(entity_id=eid, device_id=dev_id, area_id=None, disabled_by=None)
        for eid, dev_id, _, _ in specs
    }
    return _iair_stubs.FakeHass(states, reg_entities=reg_entities, reg_devices=devices, reg_areas=areas)


class TestIHomeBackend(unittest.TestCase):
    def test_discovers_only_4_room_lights_and_filters_5_indicators(self):
        hass = _build_realistic_light_hass()
        discovered = discover_room_lights(hass)
        self.assertEqual(len(discovered), 4)
        eids = {d["entity_id"] for d in discovered}
        self.assertIn("light.lemesh_cn_10000002_wy0d02_s_2_light", eids)
        self.assertIn("light.yeelink_cn_10000001_color2_s_2_light", eids)
        self.assertIn("light.yeelink_cn_10000004_lamp4_s_2_light", eids)
        for d in discovered:
            self.assertNotIn("indicator", d["entity_id"])

        by_name = {d["name"]: d for d in discovered}
        self.assertEqual(by_name["磁吸轨道灯"]["area"], "客厅")
        self.assertEqual(by_name["台灯"]["area"], "儿童房")

        floor_norm = normalize_light_state(hass, by_name["落地灯"])
        self.assertTrue(floor_norm["supports_rgb"])
        self.assertEqual(floor_norm["min_kelvin"], 1700)

        # AC auto-discovery finds both ACs with exact Area Registry mapping and excludes floor heating
        acs = discover_room_acs(hass)
        self.assertEqual(len(acs), 2)
        ac_by_area = {a["area"]: normalize_ac_state(hass, a) for a in acs}
        self.assertIn("书房", ac_by_area)
        self.assertIn("儿童房", ac_by_area)
        self.assertTrue(ac_by_area["书房"]["is_on"])
        self.assertEqual(ac_by_area["书房"]["hvac_mode"], "cool")
        self.assertEqual(ac_by_area["书房"]["target_temperature"], 23.0)
        self.assertFalse(ac_by_area["儿童房"]["is_on"])

    def test_setup_entry_registers_frontend_and_cinema_scene_uses_ambient_rgb(self):
        extra_urls: list[str] = []

        async def run():
            hass = _build_realistic_light_hass()
            lights = discover_room_lights(hass)
            entry = types.SimpleNamespace(
                entry_id="ihome_e1",
                data={"title": "全屋灯光", "lights": lights},
                options={},
                async_on_unload=lambda fn: None,
                add_update_listener=lambda fn: (lambda: None),
            )
            ok = await async_setup_entry(hass, entry)
            self.assertTrue(ok)
            self.assertEqual(extra_urls, [FRONTEND_RESOURCE_URL, "/ihome/floorplan-editor.js?v=1.2.30"])
            self.assertEqual(hass._lovelace_resources.items[0]["url"], FRONTEND_RESOURCE_URL)
            registered_urls = [p.url_path for p in hass.http.static_paths]
            self.assertEqual(len(registered_urls), 9)
            self.assertIn("/ihome/floorplan-editor.js", registered_urls)
            self.assertIn("/ihome/floorplan-example.json", registered_urls)
            self.assertIn(FRONTEND_URL_PATH, registered_urls)
            self.assertIn(THREE_JS_URL_PATH, registered_urls)
            self.assertIn(HOME_3D_URL_PATH, registered_urls)

            coord = hass.data[DOMAIN]["entries"]["ihome_e1"]
            await coord.async_apply_scene("cinema")

            # Track light (currently ON, non-RGB) should turn OFF in cinema scene
            self.assertIn(
                ("light", "turn_off", {"entity_id": "light.lemesh_cn_10000002_wy0d02_s_2_light"}),
                hass.services.calls,
            )
            # Floor lamp (RGB) should turn ON with warm sunset RGB at 25% brightness
            self.assertIn(
                (
                    "light",
                    "turn_on",
                    {
                        "entity_id": "light.yeelink_cn_10000001_color2_s_2_light",
                        "brightness_pct": 25,
                        "rgb_color": [255, 148, 66],
                    },
                ),
                hass.services.calls,
            )

        with patch("custom_components.ihome.add_extra_js_url", side_effect=lambda _h, u: extra_urls.append(u)):
            asyncio.run(run())

    def test_late_registered_acs_are_discovered_on_refresh(self):
        async def run():
            hass = _build_realistic_light_hass()
            # Simulate xiaomi_home NOT yet having registered climate.* entities during async_start
            saved_climates = {
                k: v for k, v in list(hass.states._map.items()) if k.startswith("climate.")
            }
            for k in saved_climates:
                del hass.states._map[k]

            entry = types.SimpleNamespace(
                entry_id="ihome_late",
                data={"title": "全屋灯光", "lights": discover_room_lights(hass)},
                options={},
                async_on_unload=lambda fn: None,
                add_update_listener=lambda fn: (lambda: None),
            )
            ok = await async_setup_entry(hass, entry)
            self.assertTrue(ok)
            coord = hass.data[DOMAIN]["entries"]["ihome_late"]
            self.assertEqual(coord.data["acs"], [])

            # Now xiaomi_home finishes registering AC climate.* entities
            hass.states._map.update(saved_climates)
            refreshed = await coord._async_update_data()
            self.assertEqual(len(refreshed["acs"]), 2)
            self.assertEqual(refreshed["on_acs"], 1)
            self.assertIn("climate.xiaomi_cn_10000009_m4_s_2_air_conditioner", coord._tracked_eids)

        with patch("custom_components.ihome.add_extra_js_url", side_effect=lambda _h, _u: None):
            asyncio.run(run())

    def test_xiaoyan_light_names_not_truncated_subzones_inferred_and_richest_entry_preferred(self):
        self.assertEqual(clean_light_name("右侧吊灯", "主卧", "light.you_ce_diao_deng"), "右侧吊灯")
        self.assertEqual(clean_light_name("主卫射灯", "主卧", "light.zhu_wei_she_deng"), "主卫射灯")
        self.assertEqual(clean_light_name("过道灯", "过道", "light.guo_dao_deng"), "过道灯")
        self.assertEqual(clean_light_name("咖啡灯", "餐厅", "light.ka_pei_deng"), "咖啡灯")
        self.assertEqual(clean_light_name("客厅 磁吸轨道灯  灯", "客厅", "light.track"), "磁吸轨道灯")

        self.assertEqual(infer_light_zone("主卧", "主卫射灯", "light.zhu_wei_she_deng"), "主卫")
        self.assertEqual(infer_light_zone("主卧", "衣帽间灯", "light.yi_mao_jian_deng"), "衣帽间")
        self.assertEqual(infer_light_zone("餐厅", "咖啡灯", "light.ka_pei_deng"), "餐厅")

        # Stale truncated config entries self-heal from live hass.states friendly_name
        hass = _iair_stubs.FakeHass(
            [
                _iair_stubs.FakeState("light.you_ce_diao_deng", "on", {"friendly_name": "右侧吊灯"}),
                _iair_stubs.FakeState("light.zhu_wei_she_deng", "off", {"friendly_name": "主卫射灯"}),
                _iair_stubs.FakeState("light.yi_mao_jian_deng", "on", {"friendly_name": "衣帽间灯"}),
            ]
        )
        healed_pendant = normalize_light_state(hass, {"entity_id": "light.you_ce_diao_deng", "name": "右侧吊", "area": "主卧"})
        healed_bath = normalize_light_state(hass, {"entity_id": "light.zhu_wei_she_deng", "name": "主卫射", "area": "主卧"})
        healed_closet = normalize_light_state(hass, {"entity_id": "light.yi_mao_jian_deng", "name": "衣帽间", "area": "主卧"})
        self.assertEqual(healed_pendant["name"], "右侧吊灯")
        self.assertEqual(healed_pendant["area"], "主卧")
        self.assertEqual(healed_bath["name"], "主卫射灯")
        self.assertEqual(healed_bath["area"], "主卫")
        self.assertEqual(healed_closet["name"], "衣帽间灯")
        self.assertEqual(healed_closet["area"], "衣帽间")

        # _resolve_coordinator selects the richer config entry when multiple entries exist
        c_small = types.SimpleNamespace(lights_cfg=[{"entity_id": "light.a"}])
        c_large = types.SimpleNamespace(lights_cfg=[{"entity_id": "light.a"}, {"entity_id": "light.b"}])
        hass.data = {DOMAIN: {"entries": {"e1": c_small, "e2": c_large}}}
        self.assertIs(_resolve_coordinator(hass, None), c_large)

    def test_save_and_delete_light_group_persists_and_syncs_entries(self):
        async def run():
            hass = _build_realistic_light_hass()
            lights = discover_room_lights(hass)
            e1 = types.SimpleNamespace(
                entry_id="ihome_e1",
                data={"title": "全屋灯光", "lights": lights},
                options={},
                async_on_unload=lambda fn: None,
                add_update_listener=lambda fn: (lambda: None),
            )
            e2 = types.SimpleNamespace(
                entry_id="ihome_e2",
                data={"title": "备用", "lights": lights[:1]},
                options={},
                async_on_unload=lambda fn: None,
                add_update_listener=lambda fn: (lambda: None),
            )
            with patch("custom_components.ihome.add_extra_js_url", side_effect=lambda _h, _u: None):
                await async_setup_entry(hass, e1)
                await async_setup_entry(hass, e2)

            save_handler = hass.services.registered[(DOMAIN, "save_light_group")]
            delete_handler = hass.services.registered[(DOMAIN, "delete_light_group")]

            await save_handler(
                types.SimpleNamespace(
                    data={
                        "name": "客厅主灯组",
                        "entity_ids": [
                            "light.lemesh_cn_10000002_wy0d02_s_2_light",
                            "light.lemesh_cn_10000003_wy0c15_s_2_light",
                        ],
                    }
                )
            )

            c1 = hass.data[DOMAIN]["entries"]["ihome_e1"]
            c2 = hass.data[DOMAIN]["entries"]["ihome_e2"]
            self.assertEqual(len(c1.data["groups"]), 1)
            self.assertEqual(len(c2.data["groups"]), 1)
            grp = c1.data["groups"][0]
            gid = grp["id"]
            self.assertTrue(gid.startswith("grp_"))
            self.assertEqual(grp["area"], "客厅")
            self.assertTrue(grp["show_in_3d"])
            self.assertEqual(len(hass.data[DOMAIN]["group_store"]._data["groups"]), 1)

            # In-place update by group_id
            await save_handler(
                types.SimpleNamespace(
                    data={
                        "group_id": gid,
                        "name": "客厅磁吸射灯",
                        "entity_ids": [
                            "light.lemesh_cn_10000002_wy0d02_s_2_light",
                            "light.lemesh_cn_10000003_wy0c15_s_2_light",
                        ],
                        "show_in_3d": False,
                    }
                )
            )
            self.assertEqual(len(c1.data["groups"]), 1)
            self.assertEqual(c1.data["groups"][0]["name"], "客厅磁吸射灯")
            self.assertFalse(c1.data["groups"][0]["show_in_3d"])

            # Simulate cold reload from Store
            hass.data[DOMAIN]["groups_loaded"] = False
            hass.data[DOMAIN]["groups"] = []
            reloaded = await async_load_light_groups(hass)
            self.assertEqual(len(reloaded), 1)
            self.assertEqual(reloaded[0]["id"], gid)
            self.assertFalse(reloaded[0]["show_in_3d"])

            # Delete persisted group
            await delete_handler(types.SimpleNamespace(data={"group_id": gid}))
            self.assertEqual(c1.data["groups"], [])
            self.assertEqual(c2.data["groups"], [])
            self.assertEqual(hass.data[DOMAIN]["group_store"]._data["groups"], [])

        asyncio.run(run())

    def test_control_light_group_toggles_and_clamps_heterogeneous_lights(self):
        async def run():
            hass = _build_realistic_light_hass()
            lights = discover_room_lights(hass)
            entry = types.SimpleNamespace(
                entry_id="ihome_ctrl",
                data={"title": "全屋灯光", "lights": lights},
                options={},
                async_on_unload=lambda fn: None,
                add_update_listener=lambda fn: (lambda: None),
            )
            with patch("custom_components.ihome.add_extra_js_url", side_effect=lambda _h, _u: None):
                await async_setup_entry(hass, entry)

            coord = hass.data[DOMAIN]["entries"]["ihome_ctrl"]
            grp = await coord.async_save_light_group(
                name="测试混合组",
                entity_ids=[
                    "light.lemesh_cn_10000002_wy0d02_s_2_light",
                    "light.yeelink_cn_10000001_color2_s_2_light",
                    "light.yeelink_cn_10000004_lamp4_s_2_light",
                ],
            )
            gid = grp["id"]
            ctrl_handler = hass.services.registered[(DOMAIN, "control_light_group")]

            # 1 member is ON -> toggle (on=None) turns all 3 OFF in one batch
            hass.services.calls.clear()
            await ctrl_handler(types.SimpleNamespace(data={"group_id": gid}))
            self.assertEqual(
                hass.services.calls,
                [
                    (
                        "light",
                        "turn_off",
                        {
                            "entity_id": [
                                "light.lemesh_cn_10000002_wy0d02_s_2_light",
                                "light.yeelink_cn_10000001_color2_s_2_light",
                                "light.yeelink_cn_10000004_lamp4_s_2_light",
                            ]
                        },
                    )
                ],
            )

            # Set all members OFF, toggle again turns all 3 ON in one batch
            hass.states.set("light.lemesh_cn_10000002_wy0d02_s_2_light", "off")
            hass.services.calls.clear()
            await ctrl_handler(types.SimpleNamespace(data={"group_id": gid}))
            self.assertEqual(
                hass.services.calls,
                [
                    (
                        "light",
                        "turn_on",
                        {
                            "entity_id": [
                                "light.lemesh_cn_10000002_wy0d02_s_2_light",
                                "light.yeelink_cn_10000001_color2_s_2_light",
                                "light.yeelink_cn_10000004_lamp4_s_2_light",
                            ]
                        },
                    )
                ],
            )

            # Brightness + Kelvin clamps per-bulb max_kelvin (lamp4 max is 5000K)
            hass.services.calls.clear()
            await ctrl_handler(
                types.SimpleNamespace(
                    data={"group_id": gid, "brightness_pct": 60, "color_temp_kelvin": 6000}
                )
            )
            by_eid = {c[2]["entity_id"]: c[2] for c in hass.services.calls}
            self.assertEqual(by_eid["light.lemesh_cn_10000002_wy0d02_s_2_light"]["color_temp_kelvin"], 6000)
            self.assertEqual(by_eid["light.yeelink_cn_10000001_color2_s_2_light"]["color_temp_kelvin"], 6000)
            self.assertEqual(by_eid["light.yeelink_cn_10000004_lamp4_s_2_light"]["color_temp_kelvin"], 5000)
            self.assertEqual(by_eid["light.yeelink_cn_10000004_lamp4_s_2_light"]["brightness_pct"], 60)

            # RGB only forwarded to RGB-capable bulbs
            hass.services.calls.clear()
            await ctrl_handler(types.SimpleNamespace(data={"group_id": gid, "rgb_color": [255, 132, 56]}))
            by_eid = {c[2]["entity_id"]: c[2] for c in hass.services.calls}
            self.assertEqual(by_eid["light.yeelink_cn_10000001_color2_s_2_light"]["rgb_color"], [255, 132, 56])
            self.assertNotIn("rgb_color", by_eid["light.lemesh_cn_10000002_wy0d02_s_2_light"])
            self.assertNotIn("rgb_color", by_eid["light.yeelink_cn_10000004_lamp4_s_2_light"])

        asyncio.run(run())

    def test_ac_schedule_service_persistence_and_minute_tick_dispatch(self):
        async def run():
            hass = _build_realistic_light_hass()
            lights = discover_room_lights(hass)
            entry = types.SimpleNamespace(
                entry_id="ihome_ac_sched",
                data={"title": "全屋灯光", "lights": lights},
                options={},
                async_on_unload=lambda fn: None,
                add_update_listener=lambda fn: (lambda: None),
            )
            with patch("custom_components.ihome.add_extra_js_url", side_effect=lambda _h, _u: None):
                await async_setup_entry(hass, entry)

            coord = hass.data[DOMAIN]["entries"]["ihome_ac_sched"]
            sched_handler = hass.services.registered[(DOMAIN, SERVICE_SET_AC_SCHEDULE)]
            ac_eid = "climate.xiaomi_cn_10000009_m4_s_2_air_conditioner"

            await sched_handler(
                types.SimpleNamespace(
                    data={
                        "entity_id": ac_eid,
                        "enabled": True,
                        "split_weekend": True,
                        "weekday": [
                            {"time": "22:00", "action": "cool", "temperature": 25.0},
                            {"time": "07:00", "action": "off", "temperature": 25.0},
                        ],
                        "weekend": [
                            {"time": "23:00", "action": "heat", "temperature": 22.0},
                        ],
                    }
                )
            )

            self.assertTrue(coord.data["ac_schedules"][ac_eid]["enabled"])
            study_ac = next(a for a in coord.data["acs"] if a["entity_id"] == ac_eid)
            self.assertTrue(study_ac["schedule"]["enabled"])
            self.assertEqual(study_ac["schedule"]["weekday"][1]["time"], "22:00")

            # Cold reload from Store preserves AC schedule
            hass.data[DOMAIN]["ac_schedules_loaded"] = False
            hass.data[DOMAIN]["ac_schedules"] = {}
            reloaded = await async_load_ac_schedules(hass)
            self.assertTrue(reloaded[ac_eid]["enabled"])

            # Weekday 22:00 CST -> dispatches cool + 25.0, deduplicates within same minute
            shanghai = timezone(timedelta(hours=8))
            hass.services.calls.clear()
            tick_2200 = datetime(2026, 12, 3, 22, 0, tzinfo=shanghai)  # Thursday
            await coord._on_minute_tick(tick_2200)
            await coord._on_minute_tick(tick_2200)
            self.assertEqual(
                hass.services.calls,
                [
                    ("climate", "set_hvac_mode", {"entity_id": ac_eid, "hvac_mode": "cool"}),
                    ("climate", "set_temperature", {"entity_id": ac_eid, "temperature": 25.0}),
                ],
            )

            # Weekday 07:00 CST -> dispatches off
            hass.services.calls.clear()
            tick_0700 = datetime(2026, 12, 4, 7, 0, tzinfo=shanghai)  # Friday
            await coord._on_minute_tick(tick_0700)
            self.assertEqual(
                hass.services.calls,
                [("climate", "set_hvac_mode", {"entity_id": ac_eid, "hvac_mode": "off"})],
            )

        asyncio.run(run())


class TestIHomeControlPreferences(unittest.TestCase):
    async def _setup(self, hass, entry_id="preferences", lights=None):
        entry = types.SimpleNamespace(
            entry_id=entry_id,
            data={"lights": discover_room_lights(hass) if lights is None else lights},
            options={},
            async_on_unload=lambda fn: None,
            add_update_listener=lambda fn: (lambda: None),
        )
        with patch("custom_components.ihome.add_extra_js_url"):
            await async_setup_entry(hass, entry)
        return hass.data[DOMAIN]["entries"][entry_id]

    def test_service_patch_reset_and_fields_are_independent(self):
        async def run():
            hass = _build_realistic_light_hass()
            coord = await self._setup(hass)
            handler = hass.services.registered[(DOMAIN, SERVICE_SET_3D_CONTROL)]
            light_id = "light:" + coord.lights_cfg[0]["entity_id"]
            group = await coord.async_save_light_group(name="测试", entity_ids=[coord.lights_cfg[0]["entity_id"]])
            group_id = "group:" + group["id"]
            group_snapshot = dict(group)
            group_store = dict(hass.data[DOMAIN]["group_store"]._data)

            await handler(types.SimpleNamespace(data={"control_id": light_id, "hidden": True, "offset_x": 12.5}))
            await handler(types.SimpleNamespace(data={"control_id": light_id, "offset_y": -80}))
            self.assertEqual(coord.data["control_preferences"][light_id], {"hidden": True, "offset_x": 12.5, "offset_y": -80.0})
            await handler(types.SimpleNamespace(data={"control_id": light_id, "hidden": False}))
            self.assertEqual(coord.data["control_preferences"][light_id], {"hidden": False, "offset_x": 12.5, "offset_y": -80.0})

            for control_id in (group_id, "ac:书房", "heating:客厅", "air:儿童房", "room:客厅"):
                await handler(types.SimpleNamespace(data={"control_id": control_id, "hidden": True}))
            self.assertEqual(coord.data["groups"][0], group_snapshot)
            self.assertEqual(hass.data[DOMAIN]["group_store"]._data, group_store)
            self.assertEqual(hass.data[DOMAIN]["ac_schedule_store"]._data, None)
            self.assertIsNot(hass.data[DOMAIN]["control_preferences_store"], hass.data[DOMAIN]["group_store"])
            self.assertEqual(hass.data[DOMAIN]["control_preferences_store"].key, STORAGE_KEY_CONTROL_PREFERENCES)

            # Reset wins over a simultaneous patch and does not touch any other ID.
            await handler(types.SimpleNamespace(data={"control_id": light_id, "reset": True, "hidden": True}))
            self.assertNotIn(light_id, coord.data["control_preferences"])
            self.assertEqual(coord.data["control_preferences"][group_id], {"hidden": True})
            await handler(types.SimpleNamespace(data={"control_id": group_id, "reset": True}))
            self.assertNotIn(group_id, coord.data["control_preferences"])

        asyncio.run(run())

    def test_persistence_reload_shared_entries_and_single_load(self):
        async def run():
            hass = _build_realistic_light_hass()
            first = await self._setup(hass, "first")
            light_id = "light:" + first.lights_cfg[-1]["entity_id"]
            await async_set_3d_control(hass, light_id, hidden=True, offset_x=80, offset_y=-1.25)
            store = hass.data[DOMAIN]["control_preferences_store"]
            expected = {light_id: {"hidden": True, "offset_x": 80.0, "offset_y": -1.25}}
            with patch.object(store, "async_load", new=AsyncMock(side_effect=AssertionError("loaded twice"))):
                second = await self._setup(hass, "second", lights=first.lights_cfg[:1])
                self.assertEqual(second.data["control_preferences"], expected)
                # A target in another entry is valid; both entry summaries update.
                handler = hass.services.registered[(DOMAIN, SERVICE_SET_3D_CONTROL)]
                await handler(types.SimpleNamespace(data={"entry_id": "second", "control_id": light_id, "offset_x": 0}))
            expected[light_id]["offset_x"] = 0.0
            self.assertEqual(first.data["control_preferences"], expected)
            self.assertEqual(second.data["control_preferences"], expected)
            first.data["control_preferences"][light_id]["hidden"] = False
            self.assertTrue(hass.data[DOMAIN]["control_preferences"][light_id]["hidden"])

            # Simulate a fresh HA instance using the saved Store payload.
            cold = _build_realistic_light_hass()
            cold.data[DOMAIN] = {"entries": {}, "control_preferences_store": store}
            reloaded = await self._setup(cold, "cold")
            self.assertEqual(reloaded.data["control_preferences"], expected)
            self.assertEqual(await async_load_control_preferences(cold), expected)

        asyncio.run(run())

    def test_invalid_targets_flags_and_offsets_never_save(self):
        async def run():
            hass = _build_realistic_light_hass()
            coord = await self._setup(hass)
            light_id = "light:" + coord.lights_cfg[0]["entity_id"]
            handler = hass.services.registered[(DOMAIN, SERVICE_SET_3D_CONTROL)]
            invalid = [
                {"control_id": ""}, {"control_id": "unsupported:客厅", "hidden": True},
                {"control_id": "light:light.missing", "hidden": True},
                {"control_id": "group:missing", "hidden": True},
                {"control_id": "ac:missing", "hidden": True},
                {"control_id": "air:客厅:extra", "hidden": True},
                {"control_id": "heating: 客厅", "hidden": True},
                {"control_id": 123, "hidden": True},
                {"control_id": light_id}, {"control_id": light_id, "reset": False},
                {"control_id": light_id, "hidden": "false"},
                {"control_id": light_id, "hidden": None},
                {"control_id": light_id, "reset": 1},
            ]
            for value in (float("nan"), float("inf"), -float("inf"), 10**1000, -80.01, 80.01, True, None, "12", [], {}):
                for field in ("offset_x", "offset_y"):
                    invalid.append({"control_id": light_id, field: value})
            store = hass.data[DOMAIN]["control_preferences_store"]
            with patch.object(store, "async_save", new=AsyncMock()) as save:
                for data in invalid:
                    with self.subTest(data=data), self.assertRaises(ValueError):
                        await handler(types.SimpleNamespace(data=data))
                save.assert_not_awaited()
            self.assertEqual(coord.data["control_preferences"], {})

        asyncio.run(run())

    def test_concurrent_patches_and_failed_save_preserve_published_state(self):
        async def run():
            hass = _build_realistic_light_hass()
            coord = await self._setup(hass)
            light_id = "light:" + coord.lights_cfg[0]["entity_id"]
            store = hass.data[DOMAIN]["control_preferences_store"]
            original_save = store.async_save
            entered, release = asyncio.Event(), asyncio.Event()

            async def delayed_save(payload):
                entered.set()
                await release.wait()
                await original_save(payload)

            with patch.object(store, "async_save", side_effect=delayed_save):
                first = asyncio.create_task(async_set_3d_control(hass, light_id, hidden=True))
                await asyncio.wait_for(entered.wait(), timeout=1)
                self.assertEqual(coord.data["control_preferences"], {})
                second = asyncio.create_task(async_set_3d_control(hass, light_id, offset_x=7))
                release.set()
                await asyncio.gather(first, second)
            expected = {light_id: {"hidden": True, "offset_x": 7.0}}
            self.assertEqual(coord.data["control_preferences"], expected)
            self.assertEqual(store._data, {"control_preferences": expected})
            with patch.object(store, "async_save", new=AsyncMock(side_effect=OSError("disk full"))):
                with self.assertRaises(OSError):
                    await async_set_3d_control(hass, light_id, hidden=False, offset_y=3)
                with self.assertRaises(OSError):
                    await async_set_3d_control(hass, light_id, reset=True)
            self.assertEqual(coord.data["control_preferences"], expected)
            self.assertEqual(hass.data[DOMAIN]["control_preferences"], expected)
            self.assertEqual(store._data, {"control_preferences": expected})

        asyncio.run(run())

    def test_live_room_identifiers_and_concurrent_initial_load(self):
        async def run():
            hass = _build_realistic_light_hass()
            coord = await self._setup(hass)
            hass.states.set("sensor.iair_overview", "2", {
                "iair_overview": True, "rooms": [{"room_id": "custom_air", "room_name": "新风房"}],
            })
            hass.states.set("sensor.itherm_overview", "1", {
                "itherm_overview": True, "rooms": [{"id": "custom_heat", "room_name": "温室"}],
            })
            for control_id in ("air:custom_air", "air:新风房", "heating:custom_heat", "heating:温室"):
                await async_set_3d_control(hass, control_id, hidden=True)
                self.assertEqual(coord.data["control_preferences"][control_id], {"hidden": True})
            domain_data = hass.data[DOMAIN]
            store = domain_data["control_preferences_store"]
            original_load = store.async_load
            domain_data["control_preferences_loaded"] = False
            with patch.object(store, "async_load", new=AsyncMock(side_effect=original_load)) as load:
                first, second = await asyncio.gather(
                    async_load_control_preferences(hass), async_load_control_preferences(hass),
                )
                load.assert_awaited_once()
                self.assertEqual(first, second)
                first["air:custom_air"]["hidden"] = False
                self.assertTrue(second["air:custom_air"]["hidden"])
                self.assertTrue(domain_data["control_preferences"]["air:custom_air"]["hidden"])

        asyncio.run(run())

    def test_loaded_preferences_filter_corrupt_fields_and_keep_stale_ids(self):
        async def run():
            hass = _build_realistic_light_hass()
            await self._setup(hass)
            domain_data = hass.data[DOMAIN]
            domain_data["control_preferences_store"]._data = {"control_preferences": {
                "light:light.temporarily_missing": {"hidden": True, "offset_x": 1},
                "air:书房": {"offset_y": -2, "unknown": "ignored"},
                "bad:target": {"hidden": True},
                "room:客厅": {"offset_x": float("nan")},
                "group:g1": {"hidden": "false"},
                "ac:书房": [],
            }}
            domain_data["control_preferences_loaded"] = False
            self.assertEqual(await async_load_control_preferences(hass), {
                "light:light.temporarily_missing": {"hidden": True, "offset_x": 1.0},
                "air:书房": {"offset_y": -2.0},
            })

        asyncio.run(run())


class TestFloorplanFixtureServer(unittest.TestCase):
    def test_whitelist_and_path_traversal_protection(self):
        import http.client
        import threading
        from dev import floorplan_server

        # Pure route resolver checks
        self.assertEqual(
            floorplan_server.resolve_fixture_route("/ihome/floorplan-editor.js?v=1.2.30"),
            "/custom_components/ihome/frontend/floorplan-editor.js",
        )
        self.assertEqual(
            floorplan_server.resolve_fixture_route("/ihome/floorplan-example.json"),
            "/custom_components/ihome/frontend/floorplan-example.json",
        )
        self.assertEqual(
            floorplan_server.resolve_fixture_route("/dev/floorplan_config_preview.html"),
            "/dev/floorplan_config_preview.html",
        )
        self.assertEqual(
            floorplan_server.resolve_fixture_route("/dev/floorplan_smoke.js"),
            "/dev/floorplan_smoke.js",
        )
        for blocked in (
            "/",
            "/README.md",
            "/ihome/unknown.js",
            "/ihome/../__init__.py",
            "/ihome/%2e%2e/__init__.py",
            "/ihome/..%2f__init__.py",
            "/ihome/sub/floorplan-editor.js",
            "/dev/floorplan_server.py",
            "/dev/../README.md",
            "/custom_components/ihome/__init__.py",
            "/.git/config",
            "/ihome\\floorplan-editor.js",
        ):
            self.assertIsNone(
                floorplan_server.resolve_fixture_route(blocked),
                f"Expected blocked route to return None: {blocked}",
            )

        # Live loopback HTTP server check (ephemeral port 0)
        class QuietHandler(floorplan_server.Handler):
            def log_message(self, format, *args):
                pass

        server = floorplan_server.ThreadingHTTPServer(("127.0.0.1", 0), QuietHandler)
        port = server.server_address[1]
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            def request(method: str, path: str) -> tuple[int, bytes]:
                conn = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
                try:
                    conn.request(method, path)
                    resp = conn.getresponse()
                    return resp.status, resp.read()
                finally:
                    conn.close()

            status, body = request("GET", "/ihome/floorplan-editor.js?v=1.2.30")
            self.assertEqual(status, 200)
            self.assertIn(b"IHomeFloorplanEditor", body)

            status, body = request("GET", "/dev/floorplan_config_preview.html")
            self.assertEqual(status, 200)
            self.assertIn(b"ihome-floorplan-editor", body)

            status, body = request("HEAD", "/ihome/floorplan-editor.js?v=1.2.30")
            self.assertEqual(status, 200)
            self.assertEqual(body, b"")

            status, body = request("HEAD", "/dev/floorplan_config_preview.html")
            self.assertEqual(status, 200)
            self.assertEqual(body, b"")

            for blocked in (
                "/ihome/../__init__.py",
                "/ihome/%2e%2e/__init__.py",
                "/ihome/does-not-exist.js",
                "/dev/floorplan_server.py",
                "/custom_components/ihome/__init__.py",
                "/.git/config",
            ):
                for method in ("GET", "HEAD"):
                    status, _ = request(method, blocked)
                    self.assertEqual(status, 404, f"Expected 404 for {method} {blocked}")
        finally:
            server.shutdown()
            server.server_close()
            thread.join(timeout=2)


if __name__ == "__main__":
    unittest.main()
