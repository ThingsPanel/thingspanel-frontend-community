import assert from 'node:assert/strict'
import { test } from 'node:test'
import { deviceAlarms, deviceRules, setDeviceRule } from './automation.js'

test('only this device can populate its alarm history, even if filters supply a different subject', async () => {
  const request = async (path, query) => {
    assert.equal(path, '/automation-core/v1/alarms')
    assert.equal(query.subject_id, 'sensor')
    return { alarms: [{ subject_id: 'other', policy_id: 'p' }], total: 1 }
  }
  await assert.rejects(deviceAlarms(request, 'sensor', { subject_id: 'other' }, 0), /范围不匹配/)
})

test('an unavailable policy does not hide an existing alarm', async () => {
  const row = { subject_id: 'sensor', policy_id: 'p', policy_key: 'temperature', state: 'cleared' }
  const request = async path => {
    if (path.endsWith('/rules')) throw Error('policy unavailable')
    return { alarms: [row], total: 1 }
  }
  const page = await deviceAlarms(request, 'sensor', { state: 'cleared' }, 0)
  assert.equal(page.list[0].policy_key, 'temperature')
})

test('a rejected switch does not repeat the write or change the displayed rule', async () => {
  const rule = { id: 'r', kind: 'automation', enabled: true, version: 5 }
  const calls = []
  const request = async (path, data, method) => {
    calls.push([path, data, method])
    if (method === 'POST') throw Error('version conflict')
    return { rules: [rule], total: 1 }
  }
  const page = await deviceRules(request, 'sensor', 'test', 2)
  await assert.rejects(setDeviceRule(request, page.list[0]), /version conflict/)
  assert.equal(rule.enabled, true)
  assert.deepEqual(calls, [
    ['/automation-core/v1/rules', { kind: 'automation', device_id: 'sensor', name: 'test', limit: 10, offset: 10 }, 'GET'],
    ['/automation-core/v1/rules/r/enabled', { enabled: false, version: 5 }, 'POST']
  ])
})
