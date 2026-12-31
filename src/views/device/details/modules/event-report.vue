<script setup lang="ts">
import DistributionAndTable from '@/views/device/details/modules/public/distribution-and-table.vue'
import { deviceRuntimeNative } from '@/service/api/device-runtime-native'
import { $t } from '@/locales'
import type { DeviceConfigNativeBinding } from '@/service/api/native-template-binding'
import { resolveDeviceNativeModel } from '@/views/device/native-model-consumption'
import { useNativeDeviceMetadata } from '@/views/device/use-native-device-metadata'
import Events from '@tp/device-management/Events.vue'

type Host = InstanceType<typeof Events>['$props']['host']
const props = defineProps<{
  id: string
  deviceData?: { device_config?: DeviceConfigNativeBinding | null }
}>()
const host: Host = {
  DistributionAndTable,
  deviceRuntimeNative,
  translate: $t as Host['translate'],
  useMetadata: (binding, kind) => useNativeDeviceMetadata(binding, kind, resolveDeviceNativeModel)
}
</script>

<template>
  <Events v-bind="props" :host="host" />
</template>
