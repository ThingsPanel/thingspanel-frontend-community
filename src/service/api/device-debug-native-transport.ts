import { DeviceDebugNativeError } from '@tp/device-management/metadata-errors'
export { DeviceDebugNativeError }
import { createDebugClient, type DeviceDebugNativeClient } from '@tp/device-management/debug'
export type { DeviceDebugNativeClient } from '@tp/device-management/debug'
import type { components } from './generated/device-metadata/types'
import { bindMetadataRequest, createMetadataNativeRequester, type MetadataNativeHttpOptions } from './metadata-native-http'

export type DebugSession = components['schemas']['DebugSession']
export type DebugLog = components['schemas']['DebugLog']
export type DebugLogPage = components['schemas']['DebugLogPage']

export type DeviceDebugNativeOptions = MetadataNativeHttpOptions

export function createDeviceDebugNativeClient(options: DeviceDebugNativeOptions): DeviceDebugNativeClient {
  const request = createMetadataNativeRequester({ ...options, resourceName: 'Device debug' })
  return createDebugClient(
    bindMetadataRequest(request, DeviceDebugNativeError),
    'debug-session'
  )
}

export { parseStoredDebugSession, type StoredDebugSession } from '@tp/device-management/debug'
