import { nativeHttpOptions } from '@tp/device-management/metadata-http'
import { localStg } from '@/utils/storage'
import { createDeviceDiagnosticsNativeClient } from './device-diagnostics-native-transport'

/** Native Encore device diagnostics: stage checks, honest counters, recent failures. */
export const deviceDiagnosticsNative = createDeviceDiagnosticsNativeClient(nativeHttpOptions(localStg))

export { DeviceDiagnosticsNativeError, counterView } from './device-diagnostics-native-transport'
export type {
  CounterView,
  DeviceDiagnostic,
  DiagnosticCheck,
  DiagnosticCounter,
  DiagnosticFailure
} from './device-diagnostics-native-transport'
