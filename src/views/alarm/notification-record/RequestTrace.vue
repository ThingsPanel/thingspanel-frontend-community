<script setup lang="ts">
import { ref, watch, onUnmounted } from 'vue'
import { notificationV2, registerNotificationSessionCleanup } from '@/service/api/notification-v2'
import type { NotificationView, DeliveryView } from '@/service/api/notification-v2.types'
import { describeDeliveryStatus, recipientReason } from './workflow'
const props = defineProps<{
  id?: string
  deploymentId?: string
  eventId?: string
  actionId?: string
  compact?: boolean
}>()
const item = ref<NotificationView>()
const targets = ref<Record<string, DeliveryView>>({})
const error = ref('')
const refresh = ref(0)
let controller: AbortController | undefined
function clear() {
  controller?.abort()
  item.value = undefined
  targets.value = {}
  error.value = ''
}
const unregister = registerNotificationSessionCleanup(clear)
onUnmounted(() => {
  clear()
  unregister()
})
watch(
  () => [props.id, props.deploymentId, props.eventId, props.actionId, refresh.value],
  async () => {
    clear()
    controller = new AbortController()
    const signal = controller.signal
    try {
      let id = props.id
      if (!id && props.deploymentId && props.eventId && props.actionId) {
        let page = 1
        while (!signal.aborted) {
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
          if (match) {
            id = match.id
            break
          }
          if (page * 50 >= result.data.total || !result.data.items.length) break
          page++
        }
      }
      if (signal.aborted) return
      if (!id) {
        error.value = '未查到对应的通知请求，送达结果未知'
        return
      }
      const { data } = await notificationV2.getNotification(id, signal)
      if (signal.aborted) return
      if (
        data.id !== id ||
        (props.deploymentId && data.sourceDeploymentId !== props.deploymentId) ||
        (props.eventId && data.source.id !== props.eventId) ||
        (props.actionId && data.actionId !== props.actionId)
      ) {
        error.value = '无法核实本次动作，结果未知'
        return
      }
      item.value = data
      if (!props.compact) {
        for (const d of data.deliveries) {
          if (signal.aborted) return
          try {
            const result = await notificationV2.getDelivery(d.deliveryId, signal)
            if (!signal.aborted && result.data.notificationId === data.id) targets.value[d.deliveryId] = result.data
          } catch {
            if (!signal.aborted) error.value = '部分目标详情暂不可查'
          }
        }
      }
    } catch {
      if (!signal.aborted) error.value = '通知记录不可用或无查看权限，发送结果未知'
    }
  },
  { immediate: true }
)
</script>
<template>
  <div class="break-all">
    <NAlert v-if="error" type="warning">{{ error }}</NAlert>
    <template v-if="item">
      <div>
        {{ new Date(item.createdAt).toLocaleString() }} ·
        {{
          item.source.type === 'test'
            ? '测试'
            : item.source.type === 'automation'
              ? '场景联动'
              : item.source.type === 'alarm'
                ? '告警'
                : '手动'
        }}
        · {{ item.source.id }}
      </div>
      <div>
        策略 {{ item.policyId || '未知' }} · 版本 {{ item.policyRevision || '未知' }} · 动作
        {{ item.actionId || '未知' }}
      </div>
      <div v-for="(issue, index) in item.recipientIssues" :key="index" class="text-warning">
        跳过第 {{ issue.binding }} 项
        <span v-if="issue.member">的第 {{ issue.member }} 位成员</span>
        · {{ recipientReason(issue.reason) }}
      </div>
      <NAlert v-if="item.blockedReason === 'no_default'" type="info">未设置默认策略，仅记录告警</NAlert>
      <NAlert v-else-if="item.intakeStatus === 'blocked'" type="warning">
        计划阻塞，未发送 · {{ item.blockedReason }}
        <RouterLink to="/alarm/notification-group">检查通知策略</RouterLink>
      </NAlert>
      <div v-else-if="!item.deliveries.length">暂无目标投递记录</div>
      <div v-for="(d, i) in item.deliveries" :key="d.deliveryId" class="my-2">
        目标 {{ i + 1 }} {{ targets[d.deliveryId]?.recipient.display }} ·
        {{ describeDeliveryStatus(d.dispatchStatus, d.deliveryStatus, d.error?.code).zh }} · 尝试
        {{ d.attemptCount }} 次
        <div v-if="!compact">
          投递 {{ d.deliveryId }} · 服务商编号 {{ d.providerMessageId || '暂无' }}
          {{ targets[d.deliveryId]?.error?.code }}
        </div>
      </div>
      <RouterLink v-if="compact" :to="{ path: '/alarm/notification-record', query: { requestId: item.id } }">
        查看本次发送明细
      </RouterLink>
    </template>
    <span v-else-if="!error">正在查询通知…</span>
    <NButton text type="primary" class="ml-3" @click="refresh++">刷新</NButton>
  </div>
</template>
