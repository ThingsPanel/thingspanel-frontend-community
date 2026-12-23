import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, expect, it, vi } from 'vitest'
import Dashboard from '@/views/resource-hub/dashboard/index.vue'

const fixture = vi.hoisted(() => ({
  role: 'TENANT_ADMIN',
  deviceMenu: true,
  load: vi.fn()
}))
vi.mock('@/store/modules/auth', () => ({ useAuthStore: () => ({ userInfo: { roles: [fixture.role] } }) }))
vi.mock('vue-router', () => ({
  useRoute: () => ({ query: { tab: 'resources' } }),
  useRouter: () => ({ hasRoute: (name: string) => name === 'device_config' && fixture.deviceMenu })
}))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ locale: { value: 'zh-CN' } }) }))
vi.mock('@/locales', () => ({ $t: (key: string) => key }))
vi.mock('@/service/api/market-bundle', () => ({ getInstalledBundles: fixture.load }))
vi.mock('@/views/visualization/thingsvis-template/index.vue', () => ({ default: {} }))
vi.mock('@/views/device/market/MarketBrowse.vue', () => ({
  default: { template: '<div><slot name="records" /></div>' }
}))

vi.mock('naive-ui', () => ({
  NModal: { template: '<div><slot /></div>' },
  NDataTable: { name: 'NDataTable', props: ['remote', 'pagination', 'columns'], template: '<div />' },
  NButton: { template: '<button><slot /></button>' },
  NEmpty: { props: ['description'], template: '<div>{{ description }}</div>' },
  NIcon: { template: '<i />' },
  NTag: {},
  NSpace: {},
  NTooltip: {},
  NDropdown: {}
}))

function openDashboard() {
  return mount(Dashboard, { global: { mocks: { $t: (key: string) => key } } })
}

beforeEach(() => {
  fixture.load.mockReset()
  fixture.role = 'TENANT_ADMIN'
  fixture.deviceMenu = true
})

it.each([
  ['SYS_ADMIN', true],
  ['TENANT_USER', true],
  ['TENANT_ADMIN', false]
] as const)('does not expose tenant installation records for role %s with device menu %s', (role, menu) => {
  fixture.role = role
  fixture.deviceMenu = menu
  const page = openDashboard()
  expect(page.find('button').exists()).toBe(false)
  expect(fixture.load).not.toHaveBeenCalled()
  page.unmount()
})

it('loads installation records on demand with server pagination and no guessed bindings', async () => {
  fixture.load.mockResolvedValue({ data: { list: [{ installationId: 'a' }], total: 21 } })
  const page = openDashboard()
  expect(fixture.load).not.toHaveBeenCalled()
  await page.get('button').trigger('click')
  await flushPromises()
  expect(fixture.load).toHaveBeenCalledWith({ page: 1, page_size: 10 })
  const table = page.getComponent({ name: 'NDataTable' })
  expect(table.props('pagination')).toMatchObject({ itemCount: 21 })
  expect(table.props('columns').map((column: { key: string }) => column.key)).toEqual([
    'bundleName',
    'version',
    'status',
    'installedAt'
  ])
  table.vm.$emit('update:page', 2)
  expect(fixture.load).toHaveBeenCalledWith({ page: 2, page_size: 10 })
  page.unmount()
})

it('distinguishes failed queries from an empty ledger', async () => {
  fixture.load.mockResolvedValueOnce({ error: { code: 403 } }).mockResolvedValueOnce({ data: { list: [], total: 0 } })
  const page = openDashboard()
  await page.get('button').trigger('click')
  await flushPromises()
  expect(page.text()).toContain('common.loadFailed')
  expect(page.text()).not.toContain('market.install.noInstalled')
  await page.get('.header-right button').trigger('click')
  await flushPromises()
  expect(page.text()).toContain('market.install.noInstalled')
  page.unmount()
})
