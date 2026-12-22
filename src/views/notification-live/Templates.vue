<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { AddOutline, RefreshOutline } from '@vicons/ionicons5'
import {
  NAlert,
  NButton,
  NCard,
  NDrawer,
  NDrawerContent,
  NEmpty,
  NIcon,
  NInput,
  NPagination,
  NPopconfirm,
  NSelect,
  NSpace,
  NSpin,
  NTable,
  NTag,
  useMessage
} from 'naive-ui'
import {
  notificationV2,
  registerNotificationSessionCleanup,
  getNotificationUiCapabilities
} from '@/service/api/notification-v2'
import {
  templateApi as api,
  type Catalog,
  type Channel,
  type Content,
  type Draft,
  type Published
} from './template-api'

const message = useMessage()
const canManage = computed(() => {
  const c = getNotificationUiCapabilities()
  return c.canManage && !c.canManageAccounts
})
const channels = [
  { label: '邮件', value: 'email' },
  { label: '短信文本', value: 'sms' }
]
const events = [
  { label: '告警', value: 'alarm' },
  { label: '直接通知', value: 'direct' }
]
const labels: Record<string, string> = { subject: '标题', text: '正文', alarmId: '告警编号', alarmKind: '告警类型' }
const initial = (): Draft => ({
  id: '',
  name: '',
  version: 0,
  revision: 0,
  state: 'draft',
  channel: 'email',
  eventType: 'alarm',
  title: '{{subject}}',
  text: '{{text}}'
})
const rows = ref<Draft[]>([]),
  total = ref(0),
  page = ref(1),
  filter = ref<Channel | null>(null)
const draft = ref(initial()),
  open = ref(false),
  busy = ref(false),
  loading = ref(false),
  error = ref(''),
  editError = ref('')
const catalog = ref<Catalog>(),
  history = ref<Draft>(),
  versions = ref<Published[]>([]),
  versionPage = ref(1),
  versionTotal = ref(0),
  historyError = ref(''),
  historyLoading = ref(false)
const preview = ref<{ title: string; text: string }>(),
  previewError = ref('')
const field = ref<'title' | 'text'>('text'),
  editor = ref<HTMLElement>()
let listing: AbortController | undefined,
  reading: AbortController | undefined,
  generation = 0
const pending = new Map<string, string>()
function explain(e: unknown) {
  const err = e as { details?: { reason?: string }; httpStatus?: number }
  const reasons: Record<string, string> = {
    missing_variable: '缺少事件变量，请检查所选事件支持的字段。',
    invalid_request: '请检查名称、标题、正文和双花括号格式。',
    version_conflict: '模板已更新，请关闭编辑器、刷新列表后重新打开。',
    channel_mismatch: '渠道与模板不匹配。',
    resource_not_found: '模板不存在或无权查看，请刷新列表。',
    idempotency_conflict: '本次操作与之前的请求不一致，请刷新核对。',
    plan_limit_exceeded: '内容过长，请缩短后重试。'
  }
  return (
    reasons[err.details?.reason || ''] ||
    (err.httpStatus === 403 ? '请联系租户管理员授权。' : '请求未完成，请刷新核对后重试。')
  )
}
async function load(n = page.value) {
  listing?.abort()
  const req = (listing = new AbortController())
  loading.value = true
  error.value = ''
  try {
    const data = await api.list(n, filter.value, req.signal)
    if (req.signal.aborted) return
    page.value = n
    rows.value = data.items
    total.value = data.total
  } catch (e) {
    if (!req.signal.aborted) error.value = explain(e)
  } finally {
    if (!req.signal.aborted) loading.value = false
  }
}
function closeHistory() {
  history.value = undefined
  reading?.abort()
}
async function readVersions(row: Draft, n = 1) {
  reading?.abort()
  const req = (reading = new AbortController())
  history.value = row
  versions.value = []
  versionTotal.value = 0
  versionPage.value = n
  historyLoading.value = true
  historyError.value = ''
  try {
    const data = await api.versions(row.id, n, req.signal)
    if (req.signal.aborted) return
    versions.value = data.items
    versionTotal.value = data.total
  } catch (e) {
    if (!req.signal.aborted) historyError.value = explain(e)
  } finally {
    if (!req.signal.aborted) historyLoading.value = false
  }
}
async function edit(row = initial(), copy?: Published) {
  closeHistory()
  draft.value = { ...row }
  field.value = 'text'
  editError.value = ''
  if (copy)
    Object.assign(draft.value, {
      name: copy.name,
      eventType: copy.eventType,
      channel: copy.channel,
      title: copy.title,
      text: copy.text
    })
  open.value = true
  const gen = generation
  if (!catalog.value)
    try {
      const result = await api.catalog()
      if (gen === generation) catalog.value = result
    } catch (e) {
      if (gen === generation) editError.value = explain(e)
    }
}
const content = computed<Content>(() => {
  const { channel, eventType, title, text } = draft.value
  return { channel, eventType, title: channel === 'sms' ? '' : title, text }
})
watch([open, content], ([visible, c], _, cleanup) => {
  preview.value = undefined
  previewError.value = ''
  if (!visible) return
  if (!c.text.trim() || (c.channel === 'email' && !c.title.trim())) {
    previewError.value = '请补全消息内容。'
    return
  }
  const req = new AbortController()
  const timer = setTimeout(async () => {
    try {
      const result = await api.preview(c, req.signal)
      if (!req.signal.aborted) preview.value = result
    } catch (e) {
      if (!req.signal.aborted) previewError.value = explain(e)
    }
  }, 300)
  cleanup(() => {
    clearTimeout(timer)
    req.abort()
  })
})
async function insert(key: string) {
  const target = draft.value.channel === 'sms' ? 'text' : field.value
  const el = editor.value?.querySelector<HTMLInputElement | HTMLTextAreaElement>(
    target === 'title' ? '.title input' : 'textarea'
  )
  const src = draft.value[target],
    start = el?.selectionStart ?? src.length,
    end = el?.selectionEnd ?? start,
    token = '{{' + key + '}}'
  draft.value[target] = src.slice(0, start) + token + src.slice(end)
  await nextTick()
  el?.focus()
  el?.setSelectionRange(start + token.length, start + token.length)
}
async function write(action: 'save' | 'publish' | 'archive', row: Draft) {
  if (busy.value || !canManage.value) return
  if (action === 'save' && (!preview.value || !row.name.trim())) return
  const gen = generation
  const body = { ...content.value, name: row.name.trim(), ...(row.id ? { expectedVersion: row.version } : {}) }
  const intent = JSON.stringify([action, row.id, row.version, action === 'save' ? body : null])
  const key = pending.get(intent) || notificationV2.createIdempotencyKey()
  pending.set(intent, key)
  busy.value = true
  editError.value = ''
  try {
    if (action === 'save') await api.save(row.id, body, key)
    else if (action === 'publish') await api.publish(row, key)
    else await api.archive(row, key)
    if (gen !== generation) return
    pending.delete(intent)
    open.value = false
    message.success(
      action === 'save'
        ? '草稿已保存，发布后可供选择。'
        : action === 'publish'
          ? '模板已发布，已有方案仍使用原版本。'
          : '已归档，历史版本保留。'
    )
    if (action === 'save') filter.value = null
    await load(1)
  } catch (e) {
    if (gen !== generation) return
    if (action === 'save') editError.value = explain(e)
    else message.error(explain(e))
  } finally {
    if (gen === generation) busy.value = false
  }
}
function clear() {
  generation++
  listing?.abort()
  reading?.abort()
  pending.clear()
  rows.value = []
  versions.value = []
  draft.value = initial()
  history.value = undefined
  catalog.value = undefined
  open.value = busy.value = loading.value = false
  total.value = 0
}
const unregister = registerNotificationSessionCleanup(clear)
onBeforeUnmount(() => {
  unregister()
  clear()
})
onMounted(() => load())
</script>
<template>
  <div class="template-catalog">
    <NCard class="catalog">
      <div class="catalog-toolbar">
        <NSelect
          v-model:value="filter"
          clearable
          placeholder="全部渠道"
          style="width: 150px"
          :options="channels"
          @update:value="load(1)"
        />
        <div class="catalog-actions">
          <NButton :loading="loading" @click="load()">
            <template #icon><NIcon :component="RefreshOutline" /></template>
            刷新
          </NButton>
          <NButton v-if="canManage" type="primary" @click="edit()">
            <template #icon><NIcon :component="AddOutline" /></template>
            新建模板
          </NButton>
        </div>
      </div>
      <NAlert v-if="error" type="error">{{ error }}</NAlert>
      <NSpin v-else :show="loading">
        <NTable v-if="rows.length" class="catalog-table" :single-line="true">
          <thead>
            <tr>
              <th>模板名称</th>
              <th>通知渠道</th>
              <th>适用事件</th>
              <th>状态</th>
              <th style="width: 254px">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in rows" :key="row.id">
              <td class="name">{{ row.name }}</td>
              <td data-label="通知渠道">{{ row.channel === 'email' ? '邮件' : '短信文本' }}</td>
              <td data-label="适用事件">{{ row.eventType === 'alarm' ? '告警' : '直接通知' }}</td>
              <td data-label="状态">
                <NTag v-if="row.state === 'archived'" size="small" :bordered="false">已归档</NTag>
                <NTag v-else-if="row.state === 'published'" size="small" :bordered="false" type="success">已发布</NTag>
                <NTag v-else size="small" :bordered="false" type="warning">
                  {{ row.revision ? '修改待发布' : '草稿' }}
                </NTag>
              </td>
              <td>
                <NSpace align="center">
                  <template v-if="canManage && row.state !== 'archived'">
                    <NButton text type="primary" :disabled="busy" @click="edit(row)">编辑</NButton>
                    <NPopconfirm v-if="row.state === 'draft'" @positive-click="write('publish', row)">
                      确认发布此模板？已有方案仍使用原版本。
                      <template #trigger><NButton text type="primary" :disabled="busy">发布</NButton></template>
                    </NPopconfirm>
                  </template>
                  <NButton v-if="row.revision" text type="primary" @click="readVersions(row)">历史版本</NButton>
                  <NPopconfirm v-if="canManage && row.state !== 'archived'" @positive-click="write('archive', row)">
                    归档后不能再编辑或发布，历史版本仍可查看。
                    <template #trigger><NButton text :disabled="busy">归档</NButton></template>
                  </NPopconfirm>
                  <span v-if="!row.revision && (!canManage || row.state === 'archived')">—</span>
                </NSpace>
              </td>
            </tr>
          </tbody>
        </NTable>
        <NEmpty v-else-if="!loading" class="catalog-empty" :description="filter ? '该渠道暂无模板' : '暂无消息模板'" />
        <NPagination
          v-if="total > 20"
          class="mt-12px justify-end"
          :page="page"
          :item-count="total"
          :page-size="20"
          :page-slot="5"
          @update:page="load"
        />
      </NSpin>
    </NCard>
    <NDrawer v-model:show="open" width="min(560px, 100vw)" :mask-closable="false" :close-on-esc="!busy">
      <NDrawerContent :title="draft.id ? '编辑草稿' : '新建模板'" :closable="!busy">
        <div ref="editor" class="form">
          <label>
            模板名称
            <NInput v-model:value="draft.name" :maxlength="80" placeholder="例如 夜班告警" :disabled="busy" />
          </label>
          <NSpace>
            <NSelect v-model:value="draft.eventType" :options="events" style="width: 130px" :disabled="busy" />
            <NSelect v-model:value="draft.channel" :options="channels" style="width: 130px" :disabled="busy" />
          </NSpace>
          <label v-if="draft.channel === 'email'" class="title">
            邮件标题
            <NInput v-model:value="draft.title" :disabled="busy" @focus="field = 'title'" />
          </label>
          <label>
            正文
            <NInput v-model:value="draft.text" :disabled="busy" type="textarea" :rows="5" @focus="field = 'text'" />
          </label>
          <small>点击变量插入光标处。{{ draft.channel === 'sms' ? '短信仅保存文本，需渠道支持文本发送。' : '' }}</small>
          <NSpace>
            <NButton
              v-for="key in catalog?.[draft.eventType].variables"
              :key="key"
              size="small"
              :disabled="busy"
              @mousedown.prevent
              @click="insert(key)"
            >
              {{ labels[key] }} · {{ key }}
            </NButton>
          </NSpace>
          <strong>脱敏样例预览 · 不发送</strong>
          <NAlert v-if="previewError" type="warning">{{ previewError }}</NAlert>
          <div v-else-if="preview" class="sample">
            <strong v-if="preview.title">{{ preview.title }}</strong>
            <p>{{ preview.text }}</p>
          </div>
          <small v-else>预览生成中…</small>
          <NAlert v-if="editError" type="error">{{ editError }}</NAlert>
        </div>
        <template #footer>
          <NSpace>
            <NButton :disabled="busy" @click="open = false">取消</NButton>
            <NButton
              type="primary"
              :loading="busy"
              :disabled="!draft.name.trim() || !preview"
              @click="write('save', draft)"
            >
              保存草稿
            </NButton>
          </NSpace>
        </template>
      </NDrawerContent>
    </NDrawer>
    <NDrawer :show="!!history" width="min(540px, 100vw)" @update:show="closeHistory">
      <NDrawerContent title="历史版本" closable>
        <NAlert v-if="historyError" type="error">{{ historyError }}</NAlert>
        <p v-if="historyLoading">正在读取…</p>
        <div v-for="v in versions" :key="v.templateVersionId" class="sample">
          <strong>
            v{{ v.revision }} · {{ v.name }} · {{ v.channel === 'email' ? '邮件' : '短信文本' }} ·
            {{ v.eventType === 'alarm' ? '告警' : '直接通知' }}
          </strong>
          <p v-if="v.title">{{ v.title }}</p>
          <p>{{ v.text }}</p>
          <NButton v-if="history && history.state !== 'archived' && canManage" size="small" @click="edit(history, v)">
            复制到草稿
          </NButton>
        </div>
        <NPagination
          v-if="versionTotal > 10"
          :page="versionPage"
          :page-size="10"
          :item-count="versionTotal"
          :page-slot="5"
          @update:page="n => history && readVersions(history, n)"
        />
      </NDrawerContent>
    </NDrawer>
  </div>
</template>
<style scoped src="./catalog.css"></style>
<style scoped>
.sample {
  overflow-wrap: anywhere;
  min-width: 0;
}
.form {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 16px;
}
.sample {
  background: var(--tp-subtle);
  padding: 14px;
  border-radius: var(--tp-control-radius);
  margin-bottom: 12px;
  white-space: pre-wrap;
}
p {
  margin: 5px 0;
}
small {
  color: var(--tp-secondary);
  font-size: 13px;
}
</style>
