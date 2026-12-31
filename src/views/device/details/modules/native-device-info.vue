<script setup lang="ts">
import DeviceInfo from '@tp/device-management/DeviceInfo.vue'
import { useAuthStore } from '@/store/modules/auth'
import { deviceInfoNative } from '@/service/api/device-info-native'
import { templateNative } from '@/service/api/template-native'
import { nativeCredentialIdentityParts } from './native-device-credentials-flow'
import TencentMap from './public/tencent-map.vue'

defineProps<{ id: string; deviceConfigId: string; deviceData?: Record<string, unknown> }>()
const emit = defineEmits<{ change: [] }>()
const auth = useAuthStore()
const getSession = () => ({ loggedIn: Boolean(auth.token), ...nativeCredentialIdentityParts(auth.userInfo) })
</script>

<template>
  <DeviceInfo
    :id="id"
    :device-config-id="deviceConfigId"
    :get-session="getSession"
    :client="deviceInfoNative"
    :template-api="templateNative"
    :map-component="TencentMap"
    @change="emit('change')"
  />
</template>
