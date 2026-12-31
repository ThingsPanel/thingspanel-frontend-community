import { nativeHttpOptions } from '@tp/device-management/metadata-http'
import { localStg } from '@/utils/storage'
import { createDeviceCredentialNativeClient } from './device-credentials-native-transport'

/** Native credential reads and audited one-time creation using Community auth. */
export const deviceCredentialsNative = createDeviceCredentialNativeClient(nativeHttpOptions(localStg))

export { DeviceCredentialNativeError } from './device-credentials-native-transport'
export type {
  CredentialChangeAccepted,
  CreateDeviceCredential,
  DeviceCredentialNativeClient,
  DeviceCredentialNativeErrorBody,
  DeviceCredentialSecret,
  DeviceCredentialSummary,
  DeviceCredentialSummaryPage,
  DeviceCredentialListQuery
} from './device-credentials-native-transport'
