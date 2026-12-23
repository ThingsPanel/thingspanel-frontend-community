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
const descriptions: Record<string, string> = {
  database: '保存设备和业务数据。连接检查在 2 秒内收到响应即为正常。',
  redis: '缓存常用数据，加快读取。能在 2 秒内响应检查即为正常。',
  schema: '核对数据库的表结构版本。与当前平台要求的版本一致即为正常。',
  mqtt: '平台通过 MQTT 接收设备消息。连接在线且未发现订阅失败即为正常。',
  encore: '负责运行自动化规则。服务和数据库都可用才算正常。',
  worker: '后台取出并处理设备消息。近 30 秒内检查过队列就正常，即使没有新消息。',
  ingress: '设备上报后在这里排队等处理。短暂排队正常，等待满 30 秒或积压达 1000 条会提醒。',
  effects: '把设备消息送给自动化服务。及时送达就算正常，是否触发规则取决于条件。',
  disk: '存放平台数据和日志的磁盘。使用率低于 85% 正常，达到 95% 报异常。',
  canary: '用专用设备发送测试数据。能在规定时间内查到本次上报值即为正常。',
  monitor: '后台每 30 秒检查一次系统。超过 60 秒未取得新结果时，状态显示为未知。'
}
const historyDescriptions: Record<string, string> = {
  ingress: '这些设备消息曾处理失败，请核对上报内容和解析脚本。',
  effects: '这些消息曾投递失败或结果不明，请先核对自动化执行记录。'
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
          每 30 秒刷新一次，帮助你判断设备消息能否接收、处理并送达自动化服务。
          <span v-if="snapshot && !snapshot.checks.some(check => ['canary', 'monitor'].includes(check.key))">
            未启用专用设备探测，尚未验证数据能否实际入库。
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
      <h3 class="font-semibold">当前检查</h3>
      <p class="mb-3 text-sm text-gray-500">
        接入和投递分别统计近 15 分钟的失败或结果不明记录。1～2 条需关注，达到 3 条或消息等待满 2 分钟为异常。
      </p>
      <NGrid cols="1 m:2" responsive="screen" :x-gap="12" :y-gap="12">
        <NGi v-for="check in snapshot.checks" :key="check.key">
          <NCard size="small">
            <div class="mb-2 flex justify-between">
              <strong>{{ titles[check.key] ?? check.key }}</strong>
              <NTag :type="tone[check.status]">{{ statusText[check.status] }}</NTag>
            </div>
            <p v-if="descriptions[check.key]" class="mb-2 text-sm text-gray-500">{{ descriptions[check.key] }}</p>
            <p>
              {{ check.reason || '未提供原因' }}
              <span v-if="valueText(check)">· {{ valueText(check) }}</span>
            </p>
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
              <p>{{ historyDescriptions[check.key] || check.reason || '未提供原因' }}</p>
            </NCard>
          </NGi>
        </NGrid>
      </section>
    </template>
  </div>
</template>
