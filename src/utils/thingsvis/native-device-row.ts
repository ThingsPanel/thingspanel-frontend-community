import { deviceNative, type Device, type DeviceListQuery } from '@/service/api/device-native'
import { deviceGroupNative } from '@/service/api/device-group-native'
import { toDeviceDetailView } from '@/views/device/detail-view'

/** A device binding pins the snapshot. Neither a template ID nor the binding's ID identifies a legacy configuration. */
export async function readThingsVisDeviceRow(id: string) {
  const [{ device }, groups] = await Promise.all([deviceNative.get(id), deviceGroupNative.groupsForDevice(id)])
  if (device.id !== id) throw new Error('设备标识不一致')
  return { ...nativeRow(device), groupId: groups[0]?.id, groupName: groups[0]?.name }
}

function nativeRow(device: Device) {
  const { device_type, device_config } = toDeviceDetailView(device, '', '')
  const runtime = device.runtimeSummary
  const alarm = device.alarmSummary
  return {
    id: device.id,
    name: device.name,
    device_type,
    nativeBinding: device_config,
    isOnline:
      runtime?.available && runtime.connectivity !== 'unknown' ? Number(runtime.connectivity === 'online') : undefined,
    warnStatus: alarm?.available && alarm.state !== 'unknown' ? (alarm.state === 'active' ? 'Y' : 'N') : undefined,
    lastPushTime: runtime?.lastTelemetryAt ?? undefined
  }
}

export function nativeGroupFilter(id: string): DeviceListQuery {
  if (!id || id === '__all__') return {}
  if (id === '__ungrouped__') return { groupScope: 'ungrouped' }
  return { groupId: id, includeDescendants: true }
}

export async function readThingsVisPage(query: DeviceListQuery) {
  const result = await deviceNative.list({ ...query, includeSummaries: true })
  return { items: result.items.map(nativeRow), total: result.total }
}

export async function readThingsVisGroup(id: string, checkScope: () => void) {
  const rows = new Map<string, ReturnType<typeof nativeRow>>()
  // Preserve the editor's 1000 device limit within the API's page limit.
  for (let page = 1; page <= 10; page++) {
    checkScope()
    const { items, total } = await readThingsVisPage({ ...nativeGroupFilter(id), page, pageSize: 100 })
    checkScope()
    for (const row of items) rows.set(row.id, row)
    if (items.length < 100 || page * 100 >= total) break
  }
  return Array.from(rows.values())
}

export function nativeAccessFilter(identifier: string): DeviceListQuery {
  if (!identifier) return {}
  if (identifier.startsWith('service:')) return { accessWay: 'service', providerId: identifier.slice(8) }
  return { accessWay: 'protocol', protocol: identifier.toLowerCase() }
}

export async function readThingsVisTemplates(client: {
  list(query: { page: number; pageSize: number }): Promise<{ items: { id: string; name: string }[]; total: number }>
}) {
  const options = new Map<string, string>()
  for (let page = 1; ; page++) {
    const result = await client.list({ page, pageSize: 100 })
    const before = options.size
    for (const template of result.items) options.set(template.id, template.name)
    if (options.size >= result.total) break
    if (before === options.size) throw new Error('设备模板列表发生变化，请刷新后重试')
  }
  return Array.from(options, ([value, label]) => ({ value, label }))
}
