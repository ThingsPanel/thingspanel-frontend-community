<script setup lang="ts">
import { v4 as uuidv4 } from 'uuid'
import { RefreshOutline, TrendingUpOutline, TimeOutline } from '@vicons/ionicons5'
import { deviceRuntimeNative } from '@/service/api/device-runtime-native'
import { deviceCommandNative } from '@/service/api/device-command-native'
import { localStg } from '@/utils/storage'
import { deviceNative } from '@/service/api/device-native'
import {
  hasNativeDeviceBinding,
  nativeCommandOptions,
  resolveDeviceNativeModel
} from '@/views/device/native-model-consumption'
import { decorateNativeTelemetryRows } from '@/views/device/native-device-model-contract'
import HistoryData from '@/views/device/details/modules/telemetry/modules/history-data.vue'
import TimeSeriesData from '@/views/device/details/modules/telemetry/modules/time-series-data.vue'
import { $t } from '@/locales'
import CompactReadings from '@tp/device-management/CompactReadings.vue'
import type { CompactHost, DeviceRow } from '@tp/device-management/compact'

const props = defineProps<{
  filters: Record<string, unknown>
  groupId: string
  groupScope: 'all' | 'ungrouped' | 'group'
  groupName: string
}>()

const emit = defineEmits<{
  'open-device': [device: DeviceRow]
}>()

const host: CompactHost = {
  RefreshOutline, TrendingUpOutline, TimeOutline, HistoryData, TimeSeriesData,
  translate: $t as CompactHost['translate'],
  token: () => localStg.get('token'),
  newKey: () => uuidv4({ random: globalThis.crypto.getRandomValues(new Uint8Array(16)) }),
  list: query => deviceNative.list(query as Parameters<typeof deviceNative.list>[0]),
  runtime: deviceRuntimeNative,
  commands: deviceCommandNative,
  hasBinding: hasNativeDeviceBinding,
  async resolve(binding) {
    const resolved = await resolveDeviceNativeModel(binding)
    if (!resolved) return null
    return {
      snapshotId: resolved.snapshot.snapshotID,
      commands: nativeCommandOptions(resolved.snapshot.model),
      fields: resolved.platformFields,
      decorate: rows => decorateNativeTelemetryRows(rows, resolved.platformFields)
    }
  }
}
</script>

<template>
  <CompactReadings
    v-bind="props"
    :host="host"
    @open-device="emit('open-device', $event)"
  />
</template>
