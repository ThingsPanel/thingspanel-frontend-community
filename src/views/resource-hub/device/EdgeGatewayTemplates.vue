<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { gatewayLink } from './edge-install'
import { useRouter } from 'vue-router'
import { NAlert, NButton, NModal, NSelect, NSpin, NTag, useMessage } from 'naive-ui'
import { localStg } from '@/utils/storage'

type EdgeStatusName =
  | 'not_installed'
  | 'installing'
  | 'syncing'
  | 'discovering'
  | 'pending'
  | 'registered'
  | 'ready'
  | 'offline'
  | 'failed'
  | 'dashboard_failed'

type EdgePoint = { name: string; unit: string }
type EdgeDashboard = string | { id?: string; name?: string; description?: string }
type EdgeTemplate = {
  id: string
  market_id?: string
  name: string
  model: string
  manufacturer: string
  description: string
  points: EdgePoint[]
  dashboard: EdgeDashboard
}
type EdgeGateway = { id: string; name: string; online: boolean }
type EdgeStatus = {
  status: EdgeStatusName
  message: string
  device_name?: string
  count?: number
  dashboard_id?: string
  device_id?: string
  device_config_id?: string
  local_template_id?: string
  can_retry?: boolean
}
type EdgeCatalog = { items: EdgeTemplate[]; gateways: EdgeGateway[] }

defineProps<{ keyword?: string; category?: string | null }>()
const emit = defineEmits<{ catalogReady: [] }>()
const enabled = import.meta.env.VITE_EDGE_ENABLED === 'Y'
const router = useRouter()
const message = useMessage()
const visible = ref(false)
const catalogLoading = ref(false)
const catalog = ref<EdgeCatalog>({ items: [], gateways: [] })
const selectedTemplate = ref<EdgeTemplate | null>(null)
const selectedGatewayId = ref('')
const currentStatus = ref<EdgeStatus | null>(null)
const requestBusy = ref(false)
const statusLoading = ref(false)
const statusError = ref('')
let statusGeneration = 0
let statusPollTimer: ReturnType<typeof setInterval> | null = null

const gatewayOptions = computed(() => catalog.value.gateways.map(gateway => ({
  label: `${gateway.name}${gateway.online ? ' · 在线' : ' · 离线'}`,
  value: gateway.id,
  disabled: !gateway.online
})))
const dashboardName = (dashboard: EdgeDashboard) => typeof dashboard === 'string' ? dashboard : dashboard?.name || dashboard?.id || '随模板安装'
const selectedGatewayOnline = computed(() => catalog.value.gateways.find(gateway => gateway.id === selectedGatewayId.value)?.online === true)
const gatewayStorageKey = (templateId: string) => `edge-gateway:${templateId}`
const installedTemplateId = computed(() => currentStatus.value?.local_template_id || '')
const stateLabels: Record<EdgeStatusName, string> = {
  not_installed: '尚未安装', installing: '正在安装', syncing: '正在同步配置', discovering: '正在发现设备',
  pending: '需要确认型号', registered: '设备已建档', ready: '设备已接入', offline: '网关离线',
  failed: '安装失败', dashboard_failed: '看板绑定失败'
}
const statusTagType = (status?: EdgeStatusName) => {
  if (status === 'ready') return 'success'
  if (status === 'pending' || status === 'offline' || status === 'dashboard_failed') return 'warning'
  if (status === 'failed') return 'error'
  return 'info'
}

async function edgeRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = localStg.get('token') as string | undefined
  const headers = new Headers(init.headers)
  headers.set('Accept', 'application/json')
  if (token) headers.set('x-token', token)
  if (init.body) headers.set('Content-Type', 'application/json')
  const response = await fetch(path, { ...init, headers, credentials: 'same-origin' })
  const payload = await response.json().catch(() => null)
  if (!response.ok) throw new Error(payload?.message || `请求失败（${response.status}）`)
  return payload as T
}

async function loadCatalog() {
  if (!enabled) return
  catalogLoading.value = true
  try {
    const result = await edgeRequest<EdgeCatalog>('/api/edge/v1/catalog')
    catalog.value = {
      items: Array.isArray(result?.items) ? result.items.filter(item => item?.id && item?.model && Array.isArray(item.points)) : [],
      gateways: Array.isArray(result?.gateways) ? result.gateways : []
    }
  } catch (error) {
    catalog.value = { items: [], gateways: [] }
  } finally {
    catalogLoading.value = false
    emit('catalogReady')
  }
}

function openInstall(template: EdgeTemplate) {
  selectedTemplate.value = template
  const savedGatewayId = window.localStorage.getItem(gatewayStorageKey(template.id)) || ''
  const savedGatewayExists = catalog.value.gateways.some(gateway => gateway.id === savedGatewayId)
  selectedGatewayId.value = savedGatewayExists
    ? savedGatewayId
    : catalog.value.gateways.length === 1 ? catalog.value.gateways[0].id : ''
  currentStatus.value = null
  statusError.value = ''
  visible.value = true
  if (selectedGatewayId.value) void refreshStatus()
}

function findMarketTemplate(template: { id?: string; model?: string }) {
  const marketId = String(template.id || '').trim()
  const model = String(template.model || '').trim().toLowerCase()
  return catalog.value.items.find(item =>
    (marketId && item.market_id === marketId) || (model && item.model.trim().toLowerCase() === model)
  )
}

function matchesMarketTemplate(template: { id?: string; model?: string }) {
  return Boolean(findMarketTemplate(template))
}

function openForMarketTemplate(template: { id?: string; model?: string }) {
  const match = findMarketTemplate(template)
  if (!match) return false
  openInstall(match)
  return true
}
defineExpose({ openForMarketTemplate, matchesMarketTemplate })

async function refreshStatus() {
  if (!selectedTemplate.value || !selectedGatewayId.value) {
    currentStatus.value = null
    return
  }
  const generation = ++statusGeneration
  statusLoading.value = true
  statusError.value = ''
  const query = new URLSearchParams({ template_id: selectedTemplate.value.id, gateway_id: selectedGatewayId.value })
  try {
    const result = await edgeRequest<EdgeStatus>(`/api/edge/v1/status?${query.toString()}`)
    if (generation === statusGeneration) {
      currentStatus.value = result
      if (!['installing', 'syncing', 'discovering', 'registered'].includes(result.status)) stopStatusPolling()
      else if (!statusPollTimer) startStatusPolling()
    }
  } catch (error) {
    if (generation === statusGeneration) statusError.value = error instanceof Error ? error.message : '状态暂不可用。'
  } finally {
    if (generation === statusGeneration) statusLoading.value = false
  }
}

function stopStatusPolling() {
  if (statusPollTimer) clearInterval(statusPollTimer)
  statusPollTimer = null
}

function startStatusPolling() {
  stopStatusPolling()
  statusPollTimer = setInterval(() => {
    if (!visible.value) return stopStatusPolling()
    if (statusLoading.value || requestBusy.value) return
    void refreshStatus()
  }, 1000)
}

watch(selectedGatewayId, gatewayId => {
  if (visible.value && selectedTemplate.value && gatewayId) {
    window.localStorage.setItem(gatewayStorageKey(selectedTemplate.value.id), gatewayId)
    void refreshStatus()
  }
})
watch(visible, isVisible => { if (!isVisible) stopStatusPolling() })
onBeforeUnmount(stopStatusPolling)

async function submitAction(action: 'install' | 'confirm' | 'retry') {
  if (!selectedTemplate.value || !selectedGatewayId.value || requestBusy.value) return
  requestBusy.value = true
  statusError.value = ''
  try {
    const result = await edgeRequest<EdgeStatus>(`/api/edge/v1/${action}`, {
      method: 'POST',
      body: JSON.stringify({ template_id: selectedTemplate.value.id, gateway_id: selectedGatewayId.value })
    })
    currentStatus.value = result
    if (['installing', 'syncing', 'discovering', 'registered'].includes(result.status)) startStatusPolling()
    if (result.status === 'ready') message.success(result.message || '设备已接入。')
  } catch (error) {
    statusError.value = error instanceof Error ? error.message : '请求未完成，请检查连接后重试。'
  } finally {
    requestBusy.value = false
  }
}

function openDevice() {
  const id = currentStatus.value?.device_id
  if (!id) return
  visible.value = false
  void router.push(gatewayLink('device', id))
}

function openDeviceTemplate() {
  const id = installedTemplateId.value
  if (!id) return
  visible.value = false
  void router.push(gatewayLink('template', id))
}

function openDashboard() {
  const id = currentStatus.value?.dashboard_id
  if (!id) return
  visible.value = false
  void router.push(gatewayLink('dashboard', id))
}

onMounted(loadCatalog)
</script>

<template>
  <NModal v-model:show="visible" preset="card" style="width:min(720px, calc(100vw - 32px))" :title="selectedTemplate?.name || '智能网关接入'" :mask-closable="!requestBusy">
    <div v-if="selectedTemplate" class="edge-install-content">
      <div class="edge-install-summary">
        <NTag size="small" type="warning">模拟设备</NTag>
        <p>{{ selectedTemplate.description }}</p>
        <div class="edge-install-summary__dashboard"><span>附带看板</span><strong>{{ dashboardName(selectedTemplate.dashboard) }}</strong></div>
        <div class="edge-install-points">
          <span v-for="point in selectedTemplate.points" :key="`${point.name}-${point.unit}`">{{ point.name }}<small>{{ point.unit }}</small></span>
        </div>
      </div>

      <div class="edge-gateway-picker">
        <label for="edge-gateway">目标网关</label>
        <NSelect id="edge-gateway" v-model:value="selectedGatewayId" :options="gatewayOptions" placeholder="选择已绑定的网关" :disabled="requestBusy" />
        <small v-if="!catalog.gateways.length">当前租户没有可用网关，请先绑定网关。</small>
        <small v-else-if="selectedGatewayId && !selectedGatewayOnline">该网关当前离线，联网后才能安装。</small>
      </div>

      <NSpin :show="statusLoading || requestBusy">
        <NAlert v-if="statusError" class="edge-status-alert" type="error" :show-icon="false">{{ statusError }}<div class="edge-status-actions"><NButton @click="refreshStatus">刷新状态</NButton></div></NAlert>
        <NAlert v-else-if="currentStatus && currentStatus.status !== 'not_installed'" class="edge-status-alert" :type="statusTagType(currentStatus.status)" :title="stateLabels[currentStatus.status]" :show-icon="false">
          <p>{{ currentStatus.message }}</p>
          <p v-if="currentStatus.device_name && currentStatus.status !== 'ready'">设备：{{ currentStatus.device_name }}</p>
          <p v-if="currentStatus.status === 'ready' && !currentStatus.message && currentStatus.count !== undefined">已更新 {{ currentStatus.count }} 个测点。</p>
          <p v-if="currentStatus.status === 'pending'">型号信息尚需现场确认，确认前不会创建设备或绑定看板。</p>
          <div class="edge-status-actions">
            <template v-if="currentStatus.status === 'ready'">
              <NButton v-if="currentStatus.device_id" type="primary" @click="openDevice">查看设备</NButton>
              <NButton v-if="installedTemplateId" @click="openDeviceTemplate">查看设备模板</NButton>
              <NButton v-if="currentStatus.dashboard_id" @click="openDashboard">查看看板</NButton>
              <span v-if="!currentStatus.device_id || !installedTemplateId || !currentStatus.dashboard_id" class="edge-links-note">部分跳转信息暂不可用，刷新状态后重试。</span>
            </template>
            <NButton v-else-if="currentStatus.status === 'pending'" type="primary" :loading="requestBusy" @click="submitAction('confirm')">确认型号并继续</NButton>
            <NButton v-else-if="currentStatus.can_retry && currentStatus.status === 'dashboard_failed'" type="primary" :loading="requestBusy" @click="submitAction('retry')">重试看板绑定</NButton>
            <NButton v-else-if="currentStatus.can_retry && currentStatus.status === 'failed'" type="primary" :loading="requestBusy" @click="submitAction('retry')">重试安装</NButton>
            <NButton v-else-if="currentStatus.can_retry && currentStatus.status === 'offline'" type="primary" :loading="requestBusy" @click="submitAction('retry')">重新检查网关</NButton>
            <NButton v-else-if="!['installing', 'syncing', 'discovering', 'registered'].includes(currentStatus.status)" @click="refreshStatus">刷新状态</NButton>
          </div>
        </NAlert>
        <div v-else-if="selectedGatewayId && !currentStatus" class="edge-status-placeholder">选择网关后可查看该设备模板的安装状态。</div>
      </NSpin>

      <div v-if="currentStatus?.status === 'not_installed' && !statusError" class="edge-install-footer">
        <span>网关将自动识别设备并开始采集。</span>
        <NButton type="primary" :disabled="!selectedGatewayId || !selectedGatewayOnline || statusLoading" :loading="requestBusy" @click="submitAction('install')">安装模板和看板</NButton>
      </div>

    </div>
  </NModal>
</template>

<style scoped lang="scss">
.edge-install-points { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 7px; }
.edge-install-points span { display: flex; min-width: 0; justify-content: space-between; gap: 4px; padding: 7px 8px; border-radius: 8px; background: #f2f6fa; color: #304960; font-size: 12px; }
.edge-install-points small { color: #8091a4; }
.edge-dashboard-preview { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 5px; margin-top: 8px; padding: 8px; border-radius: 10px; background: #f7f9fc; }
.edge-dashboard-preview span { display: flex; min-width: 0; align-items: center; justify-content: space-between; gap: 4px; padding: 5px 6px; border: 1px solid #e6edf4; border-radius: 6px; background: #fff; }
.edge-dashboard-preview small { overflow: hidden; color: #718296; font-size: 10px; text-overflow: ellipsis; white-space: nowrap; }
.edge-dashboard-preview strong { color: #a7b4c1; font-size: 13px; }
.edge-dashboard-preview p { grid-column: 1 / -1; margin: 2px 0 0; color: #8795a4; font-size: 10px; }
.edge-install-modal { width: min(650px, calc(100vw - 32px)); }
.edge-install-content { display: grid; gap: 18px; }
.edge-install-summary { padding: 15px; border-radius: 12px; background: #f7f9fc; }
.edge-install-summary p { margin: 10px 0; color: #607286; line-height: 1.6; }
.edge-install-summary__dashboard { display: flex; justify-content: space-between; margin: 12px 0; color: #77889a; font-size: 13px; }
.edge-install-summary__dashboard strong { color: #36536f; }
.edge-gateway-picker { display: grid; gap: 7px; }
.edge-gateway-picker label { color: #344b62; font-weight: 600; }
.edge-gateway-picker small { color: #7c8d9e; }
.edge-status-alert p { margin: 4px 0; }
.edge-status-actions { display: flex; gap: 8px; margin-top: 12px; }
.edge-status-placeholder { padding: 13px; border: 1px dashed #d7e2ed; border-radius: 10px; color: #718296; font-size: 13px; }
.edge-install-footer { display: flex; align-items: center; justify-content: space-between; gap: 14px; padding-top: 15px; border-top: 1px solid #edf1f4; color: #718296; font-size: 12px; }
.edge-install-footer--compact { justify-content: flex-end; }
@media (max-width: 620px) { .edge-install-points { grid-template-columns: repeat(2,minmax(0,1fr)); } .edge-install-footer { align-items: stretch; flex-direction: column; } }
</style>
