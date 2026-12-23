/** The embedded editor uses virtual group IDs which are not database identifiers. */
export function editorDeviceGroupFilter(groupId: string) {
  if (groupId === '__all__') return {}
  if (groupId === '__ungrouped__') return { group_scope: 'ungrouped' }
  return { group_id: groupId }
}
