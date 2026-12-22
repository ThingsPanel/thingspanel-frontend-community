import type { ConnectionProviderPage, DeviceAccessTemplate } from '@/service/api/template-native'

type Provider = ConnectionProviderPage['items'][number]
type Configuration = DeviceAccessTemplate['configuration']
export type Field = {
  key: string
  label: string
  required: boolean
  type: 'integer' | 'number' | 'string'
  min?: number
  max?: number
  initial?: string | number
}

export function isModbusProtocol(protocol?: string) {
  return /^modbus(?:[-_ ]?(tcp|rtu|ascii))?$/i.test(protocol ?? '')
}

export function supportsTopicMapping(access?: Pick<Configuration['access'], 'protocol' | 'parameters'> | null) {
  if (!access || isModbusProtocol(access.protocol)) return false
  const setting = access.parameters?.__topic_mapping__
  if (setting === false || setting === 'false') return false
  return access.protocol.toLowerCase() === 'mqtt' || setting === true || setting === 'true'
}

export function protocolName(protocol: string) {
  if (protocol === 'mqtt') return 'MQTT'
  if (isModbusProtocol(protocol))
    return protocol
      .replace(/^modbus[-_ ]?/i, 'Modbus ')
      .trim()
      .replace(/ (tcp|rtu|ascii)$/i, part => part.toUpperCase())
  return protocol
}

// Only protocol connectors can be bound without an independently verified service instance.
export function protocolOptions(providers: Provider[], kind: Configuration['deviceKind']) {
  return providers.flatMap(provider => {
    if (!provider.deviceKinds.includes(kind)) return []
    const schema = provider.configurationSchema
    const direction = schema['x-connection-direction']
    if (direction !== 'platform_to_device' && direction !== 'device_to_platform') return []
    if (schema['x-access-mode'] !== 'protocol_connector' || schema.type !== 'object') return []
    const required = Array.isArray(schema.required) ? schema.required : []
    const fields: Field[] = []
    const commands =
      (schema.properties as Record<string, { type?: string }> | undefined)?.CommandRawList?.type === 'array' &&
      provider.protocols.every(isModbusProtocol)
    const codeSpec = (
      schema.properties as { CommandRawList?: { items?: { properties?: { FunctionCode?: { enum?: unknown } } } } }
    )?.CommandRawList?.items?.properties?.FunctionCode?.enum
    const allowedCodes = Array.isArray(codeSpec) ? codeSpec.filter((n): n is number => Number.isInteger(n)) : undefined
    for (const [key, property] of Object.entries(schema.properties ?? {})) {
      if (key === 'CommandRawList' && commands) continue
      if (!property || typeof property !== 'object' || !/^[a-zA-Z][\w-]*$/.test(key)) return []
      if (/^(constructor|prototype|password|passwd|token|secret|credential|apiKey|privateKey|clientSecret)$/i.test(key))
        return []
      const spec = property as Record<string, unknown>
      if (spec.type !== 'integer' && spec.type !== 'number' && spec.type !== 'string') return []
      fields.push({
        key,
        type: spec.type,
        label: typeof spec.title === 'string' ? spec.title : key,
        required: required.includes(key),
        min: typeof spec.minimum === 'number' ? spec.minimum : undefined,
        max: typeof spec.maximum === 'number' ? spec.maximum : undefined,
        initial: typeof spec.default === 'number' || typeof spec.default === 'string' ? spec.default : undefined
      })
    }
    if (required.some(key => !(commands && key === 'CommandRawList') && !fields.some(field => field.key === key)))
      return []
    return provider.protocols.map(protocol => ({
      value: JSON.stringify([provider.id, provider.version, provider.schemaDigest, protocol]),
      label: protocolName(protocol),
      protocol,
      provider,
      fields,
      commands,
      allowedCodes,
      direction: direction as Configuration['access']['connectionDirection']
    }))
  })
}
