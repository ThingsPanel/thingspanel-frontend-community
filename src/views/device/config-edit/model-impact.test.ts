import assert from 'node:assert/strict'
import { test } from 'node:test'
import { modelBindingChanged, readModelImpact } from '../../../../packages/device-foundation/src/model-impact'
const v1 = { modelId: 'model-a', publishedRevision: 1 }
const v2 = { modelId: 'model-a', publishedRevision: 2 }
test('published versions stay pinned until an explicit model binding change', () => {
  assert.equal(modelBindingChanged(v1, { ...v1 }), false)
  assert.equal(modelBindingChanged(null, null), false)
  assert.equal(modelBindingChanged(v1, v2), true)
  assert.equal(modelBindingChanged(v1, { ...v1, modelId: 'model-b' }), true)
  assert.equal(modelBindingChanged(v1, null), true)
  assert.equal(modelBindingChanged(null, v1), true)
})
test('preview uses server total rather than first-page length', async () => {
  const preview = await readModelImpact('温湿度模板', v1, v2, async () => ({
    total: 51, items: [{ kind: 'device', id: 'device-1', displayName: '设备1' }]
  }))
  assert.equal(preview.deviceCount, 51)
  assert.equal(preview.devices.length, 1)
  assert.deepEqual(preview.before, v1)
  assert.deepEqual(preview.after, v2)
})
test('empty bindings are zero; failed or ambiguous references never become zero', async () => {
  assert.equal((await readModelImpact('空模板', v1, v2, async () => ({ total: 0, items: [] }))).deviceCount, 0)
  await assert.rejects(readModelImpact('模板', v1, v2, async () => { throw new Error('403') }), /403/)
  for (const total of [-1, NaN, 1.5]) {
    await assert.rejects(readModelImpact('模板', v1, v2, async () => ({ total, items: [] })))
  }
  await assert.rejects(readModelImpact('模板', v1, v2, async () => ({ total: 1, items: [{ kind: 'product', id: 'p', displayName: 'p' }] })))
})
