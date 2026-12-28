import { createDeviceCommandNativeClient } from '@/service/api/device-command-native-transport'
import { createDeviceNativeClient } from '@/service/api/device-native-transport'
import { createThingModelNativeClient } from '@/service/api/thingmodel-native-transport'
import { createNativeChartCommandWriter } from '@/utils/thingsvis/native-command-write'
import { isPublishSuccess, resolveChartWrite } from '@/utils/thingsvis/chart-control'
import {
  type createReportTracker,
  deviceControlRequest,
  isControlAccepted,
  type DeviceControls
} from '@/utils/thingsvis/device-control'

export function createMobileWriter(context: any) {
  const options = {
    fetch: context.nativeFetch,
    getToken: () => context.session.token,
    getLanguage: () => context.session.lang
  }
  const native = createNativeChartCommandWriter({
    devices: createDeviceNativeClient(options),
    models: createThingModelNativeClient(options),
    commands: createDeviceCommandNativeClient(options),
    newKey: () => crypto.randomUUID()
  })
  return async (
    deviceId: string,
    fields: any[],
    data: unknown,
    isNative: boolean,
    controls: DeviceControls,
    reports: ReturnType<typeof createReportTracker>
  ) => {
    const request = deviceControlRequest(controls, data)
    if (request) {
      if (isNative) throw new Error('原生设备必须使用固定物模型命令')
      const binding = controls.items.find(item => item.id === request.controlId)!
      const pending = reports.wait(binding.readIdentifier, request.value)
      try {
        const response = await context.request(
          `/api/v2/devices/${encodeURIComponent(deviceId)}/control-executions`,
          request,
          'POST',
          true,
          { idempotencyKey: crypto.randomUUID(), expectedStatus: 202 }
        )
        if (response?.code !== 200 || !isControlAccepted(response.data, request.controlId))
          throw new Error('设备控制未受理')
        return { report: pending.result }
      } catch (error) {
        pending.cancel()
        throw error
      }
    }
    const write = resolveChartWrite(fields, data, isNative)
    if (isNative) {
      const receipt = await native(deviceId, write.id, JSON.stringify(write.value))
      if (!receipt.success) throw new Error(receipt.error || '设备命令未受理')
      return receipt
    }
    const payload =
      write.kind === 'command'
        ? { device_id: deviceId, identify: write.id, value: JSON.stringify(write.value) }
        : { device_id: deviceId, value: JSON.stringify({ [write.id]: write.value }) }
    const receipt = await context.api(`${write.kind}/datas/pub`, payload, 'POST')
    if (!isPublishSuccess({ error: null, data: receipt })) throw new Error('设备控制未受理')
    return receipt
  }
}
