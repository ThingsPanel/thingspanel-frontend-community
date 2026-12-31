import { createCredentialClient, type CredentialClient } from '@tp/device-management/credentials'
export { DeviceCredentialNativeError, type CredentialChangeAccepted } from '@tp/device-management/credentials'
import type { components, operations } from './generated/device-metadata/types'
import {
  createMetadataNativeRequester,
  type MetadataNativeErrorBody,
  type MetadataNativeHttpOptions
} from './metadata-native-http'

export type DeviceCredentialSummary = components['schemas']['CredentialDetail'] & {
  runtimeConfirmation?: 'pending' | 'confirmed' | 'failed' | 'unknown'
  runtimeFailureCode?: string
}
export type DeviceCredentialSummaryPage = Omit<components['schemas']['CredentialSummaryPage'], 'items'> & {
  items: DeviceCredentialSummary[]
}
export type CreateDeviceCredential = components['schemas']['CreateCredential']
export type DeviceCredentialSecret = components['schemas']['CredentialSecret']
export type DeviceCredentialListQuery = NonNullable<operations['listDeviceCredentials']['parameters']['query']>
export type DeviceCredentialNativeErrorBody = MetadataNativeErrorBody

interface CredentialTypes {
  DeviceCredentialListQuery: DeviceCredentialListQuery
  DeviceCredentialSummaryPage: DeviceCredentialSummaryPage
  DeviceCredentialSecret: DeviceCredentialSecret
  CreateDeviceCredential: CreateDeviceCredential
}
export type DeviceCredentialNativeClient = CredentialClient<CredentialTypes>

export function createDeviceCredentialNativeClient(options: MetadataNativeHttpOptions): DeviceCredentialNativeClient {
  const request = createMetadataNativeRequester({ ...options, resourceName: 'Device credential' })

  return createCredentialClient<CredentialTypes>(request)
}
