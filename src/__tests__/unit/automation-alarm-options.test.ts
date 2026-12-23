import { expect, it, vi } from 'vitest'
import { useAlarmOptions } from '../../views/automation/modules/use-alarm-options'

vi.mock('@/service/api/alarm', () => ({ warningMessageList: vi.fn() }))
vi.mock('@/service/api/automation-runtime', () => ({ getAutomationMode: async () => 'native' }))
vi.mock('@/service/api/automation-rules', () => ({
  listRules: async ({ offset }: { offset: number }) => ({
    total: 2,
    rules: [{
      id: offset ? 'created' : 'old',
      name: '同名',
      enabled: Boolean(offset),
      definition: { alarm: { sources: ['event'], allowed_sources: ['automation'] } }
    }]
  })
}))

it('分页查找新建告警并按 ID 回填，取消或禁用时保留原值', async () => {
  const form = useAlarmOptions()
  const action = { action_target: 'old' }
  form.openAlarm(action)
  await form.newEdit()
  expect(action.action_target).toBe('old')
  expect(form.alarmOptions('old')[1].disabled).toBe(true)
  form.openAlarm(action)
  form.onCreated('created')
  await form.newEdit()
  expect(action.action_target).toBe('created')
  form.openAlarm(action)
  form.onCreated('old')
  await form.newEdit()
  expect(action.action_target).toBe('created')
})
