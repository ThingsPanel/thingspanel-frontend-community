<script setup lang="ts">
import { NAlert, NButton, NEmpty, NList, NListItem, NSpace, NTag } from 'naive-ui'
import { onMounted, onUnmounted, ref } from 'vue'
import { displayValue, letter, request, substitution, type Result } from './api'
const props = defineProps<{ id: string }>()
const items = ref<Result[]>([])
const loading = ref(false)
const error = ref('')
async function load() {
  if (loading.value || !props.id) return
  loading.value = true
  try {
    items.value = (await request<{ items: Result[] }>('device?deviceID=' + encodeURIComponent(props.id))).items
    error.value = ''
  } catch (e) {
    error.value = String(e)
    items.value = []
  } finally {
    loading.value = false
  }
}
let timer: number
onMounted(() => {
  load()
  timer = window.setInterval(() => {
    if (!document.hidden) load()
  }, 15000)
})
onUnmounted(() => clearInterval(timer))
</script>
<template>
  <section>
    <n-space justify="space-between" align="center">
      <span>每 15 秒刷新 · 超过 5 分钟的遥测不参与计算</span>
      <n-button :loading="loading" @click="load">刷新</n-button>
    </n-space>
    <n-alert v-if="error" type="error">{{ error }}</n-alert>
    <n-empty v-else-if="!loading && !items.length" description="当前设备没有已应用的计算字段" />
    <n-list>
      <n-list-item v-for="r in items" :key="r.definition.key">
        <n-space align="center">
          <strong>{{ r.definition.name }} · {{ r.definition.key }}</strong>
          <n-tag size="small">{{ r.definition.output === 'ATTRIBUTE' ? '只读属性' : '遥测' }}</n-tag>
          <n-tag :type="r.quality === 'GOOD' ? 'success' : 'warning'">{{ r.reason || '有效' }}</n-tag>
          <strong>{{ displayValue(r.value) }} {{ r.definition.unit }}</strong>
          <small v-if="r.eventTime">{{ new Date(r.eventTime).toLocaleString() }}</small>
        </n-space>
        <p>{{ r.definition.expression }} → {{ substitution(r) }}</p>
        <n-space>
          <span v-for="(input, i) in r.definition.inputs" :key="i">
            {{ letter(i) }} · {{ input.kind === 'ATTRIBUTE' ? '属性' : '遥测' }} {{ input.identifier }} =
            {{ r.inputs?.[i] ?? '—' }} {{ input.unit }}
          </span>
        </n-space>
        <details v-if="r.definition.output === 'TELEMETRY'">
          <summary>近一小时同刻样本 · 按当前公式重算，每项最多取最近 60 条</summary>
          <p v-if="!r.history?.length">{{ r.historyReason || '暂无同刻样本' }}</p>
          <div v-for="point in r.history" :key="point.eventTime">
            {{ new Date(point.eventTime).toLocaleString() }} · {{ displayValue(point.value) }} {{ r.definition.unit }}
          </div>
        </details>
      </n-list-item>
    </n-list>
  </section>
</template>
