import { nativeHttpOptions } from '@tp/device-management/metadata-http'
import { localStg } from '@/utils/storage'
import { createDeviceDebugNativeClient } from './device-debug-native-transport'

/** Native Encore device debug sessions and logs. */
export const deviceDebugNative = createDeviceDebugNativeClient(nativeHttpOptions(localStg))

export { DeviceDebugNativeError, parseStoredDebugSession } from './device-debug-native-transport'
export type { DebugLog, DebugLogPage, DebugSession, StoredDebugSession } from './device-debug-native-transport'
