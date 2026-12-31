<script setup lang="ts">
import { computed, ref } from 'vue'
import { tableThemeOverrides as baseTableTheme } from '@/utils/table-theme'
import { useThemeStore } from '@/store/modules/theme'
import { deviceRuntimeNative } from '@/service/api/device-runtime-native'
import { $t } from '@/locales'
import { message } from '@/utils/common/discrete'
import ChartComponent from './ChartComponent.vue'
import { useLoading } from '~/packages/hooks'
import { demoTimeSeries, isDeviceDetailDemo } from '@/utils/device-detail-demo-data'
import ReadingCurve from '@tp/device-management/ReadingCurve.vue'

type Host = InstanceType<typeof ReadingCurve>['$props']['host']
const props = defineProps<{
  deviceId: string
  theKey: string
  headerExport?: boolean
  theName: string
  theUnit: string
}>()
const curve = ref<{ exportData(): void; canExport: boolean } | null>(null)
defineExpose({ exportData: () => curve.value?.exportData(), canExport: computed(() => !!curve.value?.canExport) })
const host: Host = {
  useThemeStore,
  deviceRuntimeNative,
  translate: $t as Host['translate'],
  message,
  ChartComponent,
  useLoading,
  demoTimeSeries,
  isDeviceDetailDemo,
  tableThemeOverrides: { ...baseTableTheme, tdPaddingMedium: '9px 12px' }
}
</script>

<template>
  <ReadingCurve ref="curve" v-bind="props" :host="host" />
</template>
