import { DeviceDiagnosticsNativeError } from '@tp/device-management/metadata-errors'
export { DeviceDiagnosticsNativeError }
import { createDiagnosticsClient, type DeviceDiagnosticsNativeClient } from '@tp/device-management/diagnostics'
export * from '@tp/device-management/diagnostics'
import { bindMetadataRequest, createMetadataNativeRequester, type MetadataNativeHttpOptions } from './metadata-native-http'

export type DeviceDiagnosticsNativeOptions = MetadataNativeHttpOptions

export function createDeviceDiagnosticsNativeClient(
  options: DeviceDiagnosticsNativeOptions
): DeviceDiagnosticsNativeClient {
  const request = createMetadataNativeRequester({ ...options, resourceName: 'Device diagnostics' })
  return createDiagnosticsClient(
    bindMetadataRequest(request, DeviceDiagnosticsNativeError)
  )
}
