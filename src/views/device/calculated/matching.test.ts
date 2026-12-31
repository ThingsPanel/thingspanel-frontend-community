// Run the calculations suite shipped with the pinned public package.
import 'node:test'

await import(new URL('./matching.test.ts', import.meta.resolve('@tp/device-foundation/calculated/api')).href)
