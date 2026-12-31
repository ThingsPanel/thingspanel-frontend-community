<script setup lang="ts">
import { $t } from '@/locales'
import DistributionAndTable from '@/views/device/details/modules/public/distribution-and-table.vue'
import { deviceRuntimeNative } from '@/service/api/device-runtime-native'
import { attributeDataPub, getAttributeDataSetLogs } from '@/service/api/device'
import type { DeviceConfigNativeBinding } from '@/service/api/native-template-binding'
import { resolveDeviceNativeModel } from '@/views/device/native-model-consumption'
import { formatNativeAttributeValue } from '@/views/device/native-device-model-contract'
import { useNativeDeviceMetadata } from '@/views/device/use-native-device-metadata'
import { controlLogStatus } from './public/control-log-status'
import Attributes from '@tp/device-management/Attributes.vue'

type Host = InstanceType<typeof Attributes>['$props']['host']
const props = defineProps<{
  id: string
  deviceData?: { device_config?: DeviceConfigNativeBinding | null }
}>()
const host: Host = {
  translate: $t as Host['translate'],
  DistributionAndTable,
  deviceRuntimeNative,
  attributeDataPub,
  getAttributeDataSetLogs,
  formatNativeAttributeValue,
  controlLogStatus,
  useMetadata: (binding, kind) => useNativeDeviceMetadata(binding, kind, resolveDeviceNativeModel),
  statusWidth: 165
}
</script>

<template>
  <Attributes v-bind="props" :host="host" />
</template>
