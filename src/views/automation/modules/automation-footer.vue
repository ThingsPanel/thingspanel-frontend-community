<script setup lang="ts">
import { NButton, NFlex, NDivider } from 'naive-ui'
const props = defineProps<{ enabled: boolean; editing: boolean; subject: string; saveLabel: string; saving?: boolean }>()
const emit = defineEmits<{ enabled: [value: boolean]; save: [] }>()
function create(enabled: boolean) {
  if (props.saving) return
  emit('enabled', enabled)
  emit('save')
}
</script>
<template>
  <NDivider class="divider-class" />
  <NFlex justify="center" align="center">
    <slot name="error" />
    <slot />
    <NButton v-if="editing" type="primary" :loading="saving" @click="emit('save')">{{ saveLabel }}</NButton>
    <template v-else>
      <NButton :disabled="saving" @click="create(false)">保存为停用</NButton>
      <NButton type="primary" :disabled="saving" @click="create(true)">保存并启用</NButton>
    </template>
  </NFlex>
</template>
