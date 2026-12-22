import { mount } from '@vue/test-utils'
import { NDropdown } from 'naive-ui'
import { describe, expect, it, vi } from 'vitest'
import DeviceActions from '@/views/device/shared/DeviceActions.vue'

vi.mock('@/locales', () => ({ $t: (key: string) => key }))

describe('device action menu', () => {
  it('offers copy only for templates and blocks actions while deleting', async () => {
    const wrapper = mount(DeviceActions, { props: { name: 'Sensor' } })
    const menu = wrapper.getComponent(NDropdown)
    const keys = () => menu.props('options')?.map(item => item.key)
    expect(keys()).toEqual(['edit', 'divider', 'remove'])
    expect(wrapper.get('button').attributes('aria-label')).toContain('Sensor')
    menu.vm.$emit('select', 'copy')
    expect(wrapper.emitted('copy')).toBeUndefined()
    await wrapper.setProps({ allowCopy: true })
    expect(keys()).toEqual(['edit', 'copy', 'divider', 'remove'])
    menu.vm.$emit('select', 'copy')
    menu.vm.$emit('select', 'edit')
    expect(wrapper.emitted('copy')).toHaveLength(1)
    expect(wrapper.emitted('edit')).toHaveLength(1)
    await wrapper.setProps({ busy: true })
    menu.vm.$emit('select', 'remove')
    expect(wrapper.emitted('remove')).toBeUndefined()
    wrapper.unmount()
  })
})
