<script setup lang="ts">
import { tableThemeOverrides } from '@/utils/table-theme'
import { deviceCommandNative } from '@/service/api/device-command-native'
import { newIdempotencyKey } from '@/service/api/device-write-attempt'
import { $t } from '@/locales'
import ExpectedCommands from '@tp/device-management/ExpectedCommands.vue'

type Host = InstanceType<typeof ExpectedCommands>['$props']['host']
const props = defineProps<{
  id: string
}>()
const host: Host = {
  tableThemeOverrides,
  deviceCommandNative,
  newIdempotencyKey,
  translate: $t as Host['translate'],
  notify: () => window.$message
}
</script>

<template>
  <ExpectedCommands v-bind="props" :host="host" />
</template>
