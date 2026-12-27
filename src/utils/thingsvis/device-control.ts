import { normalizeChartActions } from './chart-control'

export type ControlBinding = {
  id: string
  readIdentifier: string
  targetIdentifier: string
  protocol: 'mqtt'
  operation: 'telemetry/control'
  valueType: 'Boolean'
}
export type DeviceControls = { revision: string; items: ControlBinding[] }
export type ControlContext = { deviceId: string; configId: string; templateId: string }

export function validatedControls(data: any, context: ControlContext, fields: any[]): DeviceControls {
  const empty = { revision: '', items: [] }
  const model = data?.controlBindings
  if (
    !context.deviceId ||
    !context.configId ||
    !context.templateId ||
    !model ||
    model.version !== 1 ||
    typeof data.revision !== 'string' ||
    !data.revision ||
    context.deviceId !== model.deviceId ||
    context.configId !== model.configId ||
    context.templateId !== model.templateId ||
    !Array.isArray(model.items)
  )
    return empty
  const items = model.items.filter((item: ControlBinding) => {
    if (
      !item ||
      typeof item.id !== 'string' ||
      !item.id ||
      item.valueType !== 'Boolean' ||
      item.protocol !== 'mqtt' ||
      item.operation !== 'telemetry/control'
    )
      return false
    if (
      model.items.some(
        (other: ControlBinding) =>
          item !== other && (item.id === other?.id || item.readIdentifier === other?.readIdentifier)
      )
    )
      return false
    return [item.readIdentifier, item.targetIdentifier].every(id => {
      const matches = fields.filter(f => f.id === id)
      return (
        typeof id === 'string' &&
        id.length > 0 &&
        matches.length === 1 &&
        matches[0].dataType === 'telemetry' &&
        matches[0].type === 'boolean' &&
        !matches[0].nativeSchema
      )
    })
  })
  return { revision: data.revision, items }
}

// The generated action lives only in this device's viewer, never in the shared template.
export function bindDeviceControls(config: any, controls: DeviceControls) {
  const clean = normalizeChartActions(config)
  if (!Array.isArray(clean?.nodes)) return clean
  return {
    ...clean,
    nodes: clean.nodes.map((node: any) => {
      if (node?.type !== 'interaction/basic-switch') return node
      const expression = node.data?.find((b: any) => b.targetProp === 'value')?.expression ?? node.props?.value
      const match = typeof expression === 'string' && /^\{\{\s*ds\.([^\s.]+)\.data\.([\w-]+)\s*\}\}$/.exec(expression)
      if (!match) return node
      const binding = controls.items.find(item => item.readIdentifier === match[2])
      if (!binding) return node
      const events = Array.isArray(node.events) ? node.events : []
      if (events.some((h: any) => h.event === 'change' && h.actions?.some((a: any) => a.type === 'callWrite')))
        return node
      const action = {
        type: 'callWrite',
        dataSourceId: match[1],
        payload: '({ "__tp_control__": { "id": ' + JSON.stringify(binding.id) + ', "value": payload } })'
      }
      const index = events.findIndex((h: any) => h.event === 'change')
      return {
        ...node,
        events:
          index < 0
            ? [...events, { event: 'change', actions: [action] }]
            : events.map((h: any, i: number) => (i === index ? { ...h, actions: [...(h.actions || []), action] } : h))
      }
    })
  }
}

export function booleanReport(value: unknown) {
  if (value === false || value === 0 || value === '0' || value === 'false') return false
  if (value === true || value === 1 || value === '1' || value === 'true') return true
  return undefined
}

export function deviceControlRequest(controls: DeviceControls, data: unknown) {
  if (!data || typeof data !== 'object' || !Object.hasOwn(data, '__tp_control__')) return null
  const raw = (data as any).__tp_control__
  const value = booleanReport(raw?.value)
  if (
    Object.keys(data).length !== 1 ||
    !raw ||
    Object.keys(raw).length !== 2 ||
    value === undefined ||
    !controls.revision ||
    !controls.items.some(item => item.id === raw.id)
  ) {
    throw new Error('设备控制未授权或参数不匹配，请刷新设备详情')
  }
  return { revision: controls.revision, controlId: raw.id as string, value }
}

export function isControlAccepted(receipt: any, controlId: string) {
  return receipt?.state === 'accepted' && receipt.controlId === controlId && receipt.acknowledged === false
}

export function createReportTracker() {
  // WS systime uses the server clock. Use the least delayed observed sample to
  // estimate it without relying on the browser wall clock after the first frame.
  let serverOffset: number | undefined
  const latest = new Map<string, number>()
  const pending = new Map<string, { started: number; value: boolean; finish: (confirmed: boolean) => void }>()
  return {
    observe(fields: Record<string, unknown>, timestamp: unknown) {
      const time = typeof timestamp === 'number' ? timestamp : Date.parse(String(timestamp))
      if (!Number.isFinite(time)) return
      const sample = time - performance.now()
      serverOffset = Math.max(serverOffset ?? sample, sample)
      for (const [id, raw] of Object.entries(fields)) {
        if (time <= (latest.get(id) ?? 0)) continue
        latest.set(id, time)
        const current = pending.get(id)
        if (current && time > current.started && booleanReport(raw) === current.value) current.finish(true)
      }
    },
    wait(id: string, value: boolean) {
      if (pending.has(id)) throw new Error('正在等待设备上报，请勿重复操作')
      let finish!: (confirmed: boolean) => void
      const result = new Promise<boolean>(resolve => {
        const timeout = setTimeout(() => finish(false), 22000)
        finish = confirmed => {
          clearTimeout(timeout)
          if (pending.get(id)?.finish === finish) pending.delete(id)
          resolve(confirmed)
        }
        pending.set(id, {
          started: serverOffset === undefined ? Date.now() : performance.now() + serverOffset,
          value,
          finish
        })
      })
      return { result, cancel: () => finish(false) }
    },
    reset() {
      pending.forEach(item => item.finish(false))
      latest.clear()
      serverOffset = undefined
    }
  }
}
