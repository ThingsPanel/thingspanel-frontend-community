<script setup lang="ts">
import DeviceSimulator from '@tp/device-management/DeviceSimulator.vue'
import { deviceSimulatorNative, DeviceSimulatorNativeError } from '@/service/api/device-simulator-native'
import { newIdempotencyKey } from '@/service/api/device-write-attempt'

defineProps<{ id: string }>()
const isConflict = (error: unknown) => error instanceof DeviceSimulatorNativeError && error.status === 412
</script>

<template>
  <DeviceSimulator
    :key="id"
    :id="id"
    :telemetry-only="false"
    :client="deviceSimulatorNative"
    :new-key="newIdempotencyKey"
    :is-conflict="isConflict"
  />
</template>
