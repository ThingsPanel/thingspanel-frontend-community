<script setup lang="ts">
import { computed, ref, onBeforeUnmount, watch } from 'vue'
import {
  NAlert,
  NButton,
  NCard,
  NCheckbox,
  NEmpty,
  NFormItem,
  NInput,
  NModal,
  NSelect,
  NSpin,
  NTab,
  NTabs,
  NTag,
  useMessage
} from 'naive-ui'
import {
  getNotificationUiCapabilities,
  registerNotificationSessionCleanup,
  NotificationClientError
} from '@/service/api/notification-v2'
import { peopleApi, type Person, type RecipientGroup, type RecipientRef, type ContactInput } from './people-api'

const msg = useMessage()
const allowed = computed(() => {
  const c = getNotificationUiCapabilities()
  return c.canManage && !c.canManageAccounts
})
const tab = ref<'member' | 'contact' | 'group'>('member')
const query = ref('')
const people = ref<Person[]>([])
const groups = ref<RecipientGroup[]>([])
const loading = ref(false),
  saving = ref(false),
  error = ref(''),
  issue = ref('')
const contact = ref<Person>(),
  group = ref<RecipientGroup>()
const name = ref(''),
  email = ref(''),
  phone = ref(''),
  enabled = ref(true)
const clearEmail = ref(false),
  clearPhone = ref(false)
const selected = ref<string[]>([])
const fields = ref<Record<string, string>>({})
let request: AbortController | undefined
let generation = 0
let retry: { payload: string; key: string } | undefined

const references = ref('')
function close() {
  references.value = ''
  contact.value = undefined
  group.value = undefined
  name.value = email.value = phone.value = issue.value = ''
  clearEmail.value = clearPhone.value = false
  enabled.value = true
  selected.value = []
  fields.value = {}
  retry = undefined
}
function reset() {
  generation++
  request?.abort()
  close()
  people.value = []
  groups.value = []
  query.value = error.value = ''
  saving.value = loading.value = false
}
const unregister = registerNotificationSessionCleanup(reset)
onBeforeUnmount(() => {
  unregister()
  reset()
})
watch(tab, () => {
  query.value = ''
})
watch(
  allowed,
  ok => {
    reset()
    if (ok) void load()
  },
  { immediate: true }
)

function explain(e: unknown) {
  if (e instanceof NotificationClientError) {
    if (e.httpStatus === 403) return '当前账号无权管理接收对象。'
    if (e.httpStatus === 404) return '对象不存在或不可访问，请刷新后重新选择。'
    if (e.httpStatus === 409) return '数据已变化，请先取消编辑并刷新，核对最新版本后再保存。'
    if (e.httpStatus === 400) return '请检查名称、联系方式和接收对象。'
  }
  return '服务暂时不可用，请重试。'
}
async function load() {
  if (!allowed.value) return
  request?.abort()
  const current = new AbortController()
  request = current
  error.value = ''
  loading.value = true
  try {
    const [directory, list] = await Promise.all([peopleApi.directory(current.signal), peopleApi.groups(current.signal)])
    if (current.signal.aborted) return
    people.value = directory.items
    groups.value = list.items
  } catch (e) {
    if (!current.signal.aborted) error.value = '读取失败。' + explain(e)
  } finally {
    if (!current.signal.aborted) loading.value = false
  }
}

const keyOf = (p: RecipientRef) => p.kind + ':' + p.id
const index = computed(() => new Map(people.value.map(p => [keyOf(p), p])))
const display = (p: RecipientRef) => index.value.get(keyOf(p))?.name || '已失效的成员'
const match = (...values: string[]) => values.join(' ').toLowerCase().includes(query.value.trim().toLowerCase())
const shown = computed(() => people.value.filter(p => p.kind === tab.value && match(p.name, p.email, p.phone)))
const shownGroups = computed(() => groups.value.filter(g => match(g.name, ...g.members.map(display))))
const memberships = (p: RecipientRef) =>
  groups.value.filter(g => g.members.some(m => keyOf(m) === keyOf(p))).map(g => g.name)
const options = computed(() =>
  people.value.map(p => ({
    label:
      p.name +
      ' · ' +
      (p.kind === 'member' ? '成员' : '外部') +
      ' · ' +
      (p.email || p.phone || '缺少地址') +
      (p.enabled ? '' : '（停用）'),
    value: keyOf(p),
    disabled: !p.enabled && !selected.value.includes(keyOf(p))
  }))
)
const reason: Record<string, string> = {
  disabled: '已停用',
  member_unavailable: '成员失效',
  invalid_address: '地址无效',
  missing_address: '缺地址'
}
function editPerson(p?: Person) {
  close()
  contact.value = p || { id: '', kind: 'contact', version: 0, name: '', email: '', phone: '', enabled: true }
  name.value = contact.value.name
  enabled.value = contact.value.enabled
}
async function editGroup(g?: RecipientGroup) {
  close()
  group.value = g || { id: '', name: '', version: 0, members: [], reachable: { email: 0, sms: 0 }, missing: [] }
  name.value = group.value.name
  selected.value = group.value.members.map(keyOf)
  if (!g) return
  const current = group.value
  references.value = '正在查询引用策略…'
  try {
    const result = await peopleApi.references(g.id)
    if (group.value !== current) return
    references.value = result.total
      ? '涉及 ' +
        result.total +
        ' 条策略，修改会影响后续通知。' +
        result.items.map(p => p.name).join('、') +
        (result.total > result.items.length ? ' 等' : '')
      : '当前没有策略引用此组。'
  } catch {
    if (group.value === current) references.value = '策略引用查询失败，请重新打开核对影响。'
  }
}
function keyFor(payload: unknown) {
  const encoded = JSON.stringify(payload)
  if (retry?.payload !== encoded) retry = { payload: encoded, key: crypto.randomUUID() }
  return retry.key
}
async function save() {
  const c = contact.value,
    g = group.value
  if (!allowed.value || saving.value || (!c && !g)) return
  const epoch = generation
  issue.value = ''
  fields.value = {}
  const title = name.value.trim()
  if (!title) fields.value.name = '请输入名称'
  const expectedVersion = (c || g)?.version || undefined
  const body: ContactInput = { name: title, enabled: enabled.value, expectedVersion }
  if (c) {
    if (clearEmail.value || email.value.trim()) body.email = clearEmail.value ? '' : email.value.trim()
    if (clearPhone.value || phone.value.trim()) body.phone = clearPhone.value ? '' : phone.value.trim()
    if (!(body.email ?? c.email) && !(body.phone ?? c.phone)) fields.value.email = '请至少提供邮箱或手机号'
    if (body.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email)) fields.value.email = '请输入有效的邮箱地址'
    if (body.phone && !/^\+?[1-9]\d{6,14}$/.test(body.phone))
      fields.value.phone = '请输入 7 至 15 位手机号，可加国际区号'
  }
  if (g && !selected.value.length) fields.value.members = '请至少选择一名接收人'
  if (Object.keys(fields.value).length) return
  saving.value = true
  try {
    if (c) await peopleApi.saveContact(c.id, body, keyFor(body))
    if (g) {
      const members: RecipientRef[] = []
      for (const key of selected.value) {
        const p = index.value.get(key)
        if (!p) {
          fields.value.members = '请移除已失效的成员'
          return
        }
        members.push({ kind: p.kind, id: p.id })
      }
      const input = { name: title, expectedVersion, members }
      await peopleApi.saveGroup(g.id, input, keyFor(input))
    }
    if (generation !== epoch) return
    close()
    query.value = ''
    msg.success(g ? '接收组已保存' : '联系人已保存')
    await load()
  } catch (e) {
    if (generation !== epoch) return
    issue.value = explain(e)
    if (e instanceof NotificationClientError) {
      const details = e.details as { fields?: { field: string }[] } | undefined
      for (const f of details?.fields || []) fields.value[f.field] = '请检查此项'
    }
  } finally {
    if (generation === epoch) saving.value = false
  }
}
</script>
<template>
  <NCard title="接收对象" class="catalog">
    <NAlert v-if="!allowed" type="warning">仅租户管理员可查看和维护接收对象。</NAlert>
    <template v-else>
      <NTabs v-model:value="tab">
        <NTab name="member">平台成员</NTab>
        <NTab name="contact">外部联系人</NTab>
        <NTab name="group">接收组</NTab>
      </NTabs>
      <div class="bar">
        <NInput
          v-model:value="query"
          clearable
          :placeholder="tab === 'group' ? '搜索组名或成员' : '搜索姓名或脱敏地址'"
          style="flex: 1; min-width: 145px"
        />
        <NButton :loading="loading" @click="load">刷新</NButton>
        <NButton
          v-if="tab !== 'member'"
          type="primary"
          :disabled="loading || !!error"
          @click="tab === 'group' ? editGroup() : editPerson()"
        >
          {{ tab === 'group' ? '新建接收组' : '新增联系人' }}
        </NButton>
      </div>
      <NAlert v-if="error" type="error">{{ error }}</NAlert>
      <NSpin v-else :show="loading">
        <template v-if="tab === 'group'">
          <p>可达人数按渠道地址去重。缺地址或停用时，建议先修复再使用。这里只检查地址，不会发送消息。</p>
          <article v-for="g in shownGroups" :key="g.id">
            <div>
              <strong>{{ g.name }}</strong>
              · v{{ g.version }} · {{ g.members.length }} 人
              <div>{{ g.members.map(display).join('、') }}</div>
              <div>邮件可达 {{ g.reachable.email }} · 短信可达 {{ g.reachable.sms }}</div>
              <div v-for="m in g.missing" :key="keyOf(m) + m.channel" class="warn">
                {{ m.name || display(m) }} · {{ m.channel === 'email' ? '邮件' : '短信' }} ·
                {{ reason[m.reason] || '不可达' }}
              </div>
            </div>
            <NButton size="small" @click="editGroup(g)">编辑接收组</NButton>
          </article>
          <NEmpty
            v-if="!loading && !shownGroups.length"
            :description="query ? '没有匹配的组' : '暂无接收组，请先添加接收人再建组'"
          />
        </template>
        <template v-else>
          <p>
            {{
              tab === 'member'
                ? '平台成员由用户管理维护，在此只读。'
                : '联系方式仅显示脱敏结果。修改或停用联系人会影响其所在的接收组。'
            }}
          </p>
          <article v-for="p in shown" :key="keyOf(p)">
            <div>
              <strong>{{ p.name }}</strong>
              <NTag size="small" :type="p.enabled ? 'success' : 'default'">{{ p.enabled ? '启用' : '停用' }}</NTag>
              <div>邮箱 {{ p.email || '未填写' }} · 手机 {{ p.phone || '未填写' }}</div>
              <div>接收组 {{ memberships(p).join('、') || '未加入' }}</div>
            </div>
            <NButton v-if="p.kind === 'contact'" size="small" @click="editPerson(p)">编辑联系人</NButton>
          </article>
          <NEmpty
            v-if="!loading && !shown.length"
            :description="query ? '没有匹配的接收人' : tab === 'member' ? '暂无平台成员' : '暂无外部联系人'"
          />
        </template>
      </NSpin>
    </template>
    <NModal
      :show="!!contact || !!group"
      preset="card"
      :mask-closable="false"
      :closable="!saving"
      :close-on-esc="!saving"
      :style="{ width: 'min(520px,94vw)' }"
      :title="contact ? (contact.id ? '编辑联系人' : '新增联系人') : group?.id ? '编辑接收组' : '新建接收组'"
      @update:show="
        v => {
          if (!v && !saving) close()
        }
      "
    >
      <NAlert v-if="issue" type="error">{{ issue }}</NAlert>
      <NFormItem
        :label="contact ? '姓名' : '组名'"
        :feedback="fields.name"
        :validation-status="fields.name ? 'error' : undefined"
      >
        <NInput v-model:value="name" :disabled="saving" :maxlength="100" placeholder="请输入名称" />
      </NFormItem>
      <template v-if="contact">
        <p v-if="contact.id">联系方式留空保留原值，勾选清除可移除原地址。</p>
        <NFormItem label="邮箱" :feedback="fields.email" :validation-status="fields.email ? 'error' : undefined">
          <NInput v-model:value="email" :disabled="saving || clearEmail" :placeholder="contact.email || '请输入邮箱'" />
          <NCheckbox v-if="contact.email" v-model:checked="clearEmail" :disabled="saving">清除</NCheckbox>
        </NFormItem>
        <NFormItem label="手机号" :feedback="fields.phone" :validation-status="fields.phone ? 'error' : undefined">
          <NInput
            v-model:value="phone"
            :disabled="saving || clearPhone"
            :placeholder="contact.phone || '请输入手机号'"
          />
          <NCheckbox v-if="contact.phone" v-model:checked="clearPhone" :disabled="saving">清除</NCheckbox>
        </NFormItem>
        <NCheckbox v-model:checked="enabled" :disabled="saving">启用联系人</NCheckbox>
        <p v-if="!enabled && contact.id" class="warn">
          停用后此人将不可达。涉及接收组 {{ memberships(contact).join('、') || '无' }}。
        </p>
      </template>
      <p v-if="group && references">{{ references }}</p>
      <NFormItem
        v-if="group"
        label="接收人"
        :feedback="fields.members"
        :validation-status="fields.members ? 'error' : undefined"
      >
        <NSelect
          v-model:value="selected"
          :options="options"
          multiple
          filterable
          :disabled="saving"
          placeholder="搜索并选择成员或外部联系人"
        />
      </NFormItem>
      <template #footer>
        <div class="bar">
          <NButton :disabled="saving" @click="close">取消</NButton>
          <NButton type="primary" :loading="saving" @click="save">保存</NButton>
        </div>
      </template>
    </NModal>
  </NCard>
</template>
<style scoped>
.bar,
article {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  margin: 12px 0;
}
article {
  justify-content: space-between;
  border-bottom: 1px solid var(--n-border-color);
  padding-bottom: 12px;
  overflow-wrap: anywhere;
  line-height: 1.85;
}
article > div {
  min-width: 0;
}
.warn {
  color: #b06900;
}
.catalog {
  min-width: 0;
  overflow: auto;
}
</style>
