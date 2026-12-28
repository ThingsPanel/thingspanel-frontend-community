// A value binding subscribes to state. Only a separate callWrite action can control a device.
export function normalizeChartActions<T extends { nodes?: any[] }>(config: T): T {
  if (!Array.isArray(config?.nodes)) return config
  return {
    ...config,
    nodes: config.nodes.map(node => {
      if (!Array.isArray(node?.events)) return node
      const seen = new Set<string>()
      return {
        ...node,
        events: node.events.map((handler: any) => {
          if (!Array.isArray(handler?.actions)) return handler
          return {
            ...handler,
            actions: handler.actions.filter((action: any) => {
              if (action?.type !== 'callWrite') return true
              if (action.__thingsvisAutoWrite) return false
              const key = JSON.stringify([handler.event, action.dataSourceId, action.payload])
              if (seen.has(key)) return false
              seen.add(key)
              return true
            })
          }
        })
      }
    })
  }
}

type CommandParameter = {
  identifier: string
  valueType?: { kind: string; enumValues?: { code: unknown }[] }
}
function matchesParameter(parameter: CommandParameter, input: unknown) {
  const type = parameter.valueType
  if (input == null) return false
  if (!type) return true
  switch (type.kind) {
    case 'BOOL':
      return typeof input === 'boolean'
    case 'STRING':
      return typeof input === 'string'
    case 'INT':
      return Number.isInteger(input)
    case 'FLOAT':
    case 'NUMBER':
      return Number.isFinite(input)
    case 'ENUM':
      return type.enumValues?.some(option => option.code === input) === true
    default:
      return false
  }
}
type Field = {
  id: string
  dataType: string
  writable?: boolean
  write?: { target: string; property: string }
  nativeSchema?: { kind?: string; parameters?: unknown }
}
type Control = { kind: 'attribute' | 'command'; id: string; value: unknown }

export function resolveChartWrite(fields: Field[], data: unknown, nativeDevice = false): Control {
  if (!data || typeof data !== 'object' || Array.isArray(data) || Object.keys(data).length !== 1) {
    throw new Error('请显式指定一个命令或可写属性')
  }
  const [id, value] = Object.entries(data)[0]
  const targets = fields.filter(f => f?.id === id && (f.dataType === 'command' || f.dataType === 'attribute'))
  if (
    targets.length !== 1 ||
    !id ||
    (targets[0].dataType !== 'command' && fields.filter(f => f?.id === id).length !== 1)
  )
    throw new Error('控制目标缺失或不唯一，请检查图表动作')
  const field = targets[0]
  if (
    field.writable === false ||
    (field.write && (field.write.target !== field.dataType || field.write.property !== id))
  ) {
    throw new Error('控制目标只读或与模型不符')
  }
  if (field.dataType === 'attribute') {
    if (nativeDevice || field.nativeSchema || field.writable !== true) throw new Error('属性不可写，请使用设备命令')
    if (value == null) throw new Error('属性值不能为空')
    return { kind: 'attribute', id, value }
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('请按命令定义传入参数对象')
  const parameters = (field.nativeSchema?.parameters as { items?: CommandParameter[] })?.items
  if (Array.isArray(parameters)) {
    const keys = Object.keys(value)
    if (
      keys.some(key => !parameters.some(p => p.identifier === key)) ||
      parameters.some(
        p => !keys.includes(p.identifier) || !matchesParameter(p, (value as Record<string, unknown>)[p.identifier])
      )
    )
      throw new Error('命令参数与物模型不符')
  }
  return { kind: 'command', id, value }
}

// The request client returns {data: null, error: null} for a successful empty response.
// Transport acceptance is not a report of the observed device state.
export function isPublishSuccess(result: any): boolean {
  if (result?.error !== null || result.success === false || !('data' in result)) return false
  const receipt = result.data
  if (receipt === false || receipt?.success === false || receipt?.accepted === false || receipt?.error) return false
  if (receipt?.code != null && Number(receipt.code) !== 200) return false
  return ![
    'failed',
    'timed_out',
    'timeout',
    'expired',
    'cancelled',
    'canceled',
    'unknown',
    'rejected',
    'error'
  ].includes(String(receipt?.state ?? receipt?.status ?? '').toLowerCase())
}

export function createWriteGuard() {
  const seen = new Set<string>()
  return (id: string) => {
    if (!id || seen.has(id)) return false
    seen.add(id)
    if (seen.size > 512) seen.delete(seen.values().next().value!)
    return true
  }
}

// The viewer can optimistically toggle a switch even without a handler. Keep unbound switches read-only.
export function viewerChart(config: any, readOnly: boolean) {
  const normalized = normalizeChartActions(config)
  if (!Array.isArray(normalized?.nodes)) return normalized
  return {
    ...normalized,
    nodes: normalized.nodes.map((node: any) => {
      if (node?.type !== 'interaction/basic-switch') return node
      const bound = node.data?.some((b: any) => b?.targetProp === 'value') || String(node.props?.value).includes('ds.')
      const action = node.events?.some(
        (h: any) => h.event === 'change' && h.actions?.some((a: any) => a.type === 'callWrite')
      )
      return readOnly || (bound && !action) ? { ...node, props: { ...node.props, disabled: true } } : node
    })
  }
}

export function assertWriteSource(config: any, source: string, deviceId: string) {
  const item = config?.dataSources?.find((s: any) => s?.id === source)
  if (
    item &&
    (!['PLATFORM_FIELD', 'PLATFORM'].includes(String(item.type).toUpperCase()) ||
      (item.config?.deviceId && item.config.deviceId !== deviceId))
  )
    throw new Error('图表数据源与设备不匹配')
  if (!item && source !== '__platform_' + deviceId + '__') throw new Error('图表数据源无效')
}

export async function waitForPublish<T>(work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      work,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('等待下发结果超时，请核对设备状态，勿重复操作')), 4900)
      })
    ])
  } finally {
    clearTimeout(timer)
  }
}
