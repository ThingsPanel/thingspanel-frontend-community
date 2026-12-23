import { describe, expect, it, vi } from 'vitest'
import { loadPickerDevices, loadPickerGroupOptions, loadPickerGroups } from '@/service/api/device-picker'

const { list, tree } = vi.hoisted(() => ({ list: vi.fn(), tree: vi.fn() }))
vi.mock('@/service/api/device-native', () => ({ deviceNative: { list } }))
vi.mock('@/service/api/device-group-native', () => ({ deviceGroupNative: { tree } }))

describe('native device options', () => {
  it('includes subgroup paths and preserves the selected group ID', async () => {
    tree.mockResolvedValueOnce({
      nodes: [{ group: { id: 'a', name: 'Plant' }, children: [{ group: { id: 'b', name: 'Pump' }, children: [] }] }]
    })
    expect(await loadPickerGroupOptions()).toEqual([
      { id: 'a', name: 'Plant' },
      { id: 'b', name: 'Plant / Pump' }
    ])
  })
  it('uses only active devices, direct membership and all pages', async () => {
    list.mockResolvedValueOnce({ items: [{ id: 'a', name: 'A' }], total: 2 })
    list.mockResolvedValueOnce({ items: [{ id: 'b', name: 'B' }], total: 2 })
    expect(await loadPickerDevices('g', ' pump ')).toEqual([
      { id: 'a', name: 'A' },
      { id: 'b', name: 'B' }
    ])
    expect(list).toHaveBeenLastCalledWith({
      page: 2,
      pageSize: 100,
      groupId: 'g',
      search: 'pump',
      activationState: 'active',
      includeDescendants: false
    })
  })
  it('does not present an incomplete selection as complete', async () => {
    tree.mockResolvedValueOnce({ truncated: true, nodes: [] })
    await expect(loadPickerGroups()).rejects.toThrow()
    list.mockResolvedValueOnce({ items: [], total: 1 })
    await expect(loadPickerDevices()).rejects.toThrow()
  })
})
