import { mount } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import LocalApplications from '@/views/resource-hub/LocalApplications.vue'

const routes = vi.hoisted(() => ({
  managingNodeRed: true,
  updatingNodeRed: false,
  nodeRed: undefined as undefined | { state: string; managed: boolean; canManage: boolean },
  syncNodeRed: vi.fn()
}))
vi.mock('@/store/modules/route', () => ({ useRouteStore: () => routes }))
vi.mock('@/store/modules/app', () => ({ useAppStore: () => ({ locale: 'zh-CN' }) }))

vi.mock('naive-ui', () => ({
  NModal: { template: '<section><slot /></section>' },
  NButton: { template: '<button><slot /></button>' },
  NPopconfirm: { template: '<span />' }
}))

function openDialog() {
  return mount(LocalApplications)
}

it('distinguishes a status failure from denial and retries only the status read', async () => {
  routes.updatingNodeRed = false
  routes.nodeRed = undefined
  const failed = openDialog()
  expect(failed.text()).toContain('无法读取')
  await failed.get('button').trigger('click')
  expect(routes.syncNodeRed).toHaveBeenCalledWith()
  failed.unmount()
  routes.nodeRed = { managed: true, state: 'uninstalled', canManage: false }
  const denied = openDialog()
  expect(denied.text()).toContain('没有 Node-RED 管理权限')
  expect(denied.text()).not.toContain('一键安装')
  denied.unmount()
})

it('shows the install action only after a permitted status is available', () => {
  routes.nodeRed = { managed: true, state: 'uninstalled', canManage: true }
  routes.updatingNodeRed = true
  const loading = openDialog()
  expect(loading.text()).toContain('正在检查')
  expect(loading.text()).not.toContain('一键安装')
  loading.unmount()
  routes.updatingNodeRed = false
  const ready = openDialog()
  expect(ready.text()).toContain('一键安装')
  expect(routes.syncNodeRed).not.toHaveBeenCalled()
  ready.unmount()
})
