import { DeviceNativeError } from '@tp/device-management/metadata-errors'
export { DeviceNativeError }
import { createDeviceClient, type DeviceClient } from '@tp/device-management/devices'
import type { components, operations } from './generated/device-metadata/types'
import type { DeviceListSummary } from './device-list-rows'
import { bindMetadataRequest, createMetadataNativeRequester, requireNativeStrongEtag, type MetadataNativeErrorBody, type MetadataNativeHttpOptions } from './metadata-native-http'

export type DeviceListQuery = NonNullable<operations['listDevices']['parameters']['query']> & {
  includeSummaries?: boolean
}
export type DeviceSummaryItem = DeviceListSummary & { id: string }
export type DeviceStatisticsQuery = NonNullable<operations['getDeviceStatistics']['parameters']['query']>
export type DeviceStatistics = components['schemas']['DeviceStatistics']
export type DevicePage = components['schemas']['DevicePage']
export type Device = components['schemas']['Device']
export interface ImportedDeviceAccess {
  sourceOwner: 'community'
  sourceDeviceId: string
  sourceTemplateId: string | null
  sourceTemplateName: string | null
  protocol: string | null
  accessWay: string | null
  serviceAccessId: string | null
  readOnly: true
}
export type DeviceTemplateBinding = components['schemas']['DeviceTemplateBinding'] & {
  importedAccess?: ImportedDeviceAccess
}
export type DeviceTemplateBindingResponse = Omit<components['schemas']['DeviceTemplateBindingResponse'], 'data'> & {
  data: DeviceTemplateBinding
}
export type CreateDevice = components['schemas']['CreateDevice']
export type UpdateDevice = components['schemas']['UpdateDevice']
export type DeviceNativeErrorBody = MetadataNativeErrorBody

export type DeviceNativeOptions = MetadataNativeHttpOptions

interface DeviceTypes {
  DeviceListQuery: DeviceListQuery
  DeviceSummaryItem: DeviceSummaryItem
  DevicePage: DevicePage
  DeviceStatisticsQuery: DeviceStatisticsQuery
  DeviceStatistics: DeviceStatistics
  DeviceTemplateBinding: DeviceTemplateBinding
  CreateDevice: CreateDevice
  UpdateDevice: UpdateDevice
  Device: Device
}
export type DeviceNativeClient = DeviceClient<DeviceTypes>

export function createDeviceNativeClient(options: DeviceNativeOptions): DeviceNativeClient {
  const request = createMetadataNativeRequester({ ...options, resourceName: 'Device' })

  return createDeviceClient<DeviceTypes>(
    bindMetadataRequest(request, DeviceNativeError),
    requireNativeStrongEtag
  )
}
