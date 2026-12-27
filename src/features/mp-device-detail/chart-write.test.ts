import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createMobileWriter } from './chart-write'
import { createReportTracker, type DeviceControls } from '@/utils/thingsvis/device-control'

test('mobile control is bound to the device and requires a fresh matching report', async () => {
  const reports = createReportTracker()
  const calls: any[] = []
  const send = createMobileWriter({
    session: {},
    request: async (...args: any[]) => {
      calls.push(args)
      return { code: 200, data: { state: 'accepted', controlId: 'power', acknowledged: false } }
    }
  })
  const controls: DeviceControls = {
    revision: 'rev',
    items: [
      {
        id: 'power',
        readIdentifier: 'power_state',
        targetIdentifier: 'relay',
        protocol: 'mqtt',
        operation: 'telemetry/control',
        valueType: 'Boolean'
      }
    ]
  }
  const data = { __tp_control__: { id: 'power', value: 0 } }
  const fields = [{ id: 'relay', dataType: 'telemetry', writable: true }]
  await assert.rejects(send('sim', fields, data, true, controls, reports))
  await assert.rejects(send('sim', fields, { relay: 0 }, false, controls, reports))
  const result = await send('sim', fields, data, false, controls, reports)
  assert.deepEqual(calls[0].slice(0, 4), [
    '/api/v2/devices/sim/control-executions',
    { revision: 'rev', controlId: 'power', value: false },
    'POST',
    true
  ])
  assert.equal(calls[0][4].expectedStatus, 202)
  reports.observe({ power_state: 0 }, Date.now() - 60000)
  await assert.rejects(send('sim', fields, data, false, controls, reports))
  assert.equal(calls.length, 1)
  reports.observe({ power_state: false }, Date.now() + 100)
  assert.equal(await result.report, true)
})
