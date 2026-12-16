<script setup lang="ts" generic="T extends { id: string }">
import type { DataTableColumns } from 'naive-ui'
import PluginTile from './PluginTile.vue'
import { computed } from 'vue'
import CardGrid from '@/components/card-grid/index.vue'
const props = defineProps<{ rows: T[]; columns: DataTableColumns<T>; kind?: 'device' | 'notification' }>()
const status = computed(() =>
  props.columns.find(col => 'key' in col && ['service_heartbeat', 'enabled'].includes(String(col.key)))
)
const actions = computed(() => props.columns.find(col => 'key' in col && col.key === 'actions'))
const fields = computed(() => props.columns.slice(1).filter(col => col !== status.value && col !== actions.value))
function cell(row: T, index: number, col: DataTableColumns<T>[number]) {
  if (!('key' in col)) return null
  if ('render' in col && col.render) return col.render(row, index)
  return String(row[col.key as keyof T] ?? '—')
}
</script>
<template>
  <CardGrid variant="rich">
    <PluginTile v-for="(row, index) in rows" :key="row.id" :kind="kind ?? 'device'">
      <template #title><component :is="() => cell(row, index, columns[0])" /></template>
      <template v-if="status" #status><component :is="() => status && cell(row, index, status)" /></template>
      <div v-for="(col, i) in fields" :key="i" class="flex justify-between gap-12px">
        <span v-if="'title' in col && typeof col.title === 'string'" class="shrink-0 text-gray-500">
          {{ col.title }}
        </span>
        <span class="text-right"><component :is="() => cell(row, index, col)" /></span>
      </div>
      <template v-if="actions" #actions><component :is="() => actions && cell(row, index, actions)" /></template>
    </PluginTile>
  </CardGrid>
</template>
