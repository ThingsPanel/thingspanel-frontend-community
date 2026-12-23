<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { NButton, NSelect, NInput, NCheckbox, NCheckboxGroup, NSpace, NPopconfirm } from 'naive-ui'
import { getNotificationDefaultPolicy, type NotificationDefaultPolicyView } from '@/service/api/notification'
import {
  notificationV2 as api,
  getNotificationUiCapabilities,
  registerNotificationSessionCleanup,
  type NotificationInstance
} from '@/service/api/notification-v2'
import { peopleApi } from './people-api'
import { requestPolicy, type Policy, type Preview } from './PolicyApi'
import {
  newDraft,
  ruleAccounts,
  ruleBindings,
  restoreRule,
  registerRuleNotification,
  type Account
} from './rule-notification'

const props = defineProps<{ direct?: boolean; content?: string | null }>()
const model = defineModel<string | null>('policy')
const { locale } = useI18n()
const tx = (zh: string, en: string) => (locale.value.startsWith('zh') ? zh : en)
const capabilities = computed(() => getNotificationUiCapabilities())
const canCreate = computed(() => capabilities.value.canManage && !capabilities.value.canManageAccounts)
const directory = ref<NotificationDefaultPolicyView>()
const directoryError = ref(false)
const privateId = computed(() => (model.value?.startsWith('rule-') ? model.value : ''))
const custom = ref(false)
const selection = computed(() => (custom.value || privateId.value ? 'custom' : model.value))
const options = computed(() => {
  const d = directory.value
  const list: { label: string; value: string; disabled?: boolean }[] = []
  if (!props.direct) list.push({ value: 'record-only', label: tx('关闭通知，仅记录告警', 'Record only') })
  if (canCreate.value || privateId.value)
    list.push({
      value: 'custom',
      label: tx('开启通知，选择对象和渠道', 'Choose recipients and channels'),
      disabled: !canCreate.value
    })
  if (!props.direct) {
    const name = d?.selected?.name || tx('未设置时仅记录', 'record only if unset')
    list.push({ value: '', label: tx('跟随租户默认（' + name + '）', 'Use tenant default policy (' + name + ')') })
  }
  for (const p of d?.availablePolicies || []) {
    if (p.ready && p.eventType !== (props.direct ? 'alarm' : 'direct'))
      list.push({ value: p.nativeGroupId, label: p.name })
  }
  if (selection.value && !list.some(x => x.value === selection.value))
    list.push({
      label: tx('原方案不可用，请重新选择', 'This rule’s explicit policy is unavailable'),
      value: selection.value,
      disabled: true
    })
  return list
})
const draft = ref(newDraft())
const accounts = ref<Account[]>([])
const recipients = ref<{ label: string; value: string }[]>([])
const selected = computed(() => accounts.value.filter(a => draft.value.accounts.includes(a.id)))
const peopleRequired = computed(() => selected.value.some(a => a.field))
const shared = ref(false)
const busy = ref(false)
const loading = ref(false)
const loaded = ref(false)
const error = ref('')
const notice = ref('')
const preview = ref<Preview>()
let saveKey = '',
  saveName = '',
  testKey = '',
  expiresAt = ''
let generation = 0
const active = ref(true)
const controller = new AbortController()
function clearResult() {
  saveKey = testKey = expiresAt = ''
  preview.value = undefined
  notice.value = error.value = ''
}
watch([draft, shared, () => props.content], clearResult, { deep: true, flush: 'sync' })
async function loadDirectory() {
  directoryError.value = false
  try {
    const response = await getNotificationDefaultPolicy(controller.signal)
    if (!response.data || response.error) throw Error()
    if (active.value) directory.value = response.data
  } catch {
    if (active.value) directoryError.value = true
  }
}
async function configure(id: string) {
  if (!active.value) return
  const seq = ++generation
  loading.value = true
  loaded.value = false
  clearResult()
  try {
    const instances: NotificationInstance[] = []
    for (let page = 1; ; page++) {
      const { data } = await api.listInstances({ page, pageSize: 50 })
      if (seq !== generation) return
      instances.push(...data.items)
      if (!data.items.length || instances.length >= data.total) break
    }
    const signal = controller.signal
    const [plugins, people, groups, policy] = await Promise.all([
      api.listPlugins(),
      peopleApi.directory(signal),
      peopleApi.groups(signal),
      id ? requestPolicy<Policy>('/' + encodeURIComponent(id), { signal }) : undefined
    ])
    if (seq !== generation) return
    accounts.value = ruleAccounts(instances, plugins.data.items)
    recipients.value = [
      ...people.items
        .filter(p => p.enabled && p.kind === 'member')
        .map(p => ({ label: p.name, value: 'member:' + p.id })),
      ...groups.items.map(g => ({ label: '接收组 · ' + g.name, value: 'group:' + g.id }))
    ]
    if (id && (!policy || policy.id !== id || !policy.enabled)) throw Error()
    draft.value = policy ? restoreRule(policy.bindings, accounts.value) : newDraft()
    for (const a of accounts.value)
      if (a.templates && !draft.value.sms[a.id])
        draft.value.sms[a.id] = { code: a.templates.length === 1 ? a.templates[0] : '', param: '' }
    if (!policy && accounts.value.length === 1) draft.value.accounts = [accounts.value[0].id]
    loaded.value = true
  } catch {
    if (seq === generation) error.value = '无法加载完整的通知配置，请重试或重新选择方案'
  } finally {
    if (seq === generation) loading.value = false
  }
}
function choose(value: string | null) {
  if (!active.value || busy.value || value === selection.value) return
  ++generation
  loading.value = false
  shared.value = false
  clearResult()
  custom.value = value === 'custom'
  if (custom.value) {
    void configure(privateId.value)
    return
  }
  model.value = value ?? (props.direct ? null : 'record-only')
}
watch(
  privateId,
  id => {
    if (id && !custom.value && canCreate.value) void configure(id)
  },
  { immediate: true }
)
void loadDirectory()
function dispose() {
  active.value = false
  ++generation
  controller.abort()
  directory.value = undefined
  accounts.value = []
  recipients.value = []
  draft.value = newDraft()
  loaded.value = false
}
const cleanup = registerNotificationSessionCleanup(dispose)
onBeforeUnmount(() => {
  cleanup()
  dispose()
})

function intent() {
  return {
    bindings: ruleBindings(draft.value, accounts.value),
    event: {
      sourceType: props.direct ? 'direct' : 'alarm',
      subject: '通知测试',
      text: props.content?.trim() || (props.direct ? '自动化通知测试' : '设备温度超过 80°C'),
      variables: {}
    }
  }
}
async function check(test = false) {
  if (busy.value || !active.value) return
  busy.value = true
  error.value = notice.value = ''
  try {
    const body = intent()
    if (test) {
      if (!preview.value || !capabilities.value.canSendTest) return
      testKey ||= api.createIdempotencyKey()
      expiresAt ||= new Date(Date.now() + 5 * 60000).toISOString()
      await requestPolicy('/test', {
        method: 'POST',
        body: { preview: body, expiresAt, targets: preview.value.targets, groupVersions: preview.value.groupVersions },
        idempotencyKey: testKey
      })
      notice.value = '测试请求已受理，请在通知记录查看结果'
      preview.value = undefined
      testKey = expiresAt = ''
    } else {
      preview.value = undefined
      const result = await requestPolicy<Preview>('/preview', { method: 'POST', body })
      if (
        !active.value ||
        JSON.stringify(body) !== JSON.stringify(intent()) ||
        result.status !== 'ready' ||
        !result.targetCount ||
        result.errors.length
      )
        throw Error()
      preview.value = result
    }
  } catch (e) {
    if (test && (e as { details?: { reason?: string } }).details?.reason === 'preview_changed') {
      clearResult()
      error.value = '接收对象已变化，请重新预览'
      return
    }
    error.value = test ? '测试结果未确认，请先核对通知记录' : '预览失败，请检查渠道、收件地址和消息内容'
  } finally {
    busy.value = false
  }
}

registerRuleNotification(async name => {
  if (!active.value || busy.value || loading.value) throw Error('通知配置未就绪，请重新打开或稍后重试')
  if (selection.value !== 'custom') {
    if (
      (props.direct && !model.value) ||
      model.value === 'needs-selection' ||
      options.value.find(x => x.value === model.value)?.disabled
    )
      throw Error('请重新选择有效的通知方案')
    return
  }
  if (!canCreate.value && privateId.value && !custom.value) return
  if (!canCreate.value || !loaded.value) throw Error('请检查通知权限、账号和收件人')
  const body = {
    name: (name.trim() || (props.direct ? '自动化' : '告警')) + '通知',
    shared: shared.value,
    preview: intent()
  }
  busy.value = true
  error.value = ''
  try {
    if (saveName !== body.name) {
      saveName = body.name
      saveKey = ''
    }
    const key = (saveKey ||= api.createIdempotencyKey())
    const policy = await requestPolicy<Policy>('/activate', { method: 'POST', body, idempotencyKey: key })
    if (!active.value || key !== saveKey || !policy.id || !policy.enabled) throw Error()
    custom.value = true
    model.value = policy.id
    if (shared.value) {
      await loadDirectory()
      if (
        !active.value ||
        !directory.value?.availablePolicies.some(item => item.nativeGroupId === policy.id && item.ready)
      )
        throw Error()
      custom.value = false
    }
  } catch {
    error.value = '通知配置未生效，请检查收件人、渠道权限和消息内容后重试'
    throw Error(error.value)
  } finally {
    busy.value = false
  }
})
</script>

<template>
  <div class="rule-notification">
    <NSelect
      :value="selection"
      :options="options"
      :disabled="busy || !active"
      filterable
      :placeholder="tx('选择通知方式或复用方案', 'Choose how to notify')"
      @update:value="choose"
    />
    <span v-if="!active" role="alert">登录身份已变化，请重新打开规则。</span>
    <span v-else-if="directoryError">
      公共方案读取失败
      <NButton text @click="loadDirectory">重试</NButton>
    </span>
    <small v-if="selection === '' && !direct">
      {{
        directory?.selected && !directory.selected.ready
          ? '默认方案已停用，通知会被阻断'
          : tx('未设置默认方案时仅记录告警', 'A missing default records the alert only.')
      }}
    </small>
    <small v-if="selection && selection !== 'custom' && selection !== 'record-only'">
      {{ tx('指定方案停用后不会改投默认方案。', 'A stopped policy never falls back to another policy.') }}
    </small>
    <template v-if="active && selection === 'custom'">
      <span v-if="!canCreate">当前账号无权更改专属通知</span>
      <span v-else-if="loading">正在加载渠道和接收人…</span>
      <NButton v-else-if="!loaded" @click="configure(privateId)">重新加载</NButton>
      <span v-else-if="!accounts.length">暂无可用渠道，请联系管理员开通或选择已发布的公共方案。</span>
      <template v-else>
        <NCheckboxGroup v-model:value="draft.accounts" :disabled="busy">
          <NSpace>
            <NCheckbox v-for="account in accounts" :key="account.id" :value="account.id">{{ account.label }}</NCheckbox>
          </NSpace>
        </NCheckboxGroup>
        <NSelect
          v-if="peopleRequired"
          v-model:value="draft.targets"
          multiple
          filterable
          tag
          :disabled="busy"
          :options="recipients"
          placeholder="选择成员、接收组，或输入邮箱、手机号后回车"
        />
        <template v-for="account in selected" :key="account.id">
          <small v-if="account.fixed">{{ account.label }} 直接发到绑定群，不按成员私发。</small>
          <template v-if="account.templates">
            <NSelect
              v-model:value="draft.sms[account.id].code"
              :disabled="busy"
              :options="account.templates.map(value => ({ value, label: value }))"
              :placeholder="account.label + ' · 选择短信模板'"
            />
            <NInput
              v-model:value="draft.sms[account.id].param"
              :disabled="busy"
              placeholder="接收正文的短信参数名，无参数留空"
            />
          </template>
        </template>
        <details>
          <summary>高级设置</summary>
          <small v-if="selected.some(a => !a.templates)">默认使用业务正文，可添加固定文字。</small>
          <NInput
            v-if="selected.some(a => !a.templates)"
            v-model:value="draft.text"
            :disabled="busy"
            type="textarea"
            placeholder="自定义消息内容"
          />
          <NCheckbox v-model:checked="shared" :disabled="busy">另存为公共方案，供其他规则复用</NCheckbox>
        </details>
        <NSpace align="center">
          <NButton size="small" :disabled="busy" @click="check()">预览消息</NButton>
          <NPopconfirm v-if="preview && capabilities.canSendTest" @positive-click="check(true)">
            <template #trigger><NButton size="small" :disabled="busy">测试发送</NButton></template>
            将向预览中的 {{ preview.targetCount }} 个目标真实发送测试消息，确认发送？
          </NPopconfirm>
        </NSpace>
        <div v-if="preview" class="sample">
          {{ preview.targets.join('、') }} · {{ preview.targetCount }} 个目标
          <br />
          {{ preview.text || '服务商模板' }}
        </div>
        <small v-if="notice">{{ notice }}</small>
      </template>
    </template>
    <div v-if="error" role="alert" class="text-error">{{ error }}</div>
  </div>
</template>

<style scoped>
.rule-notification {
  display: grid;
  gap: 10px;
  grid-template-columns: minmax(0, 1fr);
  min-width: 0;
  width: 100%;
  max-width: 600px;
}
summary {
  cursor: pointer;
  margin-bottom: 6px;
}
.sample {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
</style>
