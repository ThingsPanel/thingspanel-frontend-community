<script setup lang="ts">
import { computed, h, onBeforeUnmount, onDeactivated, onMounted, reactive, ref, watch } from 'vue'
import { useElementSize } from '@vueuse/core'
import { NButton } from 'naive-ui'
import { FilterOutline, RefreshOutline } from '@vicons/ionicons5'
import type { DataTableColumns, SelectOption } from 'naive-ui'
import { useAuthStore } from '@/store/modules/auth'
import {
  invalidateNotificationSession,
  notificationV2,
  NotificationServiceUnavailableError,
  NotificationSessionChangedError,
  registerNotificationSessionCleanup
} from '@/service/api/notification-v2'
import type * as NotificationV2 from '@/service/api/notification-v2.types'
import {
  channelName,
  deliveryOutcome,
  dispatchLabel,
  receiptLabel,
  policyName,
  recipientName,
  recordTime,
  requestOutcome,
  sourceName,
  submissionHint,
  useRecordText,
  type Outcome
} from './record'
import { useRecordNames } from './useRecordNames'
import RequestTrace from './RequestTrace.vue'
import CopyDiagnostics from './CopyDiagnostics.vue'
import RecordStatus from './RecordStatus.vue'
import { listNotificationFailures, type NotificationFailure } from '@/service/api/automation-rules'

const auth = useAuthStore()
const failures = ref<NotificationFailure[]>([])
const failureTotal = ref<number | null>(null)
const failurePage = ref(1)
const failureError = ref(false)
const failureBatch = ref('')
const dismissedBatch = ref('')
const showFailureHistory = ref(false)
const reminderCleared = computed(() => !!failureBatch.value && dismissedBatch.value === failureBatch.value)
const failureStorageKey = computed(() => {
  const { tenant_id: tenant, userId, id } = auth.userInfo
  const user = userId || id
  return tenant && user ? 'notification:cleared:' + JSON.stringify([tenant, user]) : ''
})

function onFailureToggle(event: Event) {
  if (reminderCleared.value && !(event.currentTarget as HTMLDetailsElement).open) showFailureHistory.value = false
}

function clearReminder() {
  dismissedBatch.value = failureBatch.value
  showFailureHistory.value = false
  if (!failureStorageKey.value) return
  try {
    localStorage.setItem(failureStorageKey.value, dismissedBatch.value)
  } catch {
    // Private browsing may only allow dismissal until the page is closed.
  }
}

let failureGeneration = 0

function resetFailures() {
  failureGeneration++
  failures.value = []
  failureTotal.value = null
  failurePage.value = 1
  failureError.value = false
  failureBatch.value = ''
  showFailureHistory.value = false
}

async function loadFailures(page: number) {
  const generation = ++failureGeneration
  try {
    const result = await listNotificationFailures((page - 1) * 10)
    if (generation !== failureGeneration) return
    if (page === 1) {
      // Failures are ordered newest first. Keep a bounded marker, never the reasons or recipients.
      failureBatch.value = JSON.stringify([result.total, result.items.map(item => item.id)])
      if (failureStorageKey.value) {
        try {
          dismissedBatch.value = localStorage.getItem(failureStorageKey.value) ?? ''
        } catch {
          // Keep the in-memory dismissal for this session.
        }
      }
    }
    failures.value = result.items
    failureTotal.value = result.total
    failurePage.value = page
  } catch (error) {
    if (generation !== failureGeneration) return
    resetFailures()
    failureError.value = (error as { detail?: { code?: string } })?.detail?.code !== 'native_engine_disabled'
  }
}

const notificationApiConfigured = Boolean(import.meta.env.VITE_NOTIFICATION_API_BASE_URL)
const { tx } = useRecordText()
function notificationErrorMessage(error: unknown, zhFallback: string, enFallback: string) {
  if (error instanceof NotificationServiceUnavailableError)
    return tx('通知服务暂不可用，请稍后重试。', 'The notification service is temporarily unavailable. Try again later.')
  return error instanceof Error ? error.message : tx(zhFallback, enFallback)
}
const rows = ref<NotificationV2.DeliveryView[]>([])
const requests = ref<NotificationV2.NotificationView[]>([])
const names = useRecordNames()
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
  instanceId: null as string | null,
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

const view = ref<'requests' | 'targets'>('requests')
const detail = ref<{ id: string; initial?: NotificationV2.NotificationView; focus?: NotificationV2.DeliveryView }>()
const heading = ref<HTMLElement>()
const { width } = useElementSize(heading)
const narrow = computed(() => width.value > 0 && width.value < 760)
const filtersOpen = ref(false)
const more = reactive({ requests: false, targets: false })
const filterCount = computed(
  () =>
    (view.value === 'requests'
      ? [...Object.values(requestQuery), requestRange.value]
      : [...Object.values(query), range.value]
    ).filter(Boolean).length
)

// The request endpoint can omit the simulation flag. Only reuse a verified match.
function rememberMode(target: NotificationV2.DeliveryView) {
  const request = requests.value.find(row => row.id === target.notificationId)
  const summary = request?.deliveries.find(row => row.deliveryId === target.deliveryId)
  if (summary && target.simulated !== undefined) summary.simulated = target.simulated
}
watch([requests, rows], () => rows.value.forEach(rememberMode))
onDeactivated(() => {
  detail.value = undefined
})

function clearSession() {
  resetFailures()
  dismissedBatch.value = ''
  listController.value?.abort()
  requestController.value?.abort()
  rows.value = []
  requests.value = []
  total.value = requestTotal.value = 0
  detail.value = undefined
  errorText.value = requestError.value = ''
  loading.value = requestLoading.value = false
  query.sourceId = requestQuery.sourceId = ''
  query.instanceId = null
  viewGeneration.value += 1
  requestGeneration.value += 1
}
const unregisterCleanup = registerNotificationSessionCleanup(clearSession)
watch(
  () => [auth.token, auth.userInfo.tenant_id, auth.userInfo.id, auth.userInfo.userId],
  () => invalidateNotificationSession()
)
onBeforeUnmount(() => {
  unregisterCleanup()
  clearSession()
})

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
  filtersOpen.value = false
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
  filtersOpen.value = false
  currentPage.value = 1
  loadDeliveries()
}

function handleReset() {
  query.instanceId = null
  query.sourceId = ''
  query.dispatchStatus = null
  query.deliveryStatus = null
  range.value = null
  handleSearch()
}

const instanceOptions = computed(() => Array.from(names.channels, ([value, label]) => ({ value, label })))
const dispatchOptions = computed(() =>
  (['queued', 'sending', 'accepted', 'failed', 'unknown'] as const).map(value => ({
    value,
    label: dispatchLabel(value, tx)
  }))
)
const deliveryOptions = computed(() =>
  (['unsupported', 'pending', 'delivered', 'failed', 'unknown'] as const).map(value => ({
    value,
    label: receiptLabel(value, tx)
  }))
)
const sourceOptions = computed<SelectOption[]>(() => [
  { label: tx('告警', 'Alarm'), value: 'alarm' },
  { label: tx('自动化', 'Automation'), value: 'automation' },
  { label: tx('手动发送', 'Manual send'), value: 'manual' },
  { label: tx('测试', 'Test'), value: 'test' }
])
const intakeOptions = computed(() => [
  { label: tx('平台已接收', 'Received by platform'), value: 'ready' },
  { label: tx('未发送', 'Not sent'), value: 'blocked' }
])

function resultCell(state: Outcome, note?: string) {
  return h('div', { class: 'result-cell' }, [
    h(RecordStatus, { outcome: state }),
    note && h('span', { class: 'result-note' }, note)
  ])
}
function viewButton(onClick: () => void) {
  return h(NButton, { text: true, type: 'primary', onClick }, () => tx('查看详情', 'View'))
}
function requestResult(row: NotificationV2.NotificationView) {
  const state = requestOutcome(row, tx)
  const first = row.deliveries[0]
  let note = ''
  if (
    row.intakeStatus === 'blocked' ||
    row.recipientIssues?.length ||
    row.deliveries.length > 1 ||
    state.tone === 'error'
  )
    note = state.hint
  else if (first && !first.simulated && first.dispatchStatus === 'accepted' && first.deliveryStatus === 'unsupported')
    note = tx('无法确认是否送达', 'Delivery unconfirmed')
  return resultCell(state, note && note !== state.label ? note : undefined)
}
function openRequest(row: NotificationV2.NotificationView) {
  detail.value = { id: row.id, initial: row }
}
function openDelivery(row: NotificationV2.DeliveryView) {
  detail.value = { id: row.notificationId, focus: row }
}
const requestColumns = computed<DataTableColumns<NotificationV2.NotificationView>>(() => [
  { title: tx('记录时间', 'Time'), key: 'createdAt', width: 186, render: row => recordTime(row.createdAt) },
  { title: tx('来源', 'Source'), key: 'source', width: 100, render: row => sourceName(row.source.type, tx) },
  {
    title: tx('通知方案', 'Policy'),
    key: 'policyId',
    minWidth: 120,
    ellipsis: { tooltip: true },
    render: row => policyName(row, names.policies, tx)
  },
  {
    title: tx('投递数', 'Deliveries'),
    key: 'deliveries',
    width: 88,
    align: 'center',
    render: row => row.deliveries.length
  },
  { title: tx('发送结果', 'Result'), key: 'result', minWidth: 196, render: requestResult },
  {
    title: tx('操作', 'Actions'),
    key: 'details',
    width: 94,
    fixed: 'right',
    render: row => viewButton(() => openRequest(row))
  }
])
const columns = computed<DataTableColumns<NotificationV2.DeliveryView>>(() => [
  { title: tx('记录时间', 'Time'), key: 'createdAt', width: 186, render: row => recordTime(row.createdAt) },
  {
    title: tx('接收人', 'Recipient'),
    key: 'recipient',
    minWidth: 148,
    render: row => h('span', { style: { overflowWrap: 'anywhere', whiteSpace: 'normal' } }, recipientName(row, tx))
  },
  {
    title: tx('通知渠道', 'Channel'),
    key: 'instanceId',
    minWidth: 134,
    ellipsis: { tooltip: true },
    render: row => channelName(row, names.channels, tx)
  },
  { title: tx('来源', 'Source'), key: 'source', width: 90, render: row => sourceName(row.source.type, tx) },
  { title: tx('尝试次数', 'Attempts'), key: 'attemptCount', width: 94, align: 'center' },
  {
    title: tx('发送结果', 'Result'),
    key: 'result',
    minWidth: 190,
    render: row => {
      const state = deliveryOutcome(row, tx)
      return resultCell(state, state.hint !== state.label ? state.hint : undefined)
    }
  },
  {
    title: tx('操作', 'Actions'),
    key: 'details',
    width: 94,
    fixed: 'right',
    render: row => viewButton(() => openDelivery(row))
  }
])
function refreshRecords() {
  void loadRequests()
  void loadDeliveries()
}
onMounted(refreshRecords)
</script>

<template>
  <NCard class="notification-record-panel" :bordered="false">
    <div ref="heading" class="record-heading">
      <div class="view-choices" role="group" :aria-label="tx('查看方式', 'Group records')">
        <button type="button" :aria-pressed="view === 'requests'" @click="view = 'requests'">
          {{ tx('按通知查看', 'By notification') }}
        </button>
        <button type="button" :aria-pressed="view === 'targets'" @click="view = 'targets'">
          {{ tx('按接收人查看', 'By recipient') }}
        </button>
      </div>
      <div class="header-actions">
        <NButton
          v-if="failureTotal && reminderCleared"
          class="failure-history"
          text
          :aria-expanded="showFailureHistory"
          @click="showFailureHistory = !showFailureHistory"
        >
          {{
            showFailureHistory
              ? tx('收起失败记录', 'Hide failures')
              : tx('提交失败记录', 'Submission history') + ' (' + failureTotal + ')'
          }}
        </NButton>
        <NButton v-if="narrow" :aria-expanded="filtersOpen" @click="filtersOpen = !filtersOpen">
          <template #icon><FilterOutline /></template>
          {{ filtersOpen ? tx('收起', 'Hide') : tx('筛选', 'Filter') }}{{ filterCount ? ' (' + filterCount + ')' : '' }}
        </NButton>
        <NButton :loading="requestLoading || loading" :aria-label="tx('刷新', 'Refresh')" @click="refreshRecords">
          <template #icon><RefreshOutline /></template>
          <template v-if="!narrow">{{ tx('刷新', 'Refresh') }}</template>
        </NButton>
      </div>
    </div>
    <NAlert v-if="failureError" type="warning" class="mb-12px">
      {{ tx('无法读取自动化提交失败的记录，请刷新重试。', 'Could not load failed submissions. Refresh to retry.') }}
    </NAlert>
    <details
      v-else-if="failureTotal && (!reminderCleared || showFailureHistory)"
      class="handoff"
      :class="{ history: reminderCleared }"
      :open="showFailureHistory"
      @toggle="onFailureToggle"
    >
      <summary>
        <strong>{{ tx('未能提交通知', 'Not submitted to the notification center') }}</strong>
        <span>{{ tx('全部时间', 'All time') }} · {{ failureTotal }} {{ tx('条', 'records') }}</span>
        <span class="handoff-action">{{ tx('查看原因', 'Details') }}</span>
        <NButton v-if="!reminderCleared" class="clear-reminder" text size="small" @click.stop.prevent="clearReminder">
          {{ tx('清除提醒', 'Clear reminder') }}
        </NButton>
      </summary>
      <div class="handoff-body">
        <p>
          {{
            tx(
              '以下通知未发出，不计入下方发送记录。清除提醒会保留历史记录，新失败仍会提醒。',
              'These notifications were not submitted. Clearing the reminder keeps the history and allows new alerts.'
            )
          }}
        </p>
        <article v-for="item in failures" :key="item.id">
          <time :datetime="item.created_at">{{ recordTime(item.created_at) }}</time>
          <strong>{{ item.source }}</strong>
          <span>{{ submissionHint(item.reason, tx) }}</span>
          <CopyDiagnostics
            :text="
              [
                recordTime(item.created_at),
                item.source,
                tx('未能提交通知', 'Not submitted'),
                submissionHint(item.reason, tx)
              ].join('\n')
            "
            :identifiers="[
              { label: tx('来源 ID', 'Source ID'), value: item.source_id },
              { label: tx('事件 ID', 'Event ID'), value: item.id }
            ]"
          />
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

    <section v-show="view === 'requests'">
      <NForm v-show="!narrow || filtersOpen" class="record-filters" label-placement="left" :show-feedback="false">
        <NFormItem :label="tx('来源', 'Source type')">
          <NSelect
            v-model:value="requestQuery.sourceType"
            :options="sourceOptions"
            :placeholder="tx('全部来源', 'All sources')"
            clearable
          />
        </NFormItem>

        <NFormItem :label="tx('平台处理', 'Intake status')">
          <NSelect
            v-model:value="requestQuery.intakeStatus"
            :options="intakeOptions"
            :placeholder="tx('全部状态', 'All statuses')"
            clearable
          />
        </NFormItem>
        <NFormItem class="filter-range" :label="tx('时间范围', 'Request time range')">
          <NDatePicker v-model:value="requestRange" type="datetimerange" clearable class="w-full" />
        </NFormItem>
        <NFormItem v-show="more.requests || narrow || !!requestQuery.sourceId" :label="tx('来源编号', 'Source ID')">
          <NInput
            v-model:value="requestQuery.sourceId"
            :placeholder="tx('可选', 'Optional')"
            clearable
            @keyup.enter="handleRequestSearch"
          />
        </NFormItem>
        <div class="filter-actions">
          <NButton type="primary" @click="handleRequestSearch">{{ tx('查询', 'Filter requests') }}</NButton>
          <NButton quaternary @click="handleRequestReset">{{ tx('重置', 'Reset') }}</NButton>
          <NButton
            v-if="!narrow && !requestQuery.sourceId"
            text
            type="primary"
            :aria-expanded="more.requests"
            @click="more.requests = !more.requests"
          >
            {{ more.requests ? tx('收起', 'Less') : tx('更多筛选', 'More filters') }}
          </NButton>
        </div>
      </NForm>
      <NAlert v-if="requestError" type="error" class="mb-12px">{{ requestError }}</NAlert>

      <template v-if="narrow">
        <NSpin :show="requestLoading">
          <article v-for="row in requests" :key="row.id" class="mobile-record">
            <header>
              <strong>{{ sourceName(row.source.type, tx) }}</strong>
              <RecordStatus :outcome="requestOutcome(row, tx)" />
            </header>
            <div v-if="row.policyId">{{ policyName(row, names.policies, tx) }}</div>
            <div class="mobile-hint">{{ requestOutcome(row, tx).hint }}</div>
            <footer>
              <span>
                {{ recordTime(row.createdAt) }} · {{ row.deliveries.length }} {{ tx('次投递', 'deliveries') }}
              </span>
              <NButton text type="primary" @click="openRequest(row)">{{ tx('查看详情', 'View') }}</NButton>
            </footer>
          </article>
          <NEmpty
            v-if="!requestLoading && !requests.length && !requestError"
            :description="tx('暂无通知记录', 'No notifications')"
          />
        </NSpin>
      </template>
      <NDataTable
        v-else
        :columns="requestColumns"
        :data="requests"
        :loading="requestLoading"
        :row-key="row => row.id"
        :scroll-x="784"
        :remote="true"
      />
      <div v-if="requestTotal" class="pagination">
        <span>{{ tx('共', 'Total') }} {{ requestTotal }} {{ tx('条', 'records') }}</span>
        <NPagination
          v-model:page="requestPage"
          :page-size="requestPageSize"
          :item-count="requestTotal"
          :page-slot="narrow ? 5 : 7"
          @update:page="loadRequests"
        />
      </div>
    </section>
    <section v-show="view === 'targets'">
      <NForm v-show="!narrow || filtersOpen" class="record-filters" label-placement="left" :show-feedback="false">
        <NFormItem :label="tx('通知渠道', 'Instance')">
          <NSelect
            v-model:value="query.instanceId"
            :placeholder="tx('全部渠道', 'All channels')"
            :options="instanceOptions"
            clearable
            filterable
          />
        </NFormItem>
        <NFormItem v-show="more.targets || narrow || !!query.sourceId" :label="tx('来源编号', 'Source ID')">
          <NInput
            v-model:value="query.sourceId"
            :placeholder="tx('可选', 'Optional')"
            clearable
            @keyup.enter="handleSearch"
          />
        </NFormItem>
        <NFormItem :label="tx('发送状态', 'Dispatch status')">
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
          <NButton
            v-if="!narrow && !query.sourceId"
            text
            type="primary"
            :aria-expanded="more.targets"
            @click="more.targets = !more.targets"
          >
            {{ more.targets ? tx('收起', 'Less') : tx('更多筛选', 'More filters') }}
          </NButton>
        </div>
      </NForm>
      <NAlert v-if="errorText" type="error" class="mb-12px">{{ errorText }}</NAlert>
      <NAlert v-if="!notificationApiConfigured" type="info" class="mb-12px">
        {{
          tx(
            '通知服务未启用，仍可查看历史记录。',
            'Notification service is not enabled; historical records remain available.'
          )
        }}
      </NAlert>

      <template v-if="narrow">
        <NSpin :show="loading">
          <article v-for="row in rows" :key="row.deliveryId" class="mobile-record">
            <header>
              <strong>{{ recipientName(row, tx) }}</strong>
              <RecordStatus :outcome="deliveryOutcome(row, tx)" />
            </header>
            <div>{{ channelName(row, names.channels, tx) }} · {{ sourceName(row.source.type, tx) }}</div>
            <div class="mobile-hint">{{ deliveryOutcome(row, tx).hint }}</div>
            <footer>
              <span>{{ recordTime(row.createdAt) }} · {{ tx('尝试次数', 'Attempts') }} {{ row.attemptCount }}</span>
              <NButton text type="primary" @click="openDelivery(row)">{{ tx('查看详情', 'View') }}</NButton>
            </footer>
          </article>
          <NEmpty v-if="!loading && !rows.length && !errorText" :description="tx('暂无投递记录', 'No deliveries')" />
        </NSpin>
      </template>
      <NDataTable
        v-else
        :columns="columns"
        :data="rows"
        :loading="loading"
        :row-key="row => row.deliveryId"
        :scroll-x="842"
        :remote="true"
      />
      <div v-if="total" class="pagination">
        <span>{{ tx('共', 'Total') }} {{ total }} {{ tx('条', 'records') }}</span>
        <NPagination
          v-model:page="currentPage"
          :page-size="pageSize"
          :item-count="total"
          :page-slot="narrow ? 5 : 7"
          @update:page="loadDeliveries"
        />
      </div>
    </section>
    <NDrawer
      :show="!!detail"
      :width="'min(600px, 100vw)'"
      @update:show="
        show => {
          if (!show) detail = undefined
        }
      "
    >
      <NDrawerContent :title="tx('发送详情', 'Notification details')" closable>
        <RequestTrace
          v-if="detail"
          :key="detail.focus?.deliveryId || detail.id"
          v-bind="detail"
          :names="names"
          @target="rememberMode"
        />
      </NDrawerContent>
    </NDrawer>
  </NCard>
</template>

<style scoped>
.record-heading,
.pagination,
.mobile-record header,
.mobile-record footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px;
}
.record-heading {
  margin-bottom: 18px;
}
.header-actions {
  display: flex;
  gap: 8px;
  margin-left: auto;
}
.view-choices {
  display: flex;
  gap: 3px;
  padding: 3px;
  background: var(--tp-subtle);
  border-radius: var(--tp-panel-radius);
  border: 1px solid var(--tp-divider);
  flex-wrap: wrap;
}
.view-choices button {
  padding: 6px 14px;
  font: inherit;
  color: var(--tp-secondary);
  background: transparent;
  border: none;
  border-radius: var(--tp-control-radius);
  cursor: pointer;
}
.view-choices button:hover {
  color: var(--tp-accent);
}
.view-choices button[aria-pressed='true'] {
  background: var(--tp-surface);
  color: var(--tp-accent);
  font-weight: 600;
  box-shadow: 0 1px 4px rgb(30 38 53 / 12%);
}
.pagination {
  margin-top: 16px;
  color: var(--tp-secondary);
  font-size: 13px;
}
:deep(.result-cell) {
  display: flex;
  align-items: center;
  gap: 5px 10px;
  flex-wrap: wrap;
}
:deep(.result-note) {
  color: var(--tp-secondary);
  font-size: 13px;
  flex: 1 0 130px;
  overflow-wrap: anywhere;
}
.mobile-record {
  padding: 16px 0;
  border-top: 1px solid var(--tp-divider);
  display: grid;
  gap: 8px;
  overflow-wrap: anywhere;
}
.mobile-record footer,
.mobile-hint {
  font-size: 13px;
  color: var(--tp-secondary);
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
.handoff[open] .clear-reminder {
  margin-left: auto;
}
.handoff.history {
  border-color: var(--tp-edge);
}
.handoff.history > summary {
  background: var(--tp-subtle);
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
.handoff-action {
  cursor: pointer;
  color: var(--tp-accent);
}

.record-filters {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px 20px;
  padding: 0 0 18px;
}
.record-filters :deep(.n-form-item) {
  width: 200px;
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
  width: 392px;
}
.filter-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

@media (max-width: 760px) {
  .view-choices button {
    padding: 6px 9px;
  }
  .record-filters :deep(.n-date-picker) {
    min-width: 0;
  }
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
