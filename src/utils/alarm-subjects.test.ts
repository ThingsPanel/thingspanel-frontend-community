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
  assert.equal(
    (
      await alarmSubjectNames(['a'], async () => {
        throw new Error('403')
      })
    ).size,
    0
  )
})

test('one page budget returns partial names, cancels slow reads and stops dispatching', async () => {
  const started: string[] = []
  const signals: AbortSignal[] = []
  let cancelled = 0
  const names = await alarmSubjectNames(
    ['fast', 'slow1', 'slow2', 'slow3', 'slow4', 'never-started'],
    async (id, signal) => {
      started.push(id)
      signals.push(signal)
      if (id === 'fast') return '探头'
      return new Promise<string>((_, reject) => {
        signal.addEventListener(
          'abort',
          () => {
            cancelled++
            reject(new Error('cancelled'))
          },
          { once: true }
        )
      })
    },
    { budgetMs: 30 }
  )
  assert.equal(names.get('fast'), '探头')
  assert.equal(names.size, 1)
  assert.deepEqual(started, ['fast', 'slow1', 'slow2', 'slow3', 'slow4'])
  assert.equal(
    signals.every(signal => signal === signals[0] && signal.aborted),
    true
  )
  assert.equal(cancelled, 4)
})

test('a reader ignoring cancellation cannot block the page or append late names', async () => {
  let finish: ((name: string) => void) | undefined
  let signal: AbortSignal | undefined
  const names = await alarmSubjectNames(
    ['slow', 'also-slow', 'third', 'fourth', 'not-started'],
    async (_, currentSignal) => {
      signal = currentSignal
      return new Promise<string>(resolve => {
        finish = resolve
      })
    },
    { budgetMs: 20 }
  )
  assert.equal(signal?.aborted, true)
  assert.equal(names.size, 0)
  finish?.('late name')
  await Promise.resolve()
  assert.equal(names.size, 0)
})

test('the deadline applies to the whole page rather than restarting for each queue wave', async () => {
  const started: string[] = []
  let cancelled = 0
  const names = await alarmSubjectNames(
    Array.from({ length: 12 }, (_, index) => String(index)),
    async (id, signal) => {
      started.push(id)
      if (Number(id) < 4) {
        await new Promise(resolve => setTimeout(resolve, 15))
        return 'first wave'
      }
      return new Promise<string>((_, reject) => {
        signal.addEventListener(
          'abort',
          () => {
            cancelled++
            reject(new Error('cancelled'))
          },
          { once: true }
        )
      })
    },
    { budgetMs: 35 }
  )
  assert.equal(names.size, 4)
  assert.deepEqual(started, ['0', '1', '2', '3', '4', '5', '6', '7'])
  assert.equal(cancelled, 4)
})

test('empty pages do not start a device request', async () => {
  let called = false
  assert.equal(
    (
      await alarmSubjectNames([], async () => {
        called = true
        return ''
      })
    ).size,
    0
  )
  assert.equal(called, false)
})
