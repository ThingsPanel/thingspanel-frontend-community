import assert from 'node:assert/strict'
import { alarmOption, selectableAlarms } from '../../views/automation/modules/alarm-options'

function option(id: string, sources = ['event'], allowed = ['automation'], enabled = true) {
  return alarmOption({ id, name: id, enabled, definition: { alarm: { sources, allowed_sources: allowed } } })
}
const rows = [
  option('event'),
  option('both', ['detector', 'event']),
  option('disabled', ['event'], ['automation'], false),
  option('detector', ['detector']),
  option('external', ['event'], ['api']),
  option('empty', ['event'], [])
]
assert.deepEqual(selectableAlarms(rows).map(row => row.id), ['event', 'both'])
for (const id of ['disabled', 'detector', 'external', 'empty', 'deleted']) {
  const choices = selectableAlarms(rows, id)
  assert.equal(choices.length, 3)
  assert.equal(choices[2].id, id)
  assert.equal(choices[2].disabled, true)
}
assert.equal(selectableAlarms(rows, 'event').length, 2)
