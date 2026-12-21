<script setup lang="ts">
import { computed, ref, onBeforeUnmount, watch, onMounted } from 'vue'
import { NModal, NInput, NSelect, NButton, NAlert, NSpace } from 'naive-ui'
import { notificationRequest, notificationV2 } from '@/service/api/notification-v2'
import type { InstanceView, GroupView } from '@/service/api/notification-v2.types'
import { templateApi, type Published } from './template-api'
import { requestPolicy, policyBody, mode, type Policy, type Item, type Preview } from './PolicyApi'
const props = defineProps<{
  id: string
  instances: InstanceView[]
  manage: boolean
  state: { enabled: boolean; expectedRouteVersion: number }
}>()
const emit = defineEmits<{ close: []; saved: [] }>()
const controller = new AbortController()
const { signal } = controller
onBeforeUnmount(() => controller.abort())
const key = () => notificationV2.createIdempotencyKey()
function fresh(bindingId = key()): Item {
  return {
    bindingId,
    instanceId: '',
    recipientSource: { kind: 'recipientGroup', recipientGroupId: '' },
    contentBinding: { kind: 'templateVersion', templateVersionId: '' }
  }
}
const name = ref(''),
  items = ref<Item[]>([]),
  busy = ref(true),
  locked = ref(true),
  error = ref(''),
  preview = ref<Preview>(),
  variables = ref('{"alarmId":"a1","alarmKind":"info"}'),
  subject = ref('水位超限'),
  message = ref('A站')
let version: number | undefined
type Group = { id: string; name: string; reachable: Record<string, number> }
const groups = ref<Group[]>([]),
  versions = ref<Published[]>([])
const archived = new Set<string>()
const previous = new Set<string>()
function purpose(item: Item) {
  const c = item.contentBinding
  if (c.kind !== 'templateVersion' || !c.templateVersionId) return undefined
  const type = versions.value.find(v => v.templateVersionId === c.templateVersionId)?.eventType
  return type === 'alarm' || type === 'direct' ? type : 'unknown'
}
const purposes = computed(() => new Set(items.value.map(purpose).filter(Boolean)))
const issue = computed(() =>
  purposes.value.has('unknown')
    ? '无法确认模板用途，请核对模板。'
    : purposes.value.size > 1
      ? '同一方案不能混用告警和直接通知模板。'
      : ''
)
const source = computed(() => (purposes.value.has('direct') ? 'direct' : 'alarm'))
const label = computed(() => (source.value === 'direct' ? '直接通知' : '告警'))
function options(b: Item, index: number) {
  const c = b.contentBinding
  return versions.value
    .filter(
      v =>
        v.channel === channel(b) &&
        ((!archived.has(v.templateId) && !previous.has(v.templateVersionId)) ||
          (c.kind === 'templateVersion' && c.templateVersionId === v.templateVersionId))
    )
    .map(v => ({
      label:
        v.name +
        (previous.has(v.templateVersionId) ? '（当前使用）' : '') +
        ' · ' +
        (v.eventType === 'direct' ? '直接通知' : '告警') +
        (archived.has(v.templateId) ? '（已归档）' : ''),
      value: v.templateVersionId,
      disabled:
        archived.has(v.templateId) ||
        items.value.some((other, i) => i !== index && purpose(other) && purpose(other) !== v.eventType)
    }))
}
watch(source, type => {
  variables.value = type === 'direct' ? '{}' : '{"alarmId":"a1","alarmKind":"info"}'
  subject.value = type === 'direct' ? '自动化通知' : '水位超限'
  message.value = type === 'direct' ? '巡检已完成' : 'A站'
})
const accounts = computed(() =>
  props.instances
    .filter(i => i.enabled && ['email', 'sms'].includes(i.channel))
    .map(i => ({ label: i.channel + ' · ' + i.name, value: i.id }))
)
function channel(b: Item) {
  return props.instances.find(i => i.id === b.instanceId)?.channel
}
async function pages<T>(get: (page: number) => Promise<{ items: T[]; total: number }>) {
  const result: T[] = []
  for (let page = 1; !signal.aborted; page++) {
    const data = await get(page)
    result.push(...data.items)
    if (!data.items.length || !(result.length < data.total)) break
  }
  return result
}
onMounted(async () => {
  try {
    if (props.id) {
      const p = await requestPolicy<Policy>('/' + encodeURIComponent(props.id), { signal })
      name.value = p.name
      if (p.id !== props.id || !Number.isSafeInteger(p.version)) throw Error('方案信息异常，请重新加载')
      version = p.version
      if (mode(p) === 'locked') throw Error('此方案只读或包含无法识别的发送项，请升级客户端后查看')
      items.value = p.bindings
    } else items.value = [fresh()]
    if (!props.manage) return
    const [catalog, templates] = await Promise.all([
      notificationRequest<{ items: Group[] }>('/api/v2/notification-recipient-groups', { signal }),
      pages(page => templateApi.list(page, null, signal))
    ])
    groups.value = catalog.items
    for (const t of templates) {
      if (t.state === 'archived') {
        if (!props.id) continue
        archived.add(t.id)
      }
      const history = await pages(page => templateApi.versions(t.id, page, signal))
      const latest = history.sort((a, b) => b.revision - a.revision)[0]
      for (const v of history) {
        const current = items.value.some(
          item =>
            item.contentBinding.kind === 'templateVersion' &&
            item.contentBinding.templateVersionId === v.templateVersionId
        )
        if (v === latest || current) versions.value.push(v)
        if (v !== latest) previous.add(v.templateVersionId)
      }
    }
    locked.value = false
  } catch (e) {
    error.value = (e as Error).message || '方案资料加载失败'
  } finally {
    busy.value = false
  }
})
let saveKey = ''
watch(
  [items, name],
  () => {
    saveKey = ''
  },
  { deep: true, flush: 'sync' }
)
watch(
  [items, name, variables, subject, message],
  () => {
    preview.value = undefined
    error.value = ''
  },
  { deep: true, flush: 'sync' }
)
async function run(action: 'preview' | 'save') {
  if (busy.value || locked.value || issue.value) return
  busy.value = true
  error.value = ''
  try {
    if (action === 'preview') {
      preview.value = undefined
      const event = {
        sourceType: source.value,
        subject: subject.value,
        text: message.value,
        variables: JSON.parse(variables.value)
      }
      preview.value = await requestPolicy<Preview>('/preview', {
        method: 'POST',
        body: { event, bindings: items.value },
        signal
      })
      return
    }
    const body = policyBody(name.value, props.state, items.value, version)
    await requestPolicy<GroupView>(props.id ? '/' + encodeURIComponent(props.id) : '', {
      method: props.id ? 'PUT' : 'POST',
      body,
      idempotencyKey: (saveKey ||= key()),
      signal
    })
    if (!signal.aborted) emit('saved')
  } catch (e) {
    const failure = e as { httpStatus?: number; outcomeUncertain?: boolean; message?: string }
    if (e instanceof SyntaxError) error.value = '样例变量需为 JSON 对象'
    else if (failure.httpStatus === 409) error.value = '方案状态已变化或渠道不可用，请刷新后检查。'
    else if (failure.outcomeUncertain) error.value = '保存结果未确认，请保持配置不变并重试。'
    else error.value = failure.message || '请求失败，请重新打开方案核对配置'
  } finally {
    busy.value = false
  }
}
</script>
<template>
  <NModal
    :show="true"
    preset="card"
    title="通知方案 · 接收组与消息模板"
    style="width: min(960px, 96vw)"
    :mask-closable="false"
    :closable="!busy"
    :close-on-esc="!busy"
    @close="emit('close')"
  >
    <NAlert v-if="error" type="error">{{ error }}</NAlert>
    <NInput v-model:value="name" placeholder="方案名称" :disabled="busy || locked" />
    <NAlert v-if="!state.enabled" type="info">保存后仍为停用，可在列表中启用。</NAlert>
    <div v-for="(b, index) in items" :key="b.bindingId" class="my-16px">
      <div
        v-if="b.recipientSource.kind === 'recipientGroup' && b.contentBinding.kind === 'templateVersion'"
        class="grid grid-cols-1 md:grid-cols-3 gap-8px"
      >
        <label>
          渠道账号
          <NSelect
            :value="b.instanceId || null"
            :options="accounts"
            :disabled="busy || locked"
            @update:value="
              value => {
                if (value !== b.instanceId) {
                  items[index] = { ...fresh(b.bindingId), instanceId: value }
                }
              }
            "
          />
        </label>
        <label>
          接收组
          <NSelect
            filterable
            :value="b.recipientSource.recipientGroupId || null"
            :disabled="busy || locked || !b.instanceId"
            :options="
              groups.map(g => ({
                label: g.name + ' · 可达 ' + (g.reachable[channel(b) || ''] ?? 0) + ' 人',
                value: g.id
              }))
            "
            @update:value="value => (b.recipientSource = { kind: 'recipientGroup', recipientGroupId: value })"
          />
        </label>
        <label>
          消息模板
          <NSelect
            filterable
            :value="b.contentBinding.templateVersionId || null"
            :disabled="busy || locked || !b.instanceId"
            :options="options(b, index)"
            @update:value="value => (b.contentBinding = { kind: 'templateVersion', templateVersionId: value })"
          />
        </label>
      </div>
      <template v-else>
        已有发送项 · {{ instances.find(i => i.id === b.instanceId)?.name || b.instanceId }}
        <small>保留原有接收对象和内容</small>
      </template>
      <NButton size="small" :disabled="busy || locked" @click="items.splice(index, 1)">移除发送项</NButton>
    </div>
    <NButton :disabled="busy || locked" @click="items.push(fresh())">添加发送项</NButton>
    <NAlert v-if="!busy && issue" type="warning">{{ issue }}</NAlert>
    <details v-if="!locked">
      <summary>预览{{ label }}消息（不会发送）</summary>
      <NSpace vertical>
        <NInput v-model:value="subject" :disabled="busy" placeholder="通知标题" />
        <NInput v-model:value="message" :disabled="busy" placeholder="通知正文" />
        <NInput v-model:value="variables" :disabled="busy" placeholder="变量 JSON" />
        <NButton :disabled="busy || locked || !!issue" @click="run('preview')">预览消息</NButton>
        <NAlert v-if="preview" :type="preview.status === 'ready' ? 'success' : 'warning'">
          {{ preview.status === 'ready' ? '可发送' : '请检查配置' }} · {{ preview.targetCount }} 个目标
          <div>{{ preview.targets?.join('、') }}</div>
          <div>{{ preview.title }} {{ preview.text }}</div>
        </NAlert>
      </NSpace>
    </details>
    <NSpace class="mt-12px">
      <NButton :disabled="busy" @click="emit('close')">取消</NButton>
      <NButton v-if="manage" type="primary" :disabled="busy || locked || !!issue" @click="run('save')">保存</NButton>
    </NSpace>
  </NModal>
</template>
