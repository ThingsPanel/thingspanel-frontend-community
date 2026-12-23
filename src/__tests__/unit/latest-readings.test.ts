import { expect, it, vi } from 'vitest'
import { fetchLatestReadings } from '@/service/api/latest-readings'

const listReadings = vi.hoisted(() => vi.fn())
vi.mock('@/service/api/device-runtime-native', () => ({ deviceRuntimeNative: { listReadings } }))

it('reads beyond 50 pages and rejects incomplete responses', async () => {
  listReadings.mockImplementation(async (_id, { page }) => ({
    total: 5001,
    items: Array.from({ length: page === 51 ? 1 : 100 }, (_, index) => ({ identifier: page + '-' + index }))
  }))
  expect(await fetchLatestReadings('device', 'telemetry')).toHaveLength(5001)
  listReadings.mockResolvedValueOnce({ total: 1, items: [] })
  await expect(fetchLatestReadings('device', 'attribute')).rejects.toThrow('未完整加载')
})
