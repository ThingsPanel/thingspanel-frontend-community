<script setup lang="ts">
import AdministrativeState from '@tp/device-management/AdministrativeState.vue'
import { deviceLifecycleNative } from '@/service/api/device-lifecycle-native'
import { newIdempotencyKey } from '@/service/api/device-write-attempt'
import { canManageDeviceGroups } from '@/service/api/device-group-editor-state'
import { useAuthStore } from '@/store/modules/auth'

defineProps<{ id: string; readonly?: boolean; unavailableReason?: string }>()
const emit = defineEmits<{ change: [] }>()
const auth = useAuthStore()
</script>

<template>
  <AdministrativeState
    :id="id"
    :readonly="readonly"
    :unavailable-reason="unavailableReason"
    :user-id="String(auth.userInfo.id || auth.userInfo.userId)"
    :can-manage="canManageDeviceGroups(auth.userInfo.roles)"
    :lifecycle="deviceLifecycleNative"
    :new-key="newIdempotencyKey"
    @change="emit('change')"
  />
</template>
