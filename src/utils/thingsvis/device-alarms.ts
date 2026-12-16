import { automationNative, type AutomationAlarm } from '@/service/api/automation-native-client'
import { getAutomationMode } from '@/service/api/automation-runtime'
import { deviceAlarmHistory, deviceAlarmStatus } from '@/service/api/device'
import { formatAlarmEvidence } from '@/utils/alarm-presentation'

const currentFields = ['device_alarm_active', 'device_alarm_count', 'device_alarm_highest_level', 'device_alarm_color']
const historyFields = [
  'latest_device_alarm_title',
  'latest_device_alarm_level',
  'latest_device_alarm_time',
  'device_alarm_rows'
]
export const DEVICE_ALARM_STATUS_FIELD_IDS = new Set([...currentFields, ...historyFields])

const colors = { critical: '#dc2626', warning: '#eab308', info: '#eab308', unknown: '#dc2626', '': '#16a34a' }
type Severity = Exclude<keyof typeof colors, ''>
const priority: Severity[] = ['critical', 'unknown', 'warning', 'info']

function severity(raw: unknown): Severity {
  const code = String(raw ?? '')
    .trim()
    .toLowerCase()
  if (['h', '1', 'high', 'critical', 'serious'].includes(code)) return 'critical'
  if (['m', '2', 'medium', 'warning', 'warn'].includes(code)) return 'warning'
  if (['l', '3', 'low', 'info'].includes(code)) return 'info'
  return 'unknown'
}

function current(active: boolean, count: number | null, levels: Severity[]) {
  const highest = active ? (priority.find(level => levels.includes(level)) ?? 'unknown') : ''
  return {
    device_alarm_active: Number(active),
    device_alarm_count: count,
    device_alarm_highest_level: highest,
    device_alarm_color: colors[highest]
  }
}

function history(rows: Array<{ title: string; level: Severity; time: string; cleared: boolean }>) {
  const latest = rows[0]
  return {
    latest_device_alarm_title: latest?.title ?? '',
    latest_device_alarm_level: latest?.level ?? '',
    latest_device_alarm_time: latest?.time ?? '',
    device_alarm_rows: rows.map(row => ({
      ...row,
      title: row.title + (row.cleared ? ' · 已恢复' : ''),
      level: row.cleared ? 'success' : row.level
    }))
  }
}

// Severity is a property of all open episodes, including acknowledged ones.
// Reading recent history alone can miss an older critical alarm.
async function nativeCurrent(deviceId: string) {
  const active = new Map<string, Severity>()
  let offset = 0
  let total: number | undefined
  do {
    const page = await automationNative.alarms(deviceId, 'active', 200, offset)
    total ??= page.total
    if (page.offset !== offset || page.total !== total || (!page.alarms.length && offset < total)) {
      throw new Error('设备告警分页不完整')
    }
    for (const alarm of page.alarms) {
      if (alarm.subject_id !== deviceId || alarm.state !== 'active') throw new Error('设备告警范围不匹配')
      active.set(alarm.id, severity(alarm.level))
    }
    offset += page.alarms.length
  } while (offset < total)
  if (active.size !== total) throw new Error('设备告警数量不匹配')
  return current(active.size > 0, active.size, [...active.values()])
}

async function nativeHistory(deviceId: string, needsNames: boolean) {
  const { alarms } = await automationNative.alarms(deviceId, undefined, 20, 0)
  if (alarms.some(alarm => alarm.subject_id !== deviceId)) throw new Error('设备告警范围不匹配')
  const names = new Map<string, string>()
  if (needsNames && alarms.length) {
    const policies = await automationNative.rules({ kind: 'alarm_policy', limit: 200, offset: 0 }).catch(() => null)
    policies?.rules.forEach(rule => names.set(rule.id, rule.name))
  }
  return history(
    alarms.map((alarm: AutomationAlarm) => ({
      ...alarm,
      title: names.get(alarm.policy_id) || alarm.policy_key,
      level: severity(alarm.level),
      time: alarm.opened_at,
      status: alarm.state,
      cleared: alarm.state === 'cleared',
      detail: formatAlarmEvidence(alarm.last_evidence) || alarm.dimension || ''
    }))
  )
}

type LegacyRow = {
  alarm_config_id: string
  scene_automation_id?: string
  group_id?: string
  alarm_status: string
  alarm_level?: string
  create_at: string
  alarm_config_name?: string
  name?: string
  description?: string
  content?: string
  alarm_device_list?: Array<{ name?: string }>
}

async function legacyFields(deviceId: string, needCurrent: boolean, needHistory: boolean) {
  const result: Record<string, unknown> = {}
  const status = needCurrent ? (await deviceAlarmStatus({ device_id: deviceId }))?.data : null
  if (needCurrent && typeof status?.alarm !== 'boolean') throw new Error('缺少设备告警状态')
  if (needCurrent) {
    const count = Number.isInteger(status.active_count) && status.active_count > 0 ? status.active_count : null
    Object.assign(result, current(status.alarm, status.alarm ? count : 0, [severity(status.highest_level)]))
  }
  // Older hosts expose only { alarm: boolean }. Never interpret true as a list
  // of zero rows, or infer an exact severity from an incomplete history page.
  const needDetail = status?.alarm && (!status.highest_level || !status.active_count)
  if (!needHistory && !needDetail) return result
  const response = await deviceAlarmHistory({ device_id: deviceId, page: 1, page_size: 200 }).catch(() => null)
  const page = response?.data
  if (!Array.isArray(page?.list)) return result
  const rows: LegacyRow[] = page.list
  if (needDetail && rows.length === page.total) {
    const seen = new Set<string>()
    const levels: Severity[] = []
    for (const row of rows) {
      const key = JSON.stringify([row.alarm_config_id, row.scene_automation_id, row.group_id])
      if (seen.has(key)) continue
      seen.add(key)
      if (row.alarm_status !== 'N') levels.push(severity(row.alarm_status))
    }
    if (levels.length) Object.assign(result, current(true, levels.length, levels))
  }
  if (needHistory)
    Object.assign(
      result,
      history(
        rows.slice(0, 20).map(row => ({
          ...row,
          title: row.alarm_config_name || row.name || '',
          time: row.create_at,
          level: severity(row.alarm_level || row.alarm_status),
          cleared: row.alarm_status === 'N',
          status: row.alarm_status,
          source: row.alarm_device_list?.map(device => device.name).join('、') ?? '',
          detail: row.description || row.content || ''
        }))
      )
    )
  return result
}

export async function buildRequestedAlarmStatusData(
  fieldIds: string[],
  deviceId?: string
): Promise<Record<string, unknown>> {
  const requested = fieldIds.filter(id => DEVICE_ALARM_STATUS_FIELD_IDS.has(id))
  if (!deviceId || deviceId === '__template__' || !requested.length) return {}
  const needCurrent = requested.some(id => currentFields.includes(id))
  const needHistory = requested.some(id => historyFields.includes(id))
  // Explicit nulls invalidate previously pushed values after a failed poll.
  const fields: Record<string, unknown> = {}
  try {
    const mode = await getAutomationMode()
    if (mode === 'native') {
      const [status, records] = await Promise.allSettled([
        needCurrent ? nativeCurrent(deviceId) : null,
        needHistory
          ? nativeHistory(
              deviceId,
              requested.includes('latest_device_alarm_title') || requested.includes('device_alarm_rows')
            )
          : null
      ])
      if (status.status === 'fulfilled') Object.assign(fields, status.value)
      if (records.status === 'fulfilled') Object.assign(fields, records.value)
    } else if (mode === 'legacy') {
      Object.assign(fields, await legacyFields(deviceId, needCurrent, needHistory))
    }
  } catch {
    // Do not fall back to another engine on a transient error.
  }
  return Object.fromEntries(requested.map(id => [id, fields[id] ?? (id === 'device_alarm_color' ? '#94a3b8' : null)]))
}
