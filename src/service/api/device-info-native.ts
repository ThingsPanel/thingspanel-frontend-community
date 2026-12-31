import { createDeviceInfoClient, type DeviceInfoSnapshot as Snapshot } from '@tp/device-management/info'
import { localStg } from '@/utils/storage'
import {
  createMetadataNativeRequester,
  requireNativeStrongEtag,
  type MetadataNativeHttpOptions
} from './metadata-native-http'
import { DeviceNativeError, type Device } from './device-native-transport'

export { encodeInfoPayload, readDeviceInfoTokens, type InfoScalarTokens } from '@tp/device-management/info'
export type DeviceInfoSnapshot = Snapshot<Device>

export function createDeviceInfoNativeClient(options: MetadataNativeHttpOptions) {
  const request = createMetadataNativeRequester({ ...options, resourceName: 'Device' })
  return createDeviceInfoClient<Device>(
    (path, init) => request<Device, DeviceNativeError>(path, 200, (status, body) => new DeviceNativeError(status, body), init),
    requireNativeStrongEtag
  )
}

export const deviceInfoNative = createDeviceInfoNativeClient({
  fetch: (input, init) => globalThis.fetch(input, init),
  getToken: () => localStg.get('token') as string | undefined,
  getLanguage: () => localStg.get('lang') as string | undefined
})
