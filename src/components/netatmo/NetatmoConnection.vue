<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { NButton, NText, NSpace } from 'naive-ui'
import { useI18n } from 'vue-i18n'
import { getToken } from '@/store/modules/auth/shared'
import { parseStatus, postNetatmo, rememberServiceReturn, validateAuthorizeURL, type ConnectionState } from './connection'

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
      refresh: '刷新状态'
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
      refresh: 'Refresh status'
    }
  }
})
const busy = ref(false)
const state = ref<ConnectionState>()
const failed = ref(false)
async function refresh() {
  if (busy.value) return
  busy.value = true
  failed.value = false
  try { state.value = parseStatus(await postNetatmo('status', { access_id: props.accessId }, getToken())) }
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
onMounted(refresh)
</script>
<template>
  <NSpace vertical size="small">
    <NText depth="3">{{ failed ? t('unavailable') : state ? t(state.status) : '' }}</NText>
    <NText v-if="state?.telemetry_may_be_stale" type="warning">{{ t('stale') }}</NText>
    <NSpace size="small">
      <NButton v-if="state?.action" size="small" type="primary" :loading="busy" @click="connect">{{ t(state.action) }}</NButton>
      <NButton size="small" :loading="busy" @click="refresh">{{ t('refresh') }}</NButton>
    </NSpace>
  </NSpace>
</template>
