import { defineComponent, h, ref } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import GroupMemberPicker from '@tp/device-foundation/group-management/GroupMemberPicker.vue'
import { provideGroupManagement, type GroupManagementHost } from '@tp/device-foundation/group-management/context'
import { createOrReuseDeviceGroupMembershipIntent } from '@tp/device-foundation/group-management/membership-state'

vi.mock('naive-ui', async importOriginal => ({
  ...await importOriginal<typeof import('naive-ui')>(),
  useMessage: () => ({ error: vi.fn(), warning: vi.fn(), success: vi.fn() })
}))
const table = defineComponent({ name: 'TestTable', props: ['data', 'columns'], template: '<div />' })
function renderPicker(roles: string[], list = vi.fn().mockResolvedValue({ items: [], total: 0 })) {
  const addMembers = vi.fn()
  const host = {
    access: { sessionKey: () => 'session', permissionsFor: () => ({
      canRead: true, canReadMembers: true, canAddMembers: roles.includes('TENANT_ADMIN')
    }) },
    request: async (path: string, init: RequestInit) => {
      if (init.method === 'POST') return addMembers()
      const data = await list(path)
      return Response.json({ data: { ...data, page: 1, pageSize: 5 }, meta: { requestId: 'r1' } })
    },
    $t: (key: string) => key, tableThemeOverrides: {}, createDeviceGroupOperationKey: () => 'device-key',
    useDelayedListLoading: () => ref(false)
  } as unknown as GroupManagementHost
  const root = defineComponent({ setup() {
    provideGroupManagement(host)
    return () => h(GroupMemberPicker, { groupId: 'group-1', groupVersion: 1, active: true })
  } })
  const wrapper = mount(root, { global: { stubs: {
    DataTable: table, Button: { template: '<button><slot /></button>' },
    Input: true, Icon: true, Pagination: { inheritAttrs: false, template: '<div />' },
    Flex: { template: '<div><slot /></div>' }, Alert: { template: '<div><slot /></div>' }
  } } })
  return { wrapper, list, addMembers }
}

describe('shared group management', () => {
  it('member picker only requests authorized candidates from this group', async () => {
    const { wrapper, list } = renderPicker(['TENANT_ADMIN'])
    try {
      await flushPromises()
      expect(list).toHaveBeenCalledWith('/api/v2/device-groups/group-1/member-candidates?page=1&pageSize=5')
      expect(wrapper.findComponent(table).props('data')).toEqual([])
    } finally { wrapper.unmount() }
  })
  it('does not expose member confirmation to a user without management permission', async () => {
    const { wrapper, addMembers, list } = renderPicker(['USER'])
    try {
      await flushPromises()
      expect(wrapper.text()).not.toContain('custom.groupPage.confirm')
      expect(list).not.toHaveBeenCalled()
      expect(addMembers).not.toHaveBeenCalled()
    } finally { wrapper.unmount() }
  })
  it('shared membership retry retains the original version and operation key', () => {
    const intent = createOrReuseDeviceGroupMembershipIntent(null, 'add', 'group-1', 4, ['device-1'])
    const retry = createOrReuseDeviceGroupMembershipIntent(intent, 'add', 'group-1', 4, ['device-1'])
    expect(retry).toBe(intent)
    expect(retry.body).toEqual({ expectedGroupVersion: 4, deviceIds: ['device-1'] })
  })
})
