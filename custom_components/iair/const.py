"""Constants for the iAir air quality & smart purifier integration."""

from __future__ import annotations

DOMAIN = "iair"
VERSION = "1.0.1"
FRONTEND_URL_PATH = "/iair/iair-card.js"
FRONTEND_RESOURCE_URL = f"{FRONTEND_URL_PATH}?v={VERSION}"

CONF_TITLE = "title"
CONF_ROOMS = "rooms"
CONF_POLL_INTERVAL = "poll_interval"

DEFAULT_TITLE = "全屋空气质量"
DEFAULT_POLL_INTERVAL = 30

# Room config keys
ROOM_ID = "id"
ROOM_NAME = "name"
ROOM_CONTROL_TYPE = "control_type"  # "fan" | "switch_select" | "monitor_only"
ROOM_FAN_ENTITY = "fan_entity"
ROOM_SWITCH_ENTITY = "switch_entity"
ROOM_MODE_ENTITY = "mode_entity"
ROOM_FAN_LEVEL_ENTITY = "fan_level_entity"
ROOM_PM25_ENTITY = "pm25_entity"
ROOM_PM10_ENTITY = "pm10_entity"
ROOM_CO2_ENTITY = "co2_entity"
ROOM_HCHO_ENTITY = "hcho_entity"
ROOM_AQI_TEXT_ENTITY = "aqi_text_entity"
ROOM_TEMP_ENTITY = "temp_entity"
ROOM_HUMIDITY_ENTITY = "humidity_entity"
ROOM_FILTER_LIFE_ENTITY = "filter_life_entity"
ROOM_FILTER_DAYS_ENTITY = "filter_days_entity"
ROOM_RPM_ENTITY = "rpm_entity"
ROOM_PURIFIER_PM25_ENTITY = "purifier_pm25_entity"

CONTROL_TYPE_FAN = "fan"
CONTROL_TYPE_SWITCH_SELECT = "switch_select"
CONTROL_TYPE_MONITOR_ONLY = "monitor_only"

# Services
SERVICE_SET_ROOM_POWER = "set_room_power"
SERVICE_SET_ROOM_MODE = "set_room_mode"
SERVICE_SET_ALL_POWER = "set_all_power"
SERVICE_SET_AUTOMATION_CONFIG = "set_automation_config"
SERVICE_SET_ROOM_RULE = "set_room_rule"
SERVICE_CLEAR_ROOM_OVERRIDE = "clear_room_override"
SERVICE_EVALUATE_NOW = "evaluate_now"

# Automation rule defaults
DEFAULT_PM25_ON = 35
DEFAULT_PM25_OFF = 15
DEFAULT_HCHO_ON = 0.08
DEFAULT_HCHO_OFF = 0.04
DEFAULT_ON_DELAY_MINUTES = 2
DEFAULT_OFF_DELAY_MINUTES = 10
DEFAULT_OVERRIDE_HOLD_MINUTES = 120

CLEAN_ACTION_OFF = "off"
CLEAN_ACTION_SLEEP = "sleep"
VALID_CLEAN_ACTIONS = (CLEAN_ACTION_OFF, CLEAN_ACTION_SLEEP)

SLOT_STRATEGY_AUTO_QUALITY = "auto_quality"
SLOT_STRATEGY_ALWAYS_ON = "always_on"
SLOT_STRATEGY_OFF = "off"
VALID_SLOT_STRATEGIES = (
    SLOT_STRATEGY_AUTO_QUALITY,
    SLOT_STRATEGY_ALWAYS_ON,
    SLOT_STRATEGY_OFF,
)

# Storage
STORAGE_VERSION = 1
STORAGE_KEY_PREFIX = f"{DOMAIN}_rules"

# Sensor / CO2 thresholds
CO2_VENTILATION_WARN = 1000
CO2_VENTILATION_HIGH = 1500
HCHO_WARN = 0.08
FILTER_LOW_WARN = 20

# Keyword hints for auto-discovery
PURIFIER_KEYWORDS = (
    "air_purifier",
    "airp",
    "purifier",
    "净化器",
    "空净",
    "新风",
)

DEDICATED_MONITOR_KEYWORDS = (
    "cgllc",
    "cgdn",
    "qingping",
    "青萍",
    "airm",
    "air_monitor",
    "检测仪",
    "空气检测",
)

PRESET_SLEEP_CANDIDATES = ("睡眠", "Sleep", "sleep", "Silent", "silent", "静音", "Night", "night")
PRESET_AUTO_CANDIDATES = ("自动", "Auto", "auto")
PRESET_FAVORITE_CANDIDATES = ("最爱", "Favorite", "favorite", "强力", "Strong", "Turbo")
PRESET_MANUAL_CANDIDATES = ("手动", "Manual", "manual")
