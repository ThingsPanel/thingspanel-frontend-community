import type { TemplateNativeClient } from './template-native'

type ImportedConfig = {
  id: string
  name: string
  device_type: string
  protocol_type: string
  protocol_config: string
  native_thing_model_id: string
  native_thing_model_revision: number
}

// The original marketplace installer creates a local model and a device_config.
// Device registration consumes the native access template, never the legacy ID.
export async function importMarketModbus(
  client: TemplateNativeClient,
  source: string,
  config: ImportedConfig
): Promise<string> {
  const modelId = config.native_thing_model_id
  const publishedRevision = config.native_thing_model_revision
  if (!modelId || !Number.isInteger(publishedRevision) || publishedRevision < 1)
    throw new Error('设备模板未绑定已发布的物模型')
  const tag = 'market:' + source
  const existing = await client.list({ modelId, tag, page: 1, pageSize: 100 })
  const match = existing.items.find(
    item =>
      item.tags.includes(tag) &&
      item.configuration.model?.modelId === modelId &&
      item.configuration.model.publishedRevision === publishedRevision &&
      item.configuration.deviceKind === 'standalone' &&
      item.configuration.access.protocol === 'MODBUS_TCP'
  )
  if (match) return match.id

  const commands = JSON.parse(config.protocol_config || '{}')?.CommandRawList
  if (
    !Array.isArray(commands) ||
    !commands.length ||
    commands.some(
      row => row?.FunctionCode !== 3 || !Number.isInteger(row.Interval) || row.Interval < 1 || row.Interval > 86400
    )
  ) {
    throw new Error('缺少有效的 Modbus TCP 直连采集表，请检查模板版本')
  }

  const status = await fetch('/installed-protocols/modbus.json', {
    cache: 'no-store',
    signal: AbortSignal.timeout(5000)
  })
    .then(response => (response.ok ? response.json() : null))
    .catch(() => null)
  const unavailable = '请先安装并启用支持直连的 Modbus 插件，待协议登记后重新下载模板'
  if (
    status?.enabled !== true ||
    !Number.isFinite(status.checkedAt) ||
    Math.abs(Date.now() / 1000 - status.checkedAt) >= 60
  )
    throw new Error(unavailable)
  for (let page = 1; ; page++) {
    const result = await client.listConnectionProviders({ page, pageSize: 100 })
    const provider = result.items.find(
      p =>
        p.id === status.providerIds?.standalone &&
        p.version === status.version &&
        p.protocols.includes('MODBUS_TCP') &&
        p.deviceKinds.includes('standalone') &&
        p.configurationSchema['x-connection-direction'] === 'platform_to_device'
    )
    if (provider) {
      const { template } = await client.create(
        {
          name: config.name,
          tags: [tag],
          configuration: {
            model: { modelId, publishedRevision },
            deviceKind: 'standalone',
            access: {
              mode: 'protocol_connector',
              protocol: 'MODBUS_TCP',
              providerId: provider.id,
              providerVersion: provider.version,
              schemaDigest: provider.schemaDigest,
              connectionDirection: 'platform_to_device',
              serviceInstanceId: null,
              parameters: { CommandRawList: commands },
              credentialPolicy: { kind: 'none', autoRegister: false },
              onlinePolicy: {
                mode: 'activity',
                timeoutSeconds: Math.min(86400, Math.max(60, ...commands.map(c => 3 * c.Interval)))
              }
            },
            topicMappings: [],
            processingScripts: [],
            customFieldDefinitions: []
          }
        },
        'market-modbus:' + config.id
      )
      return template.id
    }
    if (!result.items.length || page * 100 >= result.total) throw new Error(unavailable)
  }
}
