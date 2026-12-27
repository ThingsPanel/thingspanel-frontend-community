<script setup lang="tsx">
import { useRoute } from 'vue-router'
import { createReusableTemplate } from '@vueuse/core'
import { matchesResourceName } from '@/views/apply/plugin/hub-query'
import PluginTile from '@/components/PluginTile.vue'
import { tableThemeOverrides } from '@/utils/table-theme'
import HubCards from '@/components/HubCards.vue'
import CardGrid from '@/components/card-grid/index.vue'
import { NTable, NEmpty } from 'naive-ui'
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { DataTableColumns } from 'naive-ui'
import { NButton, NSpace, NTag } from 'naive-ui'
import { useAuthStore } from '@/store/modules/auth'
import {
  getNotificationUiCapabilities,
  invalidateNotificationSession,
  NotificationClientError,
  NotificationServiceUnavailableError,
  NotificationSessionChangedError,
  notificationV2,
  parseNotificationIdentityFields,
  registerNotificationSessionCleanup,
  resolveNotificationPluginOrigin,
  type NotificationPlugin
} from '@/service/api/notification-v2'
import type * as NotificationV2 from '@/service/api/notification-v2.types'
import dayjs from 'dayjs'
import { useNotificationTenants } from '@/views/management/notification/tenant-directory'

import {
  aliyunVoice,
  aliyunSms,
  dingTalk,
  weCom,
  builtInPlugins,
  currentInstallationStage,
  type NotificationCatalogEntry
} from '@/service/api/notification-kit'
import { notificationCatalog } from './notification-catalog'
import { buildPluginMarketUrl } from '@/views/resource-hub/dashboard/external-market'
import ProviderSettings from './ProviderSettings.vue'

const props = defineProps<{
  configId?: string
  keyword?: string
  channelOverview?: boolean
  grid?: boolean
  hubMode?: 'local' | 'available'
}>()
const route = useRoute()
const setupPlugin = ref('')
const emit = defineEmits<{ configure: [id: string] }>()
const tenantDirectory = useNotificationTenants()
const { tenants: tenantOptions, byId: tenantsById, loading: tenantsLoading, failed: tenantsFailed } = tenantDirectory
const auth = useAuthStore()
const { locale } = useI18n()
const tx = (zh: string, en: string) => (locale.value.toLowerCase().startsWith('zh') ? zh : en)
function notificationErrorMessage(error: unknown, zhFallback: string, enFallback: string) {
  if (error instanceof NotificationServiceUnavailableError)
    return tx('通知服务暂不可用，请稍后重试。', 'The notification service is temporarily unavailable. Try again later.')
  return error instanceof Error ? error.message : tx(zhFallback, enFallback)
}
const capabilities = computed(() => getNotificationUiCapabilities())
const rows = ref<NotificationPlugin[]>([])
const visibleRows = computed(() =>
  rows.value.filter(item =>
    matchesResourceName(props.keyword, pluginName(item.pluginId, item.manifest.name), item.manifest.name, item.pluginId)
  )
)
const directoryLoaded = ref(false)
const expectedPlugin = ref('')
const officialPlugins = computed(() => [
  { id: 'thingspanel.smtp', label: tx('邮箱通知', 'Email notifications') },
  { id: 'thingspanel.legacywebhook', label: 'Webhook' },
  { id: 'thingspanel.unipush', label: tx('App 推送', 'App push') }
])
const releases = ref<NotificationCatalogEntry[]>([])
const releaseVersion = ref('')
const catalogError = ref('')
const installing = ref(false)
const catalog = computed(() => [
  ...releases.value
    .filter((item, index, all) => all.findIndex(other => other.pluginId === item.pluginId) === index)
    .map(item => ({ id: item.pluginId, label: item.name })),
  ...officialPlugins.value,
  { id: dingTalk.pluginId, label: tx('钉钉群机器人', 'DingTalk group bot') },
  { id: weCom.pluginId, label: tx('企业微信群机器人', 'WeCom group bot') },
  { id: aliyunSms.pluginId, label: tx('阿里云短信', 'Alibaba Cloud SMS') },
  { id: aliyunVoice.pluginId, label: tx('阿里云语音', 'Alibaba Cloud Voice') }
])
const detailsId = ref('')
const genericRelease = computed(() =>
  releases.value.find(
    item => item.pluginId === detailsId.value && (!releaseVersion.value || item.pluginVersion === releaseVersion.value)
  )
)
watch(detailsId, () => {
  releaseVersion.value = ''
})
const details = computed(() =>
  genericRelease.value
    ? {
        id: genericRelease.value.pluginId,
        summary: genericRelease.value.summary,
        steps: genericRelease.value.instructions,
        repo: ''
      }
    : notificationCatalog(tx).find(item => item.id === detailsId.value)
)
const detailsMarketUrl = computed(() =>
  buildPluginMarketUrl(
    'notification',
    detailsId.value,
    import.meta.env.VITE_MARKET_URL,
    window.location.origin,
    import.meta.env.VITE_BASE_URL
  )
)
const localPlugin = computed(() => rows.value.find(row => row.pluginId === detailsId.value))
const availableVersion = computed(
  () =>
    genericRelease.value?.pluginVersion ||
    (detailsId.value === weCom.pluginId
      ? weCom.pluginVersion
      : detailsId.value === aliyunVoice.pluginId
        ? aliyunVoice.pluginVersion
        : detailsId.value === aliyunSms.pluginId
          ? aliyunSms.pluginVersion
          : detailsId.value === dingTalk.pluginId
            ? dingTalk.pluginVersion
            : '')
)
const upgradeSMS = (row: NotificationPlugin) => row.pluginId === aliyunSms.pluginId && row.pluginVersion === '1.0.1'
function configureDetails() {
  emit('configure', detailsId.value)
  detailsId.value = ''
}
async function installFromDetails() {
  const id = detailsId.value
  if (genericRelease.value) {
    await manageGeneric(genericRelease.value)
    return
  }
  detailsId.value = ''
  if (id === aliyunVoice.pluginId) await installAliyunVoice()
  else if (id === aliyunSms.pluginId) await installAliyunSms()
  else if (id === dingTalk.pluginId) await installDingTalk()
  else if (id === weCom.pluginId) await installWeCom()
  else openRegistration(id)
}
const installationStage = ref('')
let progressGeneration = 0
let progressTimer: ReturnType<typeof setTimeout> | undefined
function stopInstallationProgress() {
  progressGeneration++
  clearTimeout(progressTimer)
  installationStage.value = ''
}
onBeforeUnmount(stopInstallationProgress)
function pollInstallation(entry: NotificationCatalogEntry, startedAt: number) {
  const generation = ++progressGeneration
  const poll = async () => {
    try {
      const response = await notificationV2.installationProgress()
      if (generation !== progressGeneration) return
      const stage = currentInstallationStage(response.data, entry, startedAt)
      const labels: Record<string, [string, string]> = {
        verifying: ['正在下载并验证签名', 'Downloading and verifying signatures'],
        starting: ['正在启动插件', 'Starting plugin'],
        routed: ['路由已就绪，等待本地登记确认', 'Route ready; awaiting local registration'],
        removing: ['正在卸载插件', 'Removing plugin'],
        removed: ['运行程序已移除，等待本地登记确认', 'Runtime removed; awaiting local registration'],
        failed: ['运行步骤失败，等待操作结果', 'Runtime step failed; awaiting operation result'],
        interrupted: ['运行步骤中断，等待操作结果', 'Runtime step interrupted; awaiting operation result']
      }
      if (stage) installationStage.value = tx(...labels[stage])
    } catch {
      /* Progress is advisory; the original operation owns the result. */
    }
    if (generation === progressGeneration) progressTimer = setTimeout(() => void poll(), 1000)
  }
  void poll()
}
function catalogRelease(id: string) {
  return releases.value.find(item => item.pluginId === id)
}
function installAvailable(id: string) {
  const entry = catalogRelease(id)
  if (entry) return manageGeneric(entry)
  openRegistration(id)
}
async function manageGeneric(entry: NotificationCatalogEntry, uninstall = false) {
  if (installing.value || !capabilities.value.canManagePlugins || (!uninstall && entry.disabled)) return
  if (
    uninstall &&
    !window.confirm(
      tx(
        '卸载前请停用账号、撤销授权并解除策略绑定。确认卸载？',
        'Disable accounts, revoke grants and remove policy bindings before uninstalling. Continue?'
      )
    )
  )
    return
  installing.value = true
  errorText.value = pageSuccessText.value = ''
  const operationGeneration = viewGeneration.value
  pollInstallation(entry, Date.now())
  try {
    await notificationV2.installPlugin(entry.pluginId, entry.pluginVersion, uninstall)
    if (operationGeneration !== viewGeneration.value) return
    pageSuccessText.value = tx('操作已完成，请检查本地插件状态。', 'Operation completed. Check local plugin status.')
    detailsId.value = ''
    await load()
  } catch (error) {
    if (operationGeneration !== viewGeneration.value || error instanceof NotificationSessionChangedError) return
    errorText.value =
      notificationErrorMessage(
        error,
        '操作结果未确认，请刷新本地插件检查；不会自动重试。',
        'Result unconfirmed. Refresh local plugins to check; no automatic retry.'
      ) +
      tx(
        ' 如请求超时，请刷新本地插件检查最终状态。',
        ' If the request timed out, refresh local plugins to check the final state.'
      )
  } finally {
    stopInstallationProgress()
    installing.value = false
  }
}
async function installWeCom() {
  if (installing.value || !capabilities.value.canManagePlugins) return
  const generation = viewGeneration.value
  installing.value = true
  errorText.value = pageSuccessText.value = ''
  try {
    await notificationV2.installWeCom()
    if (generation !== viewGeneration.value) return
    pageSuccessText.value = tx(
      '企业微信已登记。租户管理员可在通知中心添加渠道。',
      'WeCom registered. Tenant administrators can add channels in Notification Center.'
    )
    await load()
  } catch (error) {
    if (generation === viewGeneration.value && !(error instanceof NotificationSessionChangedError))
      errorText.value = notificationErrorMessage(error, '安装失败，请重试。', 'Installation failed. Retry.')
  } finally {
    installing.value = false
  }
}
async function installDingTalk() {
  if (installing.value || !capabilities.value.canManagePlugins) return
  const generation = viewGeneration.value
  installing.value = true
  errorText.value = pageSuccessText.value = ''
  try {
    await notificationV2.installDingTalk()
    if (generation !== viewGeneration.value) return
    pageSuccessText.value = tx(
      '钉钉已登记。租户管理员可在通知中心添加渠道。',
      'DingTalk registered. Tenant administrators can add channels in Notification Center.'
    )
    await load()
  } catch (error) {
    if (generation === viewGeneration.value && !(error instanceof NotificationSessionChangedError))
      errorText.value = notificationErrorMessage(error, '安装失败，请重试。', 'Installation failed. Retry.')
  } finally {
    installing.value = false
  }
}
async function installAliyunSms() {
  if (installing.value || !capabilities.value.canManagePlugins) return
  const generation = viewGeneration.value
  installing.value = true
  errorText.value = pageSuccessText.value = ''
  try {
    await notificationV2.installAliyunSms()
    if (generation !== viewGeneration.value) return
    pageSuccessText.value = tx(
      '阿里云短信已登记。租户管理员可在通知中心添加渠道。',
      'Alibaba Cloud SMS registered. Tenant administrators can add channels in Notification Center.'
    )
    await load()
  } catch (error) {
    if (generation === viewGeneration.value && !(error instanceof NotificationSessionChangedError))
      errorText.value = notificationErrorMessage(error, '安装失败，请重试。', 'Installation failed. Retry.')
  } finally {
    installing.value = false
  }
}
async function installAliyunVoice() {
  if (installing.value || !capabilities.value.canManagePlugins) return
  const generation = viewGeneration.value
  installing.value = true
  errorText.value = pageSuccessText.value = ''
  try {
    await notificationV2.installAliyunVoice()
    if (generation !== viewGeneration.value) return
    pageSuccessText.value = tx(
      '阿里云语音已登记。租户管理员可在通知中心添加渠道。',
      'Alibaba Cloud Voice registered. Tenant administrators can add channels in Notification Center.'
    )
    await load()
  } catch (error) {
    if (generation === viewGeneration.value && !(error instanceof NotificationSessionChangedError))
      errorText.value = notificationErrorMessage(error, '安装失败，请重试。', 'Installation failed. Retry.')
  } finally {
    installing.value = false
  }
}
const uninstalling = ref(false)
async function uninstallDingTalk(row: NotificationPlugin) {
  if (
    row.pluginId !== dingTalk.pluginId ||
    row.pluginVersion !== dingTalk.pluginVersion ||
    uninstalling.value ||
    !capabilities.value.canManagePlugins
  )
    return
  pageSuccessText.value = errorText.value = ''
  if (row.enabled) {
    errorText.value = tx('请先停用钉钉群机器人，再卸载。', 'Disable the DingTalk bot before uninstalling.')
    return
  }
  if (
    !window.confirm(
      tx(
        '卸载钉钉群机器人会删除已停用的渠道账号。确认卸载？',
        'Uninstall DingTalk and remove disabled channel accounts?'
      )
    )
  )
    return
  const generation = viewGeneration.value
  uninstalling.value = true
  try {
    await notificationV2.uninstallDingTalk()
    if (generation !== viewGeneration.value) return
    pageSuccessText.value = tx('钉钉群机器人已卸载。', 'DingTalk uninstalled.')
    await load()
  } catch (error) {
    if (generation !== viewGeneration.value || error instanceof NotificationSessionChangedError) return
    const hints: Record<string, string> = {
      plugin_enabled: tx('请先停用钉钉群机器人，再卸载。', 'Disable the DingTalk bot before uninstalling.'),
      plugin_active_instances: tx(
        '请先停用各租户的钉钉渠道账号，再卸载。',
        'Disable all DingTalk channel accounts first.'
      ),
      plugin_active_grants: tx('请先撤销各租户的钉钉授权，再卸载。', 'Revoke all tenant grants first.'),
      plugin_in_use: tx(
        '请解除通知策略中的钉钉账号绑定，等待发送完成后再卸载。',
        'Remove policy bindings and wait for pending sends to finish.'
      )
    }
    const reason = error instanceof NotificationClientError ? (error.details as { reason?: string })?.reason : undefined
    errorText.value =
      (reason && hints[reason]) ||
      tx('卸载未确认，请刷新插件列表后重试。', 'Uninstall not confirmed. Refresh the plugin list before retrying.')
  } finally {
    uninstalling.value = false
  }
}
async function uninstallWeCom(row: NotificationPlugin) {
  if (
    row.pluginId !== weCom.pluginId ||
    row.pluginVersion !== weCom.pluginVersion ||
    uninstalling.value ||
    !capabilities.value.canManagePlugins
  )
    return
  pageSuccessText.value = errorText.value = ''
  if (row.enabled) {
    errorText.value = tx('请先停用企业微信群机器人，再卸载。', 'Disable the WeCom bot before uninstalling.')
    return
  }
  if (
    !window.confirm(
      tx(
        '卸载企业微信群机器人会删除已停用的渠道账号。确认卸载？',
        'Uninstall WeCom and remove disabled channel accounts?'
      )
    )
  )
    return
  const generation = viewGeneration.value
  uninstalling.value = true
  try {
    await notificationV2.uninstallWeCom()
    if (generation !== viewGeneration.value) return
    pageSuccessText.value = tx('企业微信群机器人已卸载。', 'WeCom uninstalled.')
    await load()
  } catch (error) {
    if (generation !== viewGeneration.value || error instanceof NotificationSessionChangedError) return
    const hints: Record<string, string> = {
      plugin_enabled: tx('请先停用企业微信群机器人，再卸载。', 'Disable the WeCom bot before uninstalling.'),
      plugin_active_instances: tx(
        '请先停用各租户的企业微信渠道账号，再卸载。',
        'Disable all WeCom channel accounts first.'
      ),
      plugin_active_grants: tx('请先撤销各租户的企业微信授权，再卸载。', 'Revoke all tenant grants first.'),
      plugin_in_use: tx(
        '请解除通知策略中的企业微信账号绑定，等待发送完成后再卸载。',
        'Remove policy bindings and wait for pending sends to finish.'
      )
    }
    const reason = error instanceof NotificationClientError ? (error.details as { reason?: string })?.reason : undefined
    errorText.value =
      (reason && hints[reason]) ||
      tx('卸载未确认，请刷新插件列表后重试。', 'Uninstall not confirmed. Refresh the plugin list before retrying.')
  } finally {
    uninstalling.value = false
  }
}
async function uninstallAliyun(row: NotificationPlugin) {
  const voice = row.pluginId === aliyunVoice.pluginId
  const selected = voice ? aliyunVoice : aliyunSms
  if (
    row.pluginId !== selected.pluginId ||
    (row.pluginVersion !== selected.pluginVersion && !upgradeSMS(row)) ||
    uninstalling.value ||
    !capabilities.value.canManagePlugins
  )
    return
  pageSuccessText.value = errorText.value = ''
  if (row.enabled) {
    errorText.value = tx('请先停用该插件，再卸载。', 'Disable this plugin before uninstalling.')
    return
  }
  if (
    !window.confirm(
      tx(
        '卸载该插件会删除已停用的通知渠道账号。确认卸载？',
        'Uninstall this plugin and remove disabled notification accounts?'
      )
    )
  )
    return
  const generation = viewGeneration.value
  uninstalling.value = true
  try {
    await notificationV2.uninstallAliyun(row.pluginVersion, voice)
    if (generation !== viewGeneration.value) return
    pageSuccessText.value = tx('插件已卸载。', 'Plugin uninstalled.')
    await load()
  } catch (error) {
    if (generation !== viewGeneration.value || error instanceof NotificationSessionChangedError) return
    const hints: Record<string, string> = {
      plugin_enabled: tx('请先停用该插件，再卸载。', 'Disable this plugin before uninstalling.'),
      plugin_active_instances: tx(
        '请先停用各租户的通知渠道账号，再卸载。',
        'Disable all notification channel accounts first.'
      ),
      plugin_active_grants: tx('请先撤销各租户的该插件授权，再卸载。', 'Revoke all tenant grants first.'),
      plugin_in_use: tx(
        '请先解除通知策略中的通知账号绑定，等待发送完成后再卸载。',
        'Remove policy bindings and wait for pending sends to finish.'
      )
    }
    const reason = error instanceof NotificationClientError ? (error.details as { reason?: string })?.reason : undefined
    errorText.value =
      (reason && hints[reason]) ||
      tx('卸载未确认，请刷新插件列表后重试。', 'Uninstall not confirmed. Refresh the plugin list before retrying.')
  } finally {
    uninstalling.value = false
  }
}
function healthLabel(health: NotificationPlugin['health']) {
  if (health === 'unconfigured') return tx('待配置', 'Configuration required')
  if (health === 'healthy') return tx('正常', 'Healthy')
  if (health === 'unhealthy') return tx('异常', 'Unhealthy')
  return tx('暂无检测结果', 'No check result')
}
function pluginName(id: string, name: string) {
  return catalog.value.find(plugin => plugin.id === id)?.label ?? name
}
const missingPlugins = computed(() =>
  catalog.value.filter(
    plugin =>
      (props.hubMode ||
        ![dingTalk.pluginId, weCom.pluginId, aliyunSms.pluginId, aliyunVoice.pluginId].includes(
          plugin.id as typeof dingTalk.pluginId
        )) &&
      !rows.value.some(row => row.pluginId === plugin.id)
  )
)
function openRegistration(id = '') {
  clearDraft()
  expectedPlugin.value = id
  modal.value = true
}
const loading = ref(false)
const modal = ref(false)
const reading = ref(false)
const saving = ref(false)
const errorText = ref('')
const successText = ref('')
const pageSuccessText = ref('')
const manifest = ref<NotificationPlugin['manifest'] | null>(null)
const manifestDigest = ref('')
const registrationKey = ref('')
const registrationBody = ref<NotificationV2.PluginRegistration | null>(null)
const form = reactive({ origin: '', authSecret: '' })
const viewGeneration = ref(0)
const grantDrawer = ref(false)
const grantPlugin = ref<NotificationPlugin | null>(null)
const grantRows = ref<NotificationV2.PluginGrantView[]>([])
const grantPage = ref(1)
const grantTotal = ref(0)
const grantLoading = ref(false)
const grantSaving = ref(false)
const grantError = ref('')
const grantSuccess = ref('')
const targetTenantId = ref<string | null>(null)
const grantLookupLoading = ref(false)
let grantLookupVersion = 0
const pendingGrant = ref<{ key: string; body: NotificationV2.PluginGrantUpdate } | null>(null)
const grantGeneration = ref(0)
const grantController = ref<AbortController | null>(null)
const grantPageSize = 20

function clearDraft() {
  form.origin = ''
  form.authSecret = ''
  manifest.value = null
  manifestDigest.value = ''
  registrationKey.value = ''
  registrationBody.value = null
  errorText.value = ''
  successText.value = ''
  modal.value = false
}

function clearGrantState() {
  grantController.value?.abort()
  grantController.value = null
  grantRows.value = []
  grantTotal.value = 0
  grantPage.value = 1
  grantDrawer.value = false
  grantPlugin.value = null
  targetTenantId.value = ''
  pendingGrant.value = null
  grantError.value = ''
  grantSuccess.value = ''
  grantSaving.value = false
  grantLookupLoading.value = false
  grantLookupVersion++
  grantGeneration.value += 1
}

const unregisterCleanup = registerNotificationSessionCleanup(() => {
  stopInstallationProgress()
  setupPlugin.value = ''
  rows.value = []
  directoryLoaded.value = false
  clearDraft()
  clearGrantState()
  pageSuccessText.value = ''
  viewGeneration.value += 1
})

watch(
  () => [auth.token, auth.userInfo.tenant_id, auth.userInfo.id, auth.userInfo.userId],
  () => invalidateNotificationSession()
)
watch(
  () => [form.origin, form.authSecret],
  (next, previous) => {
    if (manifest.value && !registrationKey.value && (next[0] !== previous[0] || next[1] !== previous[1])) {
      manifest.value = null
      manifestDigest.value = ''
      successText.value = ''
    }
  }
)
onBeforeUnmount(unregisterCleanup)
onBeforeUnmount(() => grantController.value?.abort())

async function load() {
  const generation = ++viewGeneration.value
  loading.value = true
  directoryLoaded.value = false
  try {
    try {
      releases.value = (await notificationV2.listCatalog()).data.items
      catalogError.value = ''
    } catch {
      catalogError.value = tx(
        '无法获取通知插件列表，暂时无法在线安装新插件。已安装的插件仍可使用。请检查插件管理服务和外网连接后重试。',
        'Cannot load new notification plugins. Installed plugins remain available. Check the plugin manager and internet connection, then retry.'
      )
    }
    const response = await notificationV2.listPlugins()
    if (generation === viewGeneration.value) {
      rows.value = response.data.items
      directoryLoaded.value = true
      const requested = route?.query.plugin
      if (typeof requested === 'string' && catalog.value.some(item => item.id === requested))
        detailsId.value = requested
    }
  } catch (error) {
    if (generation === viewGeneration.value)
      errorText.value = notificationErrorMessage(error, '无法读取通知插件。', 'Could not load notification plugins.')
  } finally {
    if (generation === viewGeneration.value) loading.value = false
  }
}

function grantErrorMessage(error: unknown, context: 'load' | 'save') {
  if (error instanceof NotificationSessionChangedError) return ''
  const status = error instanceof NotificationClientError ? error.httpStatus : null
  if (status === 401) return tx('登录状态已失效，请重新登录。', 'Your session has expired. Sign in again.')
  if (status === 403)
    return tx(
      '只有平台系统管理员可以管理跨租户插件授权。',
      'Only a platform SYS_ADMIN can manage tenant plugin grants.'
    )
  if (status === 404) {
    return context === 'save'
      ? tx(
          '未找到目标租户或插件登记；本次授权没有确认成功。',
          'The target tenant or plugin registration was not found; this grant was not confirmed.'
        )
      : tx(
          '未找到插件登记；无法读取其租户授权。',
          'The plugin registration was not found; its grants could not be loaded.'
        )
  }
  if (status === 409)
    return tx('授权状态已更新，请确认后重试。', 'Access changed. Review the updated state and try again.')
  if (status === 503) {
    return context === 'save'
      ? tx('授权结果暂未确认，请点击重试。', 'The access change is not confirmed yet. Please retry.')
      : tx(
          '当前无法确认授权列表，可能是租户目录或通知服务不可用。请稍后刷新。',
          'The grant list cannot be confirmed. The tenant directory or notification service may be unavailable; refresh later.'
        )
  }
  return context === 'save'
    ? tx('授权结果暂未确认，请点击重试。', 'The access change is not confirmed yet. Please retry.')
    : tx('无法确认当前授权状态，请稍后刷新。', 'The current grant state could not be confirmed. Refresh later.')
}

async function loadGrantPage() {
  const plugin = grantPlugin.value
  if (!plugin) return
  const generation = ++grantGeneration.value
  grantController.value?.abort()
  const controller = new AbortController()
  grantController.value = controller
  grantLoading.value = true
  grantError.value = ''
  try {
    const response = await notificationV2.listPluginGrants(
      { pluginRegistrationId: plugin.id, page: grantPage.value, pageSize: grantPageSize },
      controller.signal
    )
    if (generation !== grantGeneration.value) return
    grantRows.value = response.data.items
    grantTotal.value = response.data.total
  } catch (error) {
    if (generation !== grantGeneration.value || controller.signal.aborted) return
    grantError.value = grantErrorMessage(error, 'load')
  } finally {
    if (generation === grantGeneration.value) grantLoading.value = false
  }
}

function openGrantDrawer(plugin: NotificationPlugin) {
  grantPlugin.value = plugin
  grantPage.value = 1
  grantRows.value = []
  grantTotal.value = 0
  targetTenantId.value = ''
  pendingGrant.value = null
  grantSuccess.value = ''
  grantDrawer.value = !props.configId
  void tenantDirectory.load()
  void loadGrantPage()
}

function buildGrantUpdate(
  tenantId: string,
  enabled: boolean,
  expectedVersion: number
): NotificationV2.PluginGrantUpdate {
  const plugin = grantPlugin.value
  if (!plugin) throw new Error(tx('请先选择插件。', 'Select a plugin first.'))
  if (!tenantId.trim() || tenantId.length > 128) {
    throw new Error(tx('请输入 1 到 128 个字符的目标租户 ID。', 'Enter a target tenant ID from 1 to 128 characters.'))
  }
  return {
    pluginRegistrationId: plugin.id,
    tenantId,
    enabled,
    expectedVersion
  }
}

async function saveGrant(body?: NotificationV2.PluginGrantUpdate) {
  if (!capabilities.value.canManagePlugins || grantSaving.value) return
  grantError.value = ''
  grantSuccess.value = ''
  if (!pendingGrant.value && body) {
    pendingGrant.value = { key: notificationV2.createIdempotencyKey(), body: structuredClone(body) }
  }
  const pending = pendingGrant.value
  if (!pending) return
  const pluginId = grantPlugin.value?.id
  const sessionGeneration = viewGeneration.value
  grantSaving.value = true
  try {
    await notificationV2.setPluginGrant(pending.body, pending.key)
    if (sessionGeneration !== viewGeneration.value || pluginId !== grantPlugin.value?.id) return
    pendingGrant.value = null
    targetTenantId.value = ''
    grantSuccess.value = tx('授权状态已更新。', 'The grant state was updated.')
    await loadGrantPage()
  } catch (error) {
    if (sessionGeneration !== viewGeneration.value || pluginId !== grantPlugin.value?.id) return
    if (error instanceof NotificationSessionChangedError) return
    if (error instanceof NotificationClientError && error.outcomeUncertain) {
      grantError.value = grantErrorMessage(error, 'save')
    } else {
      pendingGrant.value = null
      if (error instanceof NotificationClientError && error.httpStatus === 409) {
        await loadGrantPage()
        grantError.value = grantError.value
          ? tx(
              '授权版本冲突，且刷新列表失败；当前状态无法确认。请稍后重新打开。',
              'The grant version conflicted and the list could not be refreshed; the current state is unconfirmed. Reopen later.'
            )
          : tx('授权状态已更新，请确认后重试。', 'Access changed. Review the updated state and try again.')
      } else {
        grantError.value = grantErrorMessage(error, 'save')
      }
    }
  } finally {
    if (sessionGeneration === viewGeneration.value && pluginId === grantPlugin.value?.id) grantSaving.value = false
  }
}

async function restrictTenant() {
  if (!grantPlugin.value || pendingGrant.value || grantLookupLoading.value || grantSaving.value) return
  const tenantId = targetTenantId.value
  if (!tenantId || !tenantsById.value.has(tenantId) || tenantsById.value.get(tenantId)?.disabled) return
  const pluginId = grantPlugin.value.id
  const generation = grantGeneration.value
  const lookupVersion = ++grantLookupVersion
  grantLookupLoading.value = true
  grantError.value = ''
  try {
    // Grants are paginated. Resolve the selected tenant across all pages before
    // creating/re-enabling; never assume it is new based on the visible page.
    let existing: NotificationV2.PluginGrantView | undefined
    for (let page = 1; ; page++) {
      const { data } = await notificationV2.listPluginGrants({ pluginRegistrationId: pluginId, page, pageSize: 100 })
      if (generation !== grantGeneration.value || targetTenantId.value !== tenantId) return
      existing = data.items.find(row => row.tenantId === tenantId)
      if (existing || page * data.pageSize >= data.total) break
      if (!data.items.length) throw new Error('Incomplete grant list')
    }
    if (existing?.enabled === false) {
      grantSuccess.value = tx('该租户已被限制。', 'Access is already restricted.')
      return
    }
    if (
      window.confirm(
        tx(
          '限制后，该租户使用此插件的通知将停止发送。确认限制？',
          'Block this tenant? Notifications using this plugin will stop.'
        )
      )
    )
      await saveGrant(buildGrantUpdate(tenantId, false, existing?.version ?? 0))
  } catch (error) {
    if (generation === grantGeneration.value) grantError.value = grantErrorMessage(error, 'load')
  } finally {
    if (lookupVersion === grantLookupVersion) grantLookupLoading.value = false
  }
}

function changeGrantPage(page: number) {
  grantPage.value = page
  void loadGrantPage()
}

const grantColumns: DataTableColumns<NotificationV2.PluginGrantView> = [
  {
    title: tx('租户', 'Tenant'),
    key: 'tenantId',
    minWidth: 220,
    render: row => tenantsById.value.get(row.tenantId)?.label || row.tenantId
  },
  {
    title: tx('使用权限', 'Access'),
    key: 'enabled',
    width: 90,
    render: row => (row.enabled ? tx('可使用', 'Allowed') : tx('已限制', 'Restricted'))
  },
  {
    title: tx('更新时间', 'Updated'),
    key: 'updatedAt',
    width: 170,
    render: row => (dayjs(row.updatedAt).isValid() ? dayjs(row.updatedAt).format('YYYY-MM-DD HH:mm') : '—')
  },
  {
    title: tx('操作', 'Actions'),
    key: 'actions',
    width: 200,
    render: row => (
      <NSpace>
        <NButton
          size="small"
          disabled={Boolean(pendingGrant.value) || grantSaving.value || !capabilities.value.canManagePlugins}
          onClick={() => {
            try {
              if (
                !row.enabled ||
                window.confirm(
                  tx(
                    '限制后，该租户使用此插件的通知将停止发送。确认限制？',
                    'Block this tenant? Notifications using this plugin will stop.'
                  )
                )
              )
                void saveGrant(buildGrantUpdate(row.tenantId, !row.enabled, row.version))
            } catch (error) {
              grantError.value =
                error instanceof Error ? error.message : tx('授权请求无效。', 'The grant request is invalid.')
            }
          }}
        >
          {row.enabled ? tx('限制使用', 'Restrict') : tx('恢复使用', 'Restore')}
        </NButton>
      </NSpace>
    )
  }
]

function parseManifest(raw: unknown): NotificationPlugin['manifest'] {
  if (!raw || typeof raw !== 'object') throw new Error(tx('清单格式无效。', 'The manifest format is invalid.'))
  const value = raw as Record<string, any>
  if (value.api_version !== '1.0')
    throw new Error(tx('插件协议版本不兼容。', 'The plugin protocol version is incompatible.'))
  const required = [
    'plugin_id',
    'name',
    'plugin_version',
    'channels',
    'content_modes',
    'config_schema',
    'recipient_schema',
    'secret_fields',
    'capabilities'
  ]
  if (required.some(key => !(key in value)))
    throw new Error(tx('清单缺少必需字段。', 'The manifest is missing required fields.'))
  if (!Array.isArray(value.channels) || !Array.isArray(value.content_modes) || !Array.isArray(value.secret_fields)) {
    throw new Error(tx('清单能力字段格式无效。', 'The manifest capability fields are invalid.'))
  }
  const identityFields = parseNotificationIdentityFields(value.identity_fields)
  if (
    !value.config_schema ||
    value.config_schema.type !== 'object' ||
    !value.recipient_schema ||
    value.recipient_schema.type !== 'object'
  ) {
    throw new Error(tx('插件只支持 object 根配置 schema。', 'The plugin must provide object root schemas.'))
  }
  const properties = value.config_schema.properties || {}
  if (value.secret_fields.some((field: string) => !(field in properties))) {
    throw new Error(
      tx('秘密字段必须对应配置 schema 的顶层字段。', 'Secret fields must name top-level config properties.')
    )
  }
  return {
    pluginId: value.plugin_id,
    name: value.name,
    pluginVersion: value.plugin_version,
    ...(identityFields === undefined ? {} : { identityFields }),
    channels: value.channels,
    contentModes: value.content_modes,
    configSchema: value.config_schema,
    recipientSchema: value.recipient_schema,
    secretFields: value.secret_fields,
    capabilities: { deliveryReceipts: Boolean(value.capabilities?.delivery_receipts) }
  }
}

async function readManifest() {
  errorText.value = ''
  successText.value = ''
  manifest.value = null
  manifestDigest.value = ''
  let origin: string
  try {
    origin = resolveNotificationPluginOrigin(form.origin)
  } catch (error) {
    errorText.value =
      error instanceof Error
        ? tx('插件 origin 无效。生产必须使用 HTTPS；仅显式开启的 Vite 开发环境允许 loopback HTTP。', error.message)
        : tx('插件 origin 无效。', 'The plugin origin is invalid.')
    return
  }
  if (!form.authSecret.trim()) {
    errorText.value = tx('请输入插件服务身份凭据。', 'Enter the plugin service credential.')
    return
  }
  reading.value = true
  form.origin = origin
  try {
    const response = await fetch(`${origin}/v1/manifest`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${form.authSecret}` },
      credentials: 'omit',
      redirect: 'error',
      signal: AbortSignal.timeout(10000)
    })
    if (!response.ok) throw Object.assign(new Error('Plugin manifest request failed.'), { status: response.status })
    const manifestBytes = new Uint8Array(await response.arrayBuffer())
    const digestBytes = await crypto.subtle.digest('SHA-256', manifestBytes)
    const rawText = new TextDecoder('utf-8', { fatal: true }).decode(manifestBytes)
    const value = JSON.parse(rawText)
    const mapped = parseManifest(value)
    if (expectedPlugin.value && mapped.pluginId !== expectedPlugin.value) {
      errorText.value = tx('服务清单与所选插件不匹配。', 'The service manifest does not match the selected plugin.')
      return
    }
    manifestDigest.value = `sha256:${Array.from(new Uint8Array(digestBytes), byte => byte.toString(16).padStart(2, '0')).join('')}`
    manifest.value = mapped
    successText.value = tx(
      '已读取清单，请核对名称和能力后登记。',
      'Manifest loaded. Review its identity and capabilities before registering.'
    )
  } catch (error) {
    const status = (error as { status?: number })?.status
    if (status === 401) errorText.value = tx('插件身份验证失败。', 'Plugin authentication failed.')
    else if (status === 404) errorText.value = tx('未找到插件清单端点。', 'The plugin manifest endpoint was not found.')
    else if (status) errorText.value = tx(`插件服务返回 HTTP ${status}。`, `Plugin service returned HTTP ${status}.`)
    else
      errorText.value = tx(
        '无法读取插件清单。请检查插件网络和 CORS，确保它允许当前管理站点来源；凭据只发送到填写的 HTTPS 插件 Origin。',
        'Could not read the plugin manifest. Check plugin connectivity and CORS so it allows this admin origin. The credential is sent only to the entered HTTPS plugin origin.'
      )
  } finally {
    reading.value = false
  }
}

async function register() {
  if (!manifest.value || !manifestDigest.value || !form.authSecret) return
  saving.value = true
  errorText.value = ''
  if (!registrationKey.value) {
    registrationKey.value = notificationV2.createIdempotencyKey()
    registrationBody.value = {
      pluginId: manifest.value.pluginId,
      pluginVersion: manifest.value.pluginVersion,
      origin: form.origin,
      authSecret: form.authSecret,
      manifestDigest: manifestDigest.value
    }
  }
  const pendingBody = registrationBody.value
  if (!pendingBody) {
    saving.value = false
    return
  }
  let preserveCredentialForRetry = false
  try {
    await notificationV2.registerPlugin(pendingBody, registrationKey.value)
    clearDraft()
    pageSuccessText.value = tx(
      '插件已添加，租户管理员可在通知中心添加渠道。',
      'Plugin added. Tenant administrators can add channels in Notification Center.'
    )
    await load()
  } catch (error) {
    if (error instanceof NotificationClientError && error.outcomeUncertain) {
      preserveCredentialForRetry = true
      errorText.value = tx(
        '登记结果未确认。请用同一请求重试；不会另建一条登记。',
        'Registration result is unknown. Retry the same request using the same idempotency key.'
      )
    } else {
      registrationKey.value = ''
      registrationBody.value = null
      errorText.value = notificationErrorMessage(error, '登记失败。', 'Registration failed.')
    }
  } finally {
    if (!preserveCredentialForRetry) form.authSecret = ''
    saving.value = false
  }
}

async function toggle(row: NotificationPlugin) {
  errorText.value = ''
  try {
    const response = await notificationV2.updatePlugin(row.id, { expectedVersion: row.version, enabled: !row.enabled })
    const index = rows.value.findIndex(item => item.id === row.id)
    if (index >= 0) rows.value[index] = response.data
  } catch (error) {
    errorText.value = notificationErrorMessage(error, '更新失败。', 'Update failed.')
  }
}

const columns: DataTableColumns<NotificationPlugin> = [
  {
    title: tx('插件名称', 'Plugin name'),
    key: 'name',
    minWidth: props.hubMode ? 120 : 150,
    render: row => (
      <NSpace>
        {props.hubMode && catalog.value.some(p => p.id === row.pluginId) ? (
          <NButton
            text
            type="primary"
            onClick={() => {
              detailsId.value = row.pluginId
            }}
          >
            {pluginName(row.pluginId, row.manifest.name)}
          </NButton>
        ) : (
          pluginName(row.pluginId, row.manifest.name)
        )}
        {builtInPlugins.includes(row.pluginId) && <NTag size="small">{tx('内置', 'Built in')}</NTag>}
      </NSpace>
    )
  },
  {
    title: tx('插件 ID', 'Plugin ID'),
    key: 'pluginId',
    minWidth: props.hubMode ? 150 : 180,
    ellipsis: { tooltip: true }
  },
  { title: tx('版本', 'Version'), key: 'pluginVersion', width: props.hubMode ? 90 : 110 },
  {
    title: tx('渠道', 'Channels'),
    key: 'channels',
    minWidth: props.hubMode ? 90 : 160,
    render: row => row.manifest.channels.join(', ')
  },
  {
    title: tx('回执', 'Receipts'),
    key: 'receipt',
    width: props.hubMode ? 78 : 100,
    render: row => (row.manifest.capabilities.deliveryReceipts ? tx('支持', 'Supported') : tx('不支持', 'Unsupported'))
  },
  {
    title: tx('健康状态', 'Health'),
    key: 'health',
    width: props.hubMode ? 90 : 110,
    render: row => healthLabel(row.health)
  },
  {
    title: props.hubMode ? tx('状态', 'Status') : tx('启用', 'Enabled'),
    key: 'enabled',
    width: 90,
    render: row =>
      props.hubMode ? (
        <NTag size="small" type={row.enabled ? 'success' : 'default'}>
          {row.enabled ? tx('已启用', 'Enabled') : tx('已停用', 'Disabled')}
        </NTag>
      ) : row.enabled ? (
        tx('是', 'Yes')
      ) : (
        tx('否', 'No')
      )
  },
  {
    title: tx('操作', 'Actions'),
    key: 'actions',
    width: props.hubMode ? 300 : 240,
    render: row => (
      <NSpace justify={props.hubMode ? 'end' : 'start'}>
        {releases.value.some(item => item.pluginId === row.pluginId) && (
          <NButton
            size="small"
            onClick={() => {
              detailsId.value = row.pluginId
            }}
          >
            {tx('版本管理', 'Versions')}
          </NButton>
        )}
        {props.hubMode === 'local' && upgradeSMS(row) && (
          <NButton size="small" type="primary" loading={installing.value} onClick={installAliyunSms}>
            {tx('升级', 'Upgrade')}
          </NButton>
        )}
        {props.hubMode === 'local' && (
          <NButton
            type="primary"
            size="small"
            disabled={!capabilities.value.canManagePlugins}
            onClick={() => emit('configure', row.pluginId)}
          >
            {tx('配置', 'Configure')}
          </NButton>
        )}
        {props.channelOverview && officialPlugins.value.some(plugin => plugin.id === row.pluginId) && (
          <NButton
            size="small"
            onClick={() => {
              setupPlugin.value = row.pluginId
            }}
          >
            {tx('配置服务', 'Configure service')}
          </NButton>
        )}
        <NButton
          type="default"
          v-show={!props.channelOverview}
          size="small"
          disabled={!capabilities.value.canManagePlugins}
          onClick={() => toggle(row)}
        >
          {row.enabled ? tx('停用', 'Disable') : tx('启用', 'Enable')}
        </NButton>
        {props.hubMode === 'local' &&
          (row.pluginId === weCom.pluginId
            ? row.pluginVersion === weCom.pluginVersion
            : row.pluginId === dingTalk.pluginId && row.pluginVersion === dingTalk.pluginVersion) &&
          capabilities.value.canManagePlugins && (
            <NButton
              size="small"
              type="error"
              loading={uninstalling.value}
              onClick={() => (row.pluginId === weCom.pluginId ? uninstallWeCom(row) : uninstallDingTalk(row))}
            >
              {tx('卸载', 'Uninstall')}
            </NButton>
          )}
        {props.hubMode === 'local' &&
          ((row.pluginId === aliyunSms.pluginId &&
            (row.pluginVersion === aliyunSms.pluginVersion || upgradeSMS(row))) ||
            (row.pluginId === aliyunVoice.pluginId && row.pluginVersion === aliyunVoice.pluginVersion)) &&
          capabilities.value.canManagePlugins && (
            <NButton size="small" type="error" loading={uninstalling.value} onClick={() => uninstallAliyun(row)}>
              {tx('卸载', 'Uninstall')}
            </NButton>
          )}
        {props.hubMode !== 'local' && (
          <NButton size="small" disabled={!capabilities.value.canManagePlugins} onClick={() => openGrantDrawer(row)}>
            {tx('租户授权', 'Tenant grants')}
          </NButton>
        )}
      </NSpace>
    )
  }
]

const [DefineGrant, GrantContent] = createReusableTemplate()
const selected = computed(() => rows.value.find(item => item.pluginId === props.configId))
const hasProvider = computed(() => officialPlugins.value.some(item => item.id === props.configId))
watch(
  () => selected.value?.id,
  id => {
    clearGrantState()
    if (id && selected.value) openGrantDrawer(selected.value)
  }
)
defineExpose({ openRegistration })
const visibleMissing = computed(() =>
  missingPlugins.value.filter(item => matchesResourceName(props.keyword, item.label, item.id))
)
onMounted(load)
</script>

<template>
  <NAlert v-if="installationStage" type="info" role="status">{{ installationStage }}</NAlert>
  <NAlert v-if="catalogError" type="warning">{{ catalogError }}</NAlert>
  <DefineGrant>
    <p class="mb-20px text-secondary">
      {{
        tx(
          '启用后，租户管理员可自行添加渠道。下方仅列出已有使用记录或限制的租户。',
          'Tenant admins can add channels by default. Only existing access records and restrictions are listed.'
        )
      }}
    </p>
    <NAlert v-if="tenantsFailed" type="error" class="mb-12px">
      {{ tx('租户列表加载失败。', 'Could not load tenants.') }}
      <NButton text @click="tenantDirectory.load()">{{ tx('重试', 'Retry') }}</NButton>
    </NAlert>
    <NAlert v-if="grantError" type="error" class="mb-12px">{{ grantError }}</NAlert>
    <NAlert v-if="grantSuccess" type="success" class="mb-12px">{{ grantSuccess }}</NAlert>
    <div class="mb-16px flex flex-wrap items-end gap-12px">
      <NFormItem class="min-w-220px flex-1" :label="tx('选择租户', 'Select tenant')">
        <NSelect
          v-model:value="targetTenantId"
          filterable
          clearable
          :loading="tenantsLoading"
          :options="tenantOptions"
          :disabled="Boolean(pendingGrant) || grantSaving || grantLookupLoading"
          :input-props="{ 'aria-label': tx('选择租户', 'Select tenant') }"
          :placeholder="tx('搜索租户名称或账号', 'Search tenant name or account')"
        />
      </NFormItem>
      <NButton
        type="primary"
        class="mb-24px"
        :disabled="
          !targetTenantId ||
          tenantsLoading ||
          tenantsFailed ||
          Boolean(pendingGrant) ||
          grantSaving ||
          grantLookupLoading ||
          !capabilities.canManagePlugins
        "
        :loading="grantSaving || grantLookupLoading"
        @click="restrictTenant"
      >
        {{ tx('限制使用', 'Restrict access') }}
      </NButton>
    </div>
    <NDataTable
      :columns="grantColumns"
      :data="grantRows"
      :loading="grantLoading"
      :row-key="row => `${row.tenantId}:${row.version}`"
      :scroll-x="680"
    />
    <div v-if="grantTotal > grantPageSize" class="mt-12px flex justify-end">
      <NPagination
        :page="grantPage"
        :page-size="grantPageSize"
        :item-count="grantTotal"
        :disabled="Boolean(pendingGrant) || grantSaving || grantLookupLoading"
        @update:page="changeGrantPage"
      />
    </div>
    <div v-if="pendingGrant" class="mt-16px flex justify-end">
      <NButton type="warning" :loading="grantSaving" @click="saveGrant()">
        {{ tx('重试', 'Retry') }}
      </NButton>
    </div>
  </DefineGrant>
  <NModal
    :show="!!details"
    preset="card"
    :title="catalog.find(i => i.id === detailsId)?.label"
    style="width: min(600px, 94vw)"
    @update:show="
      v => {
        if (!v) detailsId = ''
      }
    "
  >
    <div v-if="details" class="flex flex-col gap-4 leading-relaxed">
      <NAlert v-if="installationStage" type="info" role="status">{{ installationStage }}</NAlert>
      <NSpace>
        <NTag v-if="builtInPlugins.includes(details.id)" size="small">{{ tx('内置', 'Built in') }}</NTag>
        <NTag size="small">
          {{
            localPlugin
              ? localPlugin.enabled
                ? tx('已启用', 'Enabled')
                : tx('已停用', 'Disabled')
              : tx('未安装', 'Not installed')
          }}
        </NTag>
        <span v-if="localPlugin || availableVersion">
          {{ tx('版本', 'Version') }} {{ localPlugin?.pluginVersion || availableVersion }}
        </span>
        <span v-if="localPlugin && upgradeSMS(localPlugin)">
          {{ tx('可升级至', 'Upgrade to') }} {{ availableVersion }}
        </span>
      </NSpace>
      <p>{{ details.summary }}</p>
      <NSelect
        v-if="genericRelease"
        v-model:value="releaseVersion"
        :placeholder="genericRelease.pluginVersion"
        :options="
          releases
            .filter(item => item.pluginId === detailsId)
            .map(item => ({
              label: item.pluginVersion + (item.disabled ? tx('（不可安装）', ' (unavailable)') : ''),
              value: item.pluginVersion,
              disabled: item.disabled
            }))
        "
      />
      <NSpace v-if="genericRelease">
        <NButton
          :loading="installing"
          :disabled="
            genericRelease.disabled ||
            !capabilities.canManagePlugins ||
            localPlugin?.pluginVersion === genericRelease.pluginVersion
          "
          @click="manageGeneric(genericRelease)"
        >
          {{
            localPlugin
              ? tx('切换至所选版本（升级或回滚）', 'Switch version (upgrade or rollback)')
              : tx('安装', 'Install')
          }}
        </NButton>
        <NButton
          v-if="localPlugin"
          :loading="installing"
          :disabled="!capabilities.canManagePlugins || localPlugin.enabled"
          @click="manageGeneric({ ...genericRelease, pluginVersion: localPlugin.pluginVersion }, true)"
        >
          {{ tx('卸载', 'Uninstall') }}
        </NButton>
      </NSpace>
      <section>
        <h3 class="mb-2 font-semibold">{{ tx('使用步骤', 'How to use') }}</h3>
        <ol class="list-decimal pl-5">
          <li v-for="step in details.steps" :key="step" class="mb-2">{{ step }}</li>
        </ol>
      </section>
      <div class="border-t tp-divider pt-3">
        <div>{{ tx('插件 ID', 'Plugin ID') }} · {{ details.id }}</div>
        <NButton
          v-if="detailsMarketUrl"
          tag="a"
          :href="detailsMarketUrl"
          target="_blank"
          rel="noopener noreferrer"
          text
          type="primary"
          class="mt-2"
        >
          {{ tx('查看详情', 'Details') }} ↗
        </NButton>
        <a
          class="break-all text-primary hover:underline"
          :href="details.repo"
          target="_blank"
          rel="noopener noreferrer"
        >
          {{ details.repo }}
        </a>
      </div>
      <NSpace justify="end">
        <NButton
          v-if="!genericRelease && (!localPlugin || upgradeSMS(localPlugin))"
          type="primary"
          :disabled="!capabilities.canManagePlugins"
          :loading="installing"
          @click="installFromDetails"
        >
          {{ localPlugin ? tx('升级', 'Upgrade') : availableVersion ? tx('安装', 'Install') : tx('登记', 'Register') }}
        </NButton>
        <NButton v-else type="primary" @click="configureDetails">
          {{ tx('配置', 'Configure') }}
        </NButton>
      </NSpace>
    </div>
  </NModal>
  <NCard
    v-if="configId"
    :bordered="false"
    :title="
      selected ? pluginName(selected.pluginId, selected.manifest.name) + ' · ' + tx('插件配置', 'Plugin settings') : ''
    "
  >
    <NTabs v-if="selected" :key="selected.id" type="line">
      <NTabPane
        v-if="hasProvider"
        name="provider"
        display-directive="show:lazy"
        :tab="
          selected.pluginId === 'thingspanel.unipush'
            ? tx('服务配置', 'Service settings')
            : tx('网络访问策略', 'Network access')
        "
      >
        <ProviderSettings :key="selected.pluginId" inline :plugin="selected.pluginId" @saved="load" />
      </NTabPane>
      <NTabPane name="grants" :tab="tx('租户访问限制', 'Tenant access restrictions')">
        <GrantContent />
      </NTabPane>
    </NTabs>
    <NEmpty v-else-if="!loading" :description="tx('未找到插件', 'Plugin not found')" />
  </NCard>
  <NCard v-else :bordered="false">
    <div v-if="!hubMode" class="mb-12px flex items-center justify-between gap-12px">
      <div class="tp-title text-18px font-600">
        {{ channelOverview ? tx('通知渠道', 'Notification channels') : tx('通知插件', 'Notification plugins') }}
      </div>
      <NButton v-if="channelOverview" :loading="loading" @click="load">{{ tx('重新检测', 'Check again') }}</NButton>
      <NButton v-else-if="capabilities.canManagePlugins" type="primary" @click="openRegistration()">
        {{ tx('登记通知插件', 'Register notification plugin') }}
      </NButton>
    </div>
    <NAlert v-if="pageSuccessText" type="success" class="mb-12px">{{ pageSuccessText }}</NAlert>
    <NAlert v-if="errorText" type="error" class="mb-12px">{{ errorText }}</NAlert>
    <template v-if="hubMode === 'available'">
      <NEmpty
        v-if="directoryLoaded && !visibleMissing.length"
        :description="
          keyword
            ? tx('没有匹配的插件', 'No matching plugins')
            : tx('暂无待登记的官方通知插件', 'No remaining official plugins to register')
        "
      />
      <NTable v-else-if="directoryLoaded && !grid" size="small">
        <thead>
          <tr>
            <th>{{ tx('插件名称', 'Plugin') }}</th>
            <th>{{ tx('状态', 'Status') }}</th>
            <th>{{ tx('操作', 'Actions') }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="plugin in visibleMissing" :key="plugin.id">
            <td>
              <NButton text type="primary" @click="detailsId = plugin.id">{{ plugin.label }}</NButton>
            </td>
            <td>
              {{
                plugin.id === weCom.pluginId
                  ? weCom.pluginVersion
                  : plugin.id === aliyunVoice.pluginId
                    ? aliyunVoice.pluginVersion
                    : plugin.id === dingTalk.pluginId
                      ? dingTalk.pluginVersion
                      : plugin.id === aliyunSms.pluginId
                        ? aliyunSms.pluginVersion
                        : catalogRelease(plugin.id)?.pluginVersion || tx('内置 · 未登记', 'Built in · Not registered')
              }}
            </td>
            <td>
              <NButton
                v-if="
                  plugin.id === dingTalk.pluginId ||
                  plugin.id === weCom.pluginId ||
                  plugin.id === aliyunSms.pluginId ||
                  plugin.id === aliyunVoice.pluginId
                "
                type="primary"
                size="small"
                :loading="installing"
                @click="
                  plugin.id === weCom.pluginId
                    ? installWeCom()
                    : plugin.id === dingTalk.pluginId
                      ? installDingTalk()
                      : plugin.id === aliyunVoice.pluginId
                        ? installAliyunVoice()
                        : installAliyunSms()
                "
              >
                {{ tx('安装', 'Install') }}
              </NButton>
              <NButton
                v-else
                type="primary"
                size="small"
                :loading="installing"
                :disabled="installing || !capabilities.canManagePlugins || catalogRelease(plugin.id)?.disabled"
                @click="installAvailable(plugin.id)"
              >
                {{ catalogRelease(plugin.id) ? tx('安装', 'Install') : tx('登记', 'Register') }}
              </NButton>
            </td>
          </tr>
        </tbody>
      </NTable>
      <CardGrid v-else-if="directoryLoaded" variant="rich">
        <PluginTile v-for="plugin in visibleMissing" :key="plugin.id" kind="notification">
          <template #title>
            <NButton text type="primary" @click="detailsId = plugin.id">{{ plugin.label }}</NButton>
          </template>
          <template #status>
            <NTag size="small">
              {{
                plugin.id === weCom.pluginId
                  ? weCom.pluginVersion
                  : plugin.id === aliyunVoice.pluginId
                    ? aliyunVoice.pluginVersion
                    : plugin.id === dingTalk.pluginId
                      ? dingTalk.pluginVersion
                      : plugin.id === aliyunSms.pluginId
                        ? aliyunSms.pluginVersion
                        : catalogRelease(plugin.id)?.pluginVersion || tx('内置 · 未登记', 'Built in · Not registered')
              }}
            </NTag>
          </template>
          <p>
            {{
              catalogRelease(plugin.id)
                ? catalogRelease(plugin.id)?.summary
                : plugin.id === aliyunVoice.pluginId
                  ? tx('向手机号播报语音文本或模板。', 'Call phone numbers with voice text or templates.')
                  : plugin.id === weCom.pluginId
                    ? tx('向企业微信群机器人绑定的群发送文本。', 'Send text to a WeCom bot group.')
                    : plugin.id === dingTalk.pluginId
                      ? tx('向账号绑定的钉钉群发送文本通知。', 'Send text to the linked DingTalk group.')
                      : plugin.id === aliyunSms.pluginId
                        ? tx(
                            '使用阿里云国内短信向手机号发送已审核模板。',
                            'Send approved domestic Alibaba Cloud SMS templates to phone numbers.'
                          )
                        : plugin.id === 'thingspanel.legacywebhook'
                          ? tx('向 Webhook 地址发送通知。', 'Send notifications to a webhook.')
                          : plugin.id === 'thingspanel.smtp'
                            ? tx('通过 SMTP 邮件服务发送通知。', 'Send email notifications via SMTP.')
                            : tx('通过 UniPush 向移动应用推送通知。', 'Send app notifications via UniPush.')
            }}
          </p>
          <span class="tp-secondary">{{ plugin.id }}</span>
          <template #actions>
            <NButton size="small" @click="detailsId = plugin.id">{{ tx('详情', 'Details') }}</NButton>
            <NButton
              v-if="
                plugin.id === dingTalk.pluginId ||
                plugin.id === weCom.pluginId ||
                plugin.id === aliyunSms.pluginId ||
                plugin.id === aliyunVoice.pluginId
              "
              type="primary"
              size="small"
              :loading="installing"
              @click="
                plugin.id === weCom.pluginId
                  ? installWeCom()
                  : plugin.id === dingTalk.pluginId
                    ? installDingTalk()
                    : plugin.id === aliyunVoice.pluginId
                      ? installAliyunVoice()
                      : installAliyunSms()
              "
            >
              {{ tx('安装', 'Install') }}
            </NButton>
            <NButton
              v-else
              type="primary"
              size="small"
              :loading="installing"
              :disabled="installing || !capabilities.canManagePlugins || catalogRelease(plugin.id)?.disabled"
              @click="installAvailable(plugin.id)"
            >
              {{ catalogRelease(plugin.id) ? tx('安装', 'Install') : tx('登记', 'Register') }}
            </NButton>
          </template>
        </PluginTile>
      </CardGrid>
    </template>
    <div
      v-if="!hubMode && directoryLoaded && capabilities.canManagePlugins && visibleMissing.length"
      class="mb-12px flex flex-wrap gap-12px"
    >
      <div v-for="plugin in visibleMissing" :key="plugin.id" class="flex items-center gap-12px">
        <span>{{ plugin.label }}</span>
        <NTag size="small">{{ tx('未登记', 'Not registered') }}</NTag>
        <NButton size="small" @click="installAvailable(plugin.id)">
          {{
            catalogRelease(plugin.id)
              ? tx('安装', 'Install')
              : hubMode
                ? tx('添加插件', 'Add plugin')
                : tx('登记', 'Register')
          }}
        </NButton>
      </div>
    </div>
    <NEmpty
      v-if="hubMode === 'local' && directoryLoaded && !visibleRows.length"
      :description="
        keyword
          ? tx('没有匹配的插件', 'No matching plugins')
          : tx('暂无已登记的通知插件', 'No registered notification plugins')
      "
    />
    <HubCards
      v-else-if="hubMode === 'local' && grid && visibleRows.length"
      kind="notification"
      :rows="visibleRows"
      :columns="columns"
    />
    <NDataTable
      v-else-if="
        hubMode === 'local' || (!hubMode && (!directoryLoaded || visibleRows.length || !visibleMissing.length))
      "
      :columns="
        channelOverview
          ? columns.filter(
              column => 'key' in column && ['name', 'health', 'enabled', 'actions'].includes(String(column.key))
            )
          : columns
      "
      :data="visibleRows"
      :loading="loading"
      :row-key="row => row.id"
      :theme-overrides="hubMode ? tableThemeOverrides : undefined"
      :single-line="!hubMode"
      :scroll-x="channelOverview ? 600 : hubMode ? 920 : 1050"
    />
  </NCard>

  <ProviderSettings
    v-if="setupPlugin"
    :key="setupPlugin"
    :plugin="setupPlugin"
    @close="setupPlugin = ''"
    @saved="load"
  />

  <NModal
    v-model:show="modal"
    preset="card"
    class="w-640px max-w-95vw"
    :title="
      hubMode ? tx('添加消息通知插件', 'Add notification plugin') : tx('登记通知插件', 'Register notification plugin')
    "
    @after-leave="clearDraft"
  >
    <NForm label-placement="top">
      <NFormItem :label="tx('插件地址（HTTPS）', 'Plugin URL (HTTPS)')">
        <NInput
          v-model:value="form.origin"
          :disabled="Boolean(registrationKey)"
          placeholder="https://plugin.example.com"
        />
      </NFormItem>
      <NFormItem :label="tx('服务身份凭据', 'Service credential')">
        <NInput
          v-model:value="form.authSecret"
          :disabled="Boolean(registrationKey)"
          type="password"
          show-password-on="click"
          autocomplete="new-password"
        />
      </NFormItem>
      <NAlert v-if="errorText" type="error" class="mb-12px">{{ errorText }}</NAlert>
      <NAlert v-if="successText" type="success" class="mb-12px">{{ successText }}</NAlert>
      <div v-if="manifest" class="mb-16px rounded border p-12px">
        <div class="font-600">{{ manifest.name }} · {{ manifest.pluginVersion }}</div>
        <div>pluginId: {{ manifest.pluginId }}</div>
        <div>{{ tx('渠道', 'Channels') }}: {{ manifest.channels.join(', ') }}</div>
        <div>{{ tx('内容模式', 'Content modes') }}: {{ manifest.contentModes.join(', ') }}</div>
        <div v-if="manifest.identityFields?.length">
          {{ tx('身份字段', 'Identity fields') }}: {{ manifest.identityFields.join(', ') }}
        </div>
        <div>
          {{ tx('送达回执', 'Delivery receipts') }}:
          {{ manifest.capabilities.deliveryReceipts ? tx('支持', 'Supported') : tx('不支持', 'Unsupported') }}
        </div>
      </div>
      <NSpace justify="end">
        <NButton :disabled="Boolean(registrationKey)" :loading="reading" @click="readManifest">
          {{ tx('读取插件信息', 'Read plugin information') }}
        </NButton>
        <NButton
          type="primary"
          :disabled="!manifest || !capabilities.canManagePlugins"
          :loading="saving"
          @click="register"
        >
          {{
            registrationKey
              ? tx('使用同一请求重试', 'Retry same registration')
              : hubMode
                ? tx('确认添加', 'Confirm addition')
                : tx('确认登记', 'Confirm registration')
          }}
        </NButton>
      </NSpace>
    </NForm>
  </NModal>

  <NDrawer
    v-model:show="grantDrawer"
    placement="right"
    width="min(900px, 100vw)"
    :mask-closable="!pendingGrant && !grantLookupLoading"
    :close-on-esc="!pendingGrant && !grantLookupLoading"
    @after-leave="clearGrantState"
  >
    <NDrawerContent
      :title="
        grantPlugin
          ? `${pluginName(grantPlugin.pluginId, grantPlugin.manifest.name)} · ${tx('租户授权', 'Tenant grants')}`
          : tx('租户授权', 'Tenant grants')
      "
      :closable="!pendingGrant && !grantLookupLoading"
    >
      <GrantContent />
    </NDrawerContent>
  </NDrawer>
</template>
