import { describe, expect, it, vi } from 'vitest'
import { initialRegistrationGroups, loadRegistrationGroups, registrationGroupOptions, registrationGroupMessages } from '@tp/device-foundation/groups'

describe('new device registration groups', () => {
  it('sends explicit empty groups and copies a valid selection and rejects duplicate identifiers', () => {
    expect(initialRegistrationGroups()).toEqual([])
    expect(() => initialRegistrationGroups(['a', 'a'])).toThrow()
    const selected = ['a', 'b']
    const payload = initialRegistrationGroups(selected)
    selected.push('c')
    expect(payload).toEqual(['a', 'b'])
  })
  it('enforces the 100 unique groups limit and localizes validation', () => {
    const ids = Array.from({ length: 100 }, (_, i) => String(i))
    expect(initialRegistrationGroups(ids)).toHaveLength(100)
    expect(() => initialRegistrationGroups([...ids, 'extra'], 'en-US')).toThrow('Select no more than 100 groups.')
    expect(registrationGroupMessages('en-US').retry).toBe('Retry loading groups')
  })
  it('rejects invalid IDs rather than silently changing the assignment', () => {
    expect(() => initialRegistrationGroups([''])).toThrow()
    expect(() => initialRegistrationGroups([null] as unknown as string[])).toThrow()
  })
  it('loads all authorized pages and disambiguates group paths', async () => {
    const list = vi.fn()
      .mockResolvedValueOnce({ items: [{ id: 'a', name: '设备' }, ...Array.from({ length: 99 }, (_, i) => ({ id: 'hidden-' + i, name: '其他' }))], total: 101 })
      .mockResolvedValueOnce({ items: [{ id: 'b', name: '设备', path: [{ id: 'x', name: '车间' }, { id: 'b', name: '设备' }] }], total: 101 })
    const options = registrationGroupOptions(await loadRegistrationGroups(list, () => true, id => !id.startsWith('hidden-')))
    expect(list.mock.calls).toEqual([[{ page: 1, pageSize: 100 }], [{ page: 2, pageSize: 100 }]])
    expect(options).toEqual([{ value: 'a', label: '设备' }, { value: 'b', label: '车间 / 设备' }])
  })
  it('fails the complete load on denied or interrupted pages, allowing a fresh retry', async () => {
    const denied = Object.assign(new Error('forbidden'), { status: 403 })
    const list = vi.fn().mockRejectedValueOnce(denied).mockResolvedValueOnce({ items: [], total: 0 })
    await expect(loadRegistrationGroups(list, () => true, id => !id.startsWith('hidden-'))).rejects.toBe(denied)
    await expect(loadRegistrationGroups(list, () => true, id => !id.startsWith('hidden-'))).resolves.toEqual([])
  })
})

// UI failures must not silently choose a group; the user's explicit empty choice remains valid.
import { flushPromises, mount } from '@vue/test-utils'
import RegistrationGroups from '@tp/device-foundation/RegistrationGroups.vue'

describe('registration group selector', () => {
  it('clears inaccessible groups once and retries only the read', async () => {
    const load = vi.fn()
      .mockRejectedValueOnce({ status: 403 })
      .mockResolvedValueOnce({ items: [{ id: 'allowed', name: '车间' }], total: 1 })
    const wrapper = mount(RegistrationGroups, {
      props: { value: [], list: load, access: { sessionKey: () => 'active', permissionsFor: () => ({ canRead: true, canAssignOnCreate: true }) } },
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
      expect(wrapper.text()).toContain('没有登记选组权限')
      expect(wrapper.emitted('update:value')).toEqual([[[]]])
      await wrapper.setProps({ locale: 'en-US' })
      expect(wrapper.text()).toContain('You cannot assign groups')
      await wrapper.get('button').trigger('click')
      await flushPromises()
      expect(load).toHaveBeenCalledTimes(2)
      expect(wrapper.text()).not.toContain('没有登记选组权限')
      expect(wrapper.emitted('update:value')).toEqual([[[]]])
    } finally { wrapper.unmount() }
  })
})
