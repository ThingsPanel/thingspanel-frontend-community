<script setup lang="ts">
import { ref } from 'vue'
import { tableThemeOverrides } from '@/utils/table-theme'
import { useLoading } from '@sa/hooks'
import type { FlatResponseFailData, FlatResponseSuccessData } from '@sa/axios'
import { getAttributeDataSet } from '@/service/api'
import { $t } from '@/locales'
import { isJSON } from '@/utils/common/tool'
import { createLogger } from '@/utils/logger'
import {
  demoAttributeLogs,
  demoAttributes,
  demoCommands,
  demoEvents,
  isDeviceDetailDemo
} from '@/utils/device-detail-demo-data'
import DeliveryTable from '@tp/device-management/DeliveryTable.vue'

type Host = InstanceType<typeof DeliveryTable>['$props']['host']
const props = defineProps<{
  id: string
  noRefresh?: boolean
  isCommand?: boolean
  buttonName?: string
  tableColumns: any[] | undefined
  expect?: boolean
  manualCommand?: boolean
  liveOnly?: boolean
  submitApi?: (params: any) => Promise<FlatResponseSuccessData | FlatResponseFailData>
  expectApi?: (params: any) => Promise<FlatResponseSuccessData | FlatResponseFailData>
  fetchDataApi: (params: any) => Promise<FlatResponseSuccessData | FlatResponseFailData>
  nativeCommandOptions?: any[]
  nativeCommandsResolved?: boolean
  decorateRows?: (rows: any[]) => any[]
}>()
const table = ref<{ refresh(): void } | null>(null)
defineExpose({ refresh: () => table.value?.refresh() })
const host: Host = {
  tableThemeOverrides,
  useLoading,
  getAttributeDataSet,
  translate: $t as Host['translate'],
  isJSON,
  createLogger,
  demoAttributeLogs,
  demoAttributes,
  demoCommands,
  demoEvents,
  isDeviceDetailDemo,
  notify: () => window.$message
}
</script>

<template>
  <DeliveryTable ref="table" v-bind="props" :host="host" />
</template>
