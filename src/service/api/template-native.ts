import { nativeHttpOptions } from '@tp/device-management/metadata-http'
import { localStg } from '@/utils/storage'
import { createTemplateNativeClient } from './template-native-transport'

/** Native device access template reads using the existing Community auth store. */
export const templateNative = createTemplateNativeClient(nativeHttpOptions(localStg))

export { TemplateNativeError } from './template-native-transport'
export type {
  ConnectionProviderPage,
  CreateDeviceAccessTemplate,
  DeviceAccessTemplate,
  DeviceAccessTemplateListQuery,
  DeviceAccessTemplatePage,
  UpdateDeviceAccessTemplate,
  TemplateNativeClient,
  TemplateNativeErrorBody
} from './template-native-transport'
