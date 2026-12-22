<script setup lang="tsx">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useElementSize } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import { NButton } from 'naive-ui'
import type { DataTableColumns, SelectOption } from 'naive-ui'
import { useAuthStore } from '@/store/modules/auth'
import {
  invalidateNotificationSession,
  notificationV2,
  NotificationServiceUnavailableError,
  NotificationSessionChangedError,
  registerNotificationSessionCleanup,
  type NotificationInstance
} from '@/service/api/notification-v2'
import type * as NotificationV2 from '@/service/api/notification-v2.types'
import { recipientReason, describeDeliveryStatus, describeIntakeStatus } from './workflow'

import { listNotificationFailures, type NotificationFailure } from '@/service/api/automation-rules'

const failures = ref<NotificationFailure[]>([])
const failureTotal = ref<number | null>(null)
const failurePage = ref(1)
const failureError = ref(false)
let failureGeneration = 0

function resetFailures() {
  failureGeneration++
  failures.value = []
  failureTotal.value = null
  failurePage.value = 1
  failureError.value = false
}

async function loadFailures(page: number) {
  const generation = ++failureGeneration
  try {
    const result = await listNotificationFailures((page - 1) * 10)
    if (generation !== failureGeneration) return
    failures.value = result.items
    failureTotal.value = result.total
    failurePage.value = page
  } catch (error) {
    if (generation !== failureGeneration) return
    resetFailures()
    failureError.value = (error as { detail?: { code?: string } })?.detail?.code !== 'native_engine_disabled'
  }
}

const auth = useAuthStore()
const notificationApiConfigured = Boolean(import.meta.env.VITE_NOTIFICATION_API_BASE_URL)
const { locale } = useI18n()
const isZh = computed(() => locale.value.toLowerCase().startsWith('zh'))
const tx = (zh: string, en: string) => (isZh.value ? zh : en)
function notificationErrorMessage(error: unknown, zhFallback: string, enFallback: string) {
  if (error instanceof NotificationServiceUnavailableError)
    return tx('通知服务暂不可用，请稍后重试。', 'The notification service is temporarily unavailable. Try again later.')
  return error instanceof Error ? error.message : tx(zhFallback, enFallback)
}
const rows = ref<NotificationV2.DeliveryView[]>([])
const requests = ref<NotificationV2.NotificationView[]>([])
const instances = ref<NotificationInstance[]>([])
const total = ref(0)
const requestTotal = ref(0)
const loading = ref(false)
const requestLoading = ref(false)
const errorText = ref('')
const requestError = ref('')
const currentPage = ref(1)
const requestPage = ref(1)
const pageSize = ref(10)
const requestPageSize = ref(10)
const range = ref<[number, number] | null>(null)
const requestRange = ref<[number, number] | null>(null)
const query = reactive({
  instanceId: '',
  sourceId: '',
  dispatchStatus: null as NotificationV2.DispatchStatus | null,
  deliveryStatus: null as NotificationV2.DeliveryStatus | null
})
const requestQuery = reactive({
  sourceType: null as NotificationV2.SourceRef['type'] | null,
  sourceId: '',
  intakeStatus: null as NotificationV2.IntakeStatus | null
})
const listController = ref<AbortController | null>(null)
const requestController = ref<AbortController | null>(null)
const viewGeneration = ref(0)
const requestGeneration = ref(0)
const detailModal = ref(false)
const detailLoading = ref(false)
const detailError = ref('')
const selectedDelivery = ref<NotificationV2.DeliveryView | null>(null)
const selectedNotification = ref<NotificationV2.NotificationView | null>(null)
const detailController = ref<AbortController | null>(null)
const detailGeneration = ref(0)
const pollTimer = ref<ReturnType<typeof setTimeout> | undefined>()

function clearPoll() {
  if (pollTimer.value) clearTimeout(pollTimer.value)
  pollTimer.value = undefined
}

function clearSession() {
  resetFailures()
  clearPoll()
  listController.value?.abort()
  requestController.value?.abort()
  detailController.value?.abort()
  rows.value = []
  requests.value = []
  instances.value = []
  total.value = 0
  selectedDelivery.value = null
  selectedNotification.value = null
  detailModal.value = false
  errorText.value = ''
  detailError.value = ''
  viewGeneration.value += 1
  requestGeneration.value += 1
  detailGeneration.value += 1
}

const unregisterCleanup = registerNotificationSessionCleanup(clearSession)
watch(
  () => [auth.token, auth.userInfo.tenant_id, auth.userInfo.id, auth.userInfo.userId],
  () => invalidateNotificationSession()
)
onBeforeUnmount(() => {
  unregisterCleanup()
  clearSession()
  document.removeEventListener('visibilitychange', onVisibilityChange)
})

async function loadInstances() {
  try {
    const response = await notificationV2.listInstances({ page: 1, pageSize: 100 })
    instances.value = response.data.items
  } catch {
    instances.value = []
  }
}

async function loadDeliveries() {
  const generation = ++viewGeneration.value
  listController.value?.abort()
  const controller = new AbortController()
  listController.value = controller
  loading.value = true
  errorText.value = ''
  const params: Parameters<typeof notificationV2.listDeliveries>[0] = {
    page: currentPage.value,
    pageSize: pageSize.value
  }
  if (query.instanceId) params.instanceId = query.instanceId
  if (query.sourceId.trim()) params.sourceId = query.sourceId.trim()
  if (query.dispatchStatus) params.dispatchStatus = query.dispatchStatus
  if (query.deliveryStatus) params.deliveryStatus = query.deliveryStatus
  if (range.value) {
    params.from = new Date(range.value[0]).toISOString()
    params.to = new Date(range.value[1]).toISOString()
  }
  try {
    const response = await notificationV2.listDeliveries(params, controller.signal)
    if (generation !== viewGeneration.value) return
    rows.value = response.data.items
    total.value = response.data.total
  } catch (error) {
    if (
      generation !== viewGeneration.value ||
      controller.signal.aborted ||
      error instanceof NotificationSessionChangedError
    )
      return
    const status = (error as { httpStatus?: number }).httpStatus
    errorText.value =
      status === 403
        ? tx('当前账号没有查看通知记录的权限。', 'Your account cannot read notification records.')
        : notificationErrorMessage(error, '无法读取发送记录。', 'Could not load send records.')
  } finally {
    if (generation === viewGeneration.value) loading.value = false
  }
}

async function loadRequests() {
  resetFailures()
  const generation = ++requestGeneration.value
  requestController.value?.abort()
  const controller = new AbortController()
  requestController.value = controller
  requestLoading.value = true
  requestError.value = ''
  const params: NotificationV2.NotificationListQuery = {
    page: requestPage.value,
    pageSize: requestPageSize.value
  }
  if (requestQuery.sourceType) params.sourceType = requestQuery.sourceType
  if (requestQuery.sourceId.trim()) params.sourceId = requestQuery.sourceId.trim()
  if (requestQuery.intakeStatus) params.intakeStatus = requestQuery.intakeStatus
  if (requestRange.value) {
    params.from = new Date(requestRange.value[0]).toISOString()
    params.to = new Date(requestRange.value[1]).toISOString()
  }
  try {
    const response = await notificationV2.listNotifications(params, controller.signal)
    if (generation !== requestGeneration.value) return
    requests.value = response.data.items
    requestTotal.value = response.data.total
    void loadFailures(1)
  } catch (error) {
    if (
      generation !== requestGeneration.value ||
      controller.signal.aborted ||
      error instanceof NotificationSessionChangedError
    )
      return
    requestError.value = notificationErrorMessage(error, '无法读取通知请求。', 'Could not load notification requests.')
  } finally {
    if (generation === requestGeneration.value) requestLoading.value = false
  }
}

function handleRequestSearch() {
  requestPage.value = 1
  loadRequests()
}

function handleRequestReset() {
  requestQuery.sourceType = null
  requestQuery.sourceId = ''
  requestQuery.intakeStatus = null
  requestRange.value = null
  handleRequestSearch()
}

function handleSearch() {
  currentPage.value = 1
  loadDeliveries()
}

function handleReset() {
  query.instanceId = ''
  query.sourceId = ''
  query.dispatchStatus = null
  query.deliveryStatus = null
  range.value = null
  handleSearch()
}

function stopDetail() {
  clearPoll()
  detailController.value?.abort()
  detailGeneration.value += 1
}

function schedulePoll(generation: number) {
  clearPoll()
  if (document.hidden || generation !== detailGeneration.value || !selectedDelivery.value) return
  const status = describeDeliveryStatus(
    selectedDelivery.value.dispatchStatus,
    selectedDelivery.value.deliveryStatus,
    selectedDelivery.value.error?.code,
    selectedDelivery.value.simulated
  )
  if (!status.polling) return
  pollTimer.value = setTimeout(() => void refreshSelectedDelivery(generation), 3000)
}

async function refreshSelectedDelivery(generation = detailGeneration.value) {
  if (!selectedDelivery.value || generation !== detailGeneration.value) return
  detailController.value?.abort()
  const controller = new AbortController()
  detailController.value = controller
  detailLoading.value = true
  detailError.value = ''
  const deliveryId = selectedDelivery.value.deliveryId
  try {
    const deliveryResponse = await notificationV2.getDelivery(deliveryId, controller.signal)
    if (generation !== detailGeneration.value) return
    selectedDelivery.value = deliveryResponse.data
    try {
      const notificationResponse = await notificationV2.getNotification(
        deliveryResponse.data.notificationId,
        controller.signal
      )
      if (generation === detailGeneration.value) selectedNotification.value = notificationResponse.data
    } catch (error) {
      if (controller.signal.aborted || error instanceof NotificationSessionChangedError) return
      selectedNotification.value = null
      detailError.value = notificationErrorMessage(error, '请求摘要暂不可用。', 'Notification summary is unavailable.')
    }
  } catch (error) {
    if (
      controller.signal.aborted ||
      generation !== detailGeneration.value ||
      error instanceof NotificationSessionChangedError
    )
      return
    detailError.value = notificationErrorMessage(error, '无法读取投递详情。', 'Could not load delivery details.')
  } finally {
    if (generation === detailGeneration.value) {
      detailLoading.value = false
      schedulePoll(generation)
    }
  }
}

function openDelivery(row: NotificationV2.DeliveryView) {
  stopDetail()
  selectedNotification.value = null
  selectedDelivery.value = row
  detailError.value = ''
  detailModal.value = true
  const generation = ++detailGeneration.value
  void refreshSelectedDelivery(generation)
}

function closeDelivery() {
  stopDetail()
  detailModal.value = false
  selectedDelivery.value = null
  selectedNotification.value = null
}

function onVisibilityChange() {
  if (document.hidden) clearPoll()
  else if (detailModal.value) schedulePoll(detailGeneration.value)
}

function openNotification(row: NotificationV2.NotificationView) {
  stopDetail()
  selectedDelivery.value = null
  selectedNotification.value = row
  detailLoading.value = false
  detailError.value = ''
  detailModal.value = true
}

const instanceOptions = computed(() => instances.value.map(instance => ({ label: instance.name, value: instance.id })))
const dispatchOptions = computed(() => [
  { label: tx('已排队', 'Queued'), value: 'queued' },
  { label: tx('提交中', 'Submitting'), value: 'sending' },
  { label: tx('已受理', 'Accepted'), value: 'accepted' },
  { label: tx('提交失败', 'Submission failed'), value: 'failed' },
  { label: tx('受理状态未知', 'Acceptance unknown'), value: 'unknown' }
])
const deliveryOptions = computed(() => [
  { label: tx('不提供回执', 'No delivery receipt'), value: 'unsupported' },
  { label: tx('等待回执', 'Awaiting receipt'), value: 'pending' },
  { label: tx('已送达', 'Delivered'), value: 'delivered' },
  { label: tx('投递失败', 'Delivery failed'), value: 'failed' },
  { label: tx('送达状态未知', 'Delivery unknown'), value: 'unknown' }
])
const dispatchLabel = (value: string) => dispatchOptions.value.find(option => option.value === value)?.label || value
const statusLabel = (row: NotificationV2.DeliveryView) =>
  describeDeliveryStatus(row.dispatchStatus, row.deliveryStatus, row.error?.code, row.simulated)
const dateText = (value: string) => new Date(value).toLocaleString()
const sourceOptions = computed<SelectOption[]>(() => [
  { label: tx('告警', 'Alarm'), value: 'alarm' },
  { label: tx('场景联动', 'Automation'), value: 'automation' },
  { label: tx('手动发送', 'Manual send'), value: 'manual' },
  { label: tx('测试', 'Test'), value: 'test' }
])
const sourceLabel = (value: string) => sourceOptions.value.find(option => option.value === value)?.label || value
const intakeOptions = computed(() => [
  { label: tx('已接收', 'Received'), value: 'ready' },
  { label: tx('待处理', 'Needs attention'), value: 'blocked' }
])
const intakeLabel = (row: NotificationV2.NotificationView) => describeIntakeStatus(row.intakeStatus)
const heading = ref<HTMLElement>()
const { width: availableWidth } = useElementSize(heading)
const compact = computed(() => availableWidth.value > 0 && availableWidth.value < 980)
const requestColumns: DataTableColumns<NotificationV2.NotificationView> = [
  { title: tx('接收时间', 'Received'), key: 'createdAt', minWidth: 170, render: row => dateText(row.createdAt) },
  {
    title: tx('业务来源', 'Source'),
    key: 'source',
    minWidth: 130,
    ellipsis: { tooltip: true },
    render: row => `${sourceLabel(row.source.type)} · ${row.source.id}`
  },
  {
    title: tx('处理状态', 'Intake status'),
    key: 'intakeStatus',
    minWidth: 120,
    render: row => (isZh.value ? intakeLabel(row).zh : intakeLabel(row).en)
  },
  {
    title: tx('策略与版本', 'Policy and version'),
    key: 'policyId',
    minWidth: 130,
    ellipsis: { tooltip: true },
    render: row => (row.policyId ? `${row.policyId} · v${row.policyRevision || '?'}` : '—')
  },
  {
    title: tx('本次动作', 'Action'),
    key: 'actionId',
    minWidth: 120,
    ellipsis: { tooltip: true },
    render: row => (
      <RouterLink to={{ path: '/alarm/notification-record', query: { requestId: row.id } }}>
        {row.actionId || tx('逐目标明细', 'Targets')}
      </RouterLink>
    )
  },
  { title: tx('投递数', 'Deliveries'), key: 'deliveries', width: 85, render: row => row.deliveries.length },
  {
    title: tx('详情', 'Details'),
    key: 'details',
    width: 78,
    fixed: 'right',
    render: row => (
      <NButton text type="primary" onClick={() => openNotification(row)}>
        {tx('查看', 'View')}
      </NButton>
    )
  }
]
const visibleRequests = computed(() =>
  compact.value
    ? requestColumns.filter(c => !('key' in c) || (c.key !== 'actionId' && c.key !== 'policyId'))
    : requestColumns
)
const columns: DataTableColumns<NotificationV2.DeliveryView> = [
  { title: tx('时间', 'Created'), key: 'createdAt', minWidth: 170, render: row => dateText(row.createdAt) },
  {
    title: tx('业务来源', 'Source'),
    key: 'source',
    minWidth: 150,
    render: row => `${sourceLabel(row.source.type)} · ${row.source.id}`
  },
  { title: tx('通知渠道', 'Instance'), key: 'instanceId', minWidth: 180, ellipsis: { tooltip: true } },
  {
    title: tx('脱敏目标', 'Masked recipient'),
    key: 'recipient',
    minWidth: 160,
    render: row => row.recipient.display || '—'
  },
  {
    title: tx('提交状态', 'Dispatch'),
    key: 'dispatchStatus',
    minWidth: 140,
    render: row => dispatchLabel(row.dispatchStatus)
  },
  {
    title: tx('送达状态', 'Delivery'),
    key: 'deliveryStatus',
    minWidth: 180,
    render: row => (statusLabel(row).zh && isZh.value ? statusLabel(row).zh : statusLabel(row).en)
  },
  { title: tx('尝试次数', 'Attempts'), key: 'attemptCount', width: 100 },
  {
    title: tx('详情', 'Details'),
    key: 'details',
    width: 100,
    render: row => (
      <NButton text type="primary" onClick={() => openDelivery(row)}>
        {tx('查看', 'View')}
      </NButton>
    )
  }
]

onMounted(() => {
  document.addEventListener('visibilitychange', onVisibilityChange)
  void loadInstances()
  void loadRequests()
  void loadDeliveries()
})
</script>

<template>
  <NCard class="notification-record-panel" :bordered="false">
    <div ref="heading" class="record-heading">
      <div>
        <div class="record-title">{{ tx('发送记录', 'Send records') }}</div>
        <div class="record-description">
          {{ tx('已受理不代表已送达。', 'Accepted does not mean delivered.') }}
        </div>
      </div>
    </div>

    <NAlert v-if="failureError" type="warning" class="mb-12px">无法读取自动化交接失败记录，请刷新重试。</NAlert>
    <details v-else-if="failureTotal" class="handoff">
      <summary>
        <strong>{{ tx('未提交到通知中心', 'Not submitted to the notification center') }}</strong>
        <span>{{ tx('全部时间', 'All time') }} · {{ failureTotal }} {{ tx('条', 'records') }}</span>
        <span class="handoff-action">{{ tx('查看原因', 'Details') }}</span>
      </summary>
      <div class="handoff-body">
        <p>
          {{
            tx(
              '这些通知在自动化环节提交失败，不计入下方发送记录。',
              'Automation could not submit these notifications. They are excluded from the records below.'
            )
          }}
        </p>
        <article v-for="item in failures" :key="item.id">
          <time :datetime="item.created_at">
            {{ new Date(item.created_at).toLocaleString(tx('zh-CN', 'en-GB'), { hour12: false }) }}
          </time>
          <strong>{{ item.source }}</strong>
          <span>{{ item.reason }}</span>
          <details class="handoff-ids">
            <summary>{{ tx('查看编号', 'Show IDs') }}</summary>
            <div>{{ tx('来源 ID', 'Source ID') }} · {{ item.source_id }}</div>
            <div>{{ tx('事件 ID', 'Event ID') }} · {{ item.id }}</div>
          </details>
        </article>
        <NPagination
          v-if="failureTotal > 10"
          :page="failurePage"
          :page-size="10"
          :item-count="failureTotal"
          :page-slot="5"
          @update:page="loadFailures"
        />
      </div>
    </details>

    <NForm class="record-filters" label-placement="left" :show-feedback="false">
      <NFormItem :label="tx('来源类型', 'Source type')">
        <NSelect v-model:value="requestQuery.sourceType" :options="sourceOptions" clearable />
      </NFormItem>
      <NFormItem :label="tx('来源 ID', 'Source ID')">
        <NInput v-model:value="requestQuery.sourceId" clearable />
      </NFormItem>
      <NFormItem :label="tx('处理状态', 'Intake status')">
        <NSelect v-model:value="requestQuery.intakeStatus" :options="intakeOptions" clearable />
      </NFormItem>
      <NFormItem class="filter-range" :label="tx('时间范围', 'Request time range')">
        <NDatePicker v-model:value="requestRange" type="datetimerange" clearable class="w-full" />
      </NFormItem>
      <div class="filter-actions">
        <NButton type="primary" @click="handleRequestSearch">{{ tx('查询', 'Filter requests') }}</NButton>
        <NButton quaternary @click="handleRequestReset">{{ tx('重置', 'Reset') }}</NButton>
        <NButton :loading="requestLoading" @click="loadRequests">{{ tx('刷新', 'Refresh') }}</NButton>
      </div>
    </NForm>
    <NAlert v-if="requestError" type="error" class="mb-12px">{{ requestError }}</NAlert>
    <NDataTable
      :columns="visibleRequests"
      :data="requests"
      :loading="requestLoading"
      :row-key="row => row.id"
      :scroll-x="compact ? 600 : 980"
      :remote="true"
    />
    <div class="flex justify-end mt-12px">
      <NPagination
        v-model:page="requestPage"
        :page-size="requestPageSize"
        :item-count="requestTotal"
        @update:page="loadRequests"
      />
    </div>
    <details class="delivery-section">
      <summary class="delivery-section-title">
        {{ tx('按接收目标查看投递明细', 'Delivery details by recipient') }}
      </summary>
      <NForm class="record-filters" label-placement="left" :show-feedback="false">
        <NFormItem :label="tx('通知渠道', 'Instance')">
          <NSelect v-model:value="query.instanceId" :options="instanceOptions" clearable filterable />
        </NFormItem>
        <NFormItem :label="tx('来源 ID', 'Source ID')"><NInput v-model:value="query.sourceId" clearable /></NFormItem>
        <NFormItem :label="tx('提交状态', 'Dispatch status')">
          <NSelect v-model:value="query.dispatchStatus" :options="dispatchOptions" clearable />
        </NFormItem>
        <NFormItem :label="tx('送达状态', 'Delivery status')">
          <NSelect v-model:value="query.deliveryStatus" :options="deliveryOptions" clearable />
        </NFormItem>
        <NFormItem class="filter-range" :label="tx('时间范围', 'Time range')">
          <NDatePicker v-model:value="range" type="datetimerange" clearable class="w-full" />
        </NFormItem>
        <div class="filter-actions">
          <NButton type="primary" @click="handleSearch">{{ tx('查询', 'Filter') }}</NButton>
          <NButton quaternary @click="handleReset">{{ tx('重置', 'Reset') }}</NButton>
        </div>
      </NForm>
      <NAlert v-if="errorText" type="error" class="mb-12px">{{ errorText }}</NAlert>
      <NAlert v-if="!notificationApiConfigured" type="info" class="mb-12px">
        {{
          tx(
            '通知服务未启用；历史记录仍可查看。',
            'Notification service is not enabled; historical records remain available.'
          )
        }}
      </NAlert>
      <NDataTable
        :columns="columns"
        :data="rows"
        :loading="loading"
        :row-key="row => row.deliveryId"
        :scroll-x="1200"
        :remote="true"
      />
      <div class="flex justify-end mt-12px">
        <NPagination
          v-model:page="currentPage"
          :page-size="pageSize"
          :item-count="total"
          @update:page="loadDeliveries"
        />
      </div>
    </details>
    <NModal
      v-model:show="detailModal"
      preset="card"
      :title="
        selectedDelivery ? tx('投递详情', 'Delivery details') : tx('通知请求详情', 'Notification request details')
      "
      :style="{ width: 'min(880px, calc(100vw - 24px))' }"
      :mask-closable="false"
      @after-leave="closeDelivery"
    >
      <div class="flex justify-end mb-8px">
        <NButton v-if="selectedDelivery" :loading="detailLoading" @click="refreshSelectedDelivery()">
          {{ tx('手动刷新', 'Refresh now') }}
        </NButton>
      </div>
      <NSpin :show="detailLoading">
        <NAlert v-if="detailError" type="warning" class="mb-8px">{{ detailError }}</NAlert>
        <NAlert
          v-if="selectedDelivery"
          :type="
            selectedDelivery.dispatchStatus === 'failed' || selectedDelivery.dispatchStatus === 'unknown'
              ? 'warning'
              : 'info'
          "
          class="mb-8px"
        >
          {{ isZh ? statusLabel(selectedDelivery).zh : statusLabel(selectedDelivery).en }}
        </NAlert>
        <dl v-if="selectedDelivery" class="grid grid-cols-1 gap-8px sm:grid-cols-2 break-all text-sm">
          <dt>{{ tx('通知 ID', 'Notification ID') }}</dt>
          <dd>{{ selectedDelivery.notificationId }}</dd>
          <dt>{{ tx('投递 ID', 'Delivery ID') }}</dt>
          <dd>{{ selectedDelivery.deliveryId }}</dd>
          <dt>{{ tx('业务来源', 'Source') }}</dt>
          <dd>{{ sourceLabel(selectedDelivery.source.type) }} · {{ selectedDelivery.source.id }}</dd>
          <dt>{{ tx('渠道 ID', 'Channel ID') }}</dt>
          <dd>{{ selectedDelivery.instanceId }}</dd>
          <dt>{{ tx('配置版本', 'Configuration version') }}</dt>
          <dd>{{ selectedDelivery.configVersion }}</dd>
          <dt>{{ tx('尝试次数', 'Attempt count') }}</dt>
          <dd>{{ selectedDelivery.attemptCount }}</dd>
          <dt>{{ tx('脱敏目标', 'Masked recipient') }}</dt>
          <dd>{{ selectedDelivery.recipient.display }}</dd>
          <template v-if="selectedDelivery.error">
            <dt>{{ tx('安全错误代码', 'Safe error code') }}</dt>
            <dd>{{ selectedDelivery.error.code }}</dd>
            <dt>{{ tx('错误说明', 'Error reason') }}</dt>
            <dd class="whitespace-pre-wrap">{{ selectedDelivery.error.reason || selectedDelivery.error.message }}</dd>
          </template>
        </dl>
        <div v-if="selectedNotification" class="request-summary">
          {{ tx('请求 ID', 'Request ID') }}: {{ selectedNotification.id }} ·
          {{ tx('请求接收时间', 'Request received') }}: {{ dateText(selectedNotification.createdAt) }} ·
          {{ tx('处理状态', 'Intake status') }}:
          {{ isZh ? intakeLabel(selectedNotification).zh : intakeLabel(selectedNotification).en }}
        </div>
        <div v-if="selectedNotification" class="request-source">
          <div v-if="selectedNotification.source">
            {{ tx('业务来源', 'Source') }} · {{ sourceLabel(selectedNotification.source.type) }} ·
            {{ selectedNotification.source.id }}
          </div>
          <div v-if="selectedNotification.policyId">
            {{ tx('策略与版本', 'Policy and version') }} · {{ selectedNotification.policyId }} · v{{
              selectedNotification.policyRevision
            }}
          </div>
          <RouterLink :to="{ path: '/alarm/notification-record', query: { requestId: selectedNotification.id } }">
            {{ selectedNotification.actionId || tx('逐目标明细', 'Targets') }}
          </RouterLink>
        </div>
        <div v-for="(issue, index) in selectedNotification?.recipientIssues" :key="index" class="text-warning">
          {{ tx('跳过通知项', 'Skipped binding') }} {{ issue.binding }}
          <span v-if="issue.member">· {{ tx('成员', 'Member') }} {{ issue.member }}</span>
          · {{ recipientReason(issue.reason, isZh) }}
        </div>
        <NAlert v-if="selectedNotification?.blockedReason === 'no_default'" type="info">
          {{ tx('未设置默认策略，仅记录告警', 'No default policy. Alarm recorded only.') }}
        </NAlert>
        <NAlert v-else-if="selectedNotification?.intakeStatus === 'blocked'" type="warning" class="mt-8px">
          {{
            isZh
              ? describeIntakeStatus(selectedNotification.intakeStatus, selectedNotification.blockedReason).zh
              : describeIntakeStatus(selectedNotification.intakeStatus, selectedNotification.blockedReason).en
          }}
          <span v-if="selectedNotification.blockedReason === 'group_revision_unavailable'">
            {{
              tx(
                '通知策略版本不可用，请重新选择已发布的策略。',
                'Policy version unavailable. Select a published policy.'
              )
            }}
          </span>
          {{ selectedNotification.blockedReason || tx('未提供具体原因', 'No reason provided') }}
        </NAlert>
        <div v-if="selectedNotification?.deliveries.length" class="mt-12px">
          <div class="font-600 mb-8px">{{ tx('请求投递摘要', 'Request delivery summary') }}</div>
          <ul class="pl-20px list-disc text-sm">
            <li v-for="delivery in selectedNotification.deliveries" :key="delivery.deliveryId" class="break-all">
              {{ delivery.deliveryId }} · {{ dispatchLabel(delivery.dispatchStatus) }} ·
              {{
                isZh
                  ? describeDeliveryStatus(
                      delivery.dispatchStatus,
                      delivery.deliveryStatus,
                      delivery.error?.code,
                      delivery.simulated
                    ).zh
                  : describeDeliveryStatus(
                      delivery.dispatchStatus,
                      delivery.deliveryStatus,
                      delivery.error?.code,
                      delivery.simulated
                    ).en
              }}
            </li>
          </ul>
        </div>
        <div class="mt-12px text-xs tp-secondary">
          {{
            tx('系统不会在未知结果下提供一键重发。', 'No one-click resend is available when the outcome is unknown.')
          }}
        </div>
      </NSpin>
    </NModal>
  </NCard>
</template>

<style scoped>
.request-summary {
  padding: 12px 16px;
  border-radius: var(--tp-panel-radius);
  background: var(--tp-subtle);
  color: var(--tp-body);
  font-size: 13px;
  line-height: 1.75;
  overflow-wrap: anywhere;
}
.request-source {
  display: grid;
  gap: 6px;
  margin: 16px 0;
  padding-bottom: 16px;
  border-bottom: 1px solid var(--tp-divider);
  color: var(--tp-body);
  line-height: 1.6;
  overflow-wrap: anywhere;
}
.request-source a {
  color: var(--tp-accent);
  width: fit-content;
  max-width: 100%;
}
.request-source a:hover {
  text-decoration: underline;
}

.handoff {
  margin-bottom: 16px;
  border: 1px solid rgba(208, 138, 20, 0.32);
  border-radius: var(--tp-control-radius);
  overflow-wrap: anywhere;
}
.handoff > summary {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px 12px;
  padding: 10px 14px;
  background: rgba(225, 148, 18, 0.08);
  cursor: pointer;
}
.handoff > summary::before {
  content: '▸';
  color: #c38116;
}
.handoff[open] > summary::before {
  transform: rotate(90deg);
}
.handoff-action {
  margin-left: auto;
}
.handoff[open] .handoff-action {
  display: none;
}
.handoff-body {
  max-height: min(40vh, 340px);
  overflow: auto;
  padding: 10px 14px;
}
.handoff-body p,
.handoff-body time {
  font-size: 13px;
  opacity: 0.8;
}
.handoff-body article {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 12px;
  padding: 10px 0;
  border-top: 1px solid rgba(128, 128, 128, 0.2);
}
.handoff-body article > span {
  flex: 1 1 260px;
}
.handoff-ids summary,
.handoff-action {
  cursor: pointer;
  color: var(--primary-color, #5465dc);
}
.handoff-ids[open] {
  width: 100%;
}
.handoff-ids div {
  font-size: 13px;
  user-select: text;
}

.record-heading {
  margin-bottom: 20px;
}
.record-title {
  color: var(--tp-title);
  font-size: 18px;
  font-weight: 600;
  line-height: 24px;
}
.record-description {
  margin-top: 4px;
  color: var(--tp-secondary);
  font-size: 13px;
  line-height: 20px;
}
.record-filters {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px 20px;
  padding: 0 0 18px;
}
.record-filters :deep(.n-form-item) {
  width: 230px;
  min-width: 0;
  margin: 0;
}
.record-filters :deep(.n-form-item-label) {
  font-size: 13px;
  white-space: nowrap;
  padding-right: 10px;
}
.record-filters :deep(.n-form-item-blank) {
  min-width: 0;
}
.record-filters :deep(.n-form-item.filter-range) {
  width: 410px;
}
.filter-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}
.delivery-section {
  margin-top: 24px;
  border-top: 1px solid var(--n-border-color);
  padding-top: 16px;
}
.delivery-section-title {
  cursor: pointer;
  font-size: 14px;
  font-weight: 600;
  line-height: 24px;
}
.delivery-section[open] > .delivery-section-title {
  margin-bottom: 16px;
}
@media (max-width: 760px) {
  .record-filters {
    gap: 12px;
  }
  .record-filters :deep(.n-form-item),
  .record-filters :deep(.n-form-item.filter-range) {
    width: 100%;
  }
  .record-filters :deep(.n-form-item-label) {
    width: 80px;
  }
  .filter-actions {
    width: 100%;
    justify-content: flex-end;
  }
}
</style>
