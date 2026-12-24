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

it('preserves false and zero across attribute pages', async () => {
  listReadings
    .mockResolvedValueOnce({ total: 2, items: [{ identifier: 'switch', value: false }] })
    .mockResolvedValueOnce({ total: 2, items: [{ identifier: 'level', value: 0 }] })
  expect((await fetchLatestReadings('device', 'attribute')).map(row => row.value)).toEqual([false, 0])
  expect(listReadings).toHaveBeenLastCalledWith('device', {
    kind: 'attribute',
    latestOnly: true,
    page: 2,
    pageSize: 100
  })
})

it('keeps the display metadata and distinguishes attribute IDs from sample IDs', async () => {
  listReadings.mockResolvedValueOnce({
    total: 1,
    items: [{ identifier: 'level', sampleId: 'sample', attributeId: 'attr', label: '水位', unit: 'm', value: 0 }]
  })
  expect(await fetchLatestReadings('device', 'attribute')).toMatchObject([
    { id: 'sample', attributeId: 'attr', key: 'level', label: '水位', unit: 'm', value: 0 }
  ])
})
