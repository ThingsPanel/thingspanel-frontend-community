import { type Ref } from 'vue'
import { automationNative } from '@/service/api/automation-native-client'
import { createEventAlarmReader } from '@/utils/thingsvis/event-alarms'
import type { PlatformField } from '@/utils/thingsvis/types'

export function useAlarmPush(
  deviceId: Ref<string>,
  platformFields: Ref<PlatformField[]>,
  pushData: (fields: Record<string, unknown>) => void
) {
  let eventAlarms = createEventAlarmReader()
  let alarmTimer: ReturnType<typeof setInterval> | null = null

  const eventFields = () => platformFields.value.filter(field => field.dataType === 'event')

  const fetchAlarmStatus = async () => {
    const fields = eventFields()
    if (!fields.length || !deviceId.value) return

    try {
      const id = deviceId.value
      const read = eventAlarms
      const values = await read(
        id,
        fields.map(field => field.id),
        offset => automationNative.alarms(id, 'active', 200, offset),
        async () => (await automationNative.rules({ kind: 'alarm_policy', limit: 200, offset: 0 })).rules
      )
      if (alarmTimer && read === eventAlarms && id === deviceId.value && Object.keys(values).length) pushData(values)
    } catch (error) {
      console.warn('[useAlarmPush] Failed to fetch alarm status:', error)
    }
  }

  const start = () => {
    if (alarmTimer || !eventFields().length) return
    void fetchAlarmStatus()
    alarmTimer = setInterval(fetchAlarmStatus, 30000)
  }

  const stop = () => {
    if (!alarmTimer) return
    clearInterval(alarmTimer)
    alarmTimer = null
    eventAlarms = createEventAlarmReader()
  }

  return { start, stop }
}
