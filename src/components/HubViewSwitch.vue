<script setup lang="ts">
import { GridOutline, ListOutline } from '@vicons/ionicons5'
import { NButton, NButtonGroup, NIcon } from 'naive-ui'
import { useI18n } from 'vue-i18n'
defineProps<{ grid: boolean }>()
const emit = defineEmits<{ change: [grid: boolean] }>()
const { locale } = useI18n()
const label = (mode: boolean) => (locale.value.startsWith('zh') ? (mode ? '宫格' : '表格') : mode ? 'Grid' : 'Table')
</script>

<template>
  <NButtonGroup class="ml-auto">
    <NButton
      v-for="mode in [true, false]"
      :key="String(mode)"
      size="small"
      :title="label(mode)"
      :aria-label="label(mode)"
      :aria-pressed="grid === mode"
      :type="grid === mode ? 'primary' : 'default'"
      @click="emit('change', mode)"
    >
      <NIcon size="14"><component :is="mode ? GridOutline : ListOutline" /></NIcon>
    </NButton>
  </NButtonGroup>
</template>
