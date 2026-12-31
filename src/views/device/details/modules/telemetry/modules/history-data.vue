<script setup lang="ts">
import { tableThemeOverrides as baseTableTheme } from '@/utils/table-theme'
import { newIdempotencyKey } from '@/service/api/device-write-attempt'
import { deviceRuntimeNative } from '@/service/api/device-runtime-native'
import { $t } from '@/locales'
import { useLoading } from '~/packages/hooks'
import { demoHistory, isDeviceDetailDemo } from '@/utils/device-detail-demo-data'
import ReadingHistory from '@tp/device-management/ReadingHistory.vue'

type Host = InstanceType<typeof ReadingHistory>['$props']['host']
const props = defineProps<{
  deviceId: string
  theName?: string
  theUnit?: string
  theKey: string
}>()
const host: Host = {
  newIdempotencyKey,
  deviceRuntimeNative,
  translate: $t as Host['translate'],
  useLoading,
  demoHistory,
  isDeviceDetailDemo,
  tableThemeOverrides: { ...baseTableTheme, tdPaddingMedium: '9px 12px' }
}
</script>

<template>
  <ReadingHistory v-bind="props" :host="host" />
</template>
