import { nativeHttpOptions } from '@tp/device-management/metadata-http'
import { localStg } from '@/utils/storage'
import { createDeviceRuntimeNativeClient } from './device-runtime-native-transport'

/** Native Encore device runtime reads (state, readings). */
export const deviceRuntimeNative = createDeviceRuntimeNativeClient(nativeHttpOptions(localStg))

export { DeviceRuntimeNativeError } from './device-runtime-native-transport'
export type {
  DeviceStatusEventPage,
  Reading,
  ReadingPage,
  ReadingQuery,
  RuntimeState,
  StatusHistoryQuery
} from './device-runtime-native-transport'
