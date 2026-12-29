<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { NButton, NText, NSpace, NPopconfirm } from 'naive-ui'
import { useI18n } from 'vue-i18n'
import { getToken } from '@/store/modules/auth/shared'
import { parseStatus, parseDiscovery, parseImport, postNetatmo, rememberServiceReturn, validateAuthorizeURL, type ConnectionState, type NetatmoStation } from './connection'

const props = defineProps<{ accessId: string }>()
const { t } = useI18n({
  useScope: 'local',
  messages: {
    'zh-CN': {
      unavailable: '连接未配置或权限不足',
      not_connected: '未授权',
      connecting: '正在连接',
      authorized: '已授权（不代表设备在线）',
      refreshing: '正在刷新授权',
      reauthorization_required: '需要重新授权',
      connect: '连接 Netatmo',
      reconnect: '重新连接',
      stale: '遥测可能已过期',
      refresh: '刷新状态',
      import: '添加气象站',
      imported: '设备已添加（等待实际遥测）',
      importFailed: '添加失败，请刷新状态后再试',
      disconnect: '断开授权',
      disconnectConfirm: '停止从 Netatmo 采集，保留已有设备及历史数据？',
      disconnectDone: '已停止本平台采集。可重新连接；厂商账号授权可在 Netatmo 设置中管理。',
      disconnectFailed: '断开结果未确认，请刷新状态后检查',
      confirm: '确认', cancel: '取消'
    },
    'en-US': {
      unavailable: 'Connection not configured or unavailable',
      not_connected: 'Not authorized',
      connecting: 'Connecting',
      authorized: 'Authorized (not device online status)',
      refreshing: 'Refreshing authorization',
      reauthorization_required: 'Authorization required',
      connect: 'Connect Netatmo',
      reconnect: 'Reconnect',
      stale: 'Telemetry may be stale',
      refresh: 'Refresh status',
      import: 'Add weather station',
      imported: 'Device added (awaiting telemetry)',
      importFailed: 'Could not add device. Refresh status before trying again.',
      disconnect: 'Disconnect authorization',
      disconnectConfirm: 'Stop collecting Netatmo data while retaining the existing device and history?',
      disconnectDone: 'Platform collection stopped. Reconnect or manage vendor authorization in Netatmo settings.',
      disconnectFailed: 'Disconnect outcome unconfirmed. Refresh status to check.',
      confirm: 'Confirm', cancel: 'Cancel'
    }
  }
})
const busy = ref(false)
const state = ref<ConnectionState>()
const failed = ref(false)
const station = ref<NetatmoStation>()
const importFailed = ref(false)
const disconnectMessage = ref("")
async function refresh() {
  if (busy.value) return
  busy.value = true
  failed.value = false
  station.value = undefined
  importFailed.value = false
  disconnectMessage.value = ""
  try {
    const token = getToken()
    state.value = parseStatus(await postNetatmo('status', { access_id: props.accessId }, token))
    if (state.value.status === 'authorized') station.value = parseDiscovery(await postNetatmo('discover', { access_id: props.accessId }, token))
  }
  catch { state.value = undefined; failed.value = true }
  finally { busy.value = false }
}
async function connect() {
  if (busy.value || !state.value?.action) return
  busy.value = true
  try {
    const response = await postNetatmo('connect', { access_id: props.accessId }, getToken()) as { authorize_url?: string }
    const destination = validateAuthorizeURL(response?.authorize_url, window.location.origin)
    rememberServiceReturn(window.location.pathname + window.location.search, window.location.origin, sessionStorage)
    // A navigation link with noreferrer prevents the platform URL leaking to the provider.
    const link = document.createElement('a')
    link.href = destination
    link.rel = 'noreferrer'
    link.click()
  } catch { failed.value = true; state.value = undefined }
  finally { busy.value = false }
}
async function importStation() {
  if (busy.value || state.value?.status !== 'authorized' || !station.value || station.value.is_bind) return
  busy.value = true
  importFailed.value = false
  try {
    const token = getToken()
    parseImport(await postNetatmo('import', { access_id: props.accessId, device_number: station.value.device_number }, token))
    // Reconcile via authoritative discovery after the native ledger commit.
    station.value = parseDiscovery(await postNetatmo('discover', { access_id: props.accessId }, token))
    if (!station.value.is_bind) throw new Error('device import unavailable')
  } catch { station.value = undefined; importFailed.value = true }
  finally { busy.value = false }
}
async function disconnect() {
  if (busy.value) return
  busy.value = true
  disconnectMessage.value = ""
  try {
    const result = parseStatus(await postNetatmo('disconnect', { access_id: props.accessId }, getToken()))
    if (result.status !== 'reauthorization_required' || result.action !== 'reconnect') throw new Error('disconnect unavailable')
    state.value = result
    station.value = undefined
    disconnectMessage.value = 'disconnectDone'
  } catch {
    state.value = undefined
    station.value = undefined
    disconnectMessage.value = 'disconnectFailed'
  } finally { busy.value = false }
}
onMounted(refresh)
</script>
<template>
  <NSpace vertical size="small">
    <NText depth="3">{{ failed ? t('unavailable') : state ? t(state.status) : '' }}</NText>
    <NText v-if="state?.telemetry_may_be_stale" type="warning">{{ t('stale') }}</NText>
    <NText v-if="station?.is_bind && state?.status === 'authorized'" depth="3">{{ t('imported') }}</NText>
    <NText v-if="importFailed" type="warning">{{ t('importFailed') }}</NText>
    <NText v-if="disconnectMessage" depth="3">{{ t(disconnectMessage) }}</NText>
    <NSpace size="small">
      <NButton v-if="state?.status === 'authorized' && station && !station.is_bind" size="small" type="primary" :loading="busy" @click="importStation">{{ t('import') }}</NButton>
      <NButton v-if="state?.action" size="small" type="primary" :loading="busy" @click="connect">{{ t(state.action) }}</NButton>
      <NPopconfirm :positive-text="t('confirm')" :negative-text="t('cancel')" @positive-click="disconnect">
        <template #trigger><NButton size="small" :disabled="busy">{{ t('disconnect') }}</NButton></template>
        {{ t('disconnectConfirm') }}
      </NPopconfirm>
      <NButton size="small" :loading="busy" @click="refresh">{{ t('refresh') }}</NButton>
    </NSpace>
  </NSpace>
</template>
