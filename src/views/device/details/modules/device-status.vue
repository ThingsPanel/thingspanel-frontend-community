<script setup lang="ts">
import StatusHistory from '@tp/device-management/StatusHistory.vue'
import { useLoading } from '@sa/hooks'
import { deviceRuntimeNative } from '@/service/api/device-runtime-native'
import { $t } from '@/locales'
import { tableThemeOverrides } from '@/utils/table-theme'

type Host = InstanceType<typeof StatusHistory>['$props']['host']
const props = defineProps<{ deviceId: string; visible: boolean }>()
const emit = defineEmits<{ 'update:visible': [value: boolean] }>()
const host: Host = { deviceRuntimeNative, useLoading, tableThemeOverrides, translate: $t as Host['translate'] }
</script>

<template>
  <StatusHistory :key="props.deviceId" v-bind="props" :host="host" @update:visible="emit('update:visible', $event)" />
</template>
