<script setup lang="ts">
import RunTimeline from '@tp/scene-automation/RunTimeline.vue'
import { formatDateTime } from '@/utils/common/datetime'
defineOptions({ inheritAttrs: false })
import type { Run } from '@/service/api/automation-rules'
defineProps<{ run: Run }>()
</script>

<template>
  <RunTimeline v-bind="{ ...$attrs, ...$props }" :format-date-time="date => formatDateTime(date) ?? ''" />
</template>
