import { deviceGroupNative } from './device-group-native'
import { deviceNative, type Device } from './device-native'

export async function loadPickerGroups() {
  const tree = await deviceGroupNative.tree(32)
  if (tree.truncated) throw new Error('设备分组未完整加载')
  return tree.nodes
}

export async function loadPickerGroupOptions() {
  const nodes = await loadPickerGroups()
  const options: { id: string; name: string }[] = []
  function visit(items: typeof nodes, prefix: string) {
    for (const { group, children } of items) {
      const name = prefix + group.name
      options.push({ id: group.id, name })
      if (children?.length) visit(children, name + ' / ')
    }
  }
  visit(nodes, '')
  return options
}

export async function loadPickerDevices(groupId?: string | null, search?: string | null) {
  const devices: Pick<Device, 'id' | 'name'>[] = []
  const seen = new Set<string>()
  for (let page = 1; ; page++) {
    const result = await deviceNative.list({
      page,
      pageSize: 100,
      activationState: 'active',
      includeDescendants: groupId ? false : undefined,
      groupId: groupId || undefined,
      search: search?.trim() || undefined
    })
    const before = devices.length
    for (const { id, name } of result.items) {
      if (!seen.has(id)) devices.push({ id, name })
      seen.add(id)
    }
    if (devices.length >= result.total) return devices
    if (before === devices.length) throw new Error('设备列表发生变化，请刷新后重试')
  }
}

export function pickerFailure(error: unknown): never[] {
  window.$message?.error(error instanceof Error ? error.message : '无法加载设备选项')
  return []
}
