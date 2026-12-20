export const aliyunVoice = { pluginId: 'thingspanel.aliyunvoice', pluginVersion: '1.0.0' } as const
export const dingTalk = { pluginId: 'thingspanel.dingtalk', pluginVersion: '1.0.1' } as const
export const weCom = { pluginId: 'thingspanel.wecom', pluginVersion: '1.0.0' } as const
export const aliyunSms = { pluginId: 'thingspanel.aliyunsms', pluginVersion: '1.0.2' } as const
export const builtInPlugins = ['thingspanel.smtp', 'thingspanel.unipush', 'thingspanel.legacywebhook']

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
