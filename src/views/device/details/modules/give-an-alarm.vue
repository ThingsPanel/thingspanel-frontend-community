<script setup lang="ts">
import NativeDeviceAlarms from '@/views/device/shared/native-device-alarms.vue'

defineProps<{ id: string; historyOnly?: boolean }>()
</script>

<template>
  <NativeDeviceAlarms :device-id="id" :history-only="historyOnly" />
</template>
