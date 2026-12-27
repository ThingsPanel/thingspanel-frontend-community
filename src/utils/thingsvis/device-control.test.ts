import assert from 'node:assert/strict'
import test from 'node:test'
import {
  bindDeviceControls,
  validatedControls,
  deviceControlRequest,
  isControlAccepted,
  createReportTracker
} from './device-control'
import { viewerChart, resolveChartWrite, isPublishSuccess } from './chart-control'

const ctx = { deviceId: 'device', templateId: 'template', configId: 'config' }
const fields = [{ id: 'switch', dataType: 'telemetry', type: 'boolean', writable: true }]
const item = {
  id: 'power',
  readIdentifier: 'switch',
  targetIdentifier: 'switch',
  valueType: 'Boolean',
  protocol: 'mqtt',
  operation: 'telemetry/control'
}
const declared = { revision: 'r1', controlBindings: { ...ctx, version: 1, items: [item] } }
const controls = validatedControls(declared, ctx, fields)
const auto = {
  type: 'callWrite',
  dataSourceId: 'source',
  payload: '({switch:payload})',
  __thingsvisAutoWrite: 'field-binding'
}
const config = (actions: object[]) => ({
  nodes: [
    {
      type: 'interaction/basic-switch',
      props: { value: '{{ ds.source.data.switch }}' },
      events: [{ event: 'change', actions }]
    }
  ]
})
test('a display binding and saved automatic actions grant no control', () => {
  for (const context of [
    { ...ctx, deviceId: 'other' },
    { ...ctx, templateId: 'other' },
    { ...ctx, configId: 'other' }
  ]) {
    const model = validatedControls(declared, context, fields)
    const view = viewerChart(bindDeviceControls(config([auto]), model), false)
    assert.equal(view.nodes[0].props.disabled, true)
    assert.equal(view.nodes[0].events[0].actions.length, 0)
  }
  assert.throws(() => resolveChartWrite(fields, { switch: false }))
  assert.throws(() => resolveChartWrite(fields, { unknown: 1 }))
  assert.equal(validatedControls(declared, ctx, [{ ...fields[0], type: 'number' }]).items.length, 0)
  assert.equal(validatedControls(declared, ctx, [{ ...fields[0], nativeSchema: {} }]).items.length, 0)
})
test('explicit command wins once; validated device binding can only send the control ID and Boolean', () => {
  const explicit = { type: 'callWrite', dataSourceId: 'source', payload: '({ "power": { "value": payload } })' }
  const view = viewerChart(bindDeviceControls(config([auto, explicit, explicit]), controls), false)
  assert.deepEqual(view.nodes[0].events[0].actions, [explicit])
  assert.equal(bindDeviceControls(config([auto]), controls).nodes[0].events[0].actions.length, 1)
  for (const value of [false, 0, true, 1])
    assert.deepEqual(deviceControlRequest(controls, { __tp_control__: { id: 'power', value } }), {
      revision: 'r1',
      controlId: 'power',
      value: Boolean(value)
    })
  for (const data of [
    { id: 'other', value: true },
    { id: 'power', value: 2 },
    { id: 'power', value: 0, targetIdentifier: 'other' }
  ])
    assert.throws(() => deviceControlRequest(controls, { __tp_control__: data }))
})
test('negative business replies and acceptance are distinct from fresh telemetry', async () => {
  for (const result of [
    undefined,
    {},
    { error: null, data: { status: 'failed' } },
    { error: { code: 403 }, data: null },
    { error: null, data: { code: 500 } }
  ])
    assert.equal(isPublishSuccess(result), false)
  assert.equal(isPublishSuccess({ data: null, error: null }), true)
  assert.equal(isControlAccepted({ state: 'accepted', controlId: 'power', acknowledged: false }, 'power'), true)
  assert.equal(isControlAccepted({ state: 'failed', controlId: 'power', acknowledged: false }, 'power'), false)
  const tracker = createReportTracker()
  const pending = tracker.wait('switch', false)
  tracker.observe({ switch: 0 }, Date.now() - 60000)
  assert.throws(() => tracker.wait('switch', false))
  tracker.observe({ switch: 0 }, Date.now() + 1)
  assert.equal(await pending.result, true)
  tracker.reset()
})

test('enabling a binding leaves the original template unchanged and the viewer interactive', () => {
  const template = config([auto])
  const unbound = viewerChart(bindDeviceControls(template, { revision: 'r1', items: [] }), false)
  const enabled = viewerChart(bindDeviceControls(template, controls), false)
  assert.equal(unbound.nodes[0].props.disabled, true)
  assert.notEqual(enabled.nodes[0].props.disabled, true)
  assert.deepEqual(template.nodes[0].events[0].actions, [auto])
  assert.equal(enabled.nodes[0].events[0].actions.length, 1)
})
test('fixed model parameters match declared scalar types without dropping false and zero', () => {
  const model = [
    ...fields,
    {
      id: 'switch',
      dataType: 'command',
      nativeSchema: {
        kind: 'COMMAND',
        parameters: {
          items: [
            { identifier: 'enabled', valueType: { kind: 'BOOL' } },
            { identifier: 'level', valueType: { kind: 'INT' } }
          ]
        }
      }
    }
  ]
  assert.deepEqual(resolveChartWrite(model, { switch: { enabled: false, level: 0 } }, true).value, {
    enabled: false,
    level: 0
  })
  for (const input of [{ enabled: false }, { enabled: 'false', level: 0 }, { enabled: false, level: 1.5 }])
    assert.throws(() => resolveChartWrite(model, { switch: input }, true))
})

test('same-second old frames cannot confirm; a live sample anchors the server clock', async t => {
  const now = 1770000000750
  t.mock.method(Date, 'now', () => now)
  for (const skew of [0, 60000, -60000]) {
    const tracker = createReportTracker()
    if (skew) {
      t.mock.method(performance, 'now', () => 10)
      tracker.observe({ switch: 1 }, now + skew - 1000)
      t.mock.method(performance, 'now', () => 1010)
    }
    const pending = tracker.wait('switch', false)
    tracker.observe({ switch: 0 }, new Date(now + skew - 500).toISOString())
    assert.throws(() => tracker.wait('switch', false))
    tracker.observe({ switch: 0 }, new Date(now + skew + 1).toISOString())
    assert.equal(await pending.result, true)
  }
})
