"""Constants for the iHome Bento Lighting & Navigation suite."""

from __future__ import annotations

DOMAIN = "ihome"
VERSION = "1.2.13"

FRONTEND_URL_PATH = "/ihome/ihome-cards.js"
FRONTEND_RESOURCE_URL = f"{FRONTEND_URL_PATH}?v={VERSION}"
THREE_JS_URL_PATH = "/ihome/three.module.min.js"
HOME_3D_URL_PATH = "/ihome/ihome-3d.js"
FLOORPLAN_DAY_URL_PATH = "/ihome/floorplan-day.jpg"
FLOORPLAN_NIGHT_URL_PATH = "/ihome/floorplan-night.jpg"

CONF_TITLE = "title"
CONF_LIGHTS = "lights"
DEFAULT_TITLE = "全屋灯光"

SERVICE_APPLY_SCENE = "apply_scene"
SERVICE_SET_ALL_LIGHTS = "set_all_lights"

# Keywords to automatically filter out device indicator/status LEDs
INDICATOR_LIGHT_KEYWORDS = (
    "indicator_light",
    "indicator",
    "指示灯",
    "状态灯",
    "背光",
    "backlight",
    "screen_light",
    "led_indicator",
)
