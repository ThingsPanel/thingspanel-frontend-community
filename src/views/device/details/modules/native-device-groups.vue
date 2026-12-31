<script setup lang="ts">
import DeviceGroups from '@tp/device-foundation/group-management/DeviceGroups.vue'
import { provideGroupManagement } from '@tp/device-foundation/group-management/context'
import { useAuthStore } from '@/store/modules/auth'
import { groupManagementHost } from '../../grouping/host'

const props = defineProps<{ id: string; disabled: boolean }>()
const auth = useAuthStore()
provideGroupManagement(groupManagementHost)
function permissionsForDevice(id: string) {
  if (!id || id !== props.id || !auth.token) return
  const admin = auth.userInfo.roles?.includes('TENANT_ADMIN') === true
  return { canRead: admin, canManage: admin }
}
</script>

<template>
  <DeviceGroups :device-id="id" :disabled="disabled" :permissions-for-device="permissionsForDevice" />
</template>
