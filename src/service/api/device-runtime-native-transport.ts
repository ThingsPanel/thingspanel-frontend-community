import { createRuntimeClient, type RuntimeClient } from '@tp/device-management/runtime'
export type { ReadingQuery, StatusHistoryQuery, ReadingExportBody, ReadingExportResult } from '@tp/device-management/runtime'
import type { ImportedDeviceAccess } from './device-native-transport'
import type { components } from './generated/device-metadata/types'
import { createReadingDownload, runtimeErrorMessage as describeRuntimeError } from '@tp/device-management/reading-download'
import { bindMetadataRequest, createMetadataNativeRequester, type MetadataNativeErrorBody, type MetadataNativeHttpOptions } from './metadata-native-http'

export type Reading = components['schemas']['Reading'] & { label?: string; unit?: string; attributeId?: string }
export type ReadingPage = Omit<components['schemas']['ReadingPage'], 'items'> & { items: Reading[] }
export type RuntimeState = components['schemas']['RuntimeState']
export type ConnectionInfo = components['schemas']['ConnectionInfo'] & { importedAccess?: ImportedDeviceAccess }
export type DeviceStatusEventPage = components['schemas']['DeviceStatusEventPage']

export type DeviceRuntimeNativeOptions = MetadataNativeHttpOptions

export function runtimeErrorMessage(status: number, body?: MetadataNativeErrorBody): string {
  return describeRuntimeError(status, body, true)
}

export class DeviceRuntimeNativeError extends Error {
  constructor(
    readonly status: number,
    readonly body?: MetadataNativeErrorBody
  ) {
    super(runtimeErrorMessage(status, body))
    this.name = 'DeviceRuntimeNativeError'
  }

  get code(): string | undefined {
    return this.body?.code
  }
}

export type DeviceRuntimeNativeClient = RuntimeClient<{
  RuntimeState: RuntimeState
  ConnectionInfo: ConnectionInfo
  ReadingPage: ReadingPage
  DeviceStatusEventPage: DeviceStatusEventPage
}>

export function createDeviceRuntimeNativeClient(options: DeviceRuntimeNativeOptions): DeviceRuntimeNativeClient {
  const request = createMetadataNativeRequester({ ...options, resourceName: 'Device runtime' })
  return createRuntimeClient(
    bindMetadataRequest(request, DeviceRuntimeNativeError),
    createReadingDownload(options, DeviceRuntimeNativeError)
  )
}
