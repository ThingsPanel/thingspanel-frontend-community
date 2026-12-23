<script setup lang="ts">
import { computed, nextTick, ref, onBeforeUnmount, watch, onMounted } from 'vue'
import { NModal, NInput, NSelect, NButton, NAlert, NIcon, NSpin } from 'naive-ui'
import { AddOutline, TrashOutline } from '@vicons/ionicons5'
import PolicyPreview from './PolicyPreview.vue'
import { notificationRequest, notificationV2 } from '@/service/api/notification-v2'
import type { InstanceView, GroupView } from '@/service/api/notification-v2.types'
import { templateApi, type Published } from './template-api'
import { requestPolicy, policyBody, mode, type Policy, type Item } from './PolicyApi'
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
function fresh(): Item {
  return {
    bindingId: key(),
    instanceId: accounts.value.length === 1 ? accounts.value[0].value : '',
    recipientSource: { kind: 'recipientGroup', recipientGroupId: '' },
    contentBinding: { kind: 'templateVersion', templateVersionId: '' }
  }
}
const name = ref(''),
  items = ref<Item[]>([]),
  busy = ref(true),
  locked = ref(true),
  error = ref('')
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
const saving = computed(() => busy.value && !locked.value)
const issue = computed(() =>
  purposes.value.has('unknown')
    ? '无法确认模板用途，请核对模板。'
    : purposes.value.size > 1
      ? '同一方案不能混用告警和直接通知模板。'
      : ''
)
const source = computed(() => (purposes.value.has('direct') ? 'direct' : 'alarm'))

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
const accounts = computed(() =>
  props.instances
    .filter(i => i.enabled && ['email', 'sms'].includes(i.channel))
    .map(i => {
      const type = i.channel === 'email' ? '邮箱' : '短信'
      return { label: i.name.includes(type) ? i.name : i.name + ' · ' + type, value: i.id }
    })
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
    error.value = ''
  },
  { deep: true, flush: 'sync' }
)
const canPreview = computed(
  () =>
    !locked.value &&
    !issue.value &&
    items.value.length > 0 &&
    items.value.every(
      b =>
        b.instanceId &&
        (b.recipientSource.kind !== 'recipientGroup' || b.recipientSource.recipientGroupId) &&
        (b.contentBinding.kind !== 'templateVersion' || b.contentBinding.templateVersionId)
    )
)
function changeAccount(b: Item, id: string) {
  const old = channel(b)
  b.instanceId = id
  if (channel(b) !== old) b.contentBinding = { kind: 'templateVersion', templateVersionId: '' }
}
function groupOptions(b: Item) {
  return groups.value.map(g => ({
    label: g.name + ' · ' + (g.reachable[channel(b) || ''] ?? 0) + ' 人可接收',
    value: g.id
  }))
}
function unreachable(b: Item) {
  const r = b.recipientSource
  if (r.kind !== 'recipientGroup' || !r.recipientGroupId) return false
  const group = groups.value.find(g => g.id === r.recipientGroupId)
  return group?.reachable[channel(b) || ''] === 0
}
const list = ref<HTMLElement>()
async function addItem() {
  items.value.push(fresh())
  await nextTick()
  list.value?.lastElementChild?.scrollIntoView?.({ block: 'nearest' })
}
async function save() {
  if (busy.value || !canPreview.value || !name.value.trim()) return
  busy.value = true
  error.value = ''
  try {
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
    if (failure.httpStatus === 409) error.value = '方案状态已变化或渠道不可用，请刷新后检查。'
    else if (failure.outcomeUncertain) error.value = '保存结果未确认，请保持配置不变并重试。'
    else error.value = failure.message || '请求失败，请重新打开方案核对配置'
    await nextTick()
    list.value?.parentElement?.firstElementChild?.scrollIntoView?.({ block: 'nearest' })
  } finally {
    busy.value = false
  }
}
</script>
<template>
  <NModal
    :show="true"
    preset="card"
    :title="!manage ? '查看通知方案' : id ? '编辑通知方案' : '从消息模板新建方案'"
    style="width: min(970px, calc(100vw - 24px)); border-radius: 14px; overflow: hidden"
    :content-style="{ padding: 0 }"
    :header-style="{ padding: '18px 24px' }"
    :footer-style="{ padding: '14px 24px' }"
    :mask-closable="false"
    :closable="!saving"
    :close-on-esc="!saving"
    @close="emit('close')"
  >
    <div class="editor" :class="{ single: locked }">
      <div v-if="busy && locked" class="loading">
        <NSpin size="small" />
        正在加载方案和消息模板…
      </div>
      <div v-else class="settings">
        <NAlert v-if="error" type="error">{{ error }}</NAlert>
        <NAlert v-if="!state.enabled" type="info">保存后仍为停用，可在列表中启用。</NAlert>
        <label class="field">
          <span>方案名称</span>
          <NInput v-model:value="name" placeholder="例如，鱼塘巡检通知" :disabled="busy || locked" />
        </label>
        <div class="bar">
          <h3>发送设置</h3>
          <NButton v-if="!locked" text type="primary" :disabled="busy" @click="addItem">
            <template #icon><NIcon :component="AddOutline" /></template>
            添加发送项
          </NButton>
        </div>
        <div ref="list" class="bindings">
          <section v-for="(b, index) in items" :key="b.bindingId" class="binding">
            <div v-if="items.length > 1" class="bar">
              <strong>发送项 {{ index + 1 }}</strong>
              <NButton v-if="!locked" text type="error" size="small" :disabled="busy" @click="items.splice(index, 1)">
                <template #icon><NIcon :component="TrashOutline" /></template>
                移除
              </NButton>
            </div>
            <template v-if="b.recipientSource.kind === 'recipientGroup' && b.contentBinding.kind === 'templateVersion'">
              <label class="field">
                <span>通知渠道</span>
                <NSelect
                  :value="b.instanceId || null"
                  :options="accounts"
                  :disabled="busy || locked"
                  :fallback-option="false"
                  placeholder="选择邮箱或短信渠道"
                  @update:value="changeAccount(b, $event)"
                />
                <small v-if="!locked && !accounts.length">请先在「通知渠道」启用邮箱或短信渠道。</small>
                <small v-else-if="!locked && b.instanceId && !accounts.some(a => a.value === b.instanceId)">
                  原渠道不可用，请重新选择。
                </small>
              </label>
              <label class="field">
                <span>接收组</span>
                <NSelect
                  filterable
                  :value="b.recipientSource.recipientGroupId || null"
                  :disabled="busy || locked || !b.instanceId"
                  :options="groupOptions(b)"
                  :fallback-option="false"
                  :placeholder="b.instanceId ? '选择要通知的接收组' : '请先选择通知渠道'"
                  @update:value="value => (b.recipientSource = { kind: 'recipientGroup', recipientGroupId: value })"
                />
                <small v-if="!locked && !groups.length">请先在「接收对象」中创建接收组。</small>
                <small v-else-if="unreachable(b)">组内无人能通过此渠道接收，请更换接收组或补充联系方式。</small>
              </label>
              <label class="field">
                <span>消息模板</span>
                <NSelect
                  filterable
                  clearable
                  :value="b.contentBinding.templateVersionId || null"
                  :disabled="busy || locked || !b.instanceId"
                  :options="options(b, index)"
                  :fallback-option="false"
                  :placeholder="b.instanceId ? '选择已发布的消息模板' : '请先选择通知渠道'"
                  @update:value="
                    value => (b.contentBinding = { kind: 'templateVersion', templateVersionId: value || '' })
                  "
                />
                <small v-if="!locked && b.instanceId && !options(b, index).length">
                  请先在「消息模板」中发布适用于此渠道的模板。
                </small>
                <small v-else-if="items.length > 1 && purposes.size === 1">
                  仅可选相同用途的模板。更换用途前，请清空其他发送项的模板。
                </small>
              </label>
            </template>
            <template v-else>
              <strong>{{ instances.find(i => i.id === b.instanceId)?.name || '已有发送项' }}</strong>
              <small>保留原有接收对象和内容</small>
            </template>
          </section>
        </div>
        <NAlert v-if="!busy && issue" type="warning">{{ issue }}</NAlert>
      </div>
      <PolicyPreview v-if="!locked" :items="items" :source="source" :ready="canPreview && !busy" />
    </div>
    <template #footer>
      <div class="actions">
        <div class="usage">
          <template v-if="!locked && !issue && purposes.size">
            <span>{{ source === 'direct' ? '直接通知' : '告警通知' }}</span>
            {{ source === 'direct' ? '可在自动化的「发送通知」动作中选择' : '可在告警规则中选择' }}
          </template>
          <template v-else-if="!locked && !issue">模板用途决定方案可在哪类规则中使用</template>
        </div>
        <NButton :disabled="saving" @click="emit('close')">{{ manage ? '取消' : '关闭' }}</NButton>
        <NButton
          v-if="manage"
          type="primary"
          :loading="saving"
          :disabled="busy || !canPreview || !name.trim()"
          @click="save"
        >
          保存
        </NButton>
      </div>
    </template>
  </NModal>
</template>

<style scoped>
.editor {
  display: grid;
  grid-template-columns: 54% minmax(0, 1fr);
  max-height: calc(100dvh - 172px);
  overflow: auto;
  border-block: 1px solid var(--tp-edge);
}
.loading {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  min-height: 280px;
  color: var(--tp-secondary);
}
.editor.single {
  grid-template-columns: 100%;
}
.settings,
.bindings,
.binding,
.field {
  display: flex;
  flex-direction: column;
  min-width: 0;
  gap: 16px;
}
.settings {
  padding: 22px 24px;
  overflow: auto;
}
.binding {
  border: 1px solid var(--tp-edge);
  border-radius: 10px;
  padding: 18px;
  gap: 14px;
}
.field {
  gap: 6px;
}
.field > span {
  font-weight: 500;
}
.field > span::after {
  content: ' *';
  color: var(--n-error-color, #d03050);
}
.bar,
.actions,
.usage {
  display: flex;
  align-items: center;
  gap: 12px;
}
.bar {
  justify-content: space-between;
}
h3 {
  font-size: 16px;
  font-weight: 600;
  margin: 0;
}
small,
.usage {
  color: var(--tp-secondary);
  font-size: 13px;
}
.usage {
  margin-right: auto;
  gap: 8px;
}
.usage span {
  color: var(--tp-accent);
  background: var(--tp-tint);
  border-radius: 5px;
  padding: 3px 8px;
  white-space: nowrap;
}
.actions {
  justify-content: flex-end;
}
@media (max-width: 740px) {
  .editor {
    display: block;
    max-height: calc(100dvh - 224px);
  }
  .settings {
    padding: 16px;
    overflow: visible;
  }
  .binding {
    padding: 14px;
  }
  .actions {
    flex-wrap: wrap;
    gap: 8px;
  }
  .usage:not(:empty) {
    width: 100%;
    font-size: 12px;
  }
}
</style>
