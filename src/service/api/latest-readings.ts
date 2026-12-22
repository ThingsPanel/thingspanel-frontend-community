import { deviceRuntimeNative } from './device-runtime-native'
import type { LatestRow } from './device-runtime-rows'

export async function fetchLatestReadings(deviceId: string, kind: 'telemetry' | 'attribute') {
  const rows: LatestRow[] = []
  for (let page = 1; page <= 50; page++) {
    const result = await deviceRuntimeNative.listReadings(deviceId, { kind, latestOnly: true, page, pageSize: 100 })
    for (const item of result.items) {
      rows.push({ id: item.sampleId, key: item.identifier, ts: item.observedAt, value: item.value })
    }
    if (rows.length >= result.total || result.items.length === 0) break
  }
  return rows
}
