import { DeviceLifecycleNativeError } from '@tp/device-management/metadata-errors'
export { DeviceLifecycleNativeError }
import { createLifecycleClient, type DeviceLifecycleClient, type AcceptedOperation as Accepted } from '@tp/device-management/lifecycle'
import type { components } from './generated/device-metadata/types'
import { bindMetadataRequest, createMetadataNativeRequester, requireNativeStrongEtag, type MetadataNativeHttpOptions } from './metadata-native-http'

export type DeviceOperation = components['schemas']['Operation']
export type GatewayMembership = components['schemas']['GatewayMembership']
export type SetGatewayMembership = components['schemas']['SetGatewayMembership']
export type AdministrativeState = components['schemas']['AdministrativeState']
export type SetAdministrativeState = components['schemas']['SetAdministrativeState']
export type SetTemplateBinding = components['schemas']['SetTemplateBinding']

export type DeviceLifecycleNativeOptions = MetadataNativeHttpOptions

export type AcceptedOperation = Accepted<DeviceOperation>
export type DeviceLifecycleNativeClient = DeviceLifecycleClient<components['schemas']>

export function createDeviceLifecycleNativeClient(options: DeviceLifecycleNativeOptions): DeviceLifecycleNativeClient {
  const request = createMetadataNativeRequester({ ...options, resourceName: 'Device' })
  return createLifecycleClient<components['schemas']>(
    bindMetadataRequest(request, DeviceLifecycleNativeError),
    requireNativeStrongEtag
  )
}
