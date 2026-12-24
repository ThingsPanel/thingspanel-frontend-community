import { beforeEach, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

const theme = vi.hoisted(() => vi.fn())
const config = vi.hoisted(() => ({ otherBaseURL: { demo: '' } }))
vi.mock('~/env.config', () => ({ createServiceConfig: () => config }))
vi.mock('@/utils/storage', () => ({ localStg: { set: vi.fn() } }))
vi.mock('@/service/api/setting', () => ({
  fetchThemeSetting: theme
}))

beforeEach(() => {
  vi.resetModules()
  theme.mockResolvedValue({ data: { list: [{ logo_loading: './loading.png' }] } })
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

it('keeps the current theme when the startup request rejects', async () => {
  theme.mockRejectedValueOnce({ data: null, error: { status: 200, data: { code: 101001 } } })
  const { useSysSettingStore } = await import('@/store/modules/sys-setting')
  const store = useSysSettingStore()
  store.system_name = 'Example'
  await store.initSysSetting()
  expect(store.system_name).toBe('Example')
  expect(theme).toHaveBeenCalledTimes(1)
})
