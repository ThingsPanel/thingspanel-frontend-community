import { deviceRuntimeNative } from './device-runtime-native'
import { telemetryStatisticData as readHistory, type HistoryParams } from '@tp/device-management/telemetry-history'

export function telemetryStatisticData(params: HistoryParams, _config: Record<string, unknown> = {}) {
  return readHistory(deviceRuntimeNative, params)
}
