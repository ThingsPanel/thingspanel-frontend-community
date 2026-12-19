<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { NAlert, NButton, NCheckbox, NFormItem, NInput, NModal, NSelect, useMessage } from 'naive-ui'
import {
  getNotificationUiCapabilities,
  notificationV2 as api,
  registerNotificationSessionCleanup,
  type NotificationInstance
} from '@/service/api/notification-v2'
import {
  getNotificationDefaultPolicy,
  getNativeNotificationGroupPublishStatus,
  publishNativeNotificationGroup,
  putNotificationDefaultPolicy,
  type NotificationDefaultPolicySummary
} from '@/service/api/notification'
import { peopleApi, type RecipientGroup } from './people-api'
import { quickAttempt } from './quick-policy'

const props = defineProps<{ center?: boolean; direct?: boolean }>()
const emit = defineEmits<{ published: [policy: NotificationDefaultPolicySummary] }>()
const msg = useMessage()
const canPublish = computed(() => {
  const capabilities = getNotificationUiCapabilities()
  return capabilities.canManage && !capabilities.canManageAccounts
})
const show = ref(false),
  busy = ref(false),
  error = ref('')
const accounts = ref<NotificationInstance[]>([])
const selected = ref<string | null>(null),
  email = ref(''),
  name = ref('')
const makeDefault = ref(false)
const groups = ref<RecipientGroup[]>([])
const groupId = ref<string | null>(null)
let version = 0,
  generation = 0
type Pending = {
  create: ReturnType<typeof quickAttempt>
  name: string
  publishKey: string
  id?: string
  revision?: number
}
const pending = ref<Pending>()
function clear() {
  generation++
  pending.value = undefined
  groups.value = []
  groupId.value = null
  selected.value = null
  accounts.value = []
  email.value = name.value = error.value = ''
  show.value = makeDefault.value = busy.value = false
}
const cleanup = registerNotificationSessionCleanup(clear)
onBeforeUnmount(() => {
  cleanup()
  clear()
})
async function open() {
  clear()
  show.value = busy.value = true
  const current = generation
  try {
    const list: NotificationInstance[] = []
    for (let page = 1; ; page++) {
      const { data } = await api.listInstances({ page, pageSize: 50, channel: 'email' })
      if (current !== generation) return
      list.push(...data.items)
      if (!data.items.length || list.length >= data.total) break
    }
    const [defaults, directory] = await Promise.all([getNotificationDefaultPolicy(), peopleApi.groups()])
    if (current !== generation) return
    if (defaults.error || !defaults.data) throw Error('读取策略失败，请重试')
    version = defaults.data.version
    groups.value = directory.items.filter(g => g.reachable.email > 0 && !g.missing.some(m => m.channel === 'email'))
    accounts.value = list.filter(item => item.enabled && item.channel === 'email')
    if (accounts.value.length === 1) selected.value = accounts.value[0].id
    name.value = '邮件通知 ' + (defaults.data.availablePolicies.length + 1)
  } catch {
    if (current === generation) error.value = '未能读取渠道或策略，请重试'
  } finally {
    if (current === generation) busy.value = false
  }
}
async function save() {
  if (!canPublish.value || busy.value || !selected.value) return
  if ((!groupId.value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value.trim())) || !name.value.trim())
    return msg.warning('请填写有效邮箱和策略名称')
  const current = generation
  busy.value = true
  error.value = ''
  const key = api.createIdempotencyKey
  pending.value ||= {
    name: name.value.trim(),
    publishKey: key(),
    create: quickAttempt({
      name: name.value.trim(),
      email: email.value.trim(),
      instanceId: selected.value,
      recipientGroupId: groupId.value || undefined,
      source: props.direct ? 'direct' : 'alarm'
    })
  }
  const task = pending.value
  try {
    if (!task.id) {
      const group = await task.create(() => current === generation)
      if (current !== generation) return
      task.id = group.id
      task.revision = group.revision
    }
    const status = await getNativeNotificationGroupPublishStatus(task.id)
    if (current !== generation) return
    if (!status.published && status.routeVersion === 0) {
      await publishNativeNotificationGroup(
        {
          operation: 'publish',
          nativeGroupId: task.id,
          name: task.name,
          groupRevision: task.revision!,
          expectedRouteVersion: 0
        },
        task.publishKey
      )
    }
    if (current !== generation) return
    const result = await getNotificationDefaultPolicy()
    if (current !== generation) return
    const policy = result.data?.availablePolicies.find(
      p => p.nativeGroupId === task.id && p.ready && p.groupRevision === task.revision
    )
    if (!policy) throw Error('请检查发布状态')
    if (props.center && makeDefault.value && result.data?.selected?.nativeGroupId !== task.id) {
      const updated = await putNotificationDefaultPolicy({ nativeGroupId: task.id, expectedVersion: version })
      if (current !== generation) return
      if (updated.error || updated.data?.selected?.nativeGroupId !== task.id) {
        msg.warning('策略已发布，默认设置未确认。请在通知策略页刷新后检查。')
      } else msg.success('策略已发布并设为默认')
    } else msg.success(props.center ? '策略已发布' : '策略已选中，请保存当前业务设置')
    clear()
    emit('published', policy)
  } catch {
    if (current === generation)
      error.value = task.id
        ? '策略已保存，发布状态待确认。请重试或在通知策略页检查。'
        : '配置未完成，已保存的对象会保留。重试会复用本次创建的对象。'
  } finally {
    if (current === generation) busy.value = false
  }
}
</script>
<template>
  <NButton v-if="canPublish" type="primary" @click="open">快速配置通知</NButton>
  <NModal
    v-model:show="show"
    preset="card"
    title="快速配置通知"
    style="width: min(480px, 94vw)"
    :mask-closable="false"
    :closable="!busy"
    :close-on-esc="!busy"
    @after-leave="clear"
  >
    <NAlert v-if="error" type="warning">{{ error }}</NAlert>
    <template v-if="accounts.length">
      <NFormItem label="发件账号">
        <NSelect
          v-model:value="selected"
          :disabled="!!pending"
          :options="accounts.map(a => ({ value: a.id, label: a.name }))"
        />
      </NFormItem>
      <NFormItem v-if="groups.length" label="已有接收组（可选）">
        <NSelect
          v-model:value="groupId"
          clearable
          :disabled="!!pending"
          placeholder="留空可直接填写邮箱"
          :options="groups.map(g => ({ value: g.id, label: g.name + ' · ' + g.reachable.email + ' 人' }))"
        />
      </NFormItem>
      <NFormItem v-if="!groupId" label="收件邮箱">
        <NInput v-model:value="email" :disabled="!!pending" placeholder="联系人邮箱" />
      </NFormItem>
      <NFormItem label="策略名称"><NInput v-model:value="name" :disabled="!!pending" :maxlength="60" /></NFormItem>
      <NCheckbox v-if="center" v-model:checked="makeDefault" :disabled="!!pending">
        设为租户默认策略，影响继承默认的规则
      </NCheckbox>
      <p>
        {{ groupId ? '复用接收组，创建' : '将创建联系人、接收组、'
        }}{{ direct ? '场景' : '告警' }}模板和策略。自动预演，不发送邮件。
      </p>
      <NButton block type="primary" :loading="busy" :disabled="!selected" @click="save">
        {{ pending ? '重试' : center ? '完成配置' : '发布并使用' }}
      </NButton>
    </template>
    <template v-else>
      <p v-if="!busy && !error">没有可用发件账号。请联系平台管理员为当前租户开通并启用邮件渠道，然后刷新。</p>
      <NButton :loading="busy" @click="open">刷新可用账号</NButton>
    </template>
  </NModal>
</template>
