import type { AutomationAlarm } from '@/service/api/automation-native-transport'

type ReadPage = (offset: number) => Promise<{ alarms: AutomationAlarm[]; total: number; offset: number }>

export async function activeAlarms(deviceId: string, read: ReadPage) {
  const active = new Map<string, AutomationAlarm>()
  let offset = 0
  let total: number | undefined
  do {
    const page = await read(offset)
    total ??= page.total
    if (page.offset !== offset || page.total !== total || (!page.alarms.length && offset < total)) {
      throw new Error('设备告警分页不完整')
    }
    for (const alarm of page.alarms) {
      if (alarm.subject_id !== deviceId || alarm.state !== 'active') throw new Error('设备告警范围不匹配')
      active.set(alarm.id, alarm)
    }
    offset += page.alarms.length
  } while (offset < total)
  if (active.size !== total || offset !== total) throw new Error('设备告警数量不匹配')
  return [...active.values()]
}

// Only clear fields previously populated by this subscription. Other events
// can be provided by the device itself and must not be reset by an empty poll.
export function createEventAlarmReader() {
  let previous = new Set<string>()
  let subject = ''
  let generation = 0
  return async function readEvents(
    deviceId: string,
    keys: string[],
    read: ReadPage,
    policies: () => Promise<{ id: string; name: string }[]>
  ) {
    const current = ++generation
    const alarms = await activeAlarms(deviceId, read)
    const byKey = new Map<string, AutomationAlarm>()
    const names = new Map<string, string>()
    if (alarms.some(alarm => !keys.includes(alarm.policy_key))) {
      for (const rule of await policies()) names.set(rule.id, rule.name)
    }
    if (current !== generation) return {}
    for (const alarm of alarms) {
      for (const key of [alarm.policy_key, names.get(alarm.policy_id)]) {
        if (key && keys.includes(key) && !byKey.has(key)) byKey.set(key, alarm)
      }
    }
    const fields = Object.fromEntries(
      keys
        .filter(key => byKey.has(key) || (deviceId === subject && previous.has(key)))
        .map(key => {
          const alarm = byKey.get(key)
          return [
            key,
            alarm
              ? { active: true, level: alarm.level, message: alarm.last_evidence, time: alarm.opened_at }
              : { active: false }
          ]
        })
    )
    previous = new Set(byKey.keys())
    subject = deviceId
    return fields
  }
}
