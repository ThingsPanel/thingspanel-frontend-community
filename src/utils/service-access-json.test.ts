import assert from 'node:assert/strict'
import test from 'node:test'
import { parseAccessConfig, previewAccessConfig } from './service-access-json'

test('validates the root object and rejects malformed or unsafe configuration', () => {
  for (const raw of ['null', '[]', '{}', '{"source_id":" "}', '{x}', '{"__proto__": {}}', '{"id":9007199254740993}']) {
    assert.throws(() => parseAccessConfig(raw))
  }
})

test('parses the original configuration without converting numbers, arrays or nested values to strings', () => {
  const config = { source_id: 'lab-fins', port: 9600, points: [{ address: 100, words: 1 }], enabled: true }
  assert.deepEqual(parseAccessConfig('\uFEFF' + JSON.stringify(config)), config)
})

test('keeps opaque secrets, userinfo and nested credentials out of the preview', () => {
  const preview = previewAccessConfig({
    source_id: 'lab-ocpp',
    host: 'user:secret@host',
    url: 'https://secret@example.org/?k=secret',
    password: 'secret',
    token: 'secret',
    custom: 'secret',
    points: [{ key: 'secret' }],
    auth: { password: 'secret' }
  })
  assert.equal(preview[0].display, 'lab-ocpp')
  assert.doesNotMatch(JSON.stringify(preview), /secret/)
})

test('shows numeric addressing settings while masking unknown and secret values', () => {
  const settings = {
    rack: 0,
    slot: 1,
    connection_type: 2,
    unit_id: 1,
    base_address: 40000,
    max_registers: 125,
    max_age_seconds: 60
  }
  assert.deepEqual(
    previewAccessConfig(settings).map(item => item.display),
    Object.values(settings).map(String)
  )
  for (const row of previewAccessConfig({ rack: 'secret', password: 12345, token: 12345, unknown: 12345 })) {
    assert.equal(row.display, '••••••')
  }
})
