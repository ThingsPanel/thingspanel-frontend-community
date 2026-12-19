import { describe, expect, it } from 'vitest'
import { newAlarmTrigger, newDeviceAlarm, reverseAlarmThreshold } from '@/utils/automation/device-alarm'

describe('new detector rule', () => {
  it.each([
    ['device', '', 'device_ids'],
    ['', 'template', 'device_config_ids']
  ] as const)('retains both detector scope and target budget for %s %s', (device, template, key) => {
    const rule = newDeviceAlarm(device, template)
    expect(rule.trigger_scope?.[key]).toEqual([device || template])
    expect(rule.targets[key]).toEqual(rule.trigger_scope?.[key])
    expect(rule.targets.max_targets).toBeGreaterThan(0)
    expect(rule.steps).toEqual([])
    expect(rule.alarm?.sources).toEqual(['detector'])
  })
  it('keeps recovery conditions independent of the trigger', () => {
    const rule = newDeviceAlarm('device', '')
    rule.recovery = newAlarmTrigger()
    rule.recovery.groups[0].conditions[0].value = '30'
    expect(rule.trigger.groups[0].conditions[0].value).toBe('')
  })
})

describe('explicit recovery threshold', () => {
  it.each([
    ['>', '<='],
    ['>=', '<'],
    ['<', '>='],
    ['<=', '>']
  ])('reverses %s to %s without changing the rule', (operator, inverse) => {
    const rule = newDeviceAlarm('station', '')
    const c = rule.trigger.groups[0].conditions[0]
    Object.assign(c, { key: 'level', value: '5', operator, unit: 'm' })
    rule.trigger.for = '1m'
    const recovery = reverseAlarmThreshold(rule.trigger)!
    expect(rule.recovery).toBeUndefined()
    expect(recovery.for).toBe('0s')
    expect(recovery.groups[0].conditions[0]).toEqual({ ...c, operator: inverse })
    recovery.groups[0].conditions[0].value = '4.5'
    expect(c.value).toBe('5')
    expect(c.operator).toBe(operator)
  })
  it('does not guess missing, compound or non-threshold conditions', () => {
    const t = newAlarmTrigger()
    expect(reverseAlarmThreshold(t)).toBeNull()
    const c = t.groups[0].conditions[0]
    Object.assign(c, { key: 'level', value: '5', operator: 'between' })
    expect(reverseAlarmThreshold(t)).toBeNull()
    c.operator = '>'
    t.groups[0].conditions.push({ ...c })
    expect(reverseAlarmThreshold(t)).toBeNull()
    t.groups[0].conditions.pop()
    t.groups.push(t.groups[0])
    expect(reverseAlarmThreshold(t)).toBeNull()
  })
})
