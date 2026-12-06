"""Constants for the iHome Bento Lighting & Navigation suite."""

from __future__ import annotations

DOMAIN = "ihome"
VERSION = "1.2.30"

STORAGE_VERSION = 1
STORAGE_KEY_GROUPS = f"{DOMAIN}_groups"
STORAGE_KEY_AC_SCHEDULES = f"{DOMAIN}_ac_schedules"
STORAGE_KEY_CONTROL_PREFERENCES = f"{DOMAIN}_control_preferences"

FRONTEND_URL_PATH = "/ihome/ihome-cards.js"
FRONTEND_RESOURCE_URL = f"{FRONTEND_URL_PATH}?v={VERSION}"
THREE_JS_URL_PATH = "/ihome/three.module.min.js"
HOME_3D_URL_PATH = "/ihome/ihome-3d.js"

CONF_TITLE = "title"
CONF_LIGHTS = "lights"
DEFAULT_TITLE = "全屋灯光"

SERVICE_APPLY_SCENE = "apply_scene"
SERVICE_SET_ALL_LIGHTS = "set_all_lights"
SERVICE_SAVE_LIGHT_GROUP = "save_light_group"
SERVICE_DELETE_LIGHT_GROUP = "delete_light_group"
SERVICE_CONTROL_LIGHT_GROUP = "control_light_group"
SERVICE_SET_AC_SCHEDULE = "set_ac_schedule"
SERVICE_SET_3D_CONTROL = "set_3d_control"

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
