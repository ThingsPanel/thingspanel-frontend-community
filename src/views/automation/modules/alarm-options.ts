export type AlarmOption = {
  id: string
  name: string
  disabled?: boolean
}

export function alarmOption(rule: {
  id: string
  name: string
  enabled: boolean
  definition: { alarm?: { sources: string[]; allowed_sources?: string[] } }
}): AlarmOption {
  const alarm = rule.definition.alarm
  return {
    id: rule.id,
    name: rule.name,
    disabled: !(rule.enabled && alarm?.sources?.includes('event') && alarm.allowed_sources?.includes('automation'))
  }
}

export function selectableAlarms(rows: AlarmOption[], current?: string) {
  const options = rows.filter(row => !row.disabled)
  if (!current || options.some(row => row.id === current)) return options
  const previous = rows.find(row => row.id === current)
  return [...options, { id: current, name: (previous?.name || current) + '（原引用，当前不可选）', disabled: true }]
}
