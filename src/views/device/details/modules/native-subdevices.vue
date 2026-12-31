<script setup lang="ts">
import Subdevices from '@tp/device-management/Subdevices.vue'
import { deviceNative } from '@/service/api/device-native'
import { deviceLifecycleNative } from '@/service/api/device-lifecycle-native'
import { newIdempotencyKey } from '@/service/api/device-write-attempt'
import { administrativeStateLabel } from '@/utils/administrative-state'
defineProps<{ id: string }>()
</script>

<template>
  <Subdevices
    :key="id"
    :id="id"
    show-notice
    :devices="deviceNative"
    :lifecycle="deviceLifecycleNative"
    :new-key="newIdempotencyKey"
    :administrative-state-label="administrativeStateLabel"
  />
</template>
