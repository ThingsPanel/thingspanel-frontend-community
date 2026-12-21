import { it, expect, vi } from 'vitest'
import { mode, policyBody, requestPolicy, type Policy } from '@/views/notification-live/PolicyApi'
import { notificationRequest } from '@/service/api/notification-v2'
vi.mock('@/service/api/notification-v2', () => ({
  notificationRequest: vi.fn(),
  notificationV2: { createIdempotencyKey: () => 'key' }
}))
const legacy = {
  bindingId: 'old',
  instanceId: 'i',
  recipientSource: { kind: 'member', userId: 'u', contactField: 'email' },
  contentBinding: { kind: 'text', title: 't', text: 'body' }
} as const
const refItem = {
  bindingId: 'b',
  instanceId: 'i',
  recipientSource: { kind: 'recipientGroup', recipientGroupId: 'rg' },
  contentBinding: { kind: 'templateVersion', templateVersionId: 'tv' }
} as const
const p: Policy = {
  migrationState: 'native',
  id: 'a',
  version: 3,
  revision: 2,
  name: 'A',
  enabled: true,
  bindings: [legacy]
}
it('guards legacy editor and future formats', () => {
  expect(mode(p)).toBe('standard')
  expect(mode({ ...p, bindings: [legacy, refItem] })).toBe('references')
  expect(mode({ ...p, bindings: [] })).toBe('locked')
  expect(mode({ ...p, bindingVersion: 3 })).toBe('locked')
  expect(mode(JSON.parse(JSON.stringify(p).replace('member', 'future')))).toBe('locked')
})
it('preserves original legacy rows and pins version on update', () => {
  expect(policyBody(' A ', { enabled: true, expectedRouteVersion: 4 }, [legacy, refItem], 3)).toEqual({
    name: 'A',
    enabled: true,
    bindings: [legacy, refItem],
    expectedRouteVersion: 4,
    expectedVersion: 3
  })
  expect(() => policyBody('A', { enabled: true, expectedRouteVersion: 4 }, [{ ...refItem, instanceId: '' }])).toThrow()
})
it('only calls preview', async () => {
  const body = { event: { sourceType: 'alarm' }, bindings: [refItem] }
  await requestPolicy('/preview', { method: 'POST', body })
  expect(notificationRequest).toHaveBeenCalledTimes(1)
  expect(notificationRequest).toHaveBeenCalledWith('/api/v2/notification-groups/preview', { method: 'POST', body })
})

import { mount, flushPromises } from '@vue/test-utils'
import PolicyEditor from '@/views/notification-live/PolicyEditor.vue'
it.each(['direct', 'alarm'])('previews %s and saves the original pinned revision separately', async eventType => {
  const api = vi.mocked(notificationRequest)
  api
    .mockResolvedValueOnce({ ...p, bindings: [refItem] })
    .mockResolvedValueOnce({ items: [] })
    .mockResolvedValueOnce({ items: [{ id: 't', state: 'published' }], total: 1 })
    .mockResolvedValueOnce({ items: [{ templateVersionId: 'tv', eventType }], total: 1 })
    .mockResolvedValueOnce({ status: 'ready', targetCount: 2, queued: 0, unchecked: ['routePublication'] })
    .mockResolvedValueOnce(p)
  const w = mount(PolicyEditor, {
    props: { id: 'a', instances: [], manage: true, state: { enabled: true, expectedRouteVersion: 4 } }
  })
  await flushPromises()
  async function click(label: string) {
    Array.from(document.querySelectorAll('button'))
      .find(b => b.textContent?.includes(label))!
      .click()
    await flushPromises()
  }
  await click('预览消息')
  expect(document.body.textContent).toContain('2 个目标')
  expect(w.emitted('saved')).toBeUndefined()
  expect(api).toHaveBeenCalledTimes(5)
  expect(api.mock.calls[4][1]?.body).toMatchObject({ event: { sourceType: eventType }, bindings: [refItem] })
  await click('保存')
  expect(api).toHaveBeenLastCalledWith(
    '/api/v2/notification-groups/a',
    expect.objectContaining({
      method: 'PUT',
      body: { name: 'A', enabled: true, bindings: [refItem], expectedVersion: 3, expectedRouteVersion: 4 },
      idempotencyKey: 'key'
    })
  )
  expect(w.emitted('saved')).toEqual([[]])
  w.unmount()
})

it('blocks mixed policy preview, save and publication', async () => {
  const api = vi.mocked(notificationRequest)
  api
    .mockResolvedValueOnce({
      ...p,
      bindings: [
        refItem,
        { ...refItem, bindingId: 'other', contentBinding: { kind: 'templateVersion', templateVersionId: 'tv2' } }
      ]
    })
    .mockResolvedValueOnce({ items: [] })
    .mockResolvedValueOnce({ items: [{ id: 't' }], total: 1 })
    .mockResolvedValueOnce({
      items: [
        { templateVersionId: 'tv', eventType: 'alarm' },
        { templateVersionId: 'tv2', eventType: 'direct' }
      ],
      total: 2
    })
  const w = mount(PolicyEditor, {
    props: { id: 'a', instances: [], manage: true, state: { enabled: true, expectedRouteVersion: 4 } }
  })
  await flushPromises()
  expect(document.body.textContent).toContain('不能混用')
  for (const label of ['预览消息', '保存'])
    expect(Array.from(document.querySelectorAll('button')).find(b => b.textContent?.includes(label))?.disabled).toBe(
      true
    )
  expect(api).toHaveBeenCalledTimes(4)
  w.unmount()
})
