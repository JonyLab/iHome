"""Constants for the iTherm Floor Heating integration."""

from __future__ import annotations

DOMAIN = "itherm"
VERSION = "1.3.6"

PLATFORMS = ["sensor", "binary_sensor", "switch"]

# Config & options keys
CONF_ENTITIES = "entities"
CONF_ROOM_NAMES = "room_names"
CONF_HEATING_TOLERANCE = "heating_tolerance"

DEFAULT_NAME = "全屋地暖"
DEFAULT_HEATING_TOLERANCE = 0.5
DEFAULT_MIN_TEMP = 5.0
DEFAULT_MAX_TEMP = 35.0
DEFAULT_TEMP_STEP = 0.5

# Frontend resource constants
FRONTEND_URL = f"/{DOMAIN}/itherm-card.js"
FRONTEND_RESOURCE_URL = f"{FRONTEND_URL}?v={VERSION}"
DATA_FRONTEND_REGISTERED = "_frontend_registered"
DATA_SERVICES_REGISTERED = "_services_registered"
DATA_COORDINATORS = "coordinators"
DATA_SCHEDULERS = "schedulers"

# Services
SERVICE_SET_ROOM_TEMPERATURE = "set_room_temperature"
SERVICE_SET_ROOM_POWER = "set_room_power"
SERVICE_SET_ALL_POWER = "set_all_power"
SERVICE_SET_ALL_TEMPERATURE = "set_all_temperature"
SERVICE_SET_SCHEDULE_CONFIG = "set_schedule_config"
SERVICE_SET_ROOM_SCHEDULE = "set_room_schedule"
SERVICE_CLEAR_ROOM_OVERRIDE = "clear_room_override"
SERVICE_APPLY_SCHEDULE_NOW = "apply_schedule_now"

ATTR_ENTITY_ID = "entity_id"
ATTR_ENTRY_ID = "entry_id"
ATTR_TEMPERATURE = "temperature"
ATTR_ON = "on"
ATTR_TURN_ON = "turn_on"
ATTR_HVAC_MODE = "hvac_mode"
ATTR_ONLY_ACTIVE = "only_active"

# Overview sensor marker attribute for auto-discovery by frontend card
ATTR_ITHERM_OVERVIEW = "itherm_overview"

# Status values
STATUS_HEATING = "heating"
STATUS_IDLE = "idle"
STATUS_OFF = "off"
STATUS_UNAVAILABLE = "unavailable"

# Known Xiaomi integration platforms and keywords
XIAOMI_MIOT_PLATFORM = "xiaomi_miot"
XIAOMI_HOME_PLATFORM = "xiaomi_home"
XIAOMI_PLATFORMS = (XIAOMI_HOME_PLATFORM, XIAOMI_MIOT_PLATFORM)

FLOOR_HEATING_KEYWORDS = (
    "地暖",
    "温控",
    "恒温",
    "暖气",
    "采暖",
    "水暖",
    "电暖",
    "floor",
    "underfloor",
    "heating",
    "thermostat",
    "radiant",
)

ROOM_NAME_STRIP_TOKENS = (
    "米家",
    "小米",
    "绿米",
    "水地暖温控器",
    "电地暖温控器",
    "地暖温控器",
    "地暖面板",
    "智能温控器",
    "温控面板",
    "温度控制",
    "温控器",
    "恒温器",
    "温控",
    "地暖",
    "Floor Heating Thermostat",
    "Floor Heating",
    "Thermostat",
    "Heater",
)

MIOT_HEATING_ATTR_KEYS = (
    "valve_state",
    "valve_status",
    "heating_state",
    "heating_status",
    "heating",
    "thermostat.heating_state",
    "thermostat.valve_state",
    "thermostat.working_status",
    "working_status",
    "working_state",
    "heat_state",
)

MIOT_CURRENT_TEMP_KEYS = (
    "current_temperature",
    "thermostat.temperature",
    "environment.temperature",
    "temperature_current",
    "room_temperature",
)

MIOT_TARGET_TEMP_KEYS = (
    "temperature",
    "thermostat.target_temperature",
    "target_temperature",
    "target_temp_high",
)

MIOT_HUMIDITY_KEYS = (
    "current_humidity",
    "environment.relative_humidity",
    "relative_humidity",
    "humidity",
)
