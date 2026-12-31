<script setup lang="ts">
import SimulateDrawer from '@tp/scene-automation/SimulateDrawer.vue'
import { simulateRule } from '@/service/api/automation-rules'
defineOptions({ inheritAttrs: false })
defineProps<{ visible: boolean; ruleId: string; ruleName: string }>()
</script>

<template>
  <SimulateDrawer v-bind="{ ...$attrs, ...$props }" :load="simulateRule" :busy-indicator="true" />
</template>
