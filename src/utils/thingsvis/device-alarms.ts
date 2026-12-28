import { automationNative, type AutomationAlarm } from '@/service/api/automation-native-client'
import { activeAlarms } from './event-alarms'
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
  const alarms = await activeAlarms(deviceId, offset => automationNative.alarms(deviceId, 'active', 200, offset))
  return current(
    alarms.length > 0,
    alarms.length,
    alarms.map(alarm => severity(alarm.level))
  )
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
  return Object.fromEntries(requested.map(id => [id, fields[id] ?? (id === 'device_alarm_color' ? '#94a3b8' : null)]))
}
