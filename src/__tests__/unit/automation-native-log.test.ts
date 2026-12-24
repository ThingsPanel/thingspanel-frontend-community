import { describe, expect, it, vi } from 'vitest'
const mocks = vi.hoisted(() => ({ listRuns: vi.fn(), getRun: vi.fn(), runRule: vi.fn() }))
vi.mock('@/service/api/automation-rules', () => ({
  AutomationApiError: class extends Error {},
  ...mocks,
  createRule: vi.fn(),
  deleteRule: vi.fn(),
  getRule: vi.fn(),
  listRules: vi.fn(),
  setRuleEnabled: vi.fn(),
  updateRule: vi.fn()
}))
vi.mock('@/service/api/automation', () => ({}))
import { sceneActive, sceneLog } from '@/service/api/automation-native'

describe('native execution log evidence', () => {
  it.each(['failed', 'rejected'])('surfaces %s even when the request was accepted', async status => {
    mocks.runRule.mockResolvedValueOnce({ status, reason: '步骤结果未知' })
    const result = await sceneActive('rule-a')
    expect(result.error?.message).toBe('步骤结果未知')
  })

  it('counts a notification handoff as a completed action without claiming delivery', async () => {
    mocks.listRuns.mockResolvedValue({ runs: [{ id: 'run-n', status: 'succeeded' }], total: 1 })
    mocks.getRun.mockResolvedValue({
      id: 'run-n',
      status: 'succeeded',
      steps: [{ kind: 'notify', status: 'handed_off' }]
    })
    const result = await sceneLog({ id: 'rule-n' })
    expect(result.data.list[0].detail).toBe('1/1 步完成，1 条通知已交给通知服务')
  })

  it('loads detail instead of treating a summary as zero steps', async () => {
    mocks.listRuns.mockResolvedValue({ runs: [{ id: 'run-a', status: 'succeeded', steps: null }], total: 1 })
    mocks.getRun.mockResolvedValue({
      id: 'run-a',
      status: 'succeeded',
      steps: [{ kind: 'action', status: 'accepted' }],
      targets: [{ selected: true }]
    })
    const result = await sceneLog({ id: 'rule-a' })
    expect(result.error).toBeNull()
    expect(mocks.getRun).toHaveBeenCalledWith('run-a')
    expect(result.data.list[0].detail).toContain('1/1 步完成')
  })
  it.each(['partial', 'running', 'queued', 'ignored', 'cancelled', 'rejected'])(
    'does not label %s as success or failure',
    async status => {
      mocks.listRuns.mockResolvedValue({ runs: [{ id: 'run-a' }], total: 1 })
      mocks.getRun.mockResolvedValue({ id: 'run-a', status, steps: [], targets: [] })
      const result = await sceneLog({ id: 'rule-a' })
      expect(result.data.list[0].execution_result).toBe(status)
      expect(result.data.list[0].execution_label).toBeTruthy()
    }
  )
})

it('filters alarm linkages on the server before pagination', async () => {
  const { sceneAutomationsGet } = await import('@/service/api/automation-native')
  const { listRules } = await import('@/service/api/automation-rules')
  vi.mocked(listRules).mockResolvedValueOnce({ rules: [], total: 0, limit: 12, offset: 12 })
  await sceneAutomationsGet({ device_id: 'd1', has_alarm_step: true, page: 2, page_size: 12 })
  expect(listRules).toHaveBeenCalledWith(
    expect.objectContaining({ kind: 'automation', device_id: 'd1', has_alarm_step: true, limit: 12, offset: 12 })
  )
})
