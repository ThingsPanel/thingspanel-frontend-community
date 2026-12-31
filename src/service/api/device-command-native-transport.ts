import { DeviceCommandNativeError } from '@tp/device-management/metadata-errors'
export { DeviceCommandNativeError }
import { createCommandClient, type CommandClient, type CommandListQuery as ListQuery } from '@tp/device-management/commands'
export type { CommandSubmitBody } from '@tp/device-management/commands'
import type { components } from './generated/device-metadata/types'
import { bindMetadataRequest, createMetadataNativeRequester, type MetadataNativeHttpOptions } from './metadata-native-http'

export type CommandReceipt = components['schemas']['CommandReceipt']
export type CommandReceiptPage = components['schemas']['CommandReceiptPage']

export type DeviceCommandNativeOptions = MetadataNativeHttpOptions

export type DeviceCommandNativeClient = CommandClient<CommandReceipt, CommandReceiptPage>
export type CommandListQuery = ListQuery<CommandReceipt>

export function createDeviceCommandNativeClient(options: DeviceCommandNativeOptions): DeviceCommandNativeClient {
  const request = createMetadataNativeRequester({ ...options, resourceName: 'Device command' })
  return createCommandClient<CommandReceipt, CommandReceiptPage>(
    bindMetadataRequest(request, DeviceCommandNativeError)
  )
}
