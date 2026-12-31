<script setup lang="ts">
import ExplainDrawer from '@tp/scene-automation/ExplainDrawer.vue'
import { explainRule } from '@/service/api/automation-rules'
defineOptions({ inheritAttrs: false })
defineProps<{ visible: boolean; ruleId: string; ruleName: string }>()
</script>

<template>
  <ExplainDrawer v-bind="{ ...$attrs, ...$props }" :load="explainRule" :busy-indicator="true" />
</template>
