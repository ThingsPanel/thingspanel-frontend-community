type Host = { token: () => string | null | undefined; operationKey: () => string }
let host: Host | undefined
export function setupCalculations(adapter: Host) { host = adapter }
export function createOperationKey() {
  if (!host) throw new Error('计算服务未初始化')
  return host.operationKey()
}
import type { Field, Mapping } from './matching'

export type Definition = Mapping & {
  name: string
  forgetMapping?: boolean
  key: string
  output: 'TELEMETRY' | 'ATTRIBUTE'
  unit: string
  expression: string
}
export type Entry = {
  definition: Definition
  revision: number
  published: boolean
  deviceIDs: string[]
  compatible: boolean
  activeDeviceIDs: string[]
  activePublishedRevision: number
}
export type Context = {
  modelID: string
  draftRevision: number
  publishedRevision: number
  canApply: boolean
  fields: Field[]
  devices: { id: string; name: string; templateName: string; templateID: string }[]
  definitions: Entry[]
}
export type Result = {
  definition: Definition
  value: number | null
  eventTime?: string
  quality: string
  reason: string
  inputs: (number | null)[]
  history?: { eventTime: string; value: number }[]
  historyReason?: string
}

export async function request<T>(path: string, body?: unknown): Promise<T> {
  const token = host?.token()
  if (!token) throw new Error('请重新登录')
  const response = await fetch('/api/v2/calculated-fields/' + path, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store'
  })
  const data = await response.json()
  if (!response.ok) throw new Error(data?.message || '请求失败 ' + response.status)
  return data
}
export const letter = (i: number) => String.fromCharCode(65 + i)
export function substitution(r: Result) {
  return r.definition.expression.replace(/[A-P]/g, (symbol, offset, expression) => {
    if (symbol === 'E' && /[0-9.]/.test(expression[offset - 1])) return symbol
    const v = r.inputs?.[symbol.charCodeAt(0) - 65]
    return v == null ? '？' : v < 0 ? '(' + v + ')' : String(v)
  })
}
export const displayValue = (v: number | null) => (v == null ? '—' : Number(v.toPrecision(12)))
