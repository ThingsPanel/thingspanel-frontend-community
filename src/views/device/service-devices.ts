import dayjs from 'dayjs'

// V1 service devices and native devices have independent identifiers. Only an explicit
// service source may use these read-only adapters; never fall back after a native error.
export interface ServiceDeviceRow {
  id: string
  name: string
  device_number: string
  access_way: string
  device_config_name?: string | null
  is_online: number
  ts?: string | null
}

export function serviceDeviceFilters(
  page: number,
  pageSize: number,
  accessId = '',
  search = '',
  online?: number | null
) {
  return {
    access_way: 'B',
    page,
    page_size: pageSize,
    ...(accessId ? { service_access_id: accessId } : {}),
    ...(search.trim() ? { search: search.trim() } : {}),
    ...(online === 0 || online === 1 ? { is_online: online } : {})
  }
}

export function serviceDeviceDetail(row: ServiceDeviceRow, id: string) {
  if (!row || row.access_way !== 'B' || row.id !== id) throw new Error('未找到此三方接入设备')
  // Detail also includes the raw voucher. Keep it out of the component tree.
  return {
    id,
    name: row.name,
    device_number: row.device_number,
    device_config_name: row.device_config_name || '',
    is_online: row.is_online,
    access_way: 'B' as const
  }
}

export function serviceDevicePage(data: { list?: ServiceDeviceRow[] | null; total: number }) {
  if (
    !data ||
    !Number.isSafeInteger(data.total) ||
    data.total < 0 ||
    (data.list == null ? data.total > 0 : !Array.isArray(data.list)) ||
    data.list?.some(row => !row?.id || row.access_way !== 'B')
  ) {
    throw new Error('三方接入设备列表格式异常，请刷新重试')
  }
  return { rows: data.list || [], total: data.total }
}

export function serviceReadings(data: DeviceManagement.telemetryData[] | null, id: string) {
  if (data === null) return []
  if (!Array.isArray(data) || data.some(row => !row?.key || (row.device_id && row.device_id !== id))) {
    throw new Error('三方设备遥测格式异常，请刷新重试')
  }
  return data.map(({ key, value, ts, label, unit }) => ({ key, value, ts, label, unit, device_id: id }))
}

export function serviceReportTime(value: unknown) {
  if ((typeof value !== 'string' && typeof value !== 'number') || !value) return '暂无上报时间'
  const time = dayjs(value)
  return time.isValid() && time.valueOf() > 0 ? time.format('YYYY-MM-DD HH:mm:ss') : '暂无上报时间'
}
