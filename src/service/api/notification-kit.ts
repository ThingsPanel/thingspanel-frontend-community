import { reactive } from 'vue'
export const aliyunVoice = { pluginId: 'thingspanel.aliyunvoice', pluginVersion: '1.0.0' } as const
export const dingTalk = { pluginId: 'thingspanel.dingtalk', pluginVersion: '1.0.1' } as const
export const weCom = { pluginId: 'thingspanel.wecom', pluginVersion: '1.0.0' } as const
export const aliyunSms = { pluginId: 'thingspanel.aliyunsms', pluginVersion: '1.0.2' } as const
export const builtInPlugins = ['thingspanel.smtp', 'thingspanel.unipush', 'thingspanel.legacywebhook']

// Mirrors the built-in and dedicated installers excluded by genericSelection in Encore.
const standalonePlugins = new Set([
  ...builtInPlugins,
  'thingspanel.email',
  'thingspanel.webhook',
  dingTalk.pluginId,
  weCom.pluginId,
  aliyunSms.pluginId,
  aliyunVoice.pluginId
])

export function needsNotificationCatalog(plugins: { pluginId: string }[]) {
  return plugins.some(plugin => !standalonePlugins.has(plugin.pluginId))
}

function hasExactSchemaKeys(value: unknown, keys: string[]): value is Record<string, unknown> {
  return Boolean(
    value &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      Object.keys(value).length === keys.length &&
      Object.keys(value).every(key => keys.includes(key))
  )
}

// Only the reviewed WeCom 1.0.0 choice can pass the editor capability check.
// The original manifest and its oneOf remain authoritative on the server.
export function notificationEditableConfigSchema(
  plugin?: { pluginId: string; pluginVersion: string; manifest: { configSchema?: unknown } } | null
) {
  const schema = plugin?.manifest.configSchema
  if (
    plugin?.pluginId !== weCom.pluginId ||
    plugin.pluginVersion !== weCom.pluginVersion ||
    !hasExactSchemaKeys(schema, ['type', 'oneOf', 'properties', 'additionalProperties']) ||
    schema.type !== 'object' ||
    schema.additionalProperties !== false ||
    !hasExactSchemaKeys(schema.properties, ['webhook', 'mock_mode'])
  )
    return schema
  const { webhook, mock_mode: mockMode } = schema.properties
  if (
    !hasExactSchemaKeys(webhook, ['type', 'format', 'description']) ||
    webhook.type !== 'string' ||
    webhook.format !== 'uri' ||
    typeof webhook.description !== 'string' ||
    !hasExactSchemaKeys(mockMode, ['type', 'description']) ||
    mockMode.type !== 'boolean' ||
    typeof mockMode.description !== 'string' ||
    !Array.isArray(schema.oneOf) ||
    schema.oneOf.length !== 2 ||
    !schema.oneOf.every(
      (branch, index) =>
        hasExactSchemaKeys(branch, ['required']) &&
        Array.isArray(branch.required) &&
        branch.required.length === 1 &&
        branch.required[0] === ['webhook', 'mock_mode'][index]
    )
  )
    return schema
  const editorSchema = { ...schema }
  delete editorSchema.oneOf
  return editorSchema
}

export function fixedGroup(plugin?: {
  pluginId: string
  pluginVersion?: string
  manifest: { recipientSchema: Record<string, unknown> }
}) {
  const declared = notificationMetadata(plugin)?.recipient?.fixed
  if (declared) return declared
  if (plugin?.pluginId !== dingTalk.pluginId && plugin?.pluginId !== weCom.pluginId) return
  const fields = plugin.manifest.recipientSchema?.properties as Record<string, { const?: unknown }> | undefined
  if (fields?.kind?.const === 'chat_id' && fields?.address?.const === 'default')
    return { kind: 'chat_id', address: 'default' } as const
}

export function webhookOrigins(input: string) {
  const origins = input.split(',').map(item => item.trim())
  if (origins.length > 32) return
  for (const value of origins) {
    if (!/^https:\/\/[^/?#@\\\s]+\/?$/.test(value)) return
    try {
      if (!new URL(value).hostname) return
    } catch {
      return
    }
  }
  return origins.join(',')
}

export interface NotificationCatalogEntry {
  pluginId: string
  pluginVersion: string
  name: string
  summary: string
  instructions: string[]
  channel: string
  disabled?: boolean
  ui?: {
    configFields?: Record<
      string,
      {
        label?: { zh?: string; en?: string }
        description?: { zh?: string; en?: string }
        order?: number
        showWhen?: { field: string; equals: unknown }
      }
    >
    recipient?: { fixed?: { kind: 'email' | 'phone' | 'chat_id' | 'user_id' | 'webhook'; address: string } }
    templates?: { configField: string }
    simulation?: { configField: string; equals: unknown }
  }
}
const metadata = reactive(new Map<string, NotificationCatalogEntry>())
export function cacheNotificationCatalog(items: NotificationCatalogEntry[]) {
  metadata.clear()
  items.forEach(item => metadata.set(`${item.pluginId}@${item.pluginVersion}`, item))
}
export function notificationMetadata(plugin?: { pluginId: string; pluginVersion?: string } | null) {
  return plugin ? metadata.get(`${plugin.pluginId}@${plugin.pluginVersion}`)?.ui : undefined
}
export function notificationTemplateCodes(
  plugin: { pluginId: string; pluginVersion?: string } | undefined,
  config?: Record<string, unknown>
) {
  const field =
    notificationMetadata(plugin)?.templates?.configField ||
    (plugin?.pluginId === aliyunSms.pluginId ? 'template_allowlist' : undefined)
  if (!field) return
  const codes = config?.[field]
  return Array.isArray(codes) ? codes.filter((code): code is string => typeof code === 'string' && !!code.trim()) : []
}

export interface NotificationInstallationProgress {
  pluginId: string
  pluginVersion: string
  stage: string
  updatedAt: number | string
}
export function currentInstallationStage(
  progress: NotificationInstallationProgress,
  plugin: { pluginId: string; pluginVersion: string },
  startedAt: number
) {
  if (
    progress.pluginId !== plugin.pluginId ||
    progress.pluginVersion !== plugin.pluginVersion ||
    !Number.isFinite(Number(progress.updatedAt)) ||
    Number(progress.updatedAt) < Math.floor(startedAt / 1000) ||
    Number(progress.updatedAt) > Math.floor(Date.now() / 1000) + 5
  )
    return ''
  return ['verifying', 'starting', 'routed', 'removing', 'removed', 'failed', 'interrupted'].includes(progress.stage)
    ? progress.stage
    : ''
}
