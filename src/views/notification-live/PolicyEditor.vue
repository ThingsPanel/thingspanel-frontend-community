<script setup lang="ts">
import { computed, ref, onBeforeUnmount, watch, onMounted } from 'vue'
import { NModal, NInput, NSelect, NButton, NCheckbox, NAlert, NSpace } from 'naive-ui'
import { notificationRequest, notificationV2 } from '@/service/api/notification-v2'
import type { InstanceView, GroupView } from '@/service/api/notification-v2.types'
import { templateApi, type Published } from './template-api'
import { requestPolicy, draftBody, mode, type Policy, type Item, type Preview } from './PolicyApi'
const props = defineProps<{ id: string; instances: InstanceView[]; manage: boolean; publish: boolean }>()
const emit = defineEmits<{ close: []; saved: [group: GroupView, publish: boolean] }>()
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
  enabled = ref(true),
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
function purpose(item: Item) {
  const c = item.contentBinding
  if (c.kind !== 'templateVersion' || !c.templateVersionId) return undefined
  const type = versions.value.find(v => v.templateVersionId === c.templateVersionId)?.eventType
  return type === 'alarm' || type === 'direct' ? type : 'unknown'
}
const purposes = computed(() => new Set(items.value.map(purpose).filter(Boolean)))
const issue = computed(() =>
  purposes.value.has('unknown')
    ? '无法确认固定版本用途，请核对模板。'
    : purposes.value.size > 1
      ? '同一策略不能混用告警和直接通知模板。'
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
        (!archived.has(v.templateId) || (c.kind === 'templateVersion' && c.templateVersionId === v.templateVersionId))
    )
    .map(v => ({
      label:
        v.name +
        ' · v' +
        v.revision +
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
      enabled.value = p.enabled
      if (p.id !== props.id || !Number.isSafeInteger(p.version)) throw Error('策略版本异常，请重新加载')
      version = p.version
      if (mode(p) === 'locked') throw Error('此策略只读或包含无法识别的发送项，请升级客户端后查看')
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
      versions.value.push(...(await pages(page => templateApi.versions(t.id, page, signal))))
    }
    locked.value = false
  } catch (e) {
    error.value = (e as Error).message || '策略资料加载失败'
  } finally {
    busy.value = false
  }
})
let saveKey = ''
watch(
  [items, name, enabled],
  () => {
    saveKey = ''
  },
  { deep: true, flush: 'sync' }
)
watch(
  [items, name, enabled, variables, subject, message],
  () => {
    preview.value = undefined
    error.value = ''
  },
  { deep: true, flush: 'sync' }
)
async function run(action: 'preview' | 'save' | 'publish') {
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
    const body = draftBody(name.value, enabled.value, items.value, version)
    const saved = await requestPolicy<GroupView>(props.id ? '/' + encodeURIComponent(props.id) : '', {
      method: props.id ? 'PUT' : 'POST',
      body,
      idempotencyKey: (saveKey ||= key()),
      signal
    })
    if (!signal.aborted) emit('saved', saved, action === 'publish')
  } catch (e) {
    error.value =
      e instanceof SyntaxError ? '样例变量需为 JSON 对象' : (e as Error).message || '请求失败，请重新打开策略核对版本'
  } finally {
    busy.value = false
  }
}
</script>
<template>
  <NModal
    :show="true"
    preset="card"
    title="通知策略 · 接收组与固定版本"
    style="width: min(960px, 96vw)"
    :mask-closable="false"
    :closable="!busy"
    :close-on-esc="!busy"
    @close="emit('close')"
  >
    <NAlert v-if="error" type="error">{{ error }}</NAlert>
    <NInput v-model:value="name" placeholder="策略名称" :disabled="busy || locked" />
    <NCheckbox v-model:checked="enabled" :disabled="busy || locked">启用策略</NCheckbox>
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
          固定模板版本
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
        <pre style="white-space: pre-wrap">{{ JSON.stringify([b.recipientSource, b.contentBinding], null, 2) }}</pre>
        <NButton :disabled="busy || locked" @click="items[index] = fresh(b.bindingId)">
          转换并重新选择账号、组和模板
        </NButton>
      </template>
      <NButton size="small" :disabled="busy || locked" @click="items.splice(index, 1)">移除发送项</NButton>
    </div>
    <NButton :disabled="busy || locked" @click="items.push(fresh())">添加发送项</NButton>
    <NAlert v-if="!busy && issue" type="warning">{{ issue }}</NAlert>
    <p v-else>{{ label }}预演仅计算计划，不发送。请填写脱敏样例。</p>
    <NSpace vertical>
      <NInput v-model:value="subject" :disabled="busy" placeholder="通知标题" />
      <NInput v-model:value="message" :disabled="busy" placeholder="通知正文" />
      <NInput v-model:value="variables" :disabled="busy" placeholder="变量 JSON" />
      <NButton :disabled="busy || locked || !!issue" @click="run('preview')">预演当前配置</NButton>
      <NAlert v-if="preview" :type="preview.status === 'ready' ? 'success' : 'warning'">
        {{ preview.status === 'ready' ? '可生成计划' : '计划阻塞' }} · 目标 {{ preview.targetCount }} · 合并
        {{ preview.deduplicated }} · 入队 {{ preview.queued }}
        <div>脱敏目标 {{ preview.targets?.join('、') }}</div>
        <div>{{ preview.title }} {{ preview.text }}</div>
        <div>接收组版本 {{ preview.groupVersions }}</div>
        <div v-if="preview.errors?.length">阻塞原因 {{ preview.errors }}</div>
        <div>
          未校验
          {{
            preview.unchecked?.map(x => (x === 'routePublication' ? label + '入口发布状态' : x)).join('、')
          }}、外部送达
        </div>
      </NAlert>
      <p>保存仅修改当前策略草稿。发布后，引用此策略的后续通知使用新版本，其他策略不变。</p>
      <NSpace>
        <NButton :disabled="busy" @click="emit('close')">取消</NButton>
        <NButton :disabled="busy || locked || !!issue" @click="run('save')">保存草稿</NButton>
        <NButton
          v-if="publish"
          type="primary"
          :disabled="busy || locked || !!issue || !enabled"
          @click="run('publish')"
        >
          保存并发布
        </NButton>
      </NSpace>
    </NSpace>
  </NModal>
</template>
