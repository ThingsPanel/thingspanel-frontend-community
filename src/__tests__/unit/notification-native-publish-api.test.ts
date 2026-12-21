import { expect, it, vi } from 'vitest'
import { getNativeNotificationGroupPublishStatus, publishNativeNotificationGroup } from '@/service/api/notification'

const { send } = vi.hoisted(() => ({ send: vi.fn() }))
vi.mock('@/service/api/notification-v2', () => ({ notificationRequest: send }))
vi.mock('@/service/request', () => ({ request: {} }))

const path = '/api/v2/notification-policy-publications'
const publication = {
  nativeGroupId: 'group',
  groupRevision: 4,
  routeVersion: 1,
  effectiveGroupRevision: 4,
  published: true,
  ready: true
}
const body = { operation: 'publish' as const, nativeGroupId: 'group', groupRevision: 4, expectedRouteVersion: 0 }

it('reads the publication without a community alias', async () => {
  send.mockResolvedValueOnce(publication)
  expect(await getNativeNotificationGroupPublishStatus('group')).toEqual(publication)
  expect(send).toHaveBeenCalledWith(path + '?nativeGroupId=group')
})
it('uses a stable key for each publication and stop', async () => {
  send.mockResolvedValueOnce(publication)
  await publishNativeNotificationGroup(body, 'publish-key')
  expect(send).toHaveBeenCalledWith(path, { method: 'POST', body, idempotencyKey: 'publish-key' })
  const stop = { operation: 'unpublish' as const, nativeGroupId: 'group', expectedRouteVersion: 1 }
  send.mockResolvedValueOnce({
    ...publication,
    published: false,
    ready: false,
    routeVersion: 2,
    effectiveGroupRevision: 0
  })
  await publishNativeNotificationGroup(stop, 'disable-key')
  expect(send).toHaveBeenCalledWith(path, { method: 'POST', body: stop, idempotencyKey: 'disable-key' })
})
it.each([
  { nativeGroupId: 'other' },
  { routeVersion: 5 },
  { effectiveGroupRevision: 9 },
  { published: false },
  { groupRevision: 8, effectiveGroupRevision: 8 }
])('rejects stale or unrelated confirmation %o', async patch => {
  send.mockResolvedValueOnce({ ...publication, ...patch })
  await expect(publishNativeNotificationGroup(body, 'publish-key')).rejects.toThrow(
    'Invalid notification publication status.'
  )
})
