import { deviceNative } from './device-native'
import { templateNative } from './template-native'
import { thingModelNative } from './thingmodel-native'
import { fromNativeField } from '@/views/device/template/native-field-mapping'
import type { FieldKind } from './thingmodel-native-transport'

async function publishedMetrics(
  binding: { modelId: string; publishedRevision: number; snapshotId?: string },
  kinds: FieldKind[]
) {
  const snapshot = await thingModelNative.version(binding.modelId, binding.publishedRevision)
  if (
    (binding.snapshotId !== undefined && snapshot.snapshotID !== binding.snapshotId) ||
    snapshot.modelID !== binding.modelId ||
    snapshot.publishedRevision !== binding.publishedRevision
  ) {
    throw new Error('物模型版本与绑定不一致')
  }

  const data = kinds
    .map(kind => ({
      data_source_type: kind === 'ATTRIBUTE' ? 'attributes' : kind.toLowerCase(),
      options: snapshot.model.fields
        .filter(
          field =>
            field.kind === kind &&
            (kind === 'COMMAND' ? field.access.write : kind === 'EVENT' ? field.access.observe : field.access.read)
        )
        .map(field => {
          const info = fromNativeField(field)
          return {
            key: field.identifier,
            label: field.nameI18n.default,
            data_type: typeof info.data_type === 'string' ? info.data_type : 'String',
            params: info.params,
            enum: info.additional_info,
            unit: field.unit
          }
        })
    }))
    .filter(group => group.options.length > 0)
  return { data, error: null }
}

export async function templateMetrics(id: string, kinds: FieldKind[]) {
  try {
    const { template } = await templateNative.get(id)
    const binding = template.configuration.model
    if (!binding?.modelId || !binding.publishedRevision) throw new Error('请先在设备模板中绑定已发布的物模型版本')
    return await publishedMetrics(binding, kinds)
  } catch (error) {
    window.$message?.error('无法读取模板的已发布物模型，请检查模板绑定或重新选择模板')
    return { data: [], error }
  }
}

export async function deviceMetrics(deviceId: string, kinds: FieldKind[]) {
  try {
    if (!deviceId?.trim()) throw new Error('请选择设备')
    const { binding } = await deviceNative.readTemplateBinding(deviceId)
    if (!binding.modelBinding?.snapshotId) throw new Error('设备未绑定物模型')
    return await publishedMetrics(binding.modelBinding, kinds)
  } catch (error) {
    window.$message?.error('无法读取设备绑定的物模型，请检查设备权限与模型版本')
    return { data: [], error }
  }
}
