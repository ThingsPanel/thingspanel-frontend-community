<script setup lang="ts">
import { computed } from 'vue'
import { NButton, NDropdown, NIcon, type DropdownOption } from 'naive-ui'
import { EllipsisHorizontal } from '@vicons/ionicons5'
import { $t } from '@/locales'

const props = defineProps<{ name: string; allowCopy?: boolean; busy?: boolean }>()
const emit = defineEmits<{ edit: []; copy: []; remove: [] }>()
const actions = computed<DropdownOption[]>(() => [
  { key: 'edit', label: $t('common.edit') },
  ...(props.allowCopy ? [{ key: 'copy', label: $t('generate.copy') }] : []),
  { key: 'divider', type: 'divider' },
  { key: 'remove', label: $t('common.delete') }
])

function select(key: string) {
  if (props.busy) return
  if (key === 'edit') emit('edit')
  if (key === 'copy' && props.allowCopy) emit('copy')
  if (key === 'remove') emit('remove')
}
</script>

<template>
  <span class="device-actions" @click.stop>
    <NDropdown trigger="click" placement="bottom-end" :options="actions" @select="select">
      <NButton
        quaternary
        size="small"
        :loading="busy"
        :disabled="busy"
        :aria-label="name + ' · ' + $t('common.actions')"
        aria-haspopup="menu"
      >
        <template #icon><NIcon :size="18" :component="EllipsisHorizontal" /></template>
      </NButton>
    </NDropdown>
  </span>
</template>

<style scoped>
.device-actions {
  display: inline-flex;
  flex-shrink: 0;
  color: var(--tp-secondary);
}
.device-actions .n-button {
  width: 32px;
  color: inherit;
}
.device-actions .n-button:focus-visible {
  outline: 2px solid var(--tp-accent);
}
</style>
