<script setup lang="ts">
import RunsDrawer from '@tp/scene-automation/RunsDrawer.vue'
import { listRuns } from '@/service/api/automation-rules'
import { formatDateTime } from '@/utils/common/datetime'
defineOptions({ inheritAttrs: false })
defineProps<{ visible: boolean; ruleId: string; ruleName: string }>()
</script>

<template>
  <RunsDrawer v-bind="{ ...$attrs, ...$props }" :load="listRuns" :format-date-time="date => formatDateTime(date) ?? ''" />
</template>
