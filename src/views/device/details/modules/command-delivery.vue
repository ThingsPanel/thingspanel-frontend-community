<script setup lang="ts">
import DistributionAndTable from '@/views/device/details/modules/public/distribution-and-table.vue'
import { deviceCommandNative } from '@/service/api/device-command-native'
import { commandDataPub, getCommandDataSetLogs } from '@/service/api/device'
import { newIdempotencyKey } from '@/service/api/device-write-attempt'
import { $t } from '@/locales'
import {
  hasNativeDeviceBinding,
  nativeCommandOptions,
  resolveDeviceNativeModel
} from '@/views/device/native-model-consumption'
import { controlLogStatus } from './public/control-log-status'
import Commands from '@tp/device-management/Commands.vue'

type Host = InstanceType<typeof Commands>['$props']['host']
const props = defineProps<{
  id: string
  deviceData?: Record<string, any>
}>()
const host: Host = {
  DistributionAndTable,
  deviceCommandNative,
  commandDataPub,
  getCommandDataSetLogs,
  newIdempotencyKey,
  translate: $t as Host['translate'],
  hasNativeDeviceBinding,
  nativeCommandOptions,
  resolveDeviceNativeModel,
  controlLogStatus,
  notify: () => window.$message
}
</script>

<template>
  <Commands v-bind="props" :host="host" />
</template>
