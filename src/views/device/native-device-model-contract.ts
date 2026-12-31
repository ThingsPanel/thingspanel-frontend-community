import type { ModelDraft } from '../../service/api/thingmodel-native-transport'
import type { PlatformField } from '../../utils/thingsvis/types'
import { nativeModelFieldsToPlatformFields } from './template/native-model-resources'
import { deviceFields, commandOptions } from '@tp/device-management/model-fields'
export * from '@tp/device-management/model-fields'

export function nativeDevicePlatformFields(model: ModelDraft): PlatformField[] {
  return deviceFields(nativeModelFieldsToPlatformFields(model))
}

export function nativeCommandOptions(model: ModelDraft) {
  return commandOptions(nativeModelFieldsToPlatformFields(model))
}
