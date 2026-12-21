import assert from 'node:assert/strict'
import test from 'node:test'
import { bindingPayload, validBinding } from './algorithm-form'

const row = { algorithm_id: 'trend', input_key: ' temp ', output_key: 'algo_temp', window: 3, enabled: true }

test('disabling an inherited binding writes an explicit override without server flags', () => {
  const inherited = { ...row, inherited: true, has_template: true }
  assert.deepEqual(bindingPayload({ ...inherited, enabled: false }), { ...row, input_key: 'temp', enabled: false })
  assert.equal(inherited.enabled, true)
})
test('only raw inputs and reserved outputs with complete windows are allowed', () => {
  assert.ok(validBinding(row))
  assert.ok(validBinding({ ...row, window: 100 }))
  for (const change of [
    { input_key: ' ' },
    { input_key: 'a b' },
    { output_key: 'algo_' + 'x'.repeat(124) },
    { input_key: ' algo_temp' },
    { output_key: 'temp' },
    { output_key: 'algo_' },
    { window: 2 },
    { window: 101 },
    { window: 4.1 }
  ]) {
    assert.equal(validBinding({ ...row, ...change }), false)
  }
})
