import { nativeHttpOptions } from '@tp/device-management/metadata-http'
import { localStg } from '@/utils/storage'
import { createDeviceLifecycleNativeClient } from './device-lifecycle-native-transport'

/** Native Encore device write operations (gateway membership, state, template binding, deletion). */
export const deviceLifecycleNative = createDeviceLifecycleNativeClient(nativeHttpOptions(localStg))

export { DeviceLifecycleNativeError } from './device-lifecycle-native-transport'
export type {
  AcceptedOperation,
  AdministrativeState,
  DeviceOperation,
  GatewayMembership,
  SetGatewayMembership,
  SetTemplateBinding
} from './device-lifecycle-native-transport'
