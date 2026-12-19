import { expect, it, vi, beforeEach } from 'vitest'
import { quickAttempt } from '@/views/notification-live/quick-policy'
const { call } = vi.hoisted(() => ({ call: vi.fn() }))
vi.mock('@/service/api/notification-v2', () => ({
  notificationRequest: call,
  notificationV2: { createIdempotencyKey: () => crypto.randomUUID() }
}))
const input = { name: '雨量', email: 'team@example.test', instanceId: 'mail', source: 'alarm' as const }
beforeEach(() => {
  call.mockReset().mockImplementation(async (url: string) => {
    if (url.endsWith('preview')) return { status: 'ready', targetCount: 1, queued: 0 }
    if (url.endsWith('versions')) return { templateVersionId: 'v1' }
    return { id: url.split('-').pop(), version: 1 }
  })
})
it('reuses all resource keys after an uncertain write and never sends a message', async () => {
  const run = quickAttempt(input)
  await run(() => true)
  const writes = call.mock.calls.slice()
  await run(() => true)
  expect(writes).toHaveLength(6)
  expect(call.mock.calls.slice(6)).toEqual(writes)
  expect(writes.map(([url]) => url)).toEqual([
    '/api/v2/notification-contacts',
    '/api/v2/notification-recipient-groups',
    '/api/v2/notification-templates',
    '/api/v2/notification-templates/templates/versions',
    '/api/v2/notification-groups/preview',
    '/api/v2/notification-groups'
  ])
  expect(writes[5][1].body.bindings[0].contentBinding.templateVersionId).toBe('v1')
})
it('uses an existing group without creating contacts and selects direct event content', async () => {
  await quickAttempt({ ...input, source: 'direct', recipientGroupId: 'night' })(() => true)
  expect(call).toHaveBeenCalledTimes(4)
  expect(call.mock.calls[0][1].body.eventType).toBe('direct')
  expect(call.mock.calls[3][1].body.bindings[0].recipientSource.recipientGroupId).toBe('night')
})
it('stops on a session switch or blocked preview', async () => {
  await expect(quickAttempt(input)(() => false)).rejects.toThrow('会话已切换')
  expect(call).not.toHaveBeenCalled()
  call
    .mockResolvedValueOnce({ id: 'template', version: 1 })
    .mockResolvedValueOnce({ templateVersionId: 'v1' })
    .mockResolvedValueOnce({ status: 'blocked', queued: 0 })
  await expect(quickAttempt({ ...input, recipientGroupId: 'night' })(() => true)).rejects.toThrow('预演未通过')
  expect(call).toHaveBeenCalledTimes(3)
})
