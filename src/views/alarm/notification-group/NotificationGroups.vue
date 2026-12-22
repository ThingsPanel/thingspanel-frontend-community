<script setup lang="tsx">
import {
  fixedGroup,
  aliyunSms,
  needsNotificationCatalog,
  notificationTemplateCodes
} from '@/service/api/notification-kit'
import PolicyEditor from '@/views/notification-live/PolicyEditor.vue'
import { mode as policyMode } from '@/views/notification-live/PolicyApi'
import { peopleApi, type RecipientGroup } from '@/views/notification-live/people-api'
import DeliveryChoice from './DeliveryChoice.vue'
import PolicyMessage from './PolicyMessage.vue'
import {
  addressKind,
  displayTokens,
  messageVariables,
  isOriginal,
  mappingError,
  mappingPayload,
  mappingRows,
  newTemplate,
  originalMessage,
  type MappingRow
} from './delivery'
import { saveState, usePolicyActions } from './usePolicyActions'
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { AddOutline, RefreshOutline } from '@vicons/ionicons5'
import { useI18n } from 'vue-i18n'
import { NButton, NSpace, NSwitch, NTag } from 'naive-ui'
import type { DataTableColumns, SelectOption } from 'naive-ui'
import { getUserList } from '@/service/api/notification'
import { useAuthStore } from '@/store/modules/auth'
import {
  getNotificationUiCapabilities,
  invalidateNotificationSession,
  notificationV2,
  NotificationClientError,
  NotificationServiceUnavailableError,
  NotificationSessionChangedError,
  registerNotificationSessionCleanup,
  type NotificationInstance,
  type NotificationPlugin
} from '@/service/api/notification-v2'
import type * as NotificationV2 from '@/service/api/notification-v2.types'
import {
  cloneNotificationGroupBindings,
  isNotificationGroupEditable,
  isNotificationMemberContactSupported,
  supportsNotificationMemberTarget
} from './workflow'

const auth = useAuthStore()
const notificationApiConfigured = Boolean(import.meta.env.VITE_NOTIFICATION_API_BASE_URL)
const { locale } = useI18n()
const tx = (zh: string, en: string) => (locale.value.toLowerCase().startsWith('zh') ? zh : en)
function notificationErrorMessage(error: unknown, zhFallback: string, enFallback: string) {
  if (error instanceof NotificationServiceUnavailableError)
    return tx('通知服务暂不可用，请稍后重试。', 'The notification service is temporarily unavailable. Try again later.')
  return error instanceof Error ? error.message : tx(zhFallback, enFallback)
}
const capabilities = computed(() => getNotificationUiCapabilities())
const rows = ref<NotificationV2.GroupView[]>([])
const instances = ref<NotificationInstance[]>([])
const plugins = ref<NotificationPlugin[]>([])
const total = ref(0)
const loading = ref(false)
const retrying = ref(false)
const listUnavailable = ref(false)
const saving = ref(false)
const errorText = ref('')
const successText = ref('')
const modal = ref(false)
const editorMode = ref<'create' | 'edit' | 'view'>('create')
const selectedGroup = ref<NotificationV2.GroupView | null>(null)
const currentPage = ref(1)
const pageSize = ref(10)
const viewGeneration = ref(0)
const listController = ref<AbortController | null>(null)
const detailController = ref<AbortController | null>(null)
const draftName = ref('')
const editState = ref({ enabled: true, expectedRouteVersion: 0 })
const bindings = ref<NotificationV2.GroupBinding[]>([])
const memberOptions = ref<SelectOption[]>([])
const memberSelections = reactive<Record<string, string[]>>({})
const memberBindingIds = reactive<Record<string, Record<string, string>>>({})
const memberLoading = ref(false)
const memberError = ref('')
const memberSearchGeneration = ref(0)
const bindingErrors = ref<Record<string, string>>({})
const bindingErrorFields = ref<Record<string, string>>({})
const pendingSave = ref<{
  key: string
  body: NotificationV2.GroupCreate | NotificationV2.GroupUpdate
  groupId?: string
} | null>(null)
const actions = usePolicyActions(loadPage, tx)
const { statuses, selected, blocked, defaultError, pending, busy, message } = actions
const versionConflict = ref(false)
const templateMappings = reactive<Record<string, MappingRow[]>>({})
const formReadOnly = computed(() => editorMode.value === 'view' || Boolean(pendingSave.value))

function resetDraft() {
  draftName.value = ''
  editState.value = { enabled: true, expectedRouteVersion: 0 }
  bindings.value = []
  bindingErrors.value = {}
  bindingErrorFields.value = {}
  Object.keys(memberSelections).forEach(key => delete memberSelections[key])
  Object.keys(memberBindingIds).forEach(key => delete memberBindingIds[key])
  groupController?.abort()
  groupController = undefined
  recipientGroups.value = []
  groupsLoading.value = groupLoadFailed.value = false
  Object.keys(templateMappings).forEach(key => delete templateMappings[key])
  selectedGroup.value = null
}

function groupFieldId(field: string, bindingId?: string) {
  return `notification-group-${bindingId ? `${encodeURIComponent(bindingId)}-` : ''}${encodeURIComponent(field)}`
}
function groupFieldLabel(field: string) {
  const labels: Record<string, [string, string]> = {
    name: ['方案名称', 'Policy name'],
    instance: ['通知渠道', 'Notification channel'],
    'recipient-source': ['发送给谁', 'Send to'],
    'recipient-kind': ['收件人', 'Recipient'],
    'recipient-address': ['收件人', 'Recipient'],
    'recipient-group': ['接收组', 'Recipient group'],
    member: ['成员', 'Member'],
    'content-mode': ['消息内容', 'Message content'],
    title: ['标题', 'Subject'],
    text: ['正文', 'Message'],
    'template-id': ['服务商模板', 'Provider template'],
    params: ['模板变量', 'Template variables']
  }
  const label = labels[field]
  return label ? tx(label[0], label[1]) : field
}
function groupFieldAriaProps(field: string, bindingId?: string) {
  const error = bindingId ? bindingErrors.value[bindingId] : bindingErrors.value.name
  const errorField = bindingId ? bindingErrorFields.value[bindingId] : 'name'
  const invalid = Boolean(error && (!bindingId || errorField === field)) || undefined
  return {
    id: groupFieldId(field, bindingId),
    'aria-label': groupFieldLabel(field),
    'aria-invalid': invalid,
    'aria-describedby':
      error && (!bindingId || errorField === field) ? `${groupFieldId(field, bindingId)}-error` : undefined
  }
}
function groupInputProps(field: string, bindingId?: string) {
  return groupFieldAriaProps(field, bindingId)
}

function bindingControlForErrorPath(path: string) {
  if (path.includes('instanceId')) return 'instance'
  if (path.includes('recipientSource.recipient.address')) return 'recipient-address'
  if (path.includes('recipientSource.recipient.kind')) return 'recipient-kind'
  if (path.includes('recipientSource.userId')) return 'member'
  if (path.includes('recipientSource.contactField')) return 'member'
  if (path.includes('recipientSource.recipientGroupId')) return 'recipient-group'
  if (path.includes('contentBinding.title')) return 'title'
  if (path.includes('contentBinding.text')) return 'text'
  if (path.includes('contentBinding.templateId')) return 'template-id'
  if (path.includes('contentBinding.locale')) return 'template-id'
  if (path.includes('contentBinding.paramsMapping')) return 'params'
  if (path.includes('recipientSource.kind')) return 'recipient-source'
  if (path.includes('contentBinding.kind')) return 'content-mode'
  return 'instance'
}

function focusFirstInvalidGroupField() {
  const invalidField = bindingErrors.value.name
    ? groupFieldId('name')
    : bindings.value
        .map(binding => {
          const field = bindingErrorFields.value[binding.bindingId]
          return field ? groupFieldId(field, binding.bindingId) : ''
        })
        .find(Boolean)
  if (!invalidField) return
  void nextTick(() => {
    const root = document.getElementById(invalidField)
    const control = root?.matches('input, select, textarea, button, [tabindex]')
      ? root
      : root?.querySelector<HTMLElement>('input, select, textarea, button, [tabindex]')
    control?.focus()
  })
}

const policyId = ref<string | null>(null)
async function policySaved() {
  policyId.value = null
  message.value = ''
  currentPage.value = 1
  successText.value = tx('方案已保存。', 'Policy saved.')
  await loadPage()
}
function clearSession() {
  policyId.value = null
  listController.value?.abort()
  detailController.value?.abort()
  rows.value = []
  instances.value = []
  plugins.value = []
  memberOptions.value = []
  memberError.value = ''
  memberLoading.value = false
  memberSearchGeneration.value += 1
  total.value = 0
  modal.value = false
  pendingSave.value = null
  actions.reset()
  retrying.value = false
  listUnavailable.value = false
  errorText.value = ''
  successText.value = ''
  resetDraft()
  viewGeneration.value += 1
}

const unregisterCleanup = registerNotificationSessionCleanup(clearSession)
watch(
  () => [auth.token, auth.userInfo.tenant_id, auth.userInfo.id, auth.userInfo.userId],
  () => invalidateNotificationSession()
)
onBeforeUnmount(() => {
  unregisterCleanup()
  clearSession()
})

const migrationLabel = (state: NotificationV2.GroupView['migrationState']) => {
  const labels = {
    native: tx('可配置方案', 'Configurable policy'),
    binding_upgrade_required: tx('请升级客户端后编辑', 'Upgrade the client to edit')
  }
  return labels[state]
}

// A restarting gateway may return its HTML error page as a 404. Only retry
// collection reads, never a record lookup, a permission error or a write.
function isTemporaryListError(error: unknown) {
  if (!(error instanceof NotificationClientError)) return false
  return (error.httpStatus === 404 && error.code == null) || [502, 503, 504].includes(error.httpStatus ?? 0)
}

async function readPolicyLists(signal: AbortSignal) {
  const delays = [2000, 5000, 10000]
  for (let attempt = 0; ; attempt++) {
    try {
      return await Promise.all([
        notificationV2.listGroups({ page: currentPage.value, pageSize: pageSize.value }, signal),
        notificationV2.listInstances({ page: 1, pageSize: 100 }),
        notificationV2.listPlugins()
      ])
    } catch (error) {
      const delay = delays[attempt]
      if (signal.aborted || !delay || !isTemporaryListError(error)) throw error
      retrying.value = true
      await new Promise<void>(resolve => {
        function done() {
          clearTimeout(timer)
          signal.removeEventListener('abort', done)
          resolve()
        }
        const timer = setTimeout(done, delay)
        signal.addEventListener('abort', done, { once: true })
      })
      if (signal.aborted) throw error
    }
  }
}

async function loadPage() {
  const generation = ++viewGeneration.value
  listController.value?.abort()
  const controller = new AbortController()
  listController.value = controller
  loading.value = true
  retrying.value = false
  listUnavailable.value = false
  errorText.value = ''
  try {
    const [groupResponse, instanceResponse, pluginResponse] = await readPolicyLists(controller.signal)
    if (generation !== viewGeneration.value) return
    retrying.value = false
    rows.value = groupResponse.data.items
    total.value = groupResponse.data.total
    instances.value = instanceResponse.data.items
    plugins.value = pluginResponse.data.items
    if (needsNotificationCatalog(plugins.value)) void notificationV2.listCatalog().catch(() => undefined)
    if (capabilities.value.canManage) await actions.load(rows.value, controller.signal)
  } catch (error) {
    if (
      generation !== viewGeneration.value ||
      controller.signal.aborted ||
      error instanceof NotificationSessionChangedError
    )
      return
    rows.value = []
    total.value = 0
    listUnavailable.value = true
    errorText.value = isTemporaryListError(error)
      ? tx('暂时无法连接通知服务，请稍后点击“刷新”。', 'Notification service unavailable. Select Refresh to try again.')
      : notificationErrorMessage(error, '加载通知方案失败。', 'Could not load notification groups.')
  } finally {
    if (generation === viewGeneration.value) {
      loading.value = false
      retrying.value = false
    }
  }
}

function newBinding(): NotificationV2.GroupBinding {
  return {
    bindingId: notificationV2.createIdempotencyKey(),
    instanceId: '',
    recipientSource: { kind: 'literal', recipient: { kind: 'phone', address: '' } },
    contentBinding: originalMessage()
  }
}

function addBinding() {
  const item = newBinding()
  bindings.value.push(item)
  templateMappings[item.bindingId] = []
}

function removeBinding(bindingId: string) {
  bindings.value = bindings.value.filter(binding => binding.bindingId !== bindingId)
  delete bindingErrors.value[bindingId]
  delete templateMappings[bindingId]
}

function isAppInstance(binding: NotificationV2.GroupBinding) {
  const instance = instances.value.find(item => item.id === binding.instanceId)
  const plugin = plugins.value.find(item => item.id === instance?.pluginRegistrationId)
  return plugin?.pluginId === 'thingspanel.unipush' && plugin.pluginVersion === '2.0.0'
}
function useAppAlarm(binding: NotificationV2.GroupBinding) {
  const userId = binding.recipientSource.kind === 'member' ? binding.recipientSource.userId : ''
  binding.recipientSource = { kind: 'member', userId, contactField: 'appDevice' }
  const paramsMapping = { title: 'subject', text: 'text', alarmId: 'alarmId', alarmKind: 'alarmKind' }
  binding.contentBinding = { kind: 'template', templateId: 'device_alarm', locale: 'zh-CN', paramsMapping }
  templateMappings[binding.bindingId] = mappingRows(binding.contentBinding)
}

function selectedMembers(binding: NotificationV2.GroupBinding): string[] {
  return (
    memberSelections[binding.bindingId] ??
    (binding.recipientSource.kind === 'member' && binding.recipientSource.userId
      ? [binding.recipientSource.userId]
      : [])
  )
}

function updateMembers(binding: NotificationV2.GroupBinding, values: string[] | null) {
  const members = [...new Set(values || [])]
  if (binding.recipientSource.kind !== 'member') return
  const ids = (memberBindingIds[binding.bindingId] ??= {})
  if (binding.recipientSource.userId && !ids[binding.recipientSource.userId])
    ids[binding.recipientSource.userId] = binding.bindingId
  members.forEach(userId => {
    ids[userId] ??= notificationV2.createIdempotencyKey()
  })
  memberSelections[binding.bindingId] = members
  binding.recipientSource.userId = members[0] || ''
}

function groupMemberBindings(items: NotificationV2.GroupBinding[]) {
  const grouped: NotificationV2.GroupBinding[] = []
  const representatives = new Map<string, NotificationV2.GroupBinding>()
  items.forEach(binding => {
    if (binding.recipientSource.kind !== 'member') {
      grouped.push(binding)
      return
    }
    const { userId, contactField } = binding.recipientSource
    const key = JSON.stringify([binding.instanceId, contactField, binding.contentBinding])
    const existing = representatives.get(key)
    if (existing && !memberSelections[existing.bindingId].includes(userId)) {
      memberSelections[existing.bindingId].push(userId)
      memberBindingIds[existing.bindingId][userId] = binding.bindingId
      return
    }
    grouped.push(binding)
    representatives.set(key, binding)
    memberSelections[binding.bindingId] = userId ? [userId] : []
    memberBindingIds[binding.bindingId] = userId ? { [userId]: binding.bindingId } : {}
  })
  return grouped
}

function instanceOf(binding: NotificationV2.GroupBinding) {
  return instances.value.find(i => i.id === binding.instanceId)
}

function pluginOf(binding: NotificationV2.GroupBinding) {
  const instance = instanceOf(binding)
  return plugins.value.find(p => p.id === instance?.pluginRegistrationId)
}

function groupTarget(binding: NotificationV2.GroupBinding) {
  return fixedGroup(pluginOf(binding))
}

function smsTemplates(binding: NotificationV2.GroupBinding) {
  return notificationTemplateCodes(pluginOf(binding), instanceOf(binding)?.config)
}

function legacySms(binding: NotificationV2.GroupBinding) {
  return pluginOf(binding)?.pluginId === aliyunSms.pluginId
}

function contentModes(binding: NotificationV2.GroupBinding): ('text' | 'template')[] {
  if (smsTemplates(binding)) return ['template']
  return pluginOf(binding)?.manifest.contentModes ?? [binding.contentBinding.kind]
}

function changeInstance(binding: NotificationV2.GroupBinding, id: string) {
  if (binding.instanceId === id) return
  const before = binding.recipientSource
  const wasFixed = groupTarget(binding)
  binding.instanceId = id
  const instance = instanceOf(binding)
  if (!instance) return
  const channel = instance.channel
  delete bindingErrors.value[binding.bindingId]
  delete bindingErrorFields.value[binding.bindingId]
  if (isAppInstance(binding)) {
    useAppAlarm(binding)
    return
  }
  const fixed = groupTarget(binding)
  if (fixed) {
    binding.recipientSource = { kind: 'literal', recipient: { ...fixed } }
  } else if (
    supportsNotificationMemberTarget(channel) &&
    before.kind === 'member' &&
    before.contactField !== 'applicationUserId'
  ) {
    before.contactField = channel === 'email' ? 'email' : 'phone'
  } else if (supportsNotificationMemberTarget(channel) && before.kind === 'recipientGroup') {
    // The same group can resolve different addresses for each channel.
    void loadRecipientGroups()
  } else {
    const kind = addressKind(channel)
    const address =
      !wasFixed && before.kind === 'literal' && before.recipient.kind === kind ? before.recipient.address : ''
    binding.recipientSource = { kind: 'literal', recipient: { kind, address } }
  }
  if (binding.recipientSource.kind !== 'member') delete memberSelections[binding.bindingId]
  if (!contentModes(binding).includes('text')) {
    binding.contentBinding = newTemplate(smsTemplates(binding), legacySms(binding))
  } else if (binding.contentBinding.kind !== 'text') {
    binding.contentBinding = originalMessage()
  }
  templateMappings[binding.bindingId] = []
}

function isAppAlarmPreset(binding: NotificationV2.GroupBinding) {
  if (
    !isAppInstance(binding) ||
    binding.recipientSource.kind !== 'member' ||
    binding.recipientSource.contactField !== 'appDevice'
  )
    return false
  const content = binding.contentBinding
  const expected = { title: 'subject', text: 'text', alarmId: 'alarmId', alarmKind: 'alarmKind' }
  return (
    content.kind === 'template' &&
    content.templateId === 'device_alarm' &&
    content.locale === 'zh-CN' &&
    Object.keys(content.paramsMapping).length === 4 &&
    Object.entries(expected).every(([key, value]) => content.paramsMapping[key] === value)
  )
}

function policyState(row: NotificationV2.GroupView): {
  label: string
  tone: 'success' | 'error' | 'default' | 'warning'
  awaiting?: boolean
} {
  const status = statuses.value[row.id]
  if (row.migrationState !== 'native') return { label: migrationLabel(row.migrationState), tone: 'default' }
  if (!capabilities.value.canManage) return { label: tx('只读', 'View only'), tone: 'default' }
  if (!status) return { label: status === null ? tx('状态未知', 'Unknown') : tx('读取中', 'Loading'), tone: 'default' }
  if (status.published)
    return status.ready === false
      ? { label: tx('渠道异常', 'Unavailable'), tone: 'error' }
      : { label: tx('已启用', 'Enabled'), tone: 'success' }
  if (!row.enabled || status.status === 'stopped') return { label: tx('已停用', 'Disabled'), tone: 'default' }
  return { label: tx('待发布', 'Pending publication'), tone: 'warning', awaiting: true }
}

function hasChanges(row: NotificationV2.GroupView) {
  const status = statuses.value[row.id]
  return status?.published && status.effectiveGroupRevision !== row.revision
}

type SourceKind = NotificationV2.RecipientSource['kind']

function updateRecipientKind(binding: NotificationV2.GroupBinding, kind: SourceKind) {
  const channel = instanceOf(binding)?.channel
  if (!channel || kind === binding.recipientSource.kind) return
  delete memberSelections[binding.bindingId]
  delete bindingErrors.value[binding.bindingId]
  delete bindingErrorFields.value[binding.bindingId]
  if (kind === 'recipientGroup') {
    binding.recipientSource = { kind, recipientGroupId: '' }
    void loadRecipientGroups()
  } else if (kind === 'member') {
    binding.recipientSource = { kind, userId: '', contactField: channel === 'email' ? 'email' : 'phone' }
  } else {
    binding.recipientSource = { kind, recipient: { kind: addressKind(channel), address: '' } }
  }
}

function isUnsupportedMemberTarget(binding: NotificationV2.GroupBinding) {
  return (
    binding.recipientSource.kind === 'member' &&
    ((instanceOf(binding)?.channel === 'im' && !isAppInstance(binding)) ||
      binding.recipientSource.contactField === 'applicationUserId')
  )
}

function recipientSourceOptions(binding: NotificationV2.GroupBinding): { value: SourceKind; label: string }[] {
  return [
    {
      value: 'literal',
      label:
        instanceOf(binding)?.channel === 'email'
          ? tx('手动填写邮箱', 'Enter email')
          : tx('手动填写手机号', 'Enter phone number')
    },
    { value: 'member', label: tx('选择平台成员', 'Choose members') },
    { value: 'recipientGroup', label: tx('选择接收组', 'Choose a recipient group') }
  ]
}

function changeChatTarget(binding: NotificationV2.GroupBinding, kind: string) {
  if (kind === 'user_id' || kind === 'chat_id') {
    binding.recipientSource = { kind: 'literal', recipient: { kind, address: '' } }
  }
}

function addressLabel(binding: NotificationV2.GroupBinding) {
  switch (instanceOf(binding)?.channel) {
    case 'email':
      return tx('收件邮箱', 'Recipient email')
    case 'webhook':
      return tx('Webhook 地址', 'Webhook URL')
    case 'im':
      return binding.recipientSource.kind === 'literal' && binding.recipientSource.recipient.kind === 'user_id'
        ? tx('用户编号', 'User ID')
        : tx('群聊编号', 'Chat ID')
    default:
      return tx('接收手机号', 'Recipient phone')
  }
}

const recipientGroups = ref<RecipientGroup[]>([])
const groupsLoading = ref(false)
const groupLoadFailed = ref(false)
let groupController: AbortController | undefined
async function loadRecipientGroups(refresh = false) {
  if (groupsLoading.value || (!refresh && groupController && !groupLoadFailed.value)) return
  const controller = new AbortController()
  groupController = controller
  groupsLoading.value = true
  groupLoadFailed.value = false
  try {
    const result = await peopleApi.groups(controller.signal)
    if (!controller.signal.aborted) recipientGroups.value = result.items
  } catch {
    if (!controller.signal.aborted) groupLoadFailed.value = true
  } finally {
    if (!controller.signal.aborted) groupsLoading.value = false
  }
}
function recipientGroupOptions(binding: NotificationV2.GroupBinding) {
  const channel = instanceOf(binding)?.channel
  return recipientGroups.value.map(g => {
    const count = channel === 'voice' ? undefined : g.reachable?.[channel === 'email' ? 'email' : 'sms']
    return {
      label: count == null ? g.name : g.name + ' · ' + tx(`${count} 人可达`, `${count} reachable`),
      value: g.id
    }
  })
}

async function searchMembers(query = '') {
  const generation = ++memberSearchGeneration.value
  memberError.value = ''
  memberLoading.value = true
  try {
    const response = await getUserList({ page: 1, page_size: 50, name: query })
    if (generation !== memberSearchGeneration.value) return
    const users = response?.data?.list || []
    memberOptions.value = users.map(user => ({ label: user.name || user.user_id, value: user.user_id }))
  } catch {
    if (generation !== memberSearchGeneration.value) return
    memberOptions.value = []
    memberError.value = tx('成员列表加载失败，请重试。', 'Could not load members. Try again.')
  } finally {
    if (generation === memberSearchGeneration.value) memberLoading.value = false
  }
}

// Only an inactive native policy with a confirmed publication state may
// release its last channel without requiring a replacement account.
const canClearBindings = computed(() => {
  const group = selectedGroup.value
  return (
    editorMode.value === 'edit' && group?.migrationState === 'native' && statuses.value[group.id]?.published === false
  )
})

function recheckSmsTemplate(binding: NotificationV2.GroupBinding) {
  if (bindingErrorFields.value[binding.bindingId] !== 'template-id' || !smsTemplates(binding)) return
  if (validateBindings() && errorText.value === tx('请修正方案配置中的错误。', 'Fix the policy configuration errors.'))
    errorText.value = ''
}

function validateBindings() {
  const errors: Record<string, string> = {}
  const errorFields: Record<string, string> = {}
  const setBindingError = (bindingId: string, field: string, message: string) => {
    errors[bindingId] = message
    errorFields[bindingId] = field
  }
  if (!draftName.value.trim()) errors.name = tx('方案名称不能为空。', 'Policy name is required.')
  if (!bindings.value.length && !canClearBindings.value)
    errors.bindings = tx('至少添加一条绑定。', 'Add at least one binding.')
  bindings.value.forEach(binding => {
    const recipient = binding.recipientSource
    if (!binding.instanceId)
      return setBindingError(binding.bindingId, 'instance', tx('请选择通知渠道。', 'Choose a channel.'))
    const instance = instanceOf(binding)
    if (recipient.kind === 'recipientGroup') {
      if (!recipient.recipientGroupId)
        return setBindingError(binding.bindingId, 'recipient-group', tx('请选择接收组。', 'Select a recipient group.'))
      if (instance && !supportsNotificationMemberTarget(instance.channel))
        return setBindingError(
          binding.bindingId,
          'instance',
          tx('该渠道不支持接收组。', 'This channel does not support groups.')
        )
    }
    if (recipient.kind === 'literal' && !groupTarget(binding)) {
      const { kind, address } = recipient.recipient
      if (!address.trim())
        return setBindingError(binding.bindingId, 'recipient-address', tx('请填写', 'Enter ') + addressLabel(binding))
      if (instance && kind !== addressKind(instance.channel) && !(instance.channel === 'im' && kind === 'user_id'))
        return setBindingError(
          binding.bindingId,
          'instance',
          tx('请重新选择对应的通知渠道。', 'Select the matching channel again.')
        )
      if (kind === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address.trim()))
        return setBindingError(
          binding.bindingId,
          'recipient-address',
          tx('请填写有效的收件邮箱。', 'Enter a valid email address.')
        )
      if (kind === 'phone' && !/^\+?[1-9]\d{6,14}$/.test(address.trim()))
        return setBindingError(
          binding.bindingId,
          'recipient-address',
          tx('请输入 7 至 15 位手机号，可加国际区号。', 'Enter 7–15 digits with an optional country code.')
        )
    }
    if (recipient.kind === 'member' && !recipient.userId)
      setBindingError(binding.bindingId, 'member', tx('请选择成员。', 'Choose a member.'))
    if (recipient.kind === 'member') {
      if (isUnsupportedMemberTarget(binding)) {
        setBindingError(
          binding.bindingId,
          'member',
          tx(
            '当前成员接收方式不可用，请重新选择收件人。',
            'This member contact is unsupported. Choose a new recipient.'
          )
        )
      } else if (
        instance &&
        !isNotificationMemberContactSupported(instance.channel, recipient.contactField) &&
        !(isAppInstance(binding) && recipient.contactField === 'appDevice')
      ) {
        setBindingError(
          binding.bindingId,
          'member',
          tx('请选择支持当前渠道的成员。', 'Choose members for this channel.')
        )
      }
    }
    if (errors[binding.bindingId]) return
    const content = binding.contentBinding
    if (!contentModes(binding).includes(content.kind))
      return setBindingError(
        binding.bindingId,
        'instance',
        tx('当前渠道不支持此消息内容，请重新选择。', 'Choose content supported by the channel.')
      )
    if (content.kind === 'text' && !content.text.trim())
      setBindingError(binding.bindingId, 'text', tx('请填写正文。', 'Enter the message body.'))
    if (content.kind === 'template') {
      const codes = smsTemplates(binding)
      if (codes && !codes.includes(content.templateId.trim()))
        return setBindingError(
          binding.bindingId,
          'template-id',
          tx(
            '请选择已授权的模板。没有可用模板时请联系管理员。',
            'Choose an approved template code or ask your administrator to add it.'
          )
        )
      if (!content.templateId.trim())
        return setBindingError(binding.bindingId, 'template-id', tx('请填写服务商模板编号。', 'Enter a template code.'))
      const issue = mappingError(templateMappings[binding.bindingId] || [])
      if (issue)
        setBindingError(
          binding.bindingId,
          'params',
          issue === 'duplicate'
            ? tx('变量名重复，请为每个变量只选择一次数据。', 'Each template variable must be unique.')
            : tx(
                '请补全变量名和对应数据，或删除空行。',
                'Complete the variable name and source or delete the empty row.'
              )
        )
    }
  })
  bindingErrors.value = errors
  bindingErrorFields.value = errorFields
  return Object.keys(errors).length === 0
}

function refreshList() {
  message.value = successText.value = ''
  return loadPage()
}

function createFromTemplate() {
  resetDraft()
  errorText.value = message.value = successText.value = ''
  policyId.value = ''
}

function openCreate() {
  errorText.value = message.value = successText.value = ''
  resetDraft()
  editorMode.value = 'create'
  pendingSave.value = null
  selectedGroup.value = null
  addBinding()
  modal.value = true
}

async function openEdit(row: NotificationV2.GroupView) {
  errorText.value = ''
  versionConflict.value = false
  detailController.value?.abort()
  const controller = new AbortController()
  detailController.value = controller
  const generation = viewGeneration.value
  const status = statuses.value[row.id]
  if (capabilities.value.canManage && !status && policyMode(row, true) !== 'locked') return
  try {
    const response = await notificationV2.getGroup(row.id, controller.signal)
    if (generation !== viewGeneration.value || controller.signal.aborted) return
    const group = response.data
    if (group.version !== row.version) {
      await loadPage()
      errorText.value = tx('方案已更新，请重新打开。', 'Policy changed. Reopen the editor.')
      return
    }
    if (policyMode(group, true) !== 'standard') {
      if (status) editState.value = saveState(group, status)
      policyId.value = group.id
      return
    }
    resetDraft()
    selectedGroup.value = group
    editorMode.value =
      capabilities.value.canManage && isNotificationGroupEditable(group.migrationState) ? 'edit' : 'view'
    pendingSave.value = null
    draftName.value = group.name
    if (status) editState.value = saveState(group, status)
    bindings.value = groupMemberBindings(cloneNotificationGroupBindings(group.bindings))
    bindings.value.forEach(binding => {
      const content = binding.contentBinding
      templateMappings[binding.bindingId] = content.kind === 'template' ? mappingRows(content) : []
      if (binding.recipientSource.kind === 'recipientGroup') void loadRecipientGroups()
    })
    modal.value = true
    if (bindings.value.some(binding => binding.recipientSource.kind === 'member')) void searchMembers()
  } catch (error) {
    if (!controller.signal.aborted && !(error instanceof NotificationSessionChangedError))
      errorText.value = notificationErrorMessage(error, '读取通知方案失败。', 'Could not load the group.')
  }
}

function buildGroupBody(): NotificationV2.GroupCreate | NotificationV2.GroupUpdate {
  if (!validateBindings()) {
    focusFirstInvalidGroupField()
    throw new Error(tx('请修正方案配置中的错误。', 'Fix the policy configuration errors.'))
  }
  const normalizedBindings = cloneNotificationGroupBindings(bindings.value).flatMap(binding => {
    if (binding.recipientSource.kind !== 'member') return [binding]
    const source = binding.recipientSource
    return selectedMembers(binding).map(userId => ({
      ...binding,
      bindingId: memberBindingIds[binding.bindingId]?.[userId] || binding.bindingId,
      recipientSource: { ...source, userId }
    }))
  })
  normalizedBindings.forEach(binding => {
    binding.instanceId = binding.instanceId.trim()
    if (binding.recipientSource.kind === 'literal')
      binding.recipientSource.recipient.address = binding.recipientSource.recipient.address.trim()
    if (binding.contentBinding.kind === 'text') {
      binding.contentBinding.title = binding.contentBinding.title.trim()
      binding.contentBinding.text = binding.contentBinding.text.trim()
    } else {
      binding.contentBinding.paramsMapping = mappingPayload(templateMappings[binding.bindingId] || [])
      binding.contentBinding.templateId = binding.contentBinding.templateId.trim()
      binding.contentBinding.locale = legacySms(binding) ? '' : binding.contentBinding.locale.trim()
    }
  })
  const base = {
    name: draftName.value.trim(),
    ...editState.value,
    enabled: normalizedBindings.length > 0 && editState.value.enabled,
    bindings: normalizedBindings
  }
  return editorMode.value === 'edit' ? { ...base, expectedVersion: selectedGroup.value!.version } : base
}

async function saveGroup() {
  if (!capabilities.value.canManage || saving.value || editorMode.value === 'view') return
  errorText.value = ''
  successText.value = ''
  versionConflict.value = false
  if (!pendingSave.value) {
    try {
      const body = buildGroupBody()
      if (
        body.enabled &&
        editorMode.value === 'edit' &&
        !isNotificationGroupEditable(selectedGroup.value!.migrationState)
      ) {
        throw new Error(tx('该方案尚未准备好，暂时不能启用。', 'This policy is not ready to be enabled yet.'))
      }
      pendingSave.value = {
        key: notificationV2.createIdempotencyKey(),
        body,
        groupId: editorMode.value === 'edit' ? selectedGroup.value!.id : undefined
      }
    } catch (error) {
      errorText.value = notificationErrorMessage(error, '方案配置无效。', 'The policy configuration is invalid.')
      return
    }
  }
  saving.value = true
  const pending = pendingSave.value
  try {
    if (pending.groupId)
      await notificationV2.updateGroup(pending.groupId, pending.body as NotificationV2.GroupUpdate, pending.key)
    else await notificationV2.createGroup(pending.body, pending.key)
    if (pendingSave.value !== pending) return
    pendingSave.value = null
    modal.value = false
    await policySaved()
  } catch (error) {
    if (pendingSave.value !== pending) return
    if (error instanceof NotificationClientError && error.outcomeUncertain) {
      errorText.value = tx('保存结果未确认，请重试。', 'Save result unconfirmed. Retry the same request.')
    } else if (error instanceof NotificationClientError && error.httpStatus === 409) {
      pendingSave.value = null
      versionConflict.value = true
      errorText.value = tx(
        '方案状态已变化或渠道不可用，请刷新后检查。',
        'Policy changed or unavailable. Refresh and review before saving again.'
      )
    } else {
      pendingSave.value = null
      errorText.value = notificationErrorMessage(error, '保存通知方案失败。', 'Could not save notification group.')
      if (error instanceof NotificationClientError) {
        const fields =
          (error.details as { fields?: Array<{ field: string; reason: string }> } | undefined)?.fields || []
        fields.forEach(field => {
          const index = /^bindings\[(\d+)\]/.exec(field.field)
          const binding = index
            ? bindings.value[Number(index[1])]
            : bindings.value.find(
                item =>
                  field.field.includes(item.bindingId) ||
                  Object.values(memberBindingIds[item.bindingId] || {}).some(id => field.field.includes(id))
              )
          if (binding) {
            bindingErrors.value[binding.bindingId] =
              field.reason === 'template_not_allowed'
                ? tx('模板授权已变更，请刷新并重新选择模板。', 'Reload and select an approved template.')
                : field.reason
            bindingErrorFields.value[binding.bindingId] = bindingControlForErrorPath(field.field)
          }
        })
        focusFirstInvalidGroupField()
      }
    }
  } finally {
    saving.value = false
  }
}

async function reloadConflictedGroup() {
  if (!selectedGroup.value) return
  const row = selectedGroup.value
  pendingSave.value = null
  versionConflict.value = false
  await loadPage()
  const current = rows.value.find(item => item.id === row.id)
  if (current) await openEdit(current)
  else closeEditor()
}

function closeEditor() {
  if (pendingSave.value) return
  modal.value = false
  resetDraft()
}

const columns: DataTableColumns<NotificationV2.GroupView> = [
  {
    title: tx('方案名称', 'Policy'),
    key: 'name',
    minWidth: 200,
    render: row => (
      <NSpace size="small" align="center">
        {row.name}
        {selected.value?.nativeGroupId === row.id ? (
          <NTag size="small" type="info" bordered={false}>
            {tx('默认', 'Default')}
          </NTag>
        ) : null}
      </NSpace>
    )
  },
  {
    title: tx('状态', 'State'),
    key: 'status',
    width: 210,
    render: row => {
      const status = statuses.value[row.id]
      const editable = policyMode(row, true) !== 'locked'
      const state = policyState(row)
      return (
        <NSpace size="small" align="center">
          {status && editable && capabilities.value.canManage && !state.awaiting ? (
            <NSwitch
              size="small"
              value={status.published}
              aria-label={tx('启用方案', 'Enable policy') + ' ' + row.name}
              disabled={blocked.value || loading.value || (!status.published && !row.bindings.length)}
              loading={busy.value && pending.value?.id === row.id}
              onUpdateValue={value => actions.toggle(row, Boolean(value))}
            />
          ) : null}
          <NTag size="small" type={state.tone} bordered={false}>
            {state.label}
          </NTag>
          {hasChanges(row) ? <small>{tx('修改待发布', 'Changes pending')}</small> : null}
        </NSpace>
      )
    }
  },
  {
    title: tx('通知渠道', 'Channels'),
    key: 'channels',
    minWidth: 180,
    render: row =>
      [
        ...new Set(
          (row.bindings || []).map(
            binding =>
              instances.value.find(item => item.id === binding.instanceId)?.name ||
              tx('渠道不可用', 'Unavailable channel')
          )
        )
      ].join('、') || '—'
  },
  {
    title: tx('操作', 'Actions'),
    key: 'actions',
    width: 260,
    render: row => {
      const status = statuses.value[row.id]
      const editable = capabilities.value.canManage && policyMode(row, true) !== 'locked'
      const disabled = blocked.value || loading.value
      const isDefault = selected.value?.nativeGroupId === row.id
      return (
        <NSpace align="center" size="medium">
          <NButton
            text
            type="primary"
            disabled={disabled || !capabilities.value.canRead || (editable && !status)}
            onClick={() => openEdit(row)}
          >
            {editable ? tx('编辑', 'Edit') : tx('查看', 'View only')}
          </NButton>
          {status === null ? (
            <NButton text type="primary" disabled={disabled} onClick={() => loadPage()}>
              {tx('刷新', 'Refresh')}
            </NButton>
          ) : null}
          {status?.published && status.ready === false && !disabled ? (
            <a class="text-primary" href="/notification-center/channels">
              {tx('检查渠道', 'Check channels')}
            </a>
          ) : null}
          {editable && status && row.bindings.length && (hasChanges(row) || policyState(row).awaiting) ? (
            <NButton text type="primary" disabled={disabled} onClick={() => actions.toggle(row, true)}>
              {hasChanges(row) ? tx('发布修改', 'Apply changes') : tx('发布', 'Publish')}
            </NButton>
          ) : null}
          {capabilities.value.canManage && (isDefault || actions.canSetDefault(row.id)) ? (
            <NButton
              text
              type="primary"
              disabled={disabled}
              onClick={() => actions.setDefault(isDefault ? '' : row.id)}
            >
              {isDefault ? tx('取消默认', 'Clear default') : tx('设为默认', 'Set as default')}
            </NButton>
          ) : null}
          {status && !status.published && !row.bindings.length ? (
            <small>{tx('请先添加发送项', 'Add a delivery first')}</small>
          ) : null}
        </NSpace>
      )
    }
  }
]

const instanceOptions = computed(() =>
  instances.value
    .filter(instance => instance.enabled)
    .map(instance => {
      const plugin = plugins.value.find(item => item.id === instance.pluginRegistrationId)
      return { label: `${instance.name} · ${plugin?.manifest.name || instance.channel}`, value: instance.id }
    })
)
const previewText = computed(() =>
  bindings.value
    .map((binding, index) => {
      const instance = instances.value.find(item => item.id === binding.instanceId)
      const source = binding.recipientSource
      const recipient =
        source.kind === 'recipientGroup'
          ? recipientGroups.value.find(g => g.id === source.recipientGroupId)?.name ||
            tx('所选接收组', 'Selected group')
          : source.kind === 'member'
            ? `${selectedMembers(binding)
                .map(
                  id =>
                    memberOptions.value.find(option => option.value === id)?.label || tx('所选成员', 'Selected member')
                )
                .join('、')}${source.contactField === 'appDevice' ? tx('的全部有效手机', ' — all active phones') : ''}`
            : groupTarget(binding)
              ? tx('账号绑定的群', 'Linked group')
              : source.recipient.address || '—'
      const content =
        binding.contentBinding.kind === 'text'
          ? isOriginal(binding.contentBinding)
            ? tx('原始消息', 'Original message')
            : displayTokens(
                [binding.contentBinding.title, binding.contentBinding.text].filter(Boolean).join(' · '),
                messageVariables(tx)
              ) || '—'
          : isAppAlarmPreset(binding)
            ? tx('告警标题 + 告警详情，点击查看对应告警', 'Alert title and details, with a link to the alert')
            : binding.contentBinding.templateId || '—'
      return `${index + 1}. ${instance?.name || binding.instanceId || '—'} → ${recipient} → ${content}`
    })
    .join('\n')
)

onMounted(loadPage)
</script>

<template>
  <NCard>
    <div class="flex flex-wrap items-center justify-between gap-12px mb-12px">
      <div>
        <div class="text-16px font-600">{{ tx('公共通知方案', 'Shared notification policies') }}</div>
        <div class="mt-4px text-13px text-secondary">
          {{
            tx(
              '保存后，引用此方案的规则会使用新配置。默认方案仅用于选择了“跟随租户默认”的告警。',
              'Changes affect all linked rules. Only alerts set to inherit use the default.'
            )
          }}
        </div>
      </div>
      <div class="flex flex-wrap items-center gap-12px">
        <NButton :loading="loading" :disabled="blocked" @click="refreshList">
          <template #icon><RefreshOutline /></template>
          {{ tx('刷新', 'Refresh') }}
        </NButton>
        <div v-if="capabilities.canManage" class="policy-create-actions">
          <NButton type="primary" :disabled="blocked || loading || listUnavailable" @click="createFromTemplate">
            <template #icon><AddOutline /></template>
            {{ tx('从消息模板新建', 'Create from template') }}
          </NButton>
          <NButton type="primary" :disabled="blocked || loading || listUnavailable" @click="openCreate">
            <template #icon><AddOutline /></template>
            {{ tx('自定义新建', 'Create custom policy') }}
          </NButton>
        </div>
      </div>
    </div>
    <NAlert v-if="message" type="warning" class="mb-12px">
      {{ message }}
      <NButton v-if="pending" size="small" :loading="busy" @click="actions.retry">
        {{ tx('重试', 'Retry same request') }}
      </NButton>
    </NAlert>
    <NAlert v-if="defaultError" type="warning" class="mb-12px">
      {{ tx('默认方案读取失败，请刷新。', 'Could not load the default. Refresh to retry.') }}
    </NAlert>
    <NAlert v-else-if="selected && (!selected.ready || selected.eventType === 'direct')" type="warning" class="mb-12px">
      {{
        tx('默认方案不可用，跟随默认的告警暂停发送。', 'The default is unavailable. Alerts inheriting it cannot send.')
      }}
      <NButton
        v-if="!rows.some(row => row.id === selected?.nativeGroupId)"
        text
        type="primary"
        :disabled="blocked || loading"
        @click="actions.setDefault('')"
      >
        {{ tx('取消默认', 'Clear default') }}
      </NButton>
    </NAlert>
    <PolicyEditor
      v-if="policyId !== null"
      :id="policyId"
      :instances="
        instances.filter(i => !plugins.some(p => p.id === i.pluginRegistrationId && p.pluginId === aliyunSms.pluginId))
      "
      :manage="capabilities.canManage"
      :state="editState"
      @close="policyId = null"
      @saved="policySaved"
    />
    <NAlert v-if="retrying" type="info" class="mb-12px">
      {{ tx('通知服务暂时无法连接，正在自动重试…', 'Reconnecting to the notification service…') }}
    </NAlert>
    <NAlert v-else-if="errorText" type="error" class="mb-12px">{{ errorText }}</NAlert>
    <NAlert v-if="successText && !message && !errorText" type="success" class="mb-12px">{{ successText }}</NAlert>
    <NAlert v-if="!notificationApiConfigured" type="info" class="mb-12px">
      {{
        tx(
          '通知服务暂不可用，请联系管理员；历史记录仍可查看。',
          'The notification service is unavailable. Contact an administrator; historical records remain readable.'
        )
      }}
    </NAlert>
    <NDataTable
      v-if="!listUnavailable"
      :columns="columns"
      :data="rows"
      :loading="loading"
      :row-key="row => row.id"
      :scroll-x="880"
    />
    <div v-if="total > pageSize || currentPage > 1" class="mt-12px flex justify-end">
      <NPagination v-model:page="currentPage" :page-size="pageSize" :item-count="total" @update:page="loadPage()" />
    </div>

    <NModal
      v-model:show="modal"
      preset="card"
      class="notification-policy-editor"
      :title="
        editorMode === 'create'
          ? tx('新建通知方案', 'Create notification policy')
          : editorMode === 'view'
            ? tx('通知方案只读详情', 'Read-only group details')
            : tx('编辑通知方案', 'Edit notification policy')
      "
      :style="{ width: 'min(820px, calc(100vw - 32px))' }"
      :mask-closable="!pendingSave"
      :close-on-esc="!pendingSave"
      :closable="!pendingSave"
      @after-leave="closeEditor"
    >
      <div class="policy-editor-scroll">
        <NForm label-placement="top" :show-feedback="false" class="policy-form">
          <NFormItem
            :label="tx('方案名称', 'Policy name')"
            :validation-status="bindingErrors.name ? 'error' : undefined"
            :feedback="bindingErrors.name"
          >
            <NInput v-model:value="draftName" :disabled="formReadOnly" :input-props="groupInputProps('name')" />
            <div
              v-if="bindingErrors.name"
              :id="`${groupFieldId('name')}-error`"
              role="alert"
              class="mt-4px text-xs text-red-600"
            >
              {{ bindingErrors.name }}
            </div>
          </NFormItem>
          <NAlert v-if="editorMode !== 'view' && !editState.enabled" type="info" class="mb-12px">
            {{ tx('保存后仍为停用，可在列表中启用。', 'This policy stays disabled until enabled in the list.') }}
          </NAlert>
          <NAlert v-if="selectedGroup?.migrationState === 'binding_upgrade_required'" type="warning" class="mb-12px">
            {{ tx('当前客户端不支持此方案，请升级后编辑。', 'Upgrade the client to edit this policy.') }}
          </NAlert>
          <div class="policy-section-title">{{ tx('发送设置', 'Delivery settings') }}</div>
          <NAlert v-if="!bindings.length && canClearBindings" type="info" class="mb-12px">
            {{ tx('移除全部发送项后，方案将保持停用。', 'Without delivery items the policy will stay disabled.') }}
          </NAlert>
          <NAlert v-if="bindingErrors.bindings" type="error" class="mb-12px">{{ bindingErrors.bindings }}</NAlert>
          <NCard
            v-for="(binding, index) in bindings"
            :key="binding.bindingId"
            size="small"
            class="mb-12px delivery-card"
          >
            <div class="flex flex-wrap items-center justify-between gap-8px mb-8px">
              <div class="font-600">
                {{ tx(`发送项 ${index + 1}`, `Delivery item ${index + 1}`) }}
              </div>
              <NButton size="small" quaternary :disabled="formReadOnly" @click="removeBinding(binding.bindingId)">
                {{ tx('移除', 'Remove') }}
              </NButton>
            </div>
            <NFormItem :label="tx('通知渠道', 'Notification channel')">
              <NSelect
                :value="binding.instanceId"
                :options="instanceOptions"
                :disabled="formReadOnly"
                :aria-label="tx('通知渠道', 'Notification channel')"
                :aria-invalid="bindingErrorFields[binding.bindingId] === 'instance' ? 'true' : undefined"
                :aria-describedby="
                  bindingErrors[binding.bindingId]
                    ? `${groupFieldId(bindingErrorFields[binding.bindingId], binding.bindingId)}-error`
                    : undefined
                "
                :input-props="groupFieldAriaProps('instance', binding.bindingId)"
                filterable
                @update:value="id => changeInstance(binding, id)"
              />
            </NFormItem>
            <div v-if="binding.instanceId && instanceOf(binding)" class="delivery-fields">
              <p v-if="groupTarget(binding)" class="target-hint">
                {{ tx('发送到此渠道账号绑定的群，无需填写收件人。', 'Sends to the group linked to this account.') }}
              </p>
              <template v-else>
                <DeliveryChoice
                  v-if="supportsNotificationMemberTarget(instanceOf(binding)!.channel)"
                  :name="groupFieldId('recipient-source', binding.bindingId)"
                  :label="tx('发送给谁', 'Send to')"
                  :value="binding.recipientSource.kind"
                  :options="recipientSourceOptions(binding)"
                  :disabled="formReadOnly"
                  @select="kind => updateRecipientKind(binding, kind)"
                />
                <template v-if="binding.recipientSource.kind === 'literal'">
                  <DeliveryChoice
                    v-if="instanceOf(binding)?.channel === 'im' && !isAppInstance(binding)"
                    :name="groupFieldId('recipient-kind', binding.bindingId)"
                    :label="tx('发送给谁', 'Send to')"
                    :value="binding.recipientSource.recipient.kind"
                    :options="[
                      { label: tx('群聊', 'Group chat'), value: 'chat_id' },
                      { label: tx('个人', 'Individual'), value: 'user_id' }
                    ]"
                    :disabled="formReadOnly"
                    @select="kind => changeChatTarget(binding, kind)"
                  />
                  <NFormItem :label="addressLabel(binding)">
                    <NInput
                      v-model:value="binding.recipientSource.recipient.address"
                      :disabled="formReadOnly"
                      :placeholder="tx('请输入', 'Enter ') + addressLabel(binding)"
                      :input-props="{
                        ...groupInputProps('recipient-address', binding.bindingId),
                        'aria-label': addressLabel(binding)
                      }"
                    />
                  </NFormItem>
                </template>
                <div v-else-if="binding.recipientSource.kind === 'recipientGroup'">
                  <NFormItem :label="tx('接收组', 'Recipient group')">
                    <NSelect
                      v-model:value="binding.recipientSource.recipientGroupId"
                      filterable
                      :options="recipientGroupOptions(binding)"
                      :loading="groupsLoading"
                      :disabled="formReadOnly"
                      :input-props="groupFieldAriaProps('recipient-group', binding.bindingId)"
                      :placeholder="tx('请选择接收组', 'Choose a group')"
                    />
                  </NFormItem>
                  <div v-if="groupLoadFailed" class="target-hint">
                    {{ tx('接收组加载失败。', 'Could not load groups.') }}
                    <NButton text type="primary" @click="loadRecipientGroups(true)">{{ tx('重试', 'Retry') }}</NButton>
                  </div>
                  <p v-else-if="!groupsLoading && !recipientGroups.length" class="target-hint">
                    {{ tx('暂无接收组，可在「接收对象」中创建。', 'Create a group under Recipients first.') }}
                  </p>
                </div>
                <div v-else>
                  <NAlert v-if="isUnsupportedMemberTarget(binding)" type="warning">
                    {{
                      tx(
                        '当前成员接收方式不可用，请重新选择收件人。',
                        'This member contact is unsupported. Choose a new recipient.'
                      )
                    }}
                  </NAlert>
                  <NFormItem :label="tx('接收成员（可多选）', 'Members (multiple)')">
                    <NSelect
                      :value="selectedMembers(binding)"
                      multiple
                      :options="memberOptions"
                      :loading="memberLoading"
                      :disabled="formReadOnly"
                      filterable
                      remote
                      clearable
                      :placeholder="tx('输入姓名搜索平台成员', 'Search members by name')"
                      :aria-label="tx('成员', 'Member')"
                      :input-props="groupFieldAriaProps('member', binding.bindingId)"
                      @update:value="value => updateMembers(binding, value)"
                      @search="searchMembers"
                      @focus="searchMembers()"
                    />
                  </NFormItem>
                  <div v-if="memberError" class="target-hint">
                    {{ memberError }}
                    <NButton text type="primary" @click="searchMembers()">
                      {{ tx('重试读取成员', 'Retry member lookup') }}
                    </NButton>
                  </div>
                  <p v-else-if="!isAppInstance(binding)" class="target-hint">
                    {{
                      instanceOf(binding)?.channel === 'email'
                        ? tx('发送至成员资料中登记的邮箱。', 'Uses each member’s registered email.')
                        : tx('发送至成员资料中登记的手机号。', 'Uses each member’s registered phone number.')
                    }}
                  </p>
                </div>
              </template>
              <div v-if="isAppInstance(binding)">
                <p v-if="isAppAlarmPreset(binding)" class="target-hint">
                  {{
                    tx(
                      '发送告警标题和详情至所选成员的全部有效手机。',
                      'Sends alert details to all active phones of the selected members.'
                    )
                  }}
                </p>
                <NButton v-else :disabled="formReadOnly" @click="useAppAlarm(binding)">
                  {{ tx('使用 App 告警模板', 'Use App alert template') }}
                </NButton>
              </div>
              <PolicyMessage
                v-if="!isAppAlarmPreset(binding)"
                :key="binding.instanceId"
                v-model="binding.contentBinding"
                v-model:rows="templateMappings[binding.bindingId]"
                :channel="instanceOf(binding)!.channel"
                :modes="contentModes(binding)"
                :codes="smsTemplates(binding)"
                :legacy="legacySms(binding)"
                :disabled="formReadOnly"
                :field="name => groupFieldAriaProps(name, binding.bindingId)"
                @template-changed="recheckSmsTemplate(binding)"
              />
            </div>
            <div v-else class="empty-channel-hint">
              {{ tx('请选择通知渠道。', 'Choose a channel.') }}
            </div>
            <NAlert
              v-if="bindingErrors[binding.bindingId]"
              :id="`${groupFieldId(bindingErrorFields[binding.bindingId], binding.bindingId)}-error`"
              type="error"
              role="alert"
            >
              {{ bindingErrors[binding.bindingId] }}
            </NAlert>
          </NCard>
          <NButton dashed :disabled="formReadOnly" @click="addBinding">
            {{ tx('添加发送项', 'Add binding') }}
          </NButton>
          <details v-if="bindings.some(binding => binding.instanceId)" class="policy-preview">
            <summary>{{ tx('查看发送预览', 'Preview delivery') }}</summary>
            <pre class="whitespace-pre-wrap break-words text-sm leading-relaxed">{{ previewText || '—' }}</pre>
          </details>
          <NAlert v-if="errorText" type="error" class="mt-12px">{{ errorText }}</NAlert>
          <NButton v-if="versionConflict" class="mt-12px" @click="reloadConflictedGroup">
            {{ tx('刷新方案后重新确认', 'Refresh this group and review again') }}
          </NButton>
        </NForm>
      </div>
      <template #footer>
        <div class="flex justify-end gap-8px mt-16px">
          <NButton :disabled="Boolean(pendingSave)" @click="closeEditor">
            {{ editorMode === 'view' ? tx('关闭', 'Close') : tx('取消', 'Cancel') }}
          </NButton>
          <NButton
            v-if="editorMode !== 'view'"
            type="primary"
            :loading="saving"
            :disabled="!capabilities.canManage || blocked"
            @click="saveGroup"
          >
            {{ pendingSave ? tx('重试', 'Retry same request') : tx('保存', 'Save') }}
          </NButton>
        </div>
      </template>
    </NModal>
  </NCard>
</template>

<style scoped>
.policy-create-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
}
.policy-create-actions > button {
  flex: 1 0 150px;
  min-width: max-content;
}
.policy-editor-scroll {
  max-height: min(65vh, 650px);
  overflow-y: auto;
  padding-right: 8px;
}
.policy-form :deep(.n-form-item) {
  margin-bottom: 16px;
}
.policy-form :deep(.n-form-item-label) {
  padding-bottom: 6px;
}
.policy-section-title {
  font-size: 14px;
  font-weight: 600;
  margin: 8px 0 12px;
}
.delivery-card {
  border-radius: var(--tp-panel-radius);
}
.delivery-fields {
  --delivery-primary: rgb(var(--primary-color, 88 92 248));
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 12px;
  padding-bottom: 4px;
}
.policy-form .delivery-fields :deep(.n-form-item) {
  margin-bottom: 0;
}
.target-hint {
  font-size: 13px;
  margin: 6px 0 0;
  opacity: 0.8;
}
.empty-channel-hint {
  color: var(--n-text-color);
  opacity: 0.6;
  padding: 0 0 8px;
  font-size: 13px;
}
.policy-preview {
  margin-top: 16px;
  padding: 12px;
  border-radius: var(--tp-control-radius);
  background: var(--tp-subtle);
}
.policy-preview summary {
  cursor: pointer;
  font-size: 13px;
}
</style>
