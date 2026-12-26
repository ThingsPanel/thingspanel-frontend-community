import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import ModelImpact from '../../../packages/device-foundation/src/ModelImpact.vue'

const preview = {
  templateName: '温湿度模板', before: { modelId: 'a', publishedRevision: 1 },
  after: { modelId: 'a', publishedRevision: 2 }, deviceCount: 25,
  devices: [{ id: 'd1', displayName: '一车间温度' }]
}
vi.mock('naive-ui', () => ({
  NModal: { props: ['show'], template: '<div v-if="show"><slot/><slot name="footer"/></div>' },
  NAlert: { template: '<div><slot/></div>' },
  NSpace: { template: '<div><slot/></div>' },
  NButton: { template: '<button><slot/></button>' }
}))
function page(locale = 'zh-CN') {
  return mount(ModelImpact, { props: { locale } })
}
describe('model change explicit confirmation', () => {
  it('shows actual server total and cancellation does not authorize save', async () => {
    const wrapper = page()
    const result = wrapper.vm.confirm(preview)
    await nextTick()
    expect(wrapper.text()).toContain('25 台')
    expect(wrapper.text()).toContain('仅展示前 1 台')
    await wrapper.findAll('button')[0].trigger('click')
    expect(await result).toBe(false)
    wrapper.unmount()
  })
  it('renders English from the same shared component', async () => {
    const wrapper = page('en-US')
    const result = wrapper.vm.confirm(preview)
    await nextTick()
    expect(wrapper.text()).toContain('Currently bound devices: 25')
    expect(wrapper.text()).toContain('Showing first 1 of 25 devices.')
    expect(wrapper.text()).toContain('Confirm change and save')
    wrapper.unmount()
    expect(await result).toBe(false)
  })
  it('authorizes only the explicit confirmation button', async () => {
    const wrapper = page()
    const result = wrapper.vm.confirm(preview)
    await nextTick()
    await wrapper.findAll('button')[1].trigger('click')
    expect(await result).toBe(true)
    wrapper.unmount()
  })
  it('unmount and replacing a pending preview cancel the old decision', async () => {
    const wrapper = page()
    const first = wrapper.vm.confirm(preview)
    const second = wrapper.vm.confirm({ ...preview, deviceCount: 26 })
    expect(await first).toBe(false)
    wrapper.unmount()
    expect(await second).toBe(false)
  })
})
