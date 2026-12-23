import { h, nextTick } from 'vue'
import { mount, flushPromises } from '@vue/test-utils'
import { NMessageProvider } from 'naive-ui'
import { it, expect, vi } from 'vitest'
import Templates from '@/views/notification-live/Templates.vue'
import { notificationRequest } from '@/service/api/notification-v2'
import { templateApi } from '@/views/notification-live/template-api'

vi.mock('@/service/api/notification-v2', () => ({
  notificationRequest: vi.fn(),
  getNotificationUiCapabilities: () => ({ canManage: true, canManageAccounts: false }),
  notificationV2: { createIdempotencyKey: () => 'test-key' },
  registerNotificationSessionCleanup: () => () => {}
}))
const root = '/api/v2/notification-templates'
const request = vi.mocked(notificationRequest)
const row = {
  id: 'abc',
  name: '提醒',
  version: 3,
  revision: 1,
  state: 'draft',
  channel: 'email',
  eventType: 'alarm',
  title: '{{subject}}',
  text: '{{text}}'
} as const

it('sends optimistic version and selected channel for publication, no content mutation', async () => {
  request.mockReset()
  await templateApi.publish(row, 'publish-1')
  expect(request).toHaveBeenCalledWith(root + '/abc/versions', {
    method: 'POST',
    body: { expectedVersion: 3, channel: 'email' },
    idempotencyKey: 'publish-1'
  })
  const signal = new AbortController().signal
  await templateApi.versions(row.id, 2, signal)
  expect(request).toHaveBeenCalledWith(root + '/abc/versions?page=2&pageSize=10', { signal })
})

it('renders the tenant list, previews only on the server and cancels without writing', async () => {
  request.mockReset()
  request.mockImplementation(async (path: string) => {
    if (path === root + '/variables') return { alarm: { variables: ['subject', 'text', 'alarmId', 'alarmKind'] } }
    if (path === root + '/preview') return { title: '脱敏告警', text: '示例内容', queued: 0 }
    return { items: [row], total: 1 }
  })
  const app = mount(NMessageProvider, { slots: { default: () => h(Templates) }, attachTo: document.body })
  const click = async (text: string) => {
    const el = Array.from(document.querySelectorAll('button')).find(b => b.textContent?.trim() === text)
    expect(el).toBeTruthy()
    el!.click()
    await nextTick()
    await flushPromises()
  }
  try {
    await flushPromises()
    expect(app.text()).toContain('提醒')
    await click('编辑')
    await vi.waitFor(() => expect(document.body.textContent).toContain('示例内容'), { timeout: 2500 })
    expect(document.body.textContent).toContain('alarmId')
    await click('取消')
    expect(request.mock.calls.filter(([, options]) => options?.method === 'POST').map(([path]) => path)).toEqual([
      root + '/preview'
    ])
    expect(request.mock.calls.some(([, options]) => options?.method === 'PUT')).toBe(false)
  } finally {
    app.unmount()
  }
})
