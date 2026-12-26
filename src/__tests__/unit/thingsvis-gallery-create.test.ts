import { describe, it, expect, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { NMessageProvider } from 'naive-ui'
import { h } from 'vue'
import Preview from '@/views/visualization/thingsvis-preview/index.vue'
import DashboardList from '@/views/visualization/thingsvis-dashboards/index.vue'

const { create, update, push, route } = vi.hoisted(() => ({
  route: { params: {}, query: {} as { id?: string } },
  create: vi.fn().mockResolvedValue({ data: { id: 'test', version: 1 } }),
  update: vi.fn().mockResolvedValue({ data: { id: 'test', version: 2 } }),
  push: vi.fn()
}))
vi.mock('@/service/api/thingsvis', () => ({
  getThingsVisDashboard: async () => ({
    data: {
      id: 'test',
      name: 'Gallery',
      canvasConfig: { mode: 'grid', theme: 'violet' },
      nodes: [{ id: 'gallery-grid-01' }]
    }
  }),
  getThingsVisDashboards: async () => ({ data: { data: [], meta: { total: 0, totalPages: 1 } } }),
  createThingsVisDashboard: create,
  updateThingsVisDashboard: update
}))
vi.mock('@/service/api/dashboard-menu', () => ({}))
vi.mock('@/utils/router/refresh-auth-routes', () => ({}))
vi.mock('@/utils/thingsvis/home-cache', () => ({}))
vi.mock('@/components/thingsvis/gallery/media', () => ({
  loadGalleryMedia: async () => ({ park: '', gate: '', model: '' })
}))
vi.mock('@/views/device/config/MarketPublishEntry.vue', () => ({ default: { render: () => null } }))
vi.mock('@/components/card-grid/index.vue', () => ({ default: { render: () => null } }))
vi.mock('@/hooks/common/router', () => ({ useRouterPush: () => ({ routerPushByKey: push }) }))
vi.mock('vue-router', () => ({ useRoute: () => route }))
vi.mock('@/components/thingsvis/ThingsVisSharedFrame.vue', () => ({ default: { render: () => null } }))
vi.mock('@/components/thingsvis/ThingsVisAppFrame.vue', () => ({
  default: { name: 'Viewer', props: ['schema'], render: () => null }
}))
vi.mock('@/locales', () => ({ $t: (s: string) => s }))

async function click(label: string) {
  const target = Array.from(document.querySelectorAll('button')).find(n => n.textContent?.trim() === label)
  expect(target, label).toBeDefined()
  target!.click()
  await flushPromises()
}

describe('新建看板', () => {
  it('预览切换主题和手机宽度不改写看板', async () => {
    route.query = { id: 'test' }
    const wrapper = mount(Preview)
    await flushPromises()
    const picker = wrapper.get('select')
    expect(picker.findAll('option')).toHaveLength(6)
    await picker.setValue('midnight')
    expect(wrapper.findComponent({ name: 'Viewer' }).props('schema')).toMatchObject({
      canvasConfig: { theme: 'midnight' }
    })
    await wrapper.get('.phone-toggle').trigger('click')
    expect(wrapper.get('.frame-wrap').classes()).toContain('phone')
    expect(update).not.toHaveBeenCalled()
    wrapper.unmount()
  })
  it('切换布局自动命名，写入失败重试只创建一次', async () => {
    route.query = {}
    const app = mount(
      { render: () => h(NMessageProvider, {}, () => h(DashboardList)) },
      {
        attachTo: document.body,
        global: {
          stubs: Object.fromEntries(
            [
              'magnify',
              'alert-circle',
              'chart-box',
              'chart-box-outline',
              'clock-outline',
              'dots-horizontal',
              'pencil-outline',
              'tag-outline'
            ].map(icon => ['icon-mdi:' + icon, true])
          )
        }
      }
    )
    try {
      await flushPromises()
      await click('新建看板')
      await click('组件样式总览')
      const input = document.querySelector<HTMLInputElement>('input[placeholder="请输入看板名称"]')
      expect(input?.value).toBe('组件样式总览 · 网格布局')
      await click('固定布局')
      expect(input?.value).toBe('组件样式总览 · 固定布局')
      update.mockResolvedValueOnce({ error: { message: 'write failed' } })
      await click('generate.create')
      await vi.waitFor(() => expect(update).toHaveBeenCalledTimes(1))
      await click('重试写入')
      await vi.waitFor(() => expect(push).toHaveBeenCalledTimes(1))
      expect(create).toHaveBeenCalledTimes(1)
      expect(update).toHaveBeenCalledTimes(2)
      expect(update).toHaveBeenLastCalledWith(
        'test',
        expect.objectContaining({
          expectedVersion: 1,
          canvasConfig: expect.objectContaining({ mode: 'fixed', theme: 'violet' })
        })
      )
    } finally {
      app.unmount()
    }
  })
})
