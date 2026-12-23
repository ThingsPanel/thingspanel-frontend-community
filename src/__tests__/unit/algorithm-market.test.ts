import { flushPromises, mount } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import AlgorithmMarket from '@/views/resource-hub/algorithms/index.vue'

const userInfo = vi.hoisted(() => ({ authority: 'TENANT_ADMIN', tenant_id: 'tenant-1' }))
vi.mock('@/store/modules/auth', () => ({ useAuthStore: () => ({ userInfo }) }))
const api = vi.hoisted(() => ({
  listAlgorithms: vi.fn(),
  installAlgorithm: vi.fn(),
  uninstallAlgorithm: vi.fn()
}))
vi.mock('@/service/api/algorithm', () => api)
vi.mock('@/components/ResourceHubNav.vue', () => ({ default: { template: '<div />' } }))
vi.mock('vue-router', () => ({ useRoute: () => ({ query: { tab: 'resources' } }), useRouter: () => ({}) }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ locale: { value: 'zh-cn' } }) }))
vi.mock('naive-ui', async original => ({
  ...(await original<typeof import('naive-ui')>()),
  useMessage: () => ({ success: vi.fn(), error: vi.fn() })
}))
const catalog = (installed: boolean) => ({
  data: [
    { id: 'trend', name: '线性趋势预测', installed, enterprise: false },
    { id: 'predictive-maintenance', name: '预测性维护', installed: false, enterprise: true }
  ]
})
it('only installs a community algorithm and verifies the returned inventory', async () => {
  api.listAlgorithms.mockResolvedValueOnce(catalog(false)).mockResolvedValueOnce(catalog(true))
  api.installAlgorithm.mockResolvedValue({ error: null })
  const page = mount(AlgorithmMarket)
  await flushPromises()
  const buttons = page.findAll('button').filter(button => button.text() === '一键安装')
  expect(buttons).toHaveLength(1)
  expect(page.text()).toContain('收费')
  await buttons[0].trigger('click')
  await flushPromises()
  expect(api.installAlgorithm).toHaveBeenCalledWith('trend')
  expect(page.text()).toContain('已安装')
  expect(page.text()).toContain('去配置')
  expect(api.listAlgorithms).toHaveBeenCalledTimes(2)
  page.unmount()
})
it('does not mark a rejected installation as installed', async () => {
  api.listAlgorithms.mockResolvedValue(catalog(false))
  api.installAlgorithm.mockResolvedValue({ error: new Error() })
  const page = mount(AlgorithmMarket)
  await flushPromises()
  await page
    .findAll('button')
    .find(button => button.text() === '一键安装')!
    .trigger('click')
  await flushPromises()
  expect(page.text()).not.toContain('已安装')
  expect(page.text()).toContain('一键安装')
  page.unmount()
})

it('guides a platform administrator without a tenant before requesting the tenant catalog', async () => {
  api.listAlgorithms.mockClear()
  userInfo.authority = 'SYS_ADMIN'
  userInfo.tenant_id = ''
  const page = mount(AlgorithmMarket)
  await flushPromises()
  expect(api.listAlgorithms).not.toHaveBeenCalled()
  expect(page.text()).toContain('前往租户管理')
  page.unmount()
})
