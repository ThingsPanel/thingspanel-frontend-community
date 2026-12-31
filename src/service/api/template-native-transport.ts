import type { components, operations } from './generated/device-metadata/types'
import {
  bindMetadataRequest,
  createMetadataNativeRequester,
  requireNativeStrongEtag,
  type MetadataNativeErrorBody,
  type MetadataNativeHttpOptions
} from './metadata-native-http'

export type DeviceAccessTemplateListQuery = NonNullable<operations['listDeviceAccessTemplates']['parameters']['query']>
export type ConnectionProviderPage = components['schemas']['ConnectionProviderPage']
export type DeviceAccessTemplatePage = components['schemas']['DeviceAccessTemplatePage']
export type DeviceAccessTemplate = components['schemas']['DeviceAccessTemplate']
export type CreateDeviceAccessTemplate = components['schemas']['CreateDeviceAccessTemplate']
export type UpdateDeviceAccessTemplate = components['schemas']['UpdateDeviceAccessTemplate']
export type TemplateNativeErrorBody = MetadataNativeErrorBody
export type ProcessingScriptTestRequest = components['schemas']['ProcessingScriptTest']
export type ProcessingScriptTestResult = components['schemas']['ProcessingScriptTestResult']

import {
  createTemplateNativeClient as createClient,
  TemplateNativeError,
  type TemplateNativeClient as Client,
  queryString,
} from '@tp/device-management/access-template'
export { TemplateNativeError, type TemplateReference, type TemplateReferencePage } from '@tp/device-management/access-template'

export interface TemplateNativeClient extends Client<
  DeviceAccessTemplateListQuery,
  DeviceAccessTemplatePage,
  DeviceAccessTemplate,
  CreateDeviceAccessTemplate,
  UpdateDeviceAccessTemplate,
  ProcessingScriptTestRequest,
  ProcessingScriptTestResult
> {
  listConnectionProviders(
    query?: operations['listConnectionProviders']['parameters']['query']
  ): Promise<ConnectionProviderPage>
}

export function createTemplateNativeClient(options: MetadataNativeHttpOptions): TemplateNativeClient {
  const request = createMetadataNativeRequester({ ...options, resourceName: 'Device access template' })
  const client = createClient<
    DeviceAccessTemplateListQuery,
    DeviceAccessTemplatePage,
    DeviceAccessTemplate,
    CreateDeviceAccessTemplate,
    UpdateDeviceAccessTemplate,
    ProcessingScriptTestRequest,
    ProcessingScriptTestResult
  >(
    bindMetadataRequest(request, TemplateNativeError),
    requireNativeStrongEtag
  )
  return {
    ...client,
    async listConnectionProviders(query) {
      const { data } = await request<ConnectionProviderPage, TemplateNativeError>(
        `/api/v2/connection-providers${queryString(query)}`,
        200,
        (status, body) => new TemplateNativeError(status, body),
        { method: 'GET' }
      )
      return data
    },
  }
}
