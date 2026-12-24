import { localStg } from '@/utils/storage'
import { createMetadataNativeRequester } from './metadata-native-http'
import type { DiagnosticCounter } from './device-diagnostics-native-transport'

export interface CumulativeDeviceStatistics {
  uplink: DiagnosticCounter
  downlink: DiagnosticCounter
  storage: DiagnosticCounter
}

function cumulativeCounter(value: unknown): DiagnosticCounter {
  if (value && typeof value === 'object' && 'success' in value && 'total' in value) {
    const { success, total } = value
    if (
      typeof success === 'number' &&
      typeof total === 'number' &&
      Number.isSafeInteger(success) &&
      Number.isSafeInteger(total) &&
      success >= 0 &&
      total >= success
    ) {
      return { success, total, complete: true, successRate: total > 0 ? success / total : null }
    }
  }
  return { success: null, total: null, successRate: null, complete: false }
}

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
    return {
      uplink: cumulativeCounter(data.stats.uplink),
      downlink: cumulativeCounter(data.stats.downlink),
      storage: cumulativeCounter(data.stats.storage)
    }
  } catch {
    return null
  }
}
