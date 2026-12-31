import { nativeHttpOptions } from '@tp/device-management/metadata-http'
import { localStg } from '@/utils/storage'
import { createDeviceSimulatorNativeClient } from './device-simulator-native-transport'

/** Native Encore device simulator (profile, sessions, runs). */
export const deviceSimulatorNative = createDeviceSimulatorNativeClient(nativeHttpOptions(localStg))

export { DeviceSimulatorNativeError, FIRST_PROFILE_ETAG } from './device-simulator-native-transport'
export type { SimulationRun, SimulationSession, SimulatorProfile } from './device-simulator-native-transport'
