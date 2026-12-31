import { DeviceSimulatorNativeError } from '@tp/device-management/metadata-errors'
export { DeviceSimulatorNativeError }
import { createSimulatorClient, type SimulatorClient } from '@tp/device-management/simulator'
export { FIRST_PROFILE_ETAG } from '@tp/device-management/simulator'
import type { components } from './generated/device-metadata/types'
import { bindMetadataRequest, createMetadataNativeRequester, type MetadataNativeHttpOptions } from './metadata-native-http'

export type SimulatorProfile = components['schemas']['SimulatorProfile']
export type UpdateSimulatorProfile = components['schemas']['UpdateSimulatorProfile']
export type SimulationSession = components['schemas']['SimulationSession']
export type SimulationRun = components['schemas']['SimulationRun']

export type DeviceSimulatorNativeOptions = MetadataNativeHttpOptions

export type DeviceSimulatorNativeClient = SimulatorClient<SimulatorProfile, UpdateSimulatorProfile, SimulationSession, SimulationRun>

export function createDeviceSimulatorNativeClient(options: DeviceSimulatorNativeOptions): DeviceSimulatorNativeClient {
  const request = createMetadataNativeRequester({ ...options, resourceName: 'Device simulator' })
  return createSimulatorClient(
    bindMetadataRequest(request, DeviceSimulatorNativeError),
    error => error instanceof DeviceSimulatorNativeError && error.status === 404
  )
}
