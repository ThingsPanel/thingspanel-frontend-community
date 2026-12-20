export const aliyunVoice = { pluginId: 'thingspanel.aliyunvoice', pluginVersion: '1.0.0' } as const
export const dingTalk = { pluginId: 'thingspanel.dingtalk', pluginVersion: '1.0.1' } as const
export const weCom = { pluginId: 'thingspanel.wecom', pluginVersion: '1.0.0' } as const
export const aliyunSms = { pluginId: 'thingspanel.aliyunsms', pluginVersion: '1.0.2' } as const
export const builtInPlugins = ['thingspanel.smtp', 'thingspanel.unipush', 'thingspanel.legacywebhook']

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

export function fixedGroup(plugin?: { pluginId: string; manifest: { recipientSchema: Record<string, unknown> } }) {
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
