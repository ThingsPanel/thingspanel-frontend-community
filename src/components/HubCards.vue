<script setup lang="ts" generic="T extends { id: string }">
import type { DataTableColumns } from 'naive-ui'
import { NCard } from 'naive-ui'
import CardGrid from '@/components/card-grid/index.vue'
defineProps<{ rows: T[]; columns: DataTableColumns<T> }>()
function cell(row: T, index: number, col: DataTableColumns<T>[number]) {
  if (!('key' in col)) return null
  if ('render' in col && col.render) return col.render(row, index)
  return String(row[col.key as keyof T] ?? '—')
}
</script>
<template>
  <CardGrid variant="rich">
    <NCard v-for="(row, index) in rows" :key="row.id" size="small">
      <template #header><component :is="() => cell(row, index, columns[0])" /></template>
      <div
        v-for="(col, i) in columns.slice(1)"
        :key="i"
        class="mb-8px flex flex-wrap items-center justify-between gap-8px break-all"
      >
        <span
          v-if="'title' in col && typeof col.title === 'string' && 'key' in col && col.key !== 'actions'"
          class="text-gray-500"
        >
          {{ col.title }}
        </span>
        <component :is="() => cell(row, index, col)" />
      </div>
    </NCard>
  </CardGrid>
</template>
