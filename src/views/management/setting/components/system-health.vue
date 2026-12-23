<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import { request } from '@/service/request'

type HealthStatus = 'ok' | 'warning' | 'critical' | 'unknown'
interface HealthCheck {
  key: string
  status: HealthStatus
  reason: string
  value?: number
  unit?: string
}
interface HealthSnapshot {
  status: HealthStatus
  checked_at: string
  checks: HealthCheck[]
  history?: HealthCheck[]
}

const loading = ref(false)
const error = ref('')
const snapshot = ref<HealthSnapshot | null>(null)
const titles: Record<string, string> = {
  database: '数据库',
  redis: 'Redis',
  schema: '数据结构',
  mqtt: 'MQTT 连接',
  encore: 'Encore 自动化服务',
  ingress: '接入队列',
  effects: '自动化投递',
  disk: '后端磁盘',
  canary: '专用设备探测',
  worker: '消息消费',
  monitor: '健康采样'
}
const statusText: Record<HealthStatus, string> = { ok: '正常', warning: '需关注', critical: '异常', unknown: '未知' }
const tone = { ok: 'success', warning: 'warning', critical: 'error', unknown: 'info' } as const
const checkedAtText = (value: string) =>
  !value || value.startsWith('0001-01-01') ? '尚未采样' : new Date(value).toLocaleString()
let refreshTimer: ReturnType<typeof setInterval> | undefined

async function refresh() {
  if (loading.value) return
  loading.value = true
  error.value = ''
  try {
    const { data } = await request.get<HealthSnapshot>('/system/health/status', { timeout: 8000 })
    if (!data || !Array.isArray(data.checks) || !['ok', 'warning', 'critical', 'unknown'].includes(data.status)) {
      throw new Error('健康状态响应格式无效')
    }
    snapshot.value = data
  } catch {
    snapshot.value = null
    error.value = '无法读取系统健康状态，请稍后重试。'
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  void refresh()
  refreshTimer = setInterval(() => void refresh(), 30_000)
})
onUnmounted(() => {
  if (refreshTimer) clearInterval(refreshTimer)
})

function valueText(check: HealthCheck) {
  return check.value === undefined ? '' : `${check.value}${check.unit ? ` ${check.unit}` : ''}`
}
</script>

<template>
  <div class="p-4">
    <div class="mb-4 flex items-center justify-between">
      <div>
        <h2 class="text-lg font-semibold">系统健康</h2>
        <p class="text-sm text-gray-500">
          每 30 秒自动刷新。
          <span v-if="snapshot && !snapshot.checks.some(check => ['canary', 'monitor'].includes(check.key))">
            未启用专用设备探测，尚未验证设备上报至入库的完整过程。
          </span>
        </p>
      </div>
      <NButton type="primary" :loading="loading" @click="refresh">刷新</NButton>
    </div>
    <NAlert v-if="error" type="error" class="mb-4">{{ error }}</NAlert>
    <NAlert v-else-if="!snapshot" type="info" class="mb-4">正在读取健康状态…</NAlert>
    <template v-if="snapshot">
      <NAlert :type="tone[snapshot.status]" class="mb-4">
        总体状态：{{ statusText[snapshot.status] }} · 检查时间：{{ checkedAtText(snapshot.checked_at) }}
      </NAlert>
      <h3 class="mb-2 font-semibold">当前检查</h3>
      <NGrid cols="1 m:2" responsive="screen" :x-gap="12" :y-gap="12">
        <NGi v-for="check in snapshot.checks" :key="check.key">
          <NCard size="small">
            <div class="mb-2 flex justify-between">
              <strong>{{ titles[check.key] ?? check.key }}</strong>
              <NTag :type="tone[check.status]">{{ statusText[check.status] }}</NTag>
            </div>
            <p>{{ check.reason || '未提供原因' }}</p>
            <p v-if="valueText(check)" class="mt-1 text-sm text-gray-500">{{ valueText(check) }}</p>
          </NCard>
        </NGi>
      </NGrid>
      <section v-if="snapshot.history?.length" class="mt-5" aria-label="历史失败">
        <div class="mb-2">
          <h3 class="font-semibold">历史失败</h3>
          <p class="text-sm text-gray-500">以下记录已超过 15 分钟，不计入总体状态。请核对处理结果，避免重复投递。</p>
        </div>
        <NGrid cols="1 m:2" responsive="screen" :x-gap="12" :y-gap="12">
          <NGi v-for="check in snapshot.history" :key="check.key">
            <NCard size="small">
              <div class="mb-2 flex justify-between">
                <strong>{{ titles[check.key] ?? check.key }}</strong>
                <NTag type="warning">需关注 · {{ valueText(check) }}</NTag>
              </div>
              <p>{{ check.reason || '未提供原因' }}</p>
            </NCard>
          </NGi>
        </NGrid>
      </section>
    </template>
  </div>
</template>
