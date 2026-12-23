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

it('shows historical failures separately from current checks and explains the 15-minute window', async () => {
  get.mockResolvedValueOnce({
    data: {
      status: 'ok',
      checked_at: '2026-12-23T00:00:00Z',
      checks: [{ key: 'ingress', status: 'ok', reason: '当前接入正常', value: 0 }],
      history: [{ key: 'ingress', status: 'warning', reason: '历史接入失败', value: 3, unit: '条' }]
    }
  })
  const stubs = Object.fromEntries(
    ['NButton', 'NAlert', 'NGrid', 'NGi', 'NCard', 'NTag'].map(name => [name, { template: '<div><slot /></div>' }])
  )
  const page = mount(SystemHealth, { global: { stubs } })
  try {
    await flushPromises()
    expect(page.text()).toContain('当前接入正常')
    expect(page.text()).toContain('需关注 · 3 条')
    expect(page.text()).toContain('请核对上报内容和解析脚本')
    expect(page.text()).toContain('已超过 15 分钟，不计入总体状态')
    expect(page.text()).toContain('总体状态：正常')
  } finally {
    page.unmount()
  }
})

it('does not claim historical failures when an older response has no history field', async () => {
  get.mockResolvedValueOnce({
    data: {
      status: 'ok',
      checked_at: '2026-12-23T00:00:00Z',
      checks: [{ key: 'mqtt', status: 'ok', reason: '连接正常' }]
    }
  })
  const stubs = Object.fromEntries(
    ['NButton', 'NAlert', 'NGrid', 'NGi', 'NCard', 'NTag'].map(name => [name, { template: '<div><slot /></div>' }])
  )
  const page = mount(SystemHealth, { global: { stubs } })
  try {
    await flushPromises()
    expect(page.text()).toContain('连接正常')
    expect(page.text()).not.toContain('历史失败')
  } finally {
    page.unmount()
  }
})
