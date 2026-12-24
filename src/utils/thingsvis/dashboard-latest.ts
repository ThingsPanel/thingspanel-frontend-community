import type { DeviceData } from '@/service/api/system-data'

const sourceId = 'thingspanel_home_latest_telemetry'
const runtimeId = 'tpHomeLatestRows'
const path = '/device/telemetry/latest'
const statusRows = (name: string) => [{ name, metric: '', value: '', time: '' }]

// Studio restores REST polling for catalog IDs. Only replace the stock table's
// exclusive source in the viewer payload, never the cached or editable schema.
export function bindHomeLatest(frame: Record<string, unknown>) {
  const { nodes, dataSources } = frame
  if (!Array.isArray(nodes) || !Array.isArray(dataSources)) return false
  const table = nodes.find(n => n?.id === 'e14415ed-a914-486a-9e22-d49bb6d61c16')
  const source = dataSources.find(s => s?.id === sourceId)
  if (!table || !source) return false
  const serialized = JSON.stringify(frame)
  const config = source.config
  if (
    table?.type !== 'basic/table' ||
    table.data?.length !== 1 ||
    table.data[0]?.targetProp !== 'data' ||
    table.data[0].expression !== '{{ ds.' + sourceId + '.data.latest_telemetry_rows }}' ||
    source?.type !== 'REST' ||
    config?.url !== '{{ var.platformApiBaseUrl }}' + path ||
    config.method !== 'GET' ||
    config.headers?.['x-token'] !== '{{ var.platformToken }}' ||
    Object.keys(config.headers).length !== 1 ||
    config.auth?.type !== 'none' ||
    config.timeout !== 30 ||
    config.pollingInterval !== 60 ||
    Object.keys(config.params ?? {}).length ||
    serialized.includes(runtimeId) ||
    serialized.split(sourceId).length !== 3
  )
    return false
  frame.nodes = nodes.map(n =>
    n !== table
      ? n
      : {
          ...n,
          props: { ...n.props, data: statusRows('加载中…') },
          data: [{ targetProp: 'data', expression: '{{ ds.' + runtimeId + '.data.rows }}' }]
        }
  )
  frame.dataSources = dataSources.map(s =>
    s !== source ? s : { id: runtimeId, type: 'PLATFORM_FIELD', name: s.name, config: { fieldMappings: {} } }
  )
  return true
}

function tableRows(devices: DeviceData[]) {
  const rows = devices.flatMap(device => {
    const raw = device.last_push_time
    const date = new Date(raw)
    const time = !raw
      ? ''
      : Number.isNaN(date.getTime())
        ? String(raw)
        : date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })
    return device.telemetry_data.map(item => ({
      name: device.device_name,
      metric: item.label ?? item.key,
      value: String(item.value ?? '') + (item.unit ? ' ' + item.unit : ''),
      time
    }))
  })
  return rows.length ? rows : statusRows('暂无上报数据')
}

export function startHomeLatest(
  base: string,
  getToken: () => string | null | undefined,
  send: (payload: Record<string, unknown>) => void
) {
  const controller = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  async function refresh() {
    let denied = false
    let rows
    try {
      const response = await fetch(base + path, {
        headers: { 'X-Token': getToken() ?? '' },
        cache: 'no-store',
        redirect: 'error',
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(30000)])
      })
      denied = response.status === 403
      rows = response.ok
        ? tableRows((await response.json()).data)
        : statusRows(denied ? '暂无查看权限' : '数据加载失败')
    } catch {
      rows = statusRows('数据加载失败')
    }
    if (controller.signal.aborted) return
    send({ dataSourceId: runtimeId, fieldId: 'rows', value: rows })
    if (!denied) timer = setTimeout(refresh, 60000)
  }
  void refresh()
  return () => {
    controller.abort()
    clearTimeout(timer)
  }
}
