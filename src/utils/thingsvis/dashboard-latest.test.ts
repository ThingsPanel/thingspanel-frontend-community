import assert from 'node:assert/strict'
import test from 'node:test'
import { bindHomeLatest, startHomeLatest } from './dashboard-latest'

const source = {
  id: 'thingspanel_home_latest_telemetry',
  type: 'REST',
  config: {
    url: '{{ var.platformApiBaseUrl }}/device/telemetry/latest',
    method: 'GET',
    headers: { 'x-token': '{{ var.platformToken }}' },
    auth: { type: 'none' },
    timeout: 30,
    pollingInterval: 60
  }
}
const table = {
  id: 'e14415ed-a914-486a-9e22-d49bb6d61c16',
  type: 'basic/table',
  data: [{ targetProp: 'data', expression: '{{ ds.thingspanel_home_latest_telemetry.data.latest_telemetry_rows }}' }]
}
test('home viewer leaves cached objects, shared sources and custom queries intact', () => {
  const stored = { nodes: [table], dataSources: [source] }
  const before = structuredClone(stored)
  const frame = { ...stored }
  assert.equal(bindHomeLatest(frame), true)
  assert.deepEqual(stored, before)
  assert.equal(frame.dataSources[0].type, 'PLATFORM_FIELD')
  assert.equal(bindHomeLatest({ ...stored, nodes: [table, { data: table.data }] }), false)
  assert.equal(
    bindHomeLatest({
      ...stored,
      dataSources: [{ ...source, config: { ...source.config, params: { key: 'custom' } } }]
    }),
    false
  )
})

test('revoking permission replaces the reading and stops future polls', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const responses = [
    Response.json({ data: [{ device_name: 'sensor', telemetry_data: [{ key: 'value', value: 0, unit: 'C' }] }] }),
    new Response(null, { status: 403 })
  ]
  const request = t.mock.method(globalThis, 'fetch', async () => responses.shift())
  const updates: unknown[] = []
  const stop = startHomeLatest(
    '/api/v1',
    () => '',
    p => updates.push(p.value)
  )
  t.after(stop)
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(updates[0], [{ name: 'sensor', metric: 'value', value: '0 C', time: '' }])
  t.mock.timers.tick(60000)
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(updates[1], [{ name: '暂无查看权限', metric: '', value: '', time: '' }])
  t.mock.timers.tick(120000)
  assert.equal(request.mock.callCount(), 2)
})
