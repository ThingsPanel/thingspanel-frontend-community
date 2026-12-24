import { deviceRuntimeNative, type ReadingQuery } from './device-runtime-native'
import { waitForReadingExport } from './device-runtime-export-wait'

const TELEMETRY_TIME_RANGE_MS: Record<string, number> = {
  last_5m: 5 * 60 * 1000,
  last_15m: 15 * 60 * 1000,
  last_30m: 30 * 60 * 1000,
  last_1h: 60 * 60 * 1000,
  last_3h: 3 * 60 * 60 * 1000,
  last_6h: 6 * 60 * 60 * 1000,
  last_12h: 12 * 60 * 60 * 1000,
  last_24h: 24 * 60 * 60 * 1000,
  last_3d: 3 * 24 * 60 * 60 * 1000,
  last_7d: 7 * 24 * 60 * 60 * 1000,
  last_15d: 15 * 24 * 60 * 60 * 1000,
  last_30d: 30 * 24 * 60 * 60 * 1000,
  last_60d: 60 * 24 * 60 * 60 * 1000,
  last_90d: 90 * 24 * 60 * 60 * 1000,
  last_6m: 180 * 24 * 60 * 60 * 1000,
  last_1y: 365 * 24 * 60 * 60 * 1000
}

function resolveTelemetryHistoryRange(params: any) {
  const startTime = Number(params?.start_time)
  const endTime = Number(params?.end_time)

  if (params?.time_range === 'custom' && Number.isFinite(startTime) && Number.isFinite(endTime)) {
    return { start_time: startTime, end_time: endTime }
  }

  const duration = TELEMETRY_TIME_RANGE_MS[String(params?.time_range || '')]
  if (!duration) return null

  const currentTime = Date.now()
  return {
    start_time: currentTime - duration,
    end_time: currentTime
  }
}

export async function telemetryStatisticData(params: any, _config: Record<string, unknown> = {}) {
  try {
    const range = resolveTelemetryHistoryRange(params)
    if (!range || range.start_time >= range.end_time || !params.device_id || !params.key)
      throw new Error('历史查询条件不完整')
    const end = range.end_time + 1
    const id = params.device_id
    if (params.is_export) {
      const first = await deviceRuntimeNative.exportReadings(
        id,
        {
          identifiers: [params.key],
          from: new Date(range.start_time).toISOString(),
          to: new Date(end).toISOString(),
          format: 'csv'
        },
        crypto.randomUUID()
      )
      const job = await waitForReadingExport(deviceRuntimeNative, first)
      const file = await deviceRuntimeNative.downloadArtifact(job.downloadId)
      const a = document.createElement('a')
      a.href = URL.createObjectURL(file.blob)
      a.download = file.fileName
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 60000)
      return { data: [], error: null }
    }
    const grouped = params.aggregate_window && params.aggregate_window !== 'no_aggregate'
    const rows: { x: number; y: number; key: string }[] = []
    for (let to = end; to > range.start_time; ) {
      const from = grouped ? range.start_time : Math.max(range.start_time, to - 86400000)
      const query: ReadingQuery = {
        kind: 'telemetry',
        identifier: params.key,
        from: new Date(from).toISOString(),
        to: new Date(to).toISOString(),
        pageSize: 100
      }
      if (grouped) {
        query.aggregation = params.aggregate_function || 'avg'
        query.window = params.aggregate_window === '1mo' ? '30d' : params.aggregate_window
      }
      for (let page = 1; ; page++) {
        const result = await deviceRuntimeNative.listReadings(id, { ...query, page })
        if (result.page !== page || (page * 100 < result.total && result.items.length !== 100))
          throw new Error('历史读数未完整加载')
        for (const item of result.items) {
          const x = Date.parse(item.observedAt)
          const y = item.value === null || item.value === '' ? NaN : Number(item.value)
          if (Number.isFinite(x) && Number.isFinite(y)) rows.push({ key: item.identifier, x, y })
        }
        if (page * 100 >= result.total) break
      }
      to = from
    }
    return { data: rows.sort((a, b) => a.x - b.x), error: null }
  } catch (error) {
    return { data: null, error }
  }
}
