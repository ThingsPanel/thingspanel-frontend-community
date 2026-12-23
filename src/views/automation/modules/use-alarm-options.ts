import { ref } from 'vue'
import { warningMessageList } from '@/service/api/alarm'
import { getAutomationMode } from '@/service/api/automation-runtime'
import { listRules } from '@/service/api/automation-rules'
import { alarmOption, selectableAlarms, type AlarmOption } from './alarm-options'

export function useAlarmOptions() {
  const rows = ref<AlarmOption[]>([])
  const nativeAlarm = ref(false)
  const alarmLoading = ref(false)
  const popUpVisible = ref(false)
  let pending: { action_target: string | null } | undefined
  let createdId = ''
  function openAlarm(action: { action_target: string | null }) {
    pending = action
    createdId = ''
    popUpVisible.value = true
  }
  function onCreated(id: string) {
    createdId = id
  }
  async function newEdit() {
    const target = pending
    const id = createdId
    pending = undefined
    createdId = ''
    await getAlarmList('')
    if (target && id && nativeAlarm.value && rows.value.some(row => row.id === id && !row.disabled)) {
      target.action_target = id
    }
  }
  let sequence = 0
  async function getAlarmList(name: string) {
    const request = ++sequence
    alarmLoading.value = true
    try {
      const native = (await getAutomationMode()) === 'native'
      const options: AlarmOption[] = []
      if (native) {
        do {
          const page = await listRules({ kind: 'alarm_policy', limit: 100, offset: options.length })
          options.push(...page.rules.map(alarmOption))
          if (!page.rules.length || options.length >= page.total) break
        } while (request === sequence)
      } else {
        const result = await warningMessageList({ page: 1, page_size: 10, name })
        if (result.error) throw result.error
        options.push(...(result.data?.list || []))
      }
      if (request === sequence) {
        nativeAlarm.value = native
        rows.value = options
      }
    } catch {
      if (request === sequence) {
        rows.value = []
        window.$message?.error('告警列表加载失败，请刷新后重试')
      }
    } finally {
      if (request === sequence) alarmLoading.value = false
    }
  }
  function alarmOptions(current?: string) {
    return nativeAlarm.value ? selectableAlarms(rows.value, current) : rows.value
  }
  return { popUpVisible, openAlarm, onCreated, newEdit, nativeAlarm, alarmLoading, getAlarmList, alarmOptions }
}
