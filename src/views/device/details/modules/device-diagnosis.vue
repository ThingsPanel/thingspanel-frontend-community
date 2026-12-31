<script setup lang="ts">
import DeviceDiagnosis from '@tp/device-management/DeviceDiagnosis.vue'
import { useI18n } from 'vue-i18n'
import { $t } from '@/locales'
import { deviceDiagnosticsNative } from '@/service/api/device-diagnostics-native'
import { deviceDebugNative } from '@/service/api/device-debug-native'
import { newIdempotencyKey } from '@/service/api/device-write-attempt'
import { readCumulativeDeviceStatistics } from '@/service/api/device-runtime-cumulative-statistics'
import { tableThemeOverrides } from '@/utils/table-theme'

type Host = InstanceType<typeof DeviceDiagnosis>['$props']['host']
defineProps<{ id: string }>()
const { locale } = useI18n()
const host: Host = {
  translate: $t as Host['translate'],
  locale, tableThemeOverrides, deviceDiagnosticsNative, deviceDebugNative,
  newIdempotencyKey, readCumulativeDeviceStatistics,
  notifyError: message => window.$message?.error(message),
  lifetimeCounters: false
}
</script>

<template>
  <DeviceDiagnosis :key="id" :id="id" :host="host" />
</template>
