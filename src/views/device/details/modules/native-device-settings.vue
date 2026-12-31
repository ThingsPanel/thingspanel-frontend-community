<script setup lang="ts">
import DeviceSettings from '@tp/device-management/DeviceSettings.vue'
import NativeDeviceGroups from './native-device-groups.vue'
import NativeDeviceAdministrativeState from './native-device-administrative-state.vue'
import { deviceNative } from '@/service/api/device-native'
import { deviceLifecycleNative } from '@/service/api/device-lifecycle-native'
import { templateNative } from '@/service/api/template-native'
import { newIdempotencyKey } from '@/service/api/device-write-attempt'

defineProps<{ id: string }>()
const emit = defineEmits<{ change: [] }>()
</script>

<template>
  <DeviceSettings
    show-endpoint
    :key="id"
    :id="id"
    :devices="deviceNative"
    :template-api="templateNative"
    :lifecycle="deviceLifecycleNative"
    :new-key="newIdempotencyKey"
    @change="emit('change')"
  >
    <template #state="state">
      <NativeDeviceAdministrativeState :id="id" v-bind="state" @change="emit('change')" />
    </template>
    <template #groups="{ disabled }">
      <NativeDeviceGroups :id="id" :disabled="disabled" />
    </template>
  </DeviceSettings>
</template>
