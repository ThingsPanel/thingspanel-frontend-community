import { describe, expect, it, vi } from 'vitest'
import { initialRegistrationGroups, loadRegistrationGroups, registrationGroupOptions, registrationGroupMessages } from '../../../packages/device-foundation/src/groups'

describe('new device registration groups', () => {
  it('sends explicit empty groups and copies a deduplicated selection', () => {
    expect(initialRegistrationGroups()).toEqual([])
    const selected = ['a', 'b', 'a']
    const payload = initialRegistrationGroups(selected)
    selected.push('c')
    expect(payload).toEqual(['a', 'b'])
  })
  it('enforces the 100 unique groups limit and localizes validation', () => {
    const ids = Array.from({ length: 100 }, (_, i) => String(i))
    expect(initialRegistrationGroups([...ids, ids[0]])).toHaveLength(100)
    expect(() => initialRegistrationGroups([...ids, 'extra'], 'en-US')).toThrow('Select no more than 100 groups.')
    expect(registrationGroupMessages('en-US').retry).toBe('Retry loading groups')
  })
  it('rejects invalid IDs rather than silently changing the assignment', () => {
    expect(() => initialRegistrationGroups([''])).toThrow()
    expect(() => initialRegistrationGroups([null] as unknown as string[])).toThrow()
  })
  it('loads all authorized pages and disambiguates group paths', async () => {
    const list = vi.fn()
      .mockResolvedValueOnce({ items: [{ id: 'a', name: '设备' }], total: 101 })
      .mockResolvedValueOnce({ items: [{ id: 'b', name: '设备', path: [{ id: 'x', name: '车间' }, { id: 'b', name: '设备' }] }], total: 101 })
    const options = registrationGroupOptions(await loadRegistrationGroups(list))
    expect(list.mock.calls).toEqual([[{ page: 1, pageSize: 100 }], [{ page: 2, pageSize: 100 }]])
    expect(options).toEqual([{ value: 'a', label: '设备' }, { value: 'b', label: '车间 / 设备' }])
  })
  it('fails the complete load on denied or interrupted pages, allowing a fresh retry', async () => {
    const denied = Object.assign(new Error('forbidden'), { status: 403 })
    const list = vi.fn().mockRejectedValueOnce(denied).mockResolvedValueOnce({ items: [], total: 0 })
    await expect(loadRegistrationGroups(list)).rejects.toBe(denied)
    await expect(loadRegistrationGroups(list)).resolves.toEqual([])
  })
})

// UI failures must not silently choose a group; the user's explicit empty choice remains valid.
import { flushPromises, mount } from '@vue/test-utils'
import RegistrationGroups from '../../../packages/device-foundation/src/RegistrationGroups.vue'

describe('registration group selector', () => {
  it('shows permission failure and retries without changing the explicit selection', async () => {
    const load = vi.fn()
      .mockRejectedValueOnce({ status: 403 })
      .mockResolvedValueOnce([{ id: 'allowed', name: '车间' }])
    const wrapper = mount(RegistrationGroups, {
      props: { value: [], load },
      global: { stubs: {
        NSelect: { props: ['options', 'value', 'disabled'], template: '<div />' },
        NSpace: { template: '<div><slot /></div>' },
        NText: { template: '<span><slot /></span>' },
        NAlert: { template: '<div><slot /></div>' },
        NButton: { template: '<button><slot /></button>' }
      } }
    })
    try {
      await flushPromises()
      expect(wrapper.text()).toContain('没有读取分组的权限')
      expect(wrapper.emitted('update:value')).toBeUndefined()
      await wrapper.setProps({ locale: 'en-US' })
      expect(wrapper.text()).toContain('You cannot read groups')
      await wrapper.get('button').trigger('click')
      await flushPromises()
      expect(load).toHaveBeenCalledTimes(2)
      expect(wrapper.text()).not.toContain('没有读取分组的权限')
      expect(wrapper.emitted('update:value')).toBeUndefined()
    } finally { wrapper.unmount() }
  })
})
