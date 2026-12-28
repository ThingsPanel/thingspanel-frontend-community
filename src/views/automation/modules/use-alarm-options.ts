import { ref } from 'vue'
import { listRules } from '@/service/api/automation-rules'
import { alarmOption, selectableAlarms, type AlarmOption } from './alarm-options'

export function useAlarmOptions() {
  const rows = ref<AlarmOption[]>([])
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
    await getAlarmList()
    if (target && id && rows.value.some(row => row.id === id && !row.disabled)) {
      target.action_target = id
    }
  }
  let sequence = 0
  async function getAlarmList() {
    const request = ++sequence
    alarmLoading.value = true
    try {
      const options: AlarmOption[] = []
      let total: number
      do {
        const page = await listRules({ kind: 'alarm_policy', limit: 100, offset: options.length })
        if (request !== sequence) return
        options.push(...page.rules.map(alarmOption))
        total = page.total
        if (!page.rules.length && options.length < total) throw new Error('告警列表未完整加载')
      } while (options.length < total)
      rows.value = options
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
    return selectableAlarms(rows.value, current)
  }
  return { popUpVisible, openAlarm, onCreated, newEdit, alarmLoading, getAlarmList, alarmOptions }
}
