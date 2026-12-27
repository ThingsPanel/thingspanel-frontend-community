// Derived from ThingsPanel/app 74e0509; mini-program H5 owns this copy.
export const rowsOf = (value) =>
  Array.isArray(value) ? value : Array.isArray(value?.list) ? value.list : Array.isArray(value?.data) ? value.data : []

export function normalizeHistoryRange(value) {
  const presets = {
    '1h': 'last_1h',
    '6h': 'last_6h',
    '24h': 'last_24h',
    '7d': 'last_7d',
    '30d': 'last_30d',
    all: 'last_30d'
  }
  return typeof value === 'string' && value.startsWith('last_') ? value : presets[value] || 'last_30d'
}

// Match ThingsVis / ThingsPanel Web history defaults; keep the requested time span.
const historyWindows = {
  last_5m: '30s',
  last_15m: '30s',
  last_30m: '30s',
  last_1h: '30s',
  last_3h: '30s',
  last_6h: '1m',
  last_12h: '2m',
  last_24h: '5m',
  last_3d: '10m',
  last_7d: '30m',
  last_15d: '1h',
  last_30d: '3h',
  last_60d: '6h',
  last_90d: '1d',
  last_6m: '7d',
  last_1y: '1mo'
}
export function normalizeHistoryConfig(config = {}) {
  const timeRange = normalizeHistoryRange(config.timeRange)
  const windows = ['30s', '1m', '2m', '5m', '10m', '30m', '1h', '3h', '6h', '1d', '7d', '1mo']
  const minimum = historyWindows[timeRange] || '30s'
  const aggWindow = windows.indexOf(config.aggWindow) >= windows.indexOf(minimum) ? config.aggWindow : minimum
  const fn = String(config.aggFunction || '').toLowerCase()
  return { timeRange, aggWindow, aggFunction: ['avg', 'max', 'min', 'sum', 'diff'].includes(fn) ? fn : 'avg' }
}

export function collectDeviceHistory(schema, payload = {}) {
  return new Map([...collectDeviceHistoryConfigs(schema, payload)].map(([id, config]) => [id, config.timeRange]))
}

export function collectDeviceHistoryConfigs(schema, payload = {}) {
  const requests = new Map()
  const ranges = Object.keys(historyWindows)
  const requested = (payload.fieldIds || []).filter((id) => typeof id === 'string')
  const allowed = schema.dataSources?.map((source) => source.id)
  const add = (id, config = {}) => {
    if (!id) return
    if (requested.length && !requested.includes(id + '__history') && !requested.includes(id)) return
    if (!config.timeRange && requests.has(id)) return
    const next = normalizeHistoryConfig(config)
    if (!requests.has(id) || ranges.indexOf(next.timeRange) > ranges.indexOf(requests.get(id).timeRange))
      requests.set(id, next)
  }
  const scan = (value, config) => {
    if (typeof value === 'string') {
      for (const match of value.matchAll(/\{\{\s*ds\.([^.\s]+)\.data\.(.+?)\s*\}\}/g)) {
        if (payload.dataSourceId && payload.dataSourceId !== match[1]) continue
        if (allowed && !allowed.includes(match[1])) continue
        const root = match[2].split(/[.\[\]]/)[0]
        if (root.endsWith('__history')) add(root.slice(0, -9), config)
      }
    } else if (value && typeof value === 'object') Object.values(value).forEach((item) => scan(item, config))
  }
  for (const node of schema.nodes || []) {
    for (const binding of node.data || []) {
      scan(binding.expression, {
        ...binding.historyConfig,
        timeRange: binding.historyConfig?.timeRange || node.props?.timeRangePreset
      })
    }
    scan(node.props, { timeRange: node.props?.timeRangePreset })
  }
  requested
    .filter((id) => id.endsWith('__history') || requests.has(id))
    .forEach((id) => {
      const field = id.endsWith('__history') ? id.slice(0, -9) : id
      if (payload.historyConfig)
        requests.set(field, normalizeHistoryConfig({ ...requests.get(field), ...payload.historyConfig }))
      else if (!requests.has(field)) add(field)
    })
  return requests
}

export function normalizeHistoryRows(value) {
  return rowsOf(value)
    .map((item) => {
      const timestamp = item.timestamp ?? item.time ?? item.ts ?? item.x
      const numeric =
        typeof timestamp === 'number' || /^\d+(\.\d+)?$/.test(String(timestamp))
          ? Number(timestamp)
          : Date.parse(timestamp)
      return {
        ts: numeric > 0 && numeric < 1e11 ? numeric * 1000 : numeric,
        value: Number(item.value ?? item.y ?? item.avg)
      }
    })
    .filter((item) => Number.isFinite(item.ts) && Number.isFinite(item.value))
}

export function extractDeviceFields(models) {
  const kinds = { telemetry: 'telemetry', attributes: 'attribute', events: 'event', commands: 'command' }
  return Object.entries(kinds).flatMap(([key, dataType]) =>
    rowsOf(models[key])
      .map((item) => {
        const id = item.data_identifier || item.identifier || item.key || item.id
        const access = String(item.read_write_flag || item.access || '').toUpperCase()
        const rawType = String(item.data_type || item.type || '').toLowerCase()
        const type = /int|float|double|number/.test(rawType)
          ? 'number'
          : /bool/.test(rawType)
            ? 'boolean'
            : /json|object|array/.test(rawType)
              ? 'json'
              : 'string'
        return {
          id,
          name: item.name || item.data_name || item.label || id,
          type,
          dataType,
          writable: item.writable !== false && (dataType === 'command' || (dataType === 'attribute' &&
            (access ? ['W', 'RW'].includes(access) : item.writable === true))),
          unit: item.unit,
          description: item.description || item.define
        }
      })
      .filter((field) => typeof field.id === 'string' && field.id)
  )
}

export function parseDeviceSchema(raw, deviceId, fields) {
  if (!raw) return null
  const schema = typeof raw === 'string' ? JSON.parse(raw) : JSON.parse(JSON.stringify(raw))
  if (!schema || !Array.isArray(schema.nodes) || !schema.canvas) throw new Error('设备移动端可视化配置格式无效')
  schema.canvas.responsive = false
  schema.dataSources = (schema.dataSources || []).map((source) =>
    ['PLATFORM_FIELD', 'PLATFORM'].includes(String(source.type).toUpperCase())
      ? { ...source, config: { ...source.config, deviceId } }
      : source
  )
  // 只有明确绑定历史的来源才开启历史缓冲，供专用 history 消息回填。
  schema.dataSources.forEach((source) => {
    if (
      ['PLATFORM_FIELD', 'PLATFORM'].includes(String(source.type).toUpperCase()) &&
      collectDeviceHistory(schema, { dataSourceId: source.id }).size > 0
    ) {
      source.config.bufferSize = Math.max(1, Number(source.config.bufferSize) || 0)
    }
  })
  return schema
}

export function normalizeDeviceValues(value) {
  if (Array.isArray(value))
    return Object.fromEntries(
      value.filter((item) => item && (item.key || item.label)).map((item) => [item.key || item.label, item.value])
    )
  if (!value || typeof value !== 'object') return {}
  if (value.data !== undefined) return normalizeDeviceValues(value.data)
  if (value.payload !== undefined) return normalizeDeviceValues(value.payload)
  return Object.fromEntries(Object.entries(value.fields || value).filter(([key]) => key !== 'systime'))
}
