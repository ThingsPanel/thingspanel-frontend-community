export type { CumulativeDeviceStatistics } from '@tp/device-management/diagnostics'
import { localStg } from '@/utils/storage'
import { createMetadataNativeRequester } from './metadata-native-http'
import { cumulativeStatistics, type CumulativeDeviceStatistics } from '@tp/device-management/diagnostics'

export async function readCumulativeDeviceStatistics(deviceId: string): Promise<CumulativeDeviceStatistics | null> {
  const request = createMetadataNativeRequester({
    fetch: (input, init) => globalThis.fetch(input, init),
    getToken: () => localStg.get('token') as string | undefined,
    getLanguage: () => localStg.get('lang') as string | undefined
  })
  try {
    const { data } = await request<{ deviceId: string; stats: Record<string, unknown> }, Error>(
      `/api/v2/devices/${encodeURIComponent(deviceId)}/cumulative-statistics`,
      200,
      status => new Error(`读取累计统计失败 (${status})`),
      { method: 'GET', cache: 'no-store', signal: AbortSignal.timeout(3000) }
    )
    if (data?.deviceId !== deviceId || !data.stats) return null
    return cumulativeStatistics(data.stats)
  } catch {
    return null
  }
}
