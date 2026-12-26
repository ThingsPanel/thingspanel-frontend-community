export const MAX_REGISTRATION_GROUPS = 100

export function registrationGroupMessages(locale = 'zh-CN') {
  return locale.toLowerCase().startsWith('en') ? {
    label: 'Device groups', placeholder: 'Select groups, or leave ungrouped',
    help: 'Groups organize devices and do not grant access permissions. Select up to 100 groups.',
    forbidden: 'You cannot read groups. Leave the device ungrouped or contact an administrator.',
    failed: 'Could not load groups. Retry, or leave the device ungrouped.', retry: 'Retry loading groups',
    invalid: 'Invalid device group. Select the groups again.', limit: 'Select no more than 100 groups.'
  } : {
    label: '设备分组', placeholder: '可选择多个分组，不选则为未分组',
    help: '分组用于组织设备，不会自动授予设备访问权限。最多选择 100 个分组。',
    forbidden: '没有读取分组的权限。可保留未分组，或联系管理员。',
    failed: '读取分组失败，请重试。未选择时设备将保存为未分组。', retry: '重试读取分组',
    invalid: '设备分组无效，请重新选择。', limit: '最多选择 100 个分组。'
  }
}

export interface RegistrationGroup {
  id: string
  name: string
  path?: { id: string; name: string }[]
}

/** Explicit empty groups opt the new registration flow out of legacy default assignment. */
export function initialRegistrationGroups(values: readonly string[] = [], locale = 'zh-CN'): string[] {
  if (!Array.isArray(values) || values.some(value => typeof value !== 'string' || !value.trim())) {
    throw new Error(registrationGroupMessages(locale).invalid)
  }
  const unique = [...new Set(values)]
  if (unique.length > MAX_REGISTRATION_GROUPS) throw new Error(registrationGroupMessages(locale).limit)
  return unique
}

export function registrationGroupOptions(groups: RegistrationGroup[]) {
  const unique = new Map(groups.map(group => [group.id, group]))
  return [...unique.values()].map(group => ({
    value: group.id,
    label: group.path?.length ? group.path.map(part => part.name).join(' / ') : group.name
  }))
}

export async function loadRegistrationGroups(
  list: (query: { page: number; pageSize: number }) => Promise<{ items: RegistrationGroup[]; total: number }>
): Promise<RegistrationGroup[]> {
  const groups: RegistrationGroup[] = []
  for (let page = 1; ; page++) {
    const result = await list({ page, pageSize: 100 })
    groups.push(...result.items)
    if (!result.items.length || page * 100 >= result.total) return groups
  }
}
