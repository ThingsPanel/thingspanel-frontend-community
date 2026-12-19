import assert from 'node:assert/strict'
import {
  linkageFormToDefinition as encode,
  definitionToLinkageForm as decode
} from '../../service/api/automation-legacy-mapping'
const row = {
  trigger_conditions_type: '10',
  trigger_source: 'd',
  trigger_param_type: 'telemetry',
  trigger_param: 'water',
  trigger_operator: '>',
  trigger_value: '6'
}
const form = {
  name: 'test',
  trigger_condition_groups: [[row]],
  actions: [{ action_type: '30', action_target: 'policy' }]
}
const old = encode(form).value
assert.equal(encode(decode(old, 'test', true)).value.recovery, undefined)
for (const [op, reverse, value] of [
  ['>', '<=', '5'],
  ['>=', '<', '6'],
  ['<', '>=', '7'],
  ['<=', '>', '6']
]) {
  const result = encode({
    ...form,
    trigger_condition_groups: [[{ ...row, trigger_operator: op }]],
    recoveryValue: value
  })
  assert.deepEqual(result.issues, [])
  const rule = result.value
  assert.deepEqual(rule.recovery?.groups[0].conditions, [
    { ...rule.trigger.groups[0].conditions[0], operator: reverse, value }
  ])
  const edit = decode(rule, 'test', true)
  assert.deepEqual(encode(edit).value.recovery, rule.recovery)
  const off = encode({ ...edit, recoveryValue: undefined }).value
  assert.ok(Object.keys(off).includes('recovery'))
  assert.ok(!('recovery' in JSON.parse(JSON.stringify({ ...rule, ...off }))))
}
for (const change of [
  { actions: [...form.actions, ...form.actions] },
  { trigger_condition_groups: [[row, row]] },
  { recoveryValue: '7' },
  { recoveryValue: '' },
  { recoveryValue: 'NaN' }
]) {
  assert.ok(encode({ ...form, recoveryValue: '5', ...change }).issues.some((i) => i.code === 'invalid_recovery'))
}
