<script setup lang="ts">
import type { Outcome } from './record'
defineProps<{ outcome: Outcome }>()
</script>

<template>
  <span class="record-status" :class="outcome.tone" :title="outcome.hint">{{ outcome.label }}</span>
</template>

<style scoped>
.record-status {
  --ink: var(--tp-secondary);
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 2px 9px;
  line-height: 20px;
  border-radius: 5px;
  background: color-mix(in srgb, var(--ink) 9%, transparent);
  color: var(--ink);
  font-size: 13px;
  font-weight: 500;
  white-space: nowrap;
}
.record-status::before {
  content: '';
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
}
.info {
  --ink: #355dc4;
}
.success {
  --ink: #087a55;
}
.warning {
  --ink: #965500;
}
.error {
  --ink: #bc3344;
}
html.dark .info {
  --ink: #96b4ff;
}
html.dark .success {
  --ink: #61dcae;
}
html.dark .warning {
  --ink: #ffcc7b;
}
html.dark .error {
  --ink: #ff93a2;
}
</style>
