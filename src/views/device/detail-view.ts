import type { Device } from '@/service/api/device-native'

function legacyKind(kind: Device['deviceKind']) {
  if (kind === 'standalone') return '1'
  if (kind === 'gateway') return '2'
  return '3'
}

export function toDeviceDetailView(device: Device, templateName: string, gatewayName: string) {
  const binding = device.modelBinding
    ? {
        id: device.id,
        native_thing_model_id: device.modelBinding.modelId,
        native_thing_model_snapshot_id: device.modelBinding.snapshotId,
        native_thing_model_revision: device.modelBinding.publishedRevision,
        // This is the exact device resource revision observed with modelBinding;
        // the model identity and published revision above come only from modelBinding.
        native_binding_revision: device.resourceVersion
      }
    : null

  return {
    ...device,
    device_number: device.deviceNumber,
    device_type: legacyKind(device.deviceKind),
    device_config_id: device.templateId ?? '',
    device_config_name: templateName,
    device_config: binding,
    parent_id: device.gatewayId ?? '',
    gateway_device_name: gatewayName,
    is_online: null
  }
}
