<script setup lang="ts">
import DeviceCredentials from '@tp/device-management/DeviceCredentials.vue'
import type { CredentialHost } from '@tp/device-management/credential-panel'
import { nativeCredentialIdentityParts } from '@tp/device-management/credential-flow'
import { v4 as uuidv4 } from 'uuid'
import { useAuthStore } from '@/store/modules/auth'
import { $t } from '@/locales'
import { deviceNative } from '@/service/api/device-native'
import { deviceRuntimeNative } from '@/service/api/device-runtime-native'
import { newIdempotencyKey } from '@/service/api/device-write-attempt'
import { deviceCredentialsNative } from '@/service/api/device-credentials-native'

defineProps<{ id: string }>()
const emit = defineEmits<{ credentialActivated: [deviceId: string] }>()
const auth = useAuthStore()
const host: CredentialHost = {
  deviceNative,
  deviceRuntimeNative,
  deviceCredentialsNative,
  newIdempotencyKey,
  newCreateKey: () => uuidv4({ random: globalThis.crypto.getRandomValues(new Uint8Array(16)) }),
  loggedIn: () => Boolean(auth.token),
  identity: () => nativeCredentialIdentityParts(auth.userInfo),
  translate: $t as (key: string) => string,
  runtimeConfirmation: true
}
</script>

<template>
  <DeviceCredentials
    :id="id"
    :host="host"
    @credential-activated="emit('credentialActivated', $event)"
  />
</template>
