import { expect, it, vi } from 'vitest'
import { telemetryStatisticData } from '@/service/api/telemetry-history'

const listReadings = vi.hoisted(() => vi.fn())
vi.mock('@/service/api/device-runtime-native', () => ({ deviceRuntimeNative: { listReadings } }))
const params = { device_id: 'd', key: 'k', time_range: 'custom', start_time: 0, end_time: 86400000 }

it('keeps both bounds and no duplicate point at the raw day boundary', async () => {
  listReadings.mockImplementation(async (_id, q) => ({
    page: q.page,
    total: 1,
    items: [{ identifier: 'k', observedAt: q.from, value: false }]
  }))
  const result = await telemetryStatisticData(params)
  expect(result.data?.map(row => [row.x, row.y])).toEqual([
    [0, 0],
    [1, 0]
  ])
  expect(listReadings.mock.calls[0][1].to).toBe(new Date(86400001).toISOString())
})

it('uses fixed 30-day windows and propagates denied queries', async () => {
  listReadings.mockRejectedValueOnce(new Error('denied'))
  const result = await telemetryStatisticData({ ...params, aggregate_window: '1mo', aggregate_function: 'max' })
  expect(listReadings.mock.calls[0][1]).toMatchObject({ aggregation: 'max', window: '30d' })
  expect(result.error).toMatchObject({ message: 'denied' })
  expect(listReadings).toHaveBeenCalledTimes(1)
})
