import { flushPromises, mount } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import SystemHealth from '@/views/management/setting/components/system-health.vue'

const get = vi.hoisted(() => vi.fn())
vi.mock('@/service/request', () => ({ request: { get } }))

it('clears the last healthy sample when polling fails and stops on unmount', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
  get
    .mockResolvedValueOnce({
      data: {
        status: 'ok',
        checked_at: '2026-12-23T00:00:00Z',
        checks: [{ key: 'mqtt', status: 'ok', reason: '连接成功' }]
      }
    })
    .mockRejectedValueOnce(new Error('offline'))
  const stubs = Object.fromEntries(
    ['NButton', 'NAlert', 'NGrid', 'NGi', 'NCard', 'NTag'].map(name => [name, { template: '<div><slot /></div>' }])
  )
  const page = mount(SystemHealth, { global: { stubs } })
  try {
    await flushPromises()
    expect(page.text()).toContain('连接成功')
    await vi.advanceTimersByTimeAsync(30000)
    await flushPromises()
    expect(page.text()).toContain('无法读取系统健康状态')
    expect(page.text()).not.toContain('连接成功')
  } finally {
    page.unmount()
    vi.advanceTimersByTime(30000)
    vi.useRealTimers()
  }
  expect(get).toHaveBeenCalledTimes(2)
})
