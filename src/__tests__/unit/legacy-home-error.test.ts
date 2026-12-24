import { flushPromises, mount } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import Home from '@/views/home/index.vue'

const api = vi.hoisted(() => ({ get: vi.fn() }))
vi.mock('@/service/request', () => ({ request: api }))
vi.mock('@/service/api', () => import('@/service/api/auth'))
vi.mock('@/service/api/thingsvis', () => ({ getThingsVisHomeDashboard: async () => ({ data: { data: null } }) }))
vi.mock('@/utils/thingsvis/home-cache', () => ({
  readThingsVisHomeCache: () => null,
  writeThingsVisHomeCache: vi.fn()
}))
vi.mock('@/utils/thingsvis/space', () => ({ isSysAdminUser: () => false }))
vi.mock('@/store/modules/auth', () => ({ useAuthStore: () => ({ userInfo: {} }) }))
vi.mock('@/components/thingsvis/ThingsVisAppFrame.vue', () => ({ default: {} }))
vi.mock('@/utils/storage', () => ({ localStg: { get: vi.fn() } }))
vi.mock('@/utils/websocketUtil', () => ({
  useWebsocketUtil: () => ({ closeAllSockets: vi.fn(), updateComponentsData: vi.fn() })
}))
vi.mock('@/router', () => ({ router: {} }))
vi.mock('@/locales', () => ({ $t: (key: string) => key }))

it('shows the home failure state instead of leaving a blank page after a rejected legacy GET', async () => {
  api.get.mockRejectedValueOnce({ data: null, error: { status: 500 } })
  const wrapper = mount(Home, {
    global: {
      stubs: { NResult: { props: ['title'], template: '<div>{{ title }}</div>' }, NButton: true, NCountdown: true }
    }
  })
  await flushPromises()
  expect(api.get).toHaveBeenCalledTimes(1)
  expect(api.get).toHaveBeenCalledWith('/board/home', expect.objectContaining({ 'axios-retry': { retries: 0 } }))
  expect(wrapper.text()).toContain('custom.home.title')
  wrapper.unmount()
})
