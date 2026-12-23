import { expect, it, vi } from 'vitest'
import { getNotificationDefaultPolicy, putNotificationDefaultPolicy } from '@/service/api/notification'

const { send } = vi.hoisted(() => ({ send: vi.fn() }))
vi.mock('@/service/api/notification-v2', () => ({ notificationRequest: send }))
vi.mock('@/service/request', () => ({ request: {} }))

it('reads and clears the native default with optimistic concurrency', async () => {
  const { signal } = new AbortController()
  const body = { nativeGroupId: '', expectedVersion: 7 }
  const view = { version: 8, selected: null, availablePolicies: [] }
  send.mockResolvedValue(view)
  await getNotificationDefaultPolicy(signal)
  expect(send).toHaveBeenCalledWith('/api/v2/notification-default-policy', { signal })
  expect((await putNotificationDefaultPolicy(body, signal)).data).toEqual(view)
  expect(send).toHaveBeenCalledWith('/api/v2/notification-default-policy', { method: 'PUT', body, signal })
})
