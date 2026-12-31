<script setup lang="ts">
import { NButton, NFlex, NSelect } from 'naive-ui'
import { useAuthStore } from '@/store/modules/auth'
import {
  AutomationNativeError,
  automationNative,
  createAutomationRequestId,
  mergeAutomationAlarmPages
} from '@/service/api/automation-native-client'
import { useDeviceAlarms } from '@tp/device-management/device-alarms'
import DeviceAlarmHistory from '@tp/device-management/DeviceAlarmHistory.vue'
import { formatDateTime } from '@/utils/common/datetime'

const props = defineProps<{ deviceId: string }>()
const authStore = useAuthStore()
const view = useDeviceAlarms(() => props.deviceId, {
  automationNative, mergeAutomationAlarmPages, createAutomationRequestId, formatDateTime,
  canAcknowledge: () => authStore.userInfo.roles?.includes('TENANT_ADMIN') ?? false,
  isNativeError: (error): error is AutomationNativeError => error instanceof AutomationNativeError
})
const { selectedState, stateOptions, totalAlarms, pageError, loading, loadAlarms } = view
</script>

<template>
  <div class="alarm-history">
    <NFlex align="center" class="mb-5" :size="12">
      <NSelect v-model:value="selectedState" aria-label="告警状态" :options="stateOptions" style="width: 156px" />
      <NButton type="primary" :loading="loading" @click="loadAlarms">刷新</NButton>
      <span v-if="!loading && !pageError" class="alarm-count">共 {{ totalAlarms }} 条</span>
    </NFlex>
    <DeviceAlarmHistory :view="view" />
  </div>
</template>

<style scoped>
.alarm-history .alarm-count {
  margin-left: auto;
  color: var(--tp-body);
}

.alarm-count {
  font-size: 0.88em;
  font-variant-numeric: tabular-nums;
}
</style>
