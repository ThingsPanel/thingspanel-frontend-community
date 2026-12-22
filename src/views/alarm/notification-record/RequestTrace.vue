<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { NButton } from 'naive-ui'
import { RefreshOutline } from '@vicons/ionicons5'
import { notificationV2, registerNotificationSessionCleanup } from '@/service/api/notification-v2'
import type { NotificationView, DeliveryView, DeliverySummary } from '@/service/api/notification-v2.types'
import { describeDeliveryStatus, recipientReason } from './workflow'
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
  useRecordText
} from './record'
import { useRecordNames, type RecordNames } from './useRecordNames'
import CopyDiagnostics from './CopyDiagnostics.vue'
import RecordStatus from './RecordStatus.vue'

const props = defineProps<{
  id?: string
  deploymentId?: string
  eventId?: string
  actionId?: string
  compact?: boolean
  initial?: NotificationView
  focus?: DeliveryView
  names?: RecordNames
}>()
const emit = defineEmits<{ target: [delivery: DeliveryView] }>()
const { tx, isZh } = useRecordText()
const names = props.names ?? (props.compact ? undefined : useRecordNames())
const item = ref<NotificationView>()
const targets = ref(new Map<string, DeliveryView>())
const error = ref('')
const loading = ref(false)
const page = ref(1)
const pageSize = 6
const focused = computed(() => props.focus && targets.value.get(props.focus.deliveryId))
const context = computed(() => item.value ?? focused.value)
const summaries = computed(() => (focused.value ? [focused.value] : (item.value?.deliveries ?? [])))
const visible = computed(() => summaries.value.slice((page.value - 1) * pageSize, page.value * pageSize))
const rows = computed(() =>
  visible.value.map((d, index) => {
    const detail = targets.value.get(d.deliveryId)
    return {
      summary: detail ?? d,
      detail,
      channel:
        detail && names ? channelName(detail, names.channels, tx) : tx('渠道信息暂不可用', 'Channel unavailable'),
      dispatch:
        d.simulated || detail?.simulated
          ? tx('模拟发送', 'Simulation')
          : dispatchLabel((detail ?? d).dispatchStatus, tx),
      receipt:
        d.simulated || detail?.simulated
          ? tx('不适用', 'Not applicable')
          : receiptLabel((detail ?? d).deliveryStatus, tx),
      position: (page.value - 1) * pageSize + index + 1,
      outcome: deliveryOutcome(detail ?? d, tx)
    }
  })
)
const outcome = computed(() => {
  if (focused.value) return deliveryOutcome(focused.value, tx)
  if (!item.value) return
  return requestOutcome(
    { ...item.value, deliveries: item.value.deliveries.map(d => targets.value.get(d.deliveryId) ?? d) },
    tx
  )
})
const summaryText = computed(() => {
  if (!context.value || !outcome.value) return ''
  const data = item.value
  const lines: string[] = []
  function add(label: string, value: string | number | undefined) {
    if (value !== undefined && value !== '') lines.push(label + ' = ' + value)
  }
  add(tx('记录时间', 'Time'), recordTime(context.value.createdAt))
  if (context.value.source) add(tx('通知来源', 'Source'), sourceName(context.value.source.type, tx))
  if (data?.policyId && names) {
    add(tx('通知方案', 'Policy'), policyName(data, names.policies, tx))
    add(tx('方案版本', 'Policy version'), data.policyRevision)
  }
  add(tx('发送结果', 'Result'), outcome.value.label)
  if (outcome.value.hint !== outcome.value.label) add(tx('说明', 'Details'), outcome.value.hint)
  for (const row of rows.value) {
    if (summaries.value.length > 1) lines.push('', tx('接收人 ', 'Recipient ') + row.position)
    add(tx('通知渠道', 'Channel'), row.channel)
    add(tx('配置版本', 'Configuration version'), row.detail?.configVersion)
    add(tx('提交状态', 'Dispatch status'), row.dispatch)
    add(tx('回执状态', 'Receipt status'), row.receipt)
    add(tx('尝试次数', 'Attempts'), row.summary.attemptCount)
    if (row.outcome.hint !== outcome.value.hint) add(tx('说明', 'Details'), row.outcome.hint)
  }
  return lines.join('\n')
})
const identifiers = computed(() => {
  const data = item.value
  const entries: { label: string; value: string }[] = []
  function add(label: string, value?: string) {
    if (value) entries.push({ label, value })
  }
  add(tx('请求 ID', 'Request ID'), data?.id ?? focused.value?.notificationId)
  add(tx('来源 ID', 'Source ID'), context.value?.source?.id)
  add(tx('事件 ID', 'Event ID'), data?.sourceEventId)
  add(tx('部署 ID', 'Deployment ID'), data?.sourceDeploymentId)
  add(tx('方案 ID', 'Policy ID'), data?.policyId)
  add(tx('动作 ID', 'Action ID'), data?.actionId)
  for (const { summary, detail, position } of rows.value) {
    const suffix = summaries.value.length > 1 ? ' · ' + position : ''
    add(tx('投递 ID', 'Delivery ID') + suffix, summary.deliveryId)
    add(tx('渠道 ID', 'Channel ID') + suffix, detail?.instanceId)
    add(tx('服务商编号', 'Provider ID') + suffix, summary.providerMessageId)
  }
  return entries
})
let controller: AbortController | undefined
let timer: ReturnType<typeof setTimeout> | undefined
function stopTimer() {
  clearTimeout(timer)
  timer = undefined
}
function clear() {
  controller?.abort()
  stopTimer()
  item.value = undefined
  targets.value.clear()
  error.value = ''
  loading.value = false
  page.value = 1
}
function schedule() {
  stopTimer()
  const d = focused.value
  if (
    !d ||
    document.hidden ||
    loading.value ||
    !describeDeliveryStatus(d.dispatchStatus, d.deliveryStatus, d.error?.code, d.simulated).polling
  )
    return
  timer = setTimeout(() => void load(), 3000)
}
const unregister = registerNotificationSessionCleanup(clear)
if (props.focus) document.addEventListener('visibilitychange', schedule)
onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', schedule)
  clear()
  unregister()
})

async function resolveId(signal: AbortSignal) {
  if (props.id) return props.id
  if (!props.deploymentId || !props.eventId || !props.actionId) return
  for (let page = 1; !signal.aborted; page++) {
    const result = await notificationV2.listNotifications(
      { page, pageSize: 50, sourceType: 'alarm', sourceId: props.eventId },
      signal
    )
    const match = result.data.items.find(
      v =>
        v.sourceDeploymentId === props.deploymentId &&
        v.sourceEventId === props.eventId &&
        v.actionId === props.actionId
    )
    if (match) return match.id
    if (page * 50 >= result.data.total || !result.data.items.length) return
  }
}

async function getTarget(d: DeliverySummary, requestId: string, signal: AbortSignal) {
  try {
    const { data } = await notificationV2.getDelivery(d.deliveryId, signal)
    if (signal.aborted) return
    if (data.deliveryId !== d.deliveryId || data.notificationId !== requestId) throw Error()
    targets.value.set(d.deliveryId, data)
    emit('target', data)
  } catch {
    if (!signal.aborted)
      error.value = tx(
        '部分接收人信息暂时无法核实，请刷新后再试。',
        'Some recipients could not be verified. Refresh to try again.'
      )
  }
}
async function load(initial?: NotificationView) {
  controller?.abort()
  stopTimer()
  controller = new AbortController()
  const signal = controller.signal
  loading.value = true
  error.value = ''
  try {
    const id = await resolveId(signal)
    if (signal.aborted) return
    if (!id) {
      error.value = tx('未查到对应的通知记录，无法确认发送结果。', 'No matching notification was found.')
      return
    }
    if (props.focus) await getTarget(props.focus, id, signal)
    if (signal.aborted) return
    const data = initial ?? (await notificationV2.getNotification(id, signal)).data
    if (signal.aborted) return
    if (
      data.id !== id ||
      (props.deploymentId && data.sourceDeploymentId !== props.deploymentId) ||
      (props.eventId && data.source.id !== props.eventId) ||
      (props.actionId && data.actionId !== props.actionId)
    ) {
      error.value = tx('无法核实本次通知。', 'Could not verify the notification.')
      return
    }
    item.value = data
    if (!props.compact && !props.focus) {
      targets.value.clear()
      if ((page.value - 1) * pageSize >= data.deliveries.length) page.value = 1
      await Promise.all(visible.value.map(d => getTarget(d, id, signal)))
    }
  } catch {
    if (!signal.aborted)
      error.value = tx(
        '无法读取通知记录，请检查查看权限或稍后刷新。',
        'Could not read this record. Check access or refresh later.'
      )
  } finally {
    if (!signal.aborted) {
      loading.value = false
      schedule()
    }
  }
}
function changePage(value: number) {
  page.value = value
  void load(item.value)
}
watch(
  () => [props.id, props.deploymentId, props.eventId, props.actionId, props.focus?.deliveryId],
  () => {
    clear()
    if (props.focus && props.focus.notificationId === props.id) targets.value.set(props.focus.deliveryId, props.focus)
    void load(props.initial)
  },
  { immediate: true }
)
</script>

<template>
  <section class="trace" :class="{ compact }" aria-live="polite">
    <div class="summary">
      <div class="headline">
        <RecordStatus v-if="outcome" :outcome="outcome" />
        <strong v-if="context?.source">{{ sourceName(context.source.type, tx) }}</strong>
        <time v-if="context?.createdAt">{{ recordTime(context.createdAt) }}</time>
        <NButton class="refresh" size="small" secondary :loading="loading" @click="load()">
          <template #icon><RefreshOutline /></template>
          {{ tx('刷新', 'Refresh') }}
        </NButton>
      </div>
      <p v-if="outcome && outcome.hint !== outcome.label">{{ outcome.hint }}</p>
      <span v-if="!outcome && loading">{{ tx('正在查询通知…', 'Loading notification…') }}</span>
      <div v-if="item?.policyId && names" class="policy">
        {{ tx('通知方案', 'Policy') }}
        <strong>{{ policyName(item, names.policies, tx) }}</strong>
      </div>
      <RouterLink v-if="item?.intakeStatus === 'blocked'" to="/notification-center/policies">
        {{
          item.blockedReason === 'app_no_active_devices'
            ? tx('核对方案中的接收人', 'Check policy recipients')
            : tx('检查通知方案', 'Check policies')
        }}
        →
      </RouterLink>
      <RouterLink v-else-if="outcome?.tone === 'error' && !compact" to="/notification-center/channels">
        {{ tx('查看通知渠道', 'Check channels') }} →
      </RouterLink>
    </div>
    <NAlert v-if="error" type="warning">{{ error }}</NAlert>
    <div v-if="item?.recipientIssues?.length && !focus" class="issues">
      <strong>{{ tx('已跳过的接收对象', 'Skipped recipients') }}</strong>
      <div v-for="(issue, index) in item.recipientIssues" :key="index">
        {{ tx('发送项', 'Item') }} {{ issue.binding }}
        <span v-if="issue.member">· {{ tx('成员', 'Member') }} {{ issue.member }}</span>
        · {{ recipientReason(issue.reason, isZh) }}
      </div>
    </div>
    <RouterLink v-if="compact && item" :to="{ path: '/notification-center/records', query: { requestId: item.id } }">
      {{ tx('查看本次发送明细', 'View notification') }} →
    </RouterLink>
    <template v-if="!compact && names">
      <section v-if="rows.length">
        <div class="targets-heading">
          <strong>{{ tx('接收人', 'Recipients') }}{{ focus ? '' : ' (' + summaries.length + ')' }}</strong>
          <RouterLink
            v-if="focus && item && item.deliveries.length > 1"
            :to="{ path: '/notification-center/records', query: { requestId: item.id } }"
          >
            {{ tx('查看全部接收人', 'View all recipients') }} →
          </RouterLink>
        </div>
        <article
          v-for="{ detail, summary, channel, dispatch, receipt, position, outcome: state } in rows"
          :key="summary.deliveryId"
        >
          <div class="target-main">
            <strong>{{ detail ? recipientName(detail, tx) : tx('接收人 ', 'Recipient ') + position }}</strong>
            <RecordStatus v-if="summaries.length > 1" :outcome="state" />
          </div>
          <div class="target-meta">
            <span v-if="detail">{{ tx('通知渠道', 'Channel') }}&nbsp; {{ channel }}</span>
            <span v-else>
              {{ loading ? tx('正在加载…', 'Loading…') : tx('接收信息暂不可用', 'Recipient unavailable') }}
            </span>
            <span>{{ tx('尝试次数', 'Attempts') }} {{ summary.attemptCount }}</span>
          </div>
          <div class="target-status">
            <span>
              {{ tx('提交状态', 'Dispatch status') }}&nbsp;
              <b>{{ dispatch }}</b>
            </span>
            <span>
              {{ tx('回执状态', 'Receipt status') }}&nbsp;
              <b>{{ receipt }}</b>
            </span>
          </div>
          <p v-if="state.hint !== outcome?.hint && state.hint !== state.label">{{ state.hint }}</p>
        </article>
        <NPagination
          v-if="summaries.length > pageSize"
          :page="page"
          :page-size="pageSize"
          :item-count="summaries.length"
          :page-slot="5"
          @update:page="changePage"
        />
      </section>
      <div v-if="summaryText && !loading" class="support">
        <CopyDiagnostics
          :key="page"
          :text="summaryText"
          :identifiers="identifiers"
          :page-only="summaries.length > pageSize"
        />
      </div>
    </template>
  </section>
</template>

<style scoped>
.trace {
  display: grid;
  gap: 20px;
  min-width: 0;
  overflow-wrap: anywhere;
  color: var(--tp-body);
  line-height: 1.65;
}
.summary,
.issues {
  padding: 16px 18px;
  border-radius: var(--tp-panel-radius);
  background: var(--tp-subtle);
}
.headline,
.target-main,
.target-meta,
.targets-heading {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 12px;
}
.headline time,
.target-meta,
.policy {
  color: var(--tp-secondary);
  font-size: 13px;
}
.refresh {
  margin-left: auto;
}
p,
.policy {
  margin: 8px 0 0;
}
strong {
  color: var(--tp-title);
  font-weight: 600;
}
a {
  display: inline-block;
  color: var(--tp-accent);
  margin-top: 6px;
}
a:hover {
  text-decoration: underline;
}
.targets-heading,
.target-main {
  justify-content: space-between;
}
.targets-heading {
  margin-bottom: 10px;
}
article {
  padding: 14px 16px;
  border: 1px solid var(--tp-edge);
  border-radius: var(--tp-panel-radius);
  margin-bottom: 10px;
}
.target-main strong {
  min-width: 0;
  max-width: 100%;
  font-size: 15px;
}
.target-meta {
  margin-top: 5px;
  gap: 4px 18px;
}
.target-meta span + span {
  border-left: 1px solid var(--tp-edge);
  padding-left: 16px;
}
.target-status {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 24px;
  border-top: 1px solid var(--tp-divider);
  padding-top: 10px;
  margin-top: 10px;
  color: var(--tp-secondary);
  font-size: 13px;
}
.target-status b {
  font-weight: 500;
  color: var(--tp-title);
}
.support {
  border-top: 1px solid var(--tp-divider);
  padding-top: 14px;
}
.compact {
  gap: 6px;
}
.compact .summary {
  padding: 10px;
}
@media (max-width: 520px) {
  .headline time {
    order: 1;
    width: 100%;
  }
  .summary,
  article {
    padding: 12px;
  }
}
</style>
