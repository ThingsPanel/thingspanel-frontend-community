import { beforeEach, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

const config = vi.hoisted(() => ({ otherBaseURL: { demo: '' } }))
vi.mock('~/env.config', () => ({ createServiceConfig: () => config }))
vi.mock('@/utils/storage', () => ({ localStg: { set: vi.fn() } }))
vi.mock('@/service/api/setting', () => ({
  fetchThemeSetting: async () => ({ data: { list: [{ logo_loading: './loading.png' }] } })
}))

beforeEach(() => {
  vi.resetModules()
  setActivePinia(createPinia())
})

it.each([
  ['/tp/api/v1', window.location.origin],
  ['', window.location.origin],
  ['https://api.example.org/api/v1', 'https://api.example.org']
])('loads theme assets with backend URL %s', async (demo, origin) => {
  config.otherBaseURL.demo = demo
  const { useSysSettingStore } = await import('@/store/modules/sys-setting')
  const store = useSysSettingStore()
  await store.initSysSetting()
  expect(store.logo_loading).toBe(origin + '/loading.png')
})
