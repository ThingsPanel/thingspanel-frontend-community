import { deviceAlarmStatus } from '@/service/api/device'
import type { PlatformField } from '@/utils/thingsvis/types'

export async function readThingsVisAlarms(id: string, fields: PlatformField[]): Promise<Record<string, unknown>> {
  const res = await deviceAlarmStatus({ device_id: id })
  if (!Array.isArray(res?.data)) return {}

  const alarmFields: Record<string, unknown> = {}
  fields.forEach(field => {
    const alarm = res.data.find((item: any) => item.alarm_name === field.id || item.key === field.id)
    if (!alarm) return

    alarmFields[field.id] = {
      active: alarm.is_active ?? false,
      level: alarm.alarm_level,
      message: alarm.alarm_description,
      time: alarm.last_trigger_time
    }
  })
  return alarmFields
}
