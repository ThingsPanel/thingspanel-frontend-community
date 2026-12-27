const HOME_ASSISTANT_PATH = '/marketplace/plugins/homeassistant'

const DEVICE_PLUGIN_IDS = new Set([
  'homeassistant', 'modbus', 'bacnet', 'http', 'tcp', 'matter', 'zigbee2mqtt', 'xiaomi', 'chirpstack',
  'ezviz', 'go2rtc', 'srs', 'wvp', 'mqtt', 'gb26875', 'esp32', 'plc4x', 'modbus-direct', 'gb28181',
  'opcua', 'beidou', 'sl651', 'iec104', 'snmp', 'knx', 'mesh', 'zwave', 'coap', 'lwm2m', 'hj212',
  'iec61850', 'jt808', 'udp', 'serial', 'dlt645', 'hikvision', 'onenet', 'ctwing', 'ikea', 'weather',
  'sparkplug', 'io-link', 'mc-slmp', 'fins', 'profinet', 'focas', 'mtconnect', 'hostlink', 'fx-serial',
  'ethercat', 'hart', 'ocpp', 'sunspec', 'dlt698', 'dlms', 'ocpi', 'dnp3', 'ieee2030-5', 'openadr',
  'eebus', 'ros2', 'vda5050', 'zenoh', 'mavlink', 'dji-cloud', 'opcua-robotics', 'massrobotics', 'cjt188',
  'mbus', 'wmbus', 'oms', 'sdi12', 'dali2', 'enocean', 'can-dbc', 'j1939', 'gb32960', 'obd2', 'jt1078',
  'nmea0183', 'nmea2000', 'ble-gatt', 'ble-adv', 'bthome', 'esphome', 'thread', 'wisun', 'uwb'
])
const NOTIFICATION_PLUGIN_IDS: Record<string, string> = {
  'thingspanel.smtp': 'smtp',
  'thingspanel.unipush': 'unipush',
  'thingspanel.dingtalk': 'dingtalk',
  'thingspanel.aliyunsms': 'aliyunsms',
  'thingspanel.aliyunvoice': 'aliyunvoice',
  'thingspanel.wecom': 'wecom',
  'thingspanel.legacywebhook': 'legacywebhook'
}
const NORTHBOUND_PLUGIN_IDS = new Set(['http', 'mqtt', 'onenet', 'aliyun-iot', 'ctwing'])

/** Return a public Horizon plugin detail URL only for IDs present in its plugin catalog. */
export function buildPluginMarketUrl(
  category: 'device' | 'notification' | 'northbound' | 'integration',
  pluginId: string,
  marketAddress: string | undefined,
  platformOrigin: string,
  platformBasePath: string
) {
  let catalogId: string | undefined
  if (category === 'device' && DEVICE_PLUGIN_IDS.has(pluginId)) catalogId = pluginId
  if (category === 'notification') catalogId = NOTIFICATION_PLUGIN_IDS[pluginId] || pluginId
  if (category === 'notification' && !['smtp', 'unipush', 'dingtalk', 'aliyunsms', 'aliyunvoice', 'wecom', 'legacywebhook'].includes(catalogId || '')) catalogId = undefined
  if (category === 'northbound' && NORTHBOUND_PLUGIN_IDS.has(pluginId)) catalogId = pluginId
  if (category === 'integration' && ['node-red', 'thingspanel-mcp'].includes(pluginId)) catalogId = pluginId
  return catalogId
    ? marketLink(`/marketplace/plugins/${category}/${encodeURIComponent(catalogId)}`, marketAddress, platformOrigin, platformBasePath)
    : null
}

/** Build a public Horizon HA page URL with only this platform's canonical base URL. */
export function buildHomeAssistantMarketUrl(
  marketAddress: string | undefined,
  platformOrigin: string,
  platformBasePath: string
) {
  return marketLink(HOME_ASSISTANT_PATH, marketAddress, platformOrigin, platformBasePath)
}

export function buildNodeRedMarketUrl(
  marketAddress: string | undefined,
  platformOrigin: string,
  platformBasePath: string
) {
  return marketLink('/marketplace/plugins/integration/node-red', marketAddress, platformOrigin, platformBasePath)
}

function marketLink(
  detailPath: string,
  marketAddress: string | undefined,
  platformOrigin: string,
  platformBasePath: string
): string | null {
  try {
    const platform = new URL(platformOrigin)
    if (!['http:', 'https:'].includes(platform.protocol) || platform.username || platform.password) return null

    const platformBase = new URL(platformBasePath || '/', platform.origin)
    if (platformBase.origin !== platform.origin || platformBase.username || platformBase.password) return null
    platform.pathname = platformBase.pathname.replace(/\/+$/, '')
    platform.search = ''
    platform.hash = ''

    const market = new URL(marketAddress || 'https://r.thingspanel.cn')
    if (!['http:', 'https:'].includes(market.protocol) || market.username || market.password) return null
    const marketBasePath = market.pathname.replace(/\/+$/, '')
    market.pathname = `${marketBasePath}${detailPath}`
    market.search = new URLSearchParams({ platform_origin: platform.toString() }).toString()
    market.hash = ''
    return market.toString()
  } catch {
    return null
  }
}
