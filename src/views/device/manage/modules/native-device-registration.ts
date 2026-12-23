import type { CreateDevice } from '@/service/api/device-native'

export interface NativeDeviceRegistrationInput {
  name: string
  tags: string[]
  templateId?: string
  deviceKind: CreateDevice['deviceKind']
  modbus?: boolean
  endpoint?: { host: string; port: number | null; unitId: number | null }
  modbusRegPkg?: string
  gatewayId?: string
  subdeviceAddress?: string
}

export interface NativeDeviceRegistrationAttempt {
  payload: CreateDevice
  key: string
}

export function shouldRetainNativeDeviceRegistrationAttempt(status: number | undefined, previouslyUnknown: boolean) {
  if (previouslyUnknown || status === undefined || status === 409) return true
  return ![400, 401, 403, 404, 422].includes(status)
}

/** Device.tags contract: up to 100 unique, nonempty strings of at most 128 Unicode code points. */
export function normalizeNativeDeviceTags(values: string[]): string[] {
  if (!Array.isArray(values)) throw new Error('标签格式无效。')

  const normalized: string[] = []
  const seen = new Set<string>()
  for (const value of values) {
    if (typeof value !== 'string' || value.length === 0 || Array.from(value).length > 128) {
      throw new Error('每个标签需为 1 至 128 个字符。')
    }
    if (!seen.has(value)) {
      seen.add(value)
      normalized.push(value)
      if (normalized.length > 100) throw new Error('标签最多可设置 100 项。')
    }
  }
  return normalized
}

export function validateModbusEndpoint(endpoint: NativeDeviceRegistrationInput['endpoint']) {
  const host = endpoint?.host.trim() ?? ''
  const octets = host.split('.')
  if (octets.length !== 4 || octets.some(part => !/^(0|[1-9]\d{0,2})$/.test(part) || Number(part) > 255))
    throw new Error('请填写有效的 IPv4 地址。')
  const [a, b] = octets.map(Number)
  if (!(a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)))
    throw new Error('请使用插件允许访问的内网 IPv4 地址。')
  const port = endpoint?.port ?? 0
  const unitId = endpoint?.unitId ?? 0
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('端口须为 1 至 65535 的整数。')
  if (!Number.isInteger(unitId) || unitId < 1 || unitId > 247) throw new Error('从站地址须为 1 至 247 的整数。')
  return { host, port, unitId }
}

export function createNativeDeviceRegistrationAttempt(
  input: NativeDeviceRegistrationInput,
  key: string
): NativeDeviceRegistrationAttempt {
  const modbus = input.modbus
  if (modbus && input.deviceKind === 'gateway' && !/^.{8,128}$/.test(input.modbusRegPkg?.trim() ?? ''))
    throw new Error('网关注册包应为 8 至 128 个字符。')
  if (modbus && input.deviceKind === 'subdevice') {
    const address = Number(input.subdeviceAddress)
    if (!input.gatewayId) throw new Error('请选择 Modbus TCP 网关。')
    if (!/^\d+$/.test(input.subdeviceAddress ?? '') || address < 1 || address > 247)
      throw new Error('从站号需为 1 至 247 的整数。')
  }
  const payload: CreateDevice = {
    name: input.name,
    tags: normalizeNativeDeviceTags(input.tags),
    deviceKind: input.deviceKind,
    initialAdministrativeState: 'enabled',
    ...(modbus && input.deviceKind === 'standalone' && input.templateId
      ? { deviceParameters: validateModbusEndpoint(input.endpoint) }
      : {}),
    ...(modbus && input.deviceKind === 'gateway' && input.modbusRegPkg?.trim()
      ? { deviceParameters: { reg_pkg: input.modbusRegPkg.trim() } }
      : {}),
    ...(modbus && input.deviceKind === 'subdevice' && input.gatewayId
      ? { gatewayId: input.gatewayId, subdeviceAddress: input.subdeviceAddress }
      : {}),
    ...(input.templateId
      ? { templateId: input.templateId }
      : input.deviceKind === 'standalone'
        ? { directAccess: defaultMQTTAccess() }
        : {})
  }
  return { payload, key }
}

function defaultMQTTAccess(): NonNullable<CreateDevice['directAccess']> {
  return {
    externalDeviceId: null,
    access: {
      mode: 'direct',
      protocol: 'mqtt',
      providerId: null,
      parameters: {},
      credentialPolicy: { kind: 'none', autoRegister: false },
      onlinePolicy: { mode: 'transport', timeoutSeconds: 60 },
      connectionDirection: 'device_to_platform',
      serviceInstanceId: null
    }
  }
}

export type FirstCredentialKind = 'token' | 'username_password'

export function selectFirstCredentialKind(configuration?: {
  deviceKind: string
  access: { mode: string; protocol: string; credentialPolicy: { kind: string } }
}): FirstCredentialKind | null {
  if (!configuration) return 'token'
  const { deviceKind, access } = configuration
  if (deviceKind !== 'standalone' || access.mode !== 'direct' || access.protocol.toLowerCase() !== 'mqtt') return null
  const kind = access.credentialPolicy.kind
  if (kind === 'none') return 'token'
  return kind === 'token' || kind === 'username_password' ? kind : null
}
