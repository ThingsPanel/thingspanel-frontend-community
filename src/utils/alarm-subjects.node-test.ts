import test from 'node:test'
import assert from 'node:assert/strict'
import { alarmSubjectNames } from './alarm-subjects'
test('deduplicate within a page, never reuse after revocation', async () => {
  let reads = 0
  const names = await alarmSubjectNames(['a', 'b', 'a', null], async id => {
    reads++
    if (id === 'b') throw new Error('403')
    return '探头'
  })
  assert.equal(reads, 2)
  assert.equal(names.get('a'), '探头')
  assert.equal(names.has('b'), false)
  assert.equal((await alarmSubjectNames(['a'], async () => { throw new Error('403') })).size, 0)
})
