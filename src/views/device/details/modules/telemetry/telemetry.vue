<script setup lang="ts">
import { defineAsyncComponent } from 'vue'
import { useWebSocket } from '@vueuse/core'
import { MovingNumbers } from 'moving-numbers-vue3'
import { deviceRuntimeNative } from '@/service/api/device-runtime-native'
import NativeDeviceSimulator from './native-device-simulator.vue'
import { localStg } from '@/utils/storage'
import { getWebsocketServerUrl, isJSON } from '@/utils/common/tool'
import { deviceBindingRequiresNativeModel, resolveDeviceNativeModel } from '@/views/device/native-model-consumption'
import { decorateNativeTelemetryRows } from '@/views/device/native-device-model-contract'
import { $t } from '@/locales'
import Telemetry from '@tp/device-management/Telemetry.vue'

type Host = InstanceType<typeof Telemetry>['$props']['host']
const props = defineProps<{
  id: string
  deviceData?: Record<string, any>
}>()
const HistoryData = defineAsyncComponent(() => import('./modules/history-data.vue'))
const TimeSeriesData = defineAsyncComponent(() => import('./modules/time-series-data.vue'))
const host: Host = {
  useWebSocket,
  MovingNumbers,
  deviceRuntimeNative,
  NativeDeviceSimulator,
  token: () => localStg.get('token'),
  getWebsocketServerUrl,
  isJSON,
  deviceBindingRequiresNativeModel,
  resolveDeviceNativeModel,
  decorateNativeTelemetryRows,
  translate: $t as Host['translate'],
  HistoryData,
  TimeSeriesData
}
</script>

<template>
  <Telemetry class="telemetry-themed" v-bind="props" :host="host" />
</template>
