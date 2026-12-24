import { afterEach, expect, it, vi } from 'vitest'
import { readCumulativeDeviceStatistics } from '@/service/api/device-runtime-cumulative-statistics'

vi.mock('@/utils/storage', () => ({ localStg: { get: () => 'fixture' } }))

afterEach(() => vi.unstubAllGlobals())

it('reads native lifetime counts and leaves incomplete counters unknown', async () => {
  const fetch = vi.fn(async () =>
    Response.json({
      data: { deviceId: 'a', stats: { uplink: { success: 9, total: 10 }, storage: { success: null, total: null } } },
      meta: { requestId: 'trace' }
    })
  )
  vi.stubGlobal('fetch', fetch)
  const stats = await readCumulativeDeviceStatistics('a')
  expect(fetch).toHaveBeenCalledWith(
    '/api/v2/devices/a/cumulative-statistics',
    expect.objectContaining({ method: 'GET' })
  )
  expect(stats?.uplink.successRate).toBe(0.9)
  expect(stats?.storage.complete).toBe(false)
  expect(stats?.downlink.complete).toBe(false)
  expect(await readCumulativeDeviceStatistics('b')).toBeNull()
})
