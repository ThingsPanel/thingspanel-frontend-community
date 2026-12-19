import type { Condition, RuleDefinition, Trigger } from '@/service/api/automation-rules'
import { v4 as uuid } from 'uuid'

export function newAlarmCondition(): Condition {
  return { source: 'self', signal: 'telemetry', key: '', operator: '>', value: '' }
}

export function newAlarmTrigger(): Trigger {
  return { groups: [{ conditions: [newAlarmCondition()] }], for: '0s' }
}

export function newDeviceAlarm(deviceId: string, templateId: string): RuleDefinition {
  const scope = { device_ids: deviceId ? [deviceId] : [], device_config_ids: templateId ? [templateId] : [] }
  return {
    kind: 'alarm_policy',
    scope: 'device',
    mode: 'single',
    trigger: newAlarmTrigger(),
    trigger_scope: scope,
    targets: { ...scope, max_targets: deviceId ? 1 : 200 },
    steps: [],
    freshness: { max_age: '90s', max_gap: '90s' },
    alarm: { key: 'alarm-' + uuid(), sources: ['detector'], level: 'M', notify_use_default: false }
  }
}

// Build an independent recovery condition only on explicit request. Inverting a
// group with time windows or multiple conditions needs separate business rules.
export function reverseAlarmThreshold(trigger: Trigger): Trigger | null {
  const group = trigger.groups?.[0]
  if (
    trigger.groups?.length !== 1 ||
    group?.conditions?.length !== 1 ||
    group.trigger_scope ||
    group.time_windows?.length
  )
    return null
  const condition = group.conditions[0]
  if (!['telemetry', 'attribute'].includes(condition.signal) || !condition.key?.trim() || condition.event_match)
    return null
  if (!condition.value?.trim() || !Number.isFinite(Number(condition.value))) return null
  const inverse = new Map([
    ['>', '<='],
    ['>=', '<'],
    ['<', '>='],
    ['<=', '>']
  ])
  const operator = inverse.get(condition.operator)
  if (!operator) return null
  return { groups: [{ conditions: [{ ...condition, operator }] }], for: '0s' }
}
