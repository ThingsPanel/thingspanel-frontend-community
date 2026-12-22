<script setup lang="ts">
import { computed, ref, onBeforeUnmount, watch } from 'vue'
import { AddOutline, InformationCircleOutline, RefreshOutline, SearchOutline } from '@vicons/ionicons5'
import {
  NAlert,
  NButton,
  NCard,
  NCheckbox,
  NEmpty,
  NFormItem,
  NIcon,
  NInput,
  NModal,
  NSelect,
  NSpin,
  NTab,
  NTabs,
  NTable,
  NText,
  NTag,
  useMessage
} from 'naive-ui'
import {
  getNotificationUiCapabilities,
  notificationV2,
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
const hints = {
  member: '平台成员信息只读，如需修改请前往用户管理。',
  contact: '联系方式已脱敏，修改或停用联系人会影响其所在的接收组。',
  group: '可达人数按渠道地址去重，仅检查地址，不发送消息。展开不可达项可查看原因。'
}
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
const memberCount = computed(() => people.value.filter(p => p.kind === 'member').length)
const compactAddress = (value: string) => value?.replace(/\*{5,}/g, '****') || '—'
const shown = computed(() => people.value.filter(p => p.kind === tab.value && match(p.name, p.email, p.phone)))
const shownGroups = computed(() => groups.value.filter(g => match(g.name, ...g.members.map(display))))
const membershipIndex = computed(() => {
  const result = new Map<string, string[]>()
  for (const group of groups.value) {
    for (const member of group.members) {
      const key = keyOf(member)
      const names = result.get(key) ?? []
      names.push(group.name)
      result.set(key, names)
    }
  }
  return result
})
const memberships = (p: RecipientRef) => membershipIndex.value.get(keyOf(p)) ?? []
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
  missing_address: '未填写地址'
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
  references.value = '正在查询引用方案…'
  try {
    const result = await peopleApi.references(g.id)
    if (group.value !== current) return
    references.value = result.total
      ? '涉及 ' +
        result.total +
        ' 个方案，修改会影响后续通知。' +
        result.items.map(p => p.name).join('、') +
        (result.total > result.items.length ? ' 等' : '')
      : '当前没有方案引用此组。'
  } catch {
    if (group.value === current) references.value = '方案引用查询失败，请重新打开核对影响。'
  }
}
function keyFor(payload: unknown) {
  const encoded = JSON.stringify(payload)
  if (retry?.payload !== encoded) retry = { payload: encoded, key: notificationV2.createIdempotencyKey() }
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
  <NCard class="catalog">
    <NAlert v-if="!allowed" type="warning">仅租户管理员可查看和维护接收对象。</NAlert>
    <template v-else>
      <div class="catalog-toolbar">
        <NTabs v-model:value="tab" type="segment" class="people-tabs">
          <NTab name="member">
            平台成员
            <span class="count">{{ memberCount }}</span>
          </NTab>
          <NTab name="contact">
            外部联系人
            <span class="count">{{ people.length - memberCount }}</span>
          </NTab>
          <NTab name="group">
            接收组
            <span class="count">{{ groups.length }}</span>
          </NTab>
        </NTabs>
        <div class="catalog-actions" :class="{ 'member-actions': tab === 'member' }">
          <NInput
            v-model:value="query"
            class="search"
            clearable
            :placeholder="tab === 'group' ? '搜索组名或成员' : '搜索姓名、邮箱或手机号'"
            :input-props="{ 'aria-label': tab === 'group' ? '搜索接收组' : '搜索接收人' }"
          >
            <template #prefix><NIcon :component="SearchOutline" /></template>
          </NInput>
          <NButton :loading="loading" @click="load">
            <template #icon><NIcon :component="RefreshOutline" /></template>
            刷新
          </NButton>
          <NButton
            v-if="tab !== 'member'"
            type="primary"
            :disabled="loading || !!error"
            @click="tab === 'group' ? editGroup() : editPerson()"
          >
            <template #icon><NIcon :component="AddOutline" /></template>
            {{ tab === 'group' ? '新建接收组' : '新增联系人' }}
          </NButton>
        </div>
      </div>
      <NAlert v-if="error" type="error">{{ error }}</NAlert>
      <NSpin v-else :show="loading">
        <NText depth="3" class="catalog-note">
          <NIcon :component="InformationCircleOutline" :size="16" />
          {{ hints[tab] }}
        </NText>
        <template v-if="tab === 'group'">
          <NTable v-if="shownGroups.length" class="catalog-table" :single-line="true">
            <thead>
              <tr>
                <th>接收组</th>
                <th>组内成员</th>
                <th>邮件可达</th>
                <th>短信可达</th>
                <th>不可达详情</th>
                <th class="action-col">操作</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="g in shownGroups" :key="g.id">
                <td class="name">{{ g.name }}</td>
                <td data-label="组内成员">
                  <details v-if="g.members.length">
                    <summary>{{ g.members.length }} 人</summary>
                    {{ g.members.map(display).join('、') }}
                  </details>
                  <NText v-else depth="3">暂无成员</NText>
                </td>
                <td data-label="邮件可达">{{ g.reachable.email }} 人</td>
                <td data-label="短信可达">{{ g.reachable.sms }} 人</td>
                <td data-label="不可达详情">
                  <details v-if="g.missing.length">
                    <summary>
                      <NText type="warning">{{ g.missing.length }} 项不可达</NText>
                    </summary>
                    <div v-for="m in g.missing" :key="keyOf(m) + m.channel">
                      {{ m.name || display(m) }} · {{ m.channel === 'email' ? '邮件' : '短信' }} ·
                      {{ reason[m.reason] || '不可达' }}
                    </div>
                  </details>
                  <NText v-else depth="3">无</NText>
                </td>
                <td><NButton text type="primary" @click="editGroup(g)">编辑接收组</NButton></td>
              </tr>
            </tbody>
          </NTable>
          <NEmpty
            v-else-if="!loading"
            class="catalog-empty"
            :description="query ? '没有匹配的组' : '暂无接收组，请先添加接收人再建组'"
          />
        </template>
        <template v-else>
          <NTable v-if="shown.length" class="catalog-table" :single-line="true">
            <thead>
              <tr>
                <th>姓名</th>
                <th>邮箱</th>
                <th>手机号</th>
                <th>所属接收组</th>
                <th class="status-col">状态</th>
                <th v-if="tab === 'contact'" class="action-col">操作</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="p in shown" :key="keyOf(p)">
                <td class="name">{{ p.name }}</td>
                <td data-label="邮箱" :title="p.email">{{ compactAddress(p.email) }}</td>
                <td data-label="手机号" :title="p.phone">{{ compactAddress(p.phone) }}</td>
                <td data-label="所属接收组">
                  <span v-if="membershipIndex.has(keyOf(p))">{{ memberships(p).join('、') }}</span>
                  <NText v-else depth="3">未加入</NText>
                </td>
                <td data-label="状态">
                  <NTag size="small" :bordered="false" :type="p.enabled ? 'success' : 'default'">
                    {{ p.enabled ? '已启用' : '已停用' }}
                  </NTag>
                </td>
                <td v-if="p.kind === 'contact'">
                  <NButton text type="primary" @click="editPerson(p)">编辑联系人</NButton>
                </td>
              </tr>
            </tbody>
          </NTable>
          <NEmpty
            v-else-if="!loading"
            class="catalog-empty"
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
        <div class="catalog-actions">
          <NButton :disabled="saving" @click="close">取消</NButton>
          <NButton type="primary" :loading="saving" @click="save">保存</NButton>
        </div>
      </template>
    </NModal>
  </NCard>
</template>
<style scoped src="./catalog.css"></style>
<style scoped>
.people-tabs {
  width: min(370px, 100%);
}
.count {
  margin-left: 6px;
  font-size: 12px;
  opacity: 0.8;
}
.search {
  width: 280px;
  max-width: 100%;
}
summary {
  cursor: pointer;
}
details[open] summary {
  margin-bottom: 4px;
}
.warn {
  color: #b06900;
}
@container (max-width: 520px) {
  .member-actions .search {
    flex: 1;
    min-width: 0;
  }
  .search {
    width: 100%;
  }
  .people-tabs {
    width: 100%;
  }
  .count {
    display: none;
  }
}
</style>
