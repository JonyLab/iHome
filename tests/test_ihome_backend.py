"""Backend unit tests for iHome lighting discovery, indicator filtering, scenes, and resource registration."""

from __future__ import annotations

import asyncio
from pathlib import Path
import sys
import types
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

# Reuse shared HA stub installer cleanly
import tests.test_iair_backend as _iair_stubs  # noqa: E402, F401

from custom_components.ihome import _resolve_coordinator, async_setup_entry  # noqa: E402
from custom_components.ihome.const import (  # noqa: E402
    DOMAIN,
    FRONTEND_RESOURCE_URL,
    FRONTEND_URL_PATH,
    HOME_3D_URL_PATH,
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
            self.assertEqual(extra_urls, [FRONTEND_RESOURCE_URL])
            self.assertEqual(hass._lovelace_resources.items[0]["url"], FRONTEND_RESOURCE_URL)
            registered_urls = [p.url_path for p in hass.http.static_paths]
            self.assertEqual(len(registered_urls), 3)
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


if __name__ == "__main__":
    unittest.main()
