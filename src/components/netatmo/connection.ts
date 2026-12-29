// Narrow same-origin pilot; no global token refresh (it would rotate the exact initiating session).
export const returnPath = '/service-access/netatmo-return'
const endpoint = '/api/v1/service/access/netatmo/'
const returnKey = 'tp-netatmo-return-path'
export type ConnectionStatus = 'not_connected' | 'connecting' | 'authorized' | 'refreshing' | 'reauthorization_required'
export interface ConnectionState {
  status: ConnectionStatus
  action?: 'connect' | 'reconnect'
  telemetry_may_be_stale: boolean
}
const statuses = new Set<ConnectionStatus>(['not_connected', 'connecting', 'authorized', 'refreshing', 'reauthorization_required'])
export function safeServiceReturn(raw: string | null, origin: string): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//') || raw.includes('\\') || /[\x00-\x20]/.test(raw)) return '/device/integration'
  const u = new URL(raw, origin)
  if (u.origin !== origin || u.pathname !== '/device/service-details') return '/device/integration'
  // Only the existing listing route context, never foreign query or provider credentials.
  const q = new URLSearchParams()
  for (const k of ['id', 'service_type', 'service_name', 'service_identifier']) {
    const v = u.searchParams.get(k)
    if (v && v.length <= 200) q.set(k, v)
  }
  return u.pathname + (q.toString() ? '?' + q.toString() : '')
}
export function rememberServiceReturn(path: string, origin: string, storage: Pick<Storage, 'setItem'>) {
  storage.setItem(returnKey, safeServiceReturn(path, origin))
}
export function consumeServiceReturn(origin: string, storage: Pick<Storage, 'getItem' | 'removeItem'>) {
  const result = safeServiceReturn(storage.getItem(returnKey), origin)
  storage.removeItem(returnKey)
  return result
}
export function validateAuthorizeURL(raw: unknown, origin: string) {
  if (typeof raw !== 'string') throw new Error('connection unavailable')
  const u = new URL(raw)
  if (u.origin !== 'https://api.netatmo.com' || u.pathname !== '/oauth2/authorize' || u.username || u.password || u.hash) throw new Error('connection unavailable')
  const members: string[] = []
  u.searchParams.forEach((_v, k) => members.push(k))
  const keys = members.sort().join(',')
  if (keys !== 'client_id,redirect_uri,response_type,scope,state' || !u.searchParams.get('client_id') ||
      u.searchParams.get('redirect_uri') !== origin + returnPath || u.searchParams.get('response_type') !== 'code' ||
      u.searchParams.get('scope') !== 'read_station' || !/^[0-9a-f]{64}$/.test(u.searchParams.get('state') || '')) throw new Error('connection unavailable')
  return u.href
}
export function consumeReturnQuery(url: string, scrub: (path: string) => void) {
  const u = new URL(url)
  if (u.pathname !== returnPath) return null
  // Scrub synchronously (before router guards, visit history, or application startup). No local/session storage of code/state.
  scrub(returnPath)
  const q = u.searchParams
  const members: string[] = []
  q.forEach((_v, k) => members.push(k))
  if (u.hash || members.sort().join(',') !== 'code,state') return null
  const code = q.get('code') || '', state = q.get('state') || ''
  if (!/^[0-9a-f]{64}$/.test(state) || !code || code.length > 2048 || /[\x00-\x20\x7f]/.test(code)) return null
  return { state, code }
}
export async function postNetatmo(path: 'status' | 'connect' | 'finish' | 'discover' | 'import' | 'disconnect', payload: unknown, token: string, requester = fetch): Promise<unknown> {
  if (!token) throw new Error('connection unavailable')
  const response = await requester(endpoint + path, {
    method: 'POST',
    cache: 'no-store',
    credentials: 'omit',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    headers: { 'Content-Type': 'application/json', 'x-token': token },
    body: JSON.stringify(payload)
  })
  if (!response.ok) throw new Error('connection unavailable')
  return await response.json()
}
export function parseStatus(value: unknown): ConnectionState {
  if (typeof value !== 'object' || !value) throw new Error('connection unavailable')
  const v = value as Partial<ConnectionState>
  if (!v.status || !statuses.has(v.status) || typeof v.telemetry_may_be_stale !== 'boolean') throw new Error('connection unavailable')
  const action = v.status === 'not_connected' ? 'connect' : v.status === 'reauthorization_required' ? 'reconnect' : undefined
  if (v.action !== action || v.telemetry_may_be_stale !== (v.status !== 'authorized')) throw new Error('connection unavailable')
  return { status: v.status, action, telemetry_may_be_stale: v.telemetry_may_be_stale }
}

export interface NetatmoStation {
  device_name: string
  device_number: string
  is_bind: boolean
}
export function parseDiscovery(value: unknown): NetatmoStation {
  if (!value || typeof value !== 'object') throw new Error('connection unavailable')
  const v = value as { total?: unknown; list?: unknown }
  if (v.total !== 1 || !Array.isArray(v.list) || v.list.length !== 1) throw new Error('connection unavailable')
  const row = v.list[0]
  if (!row || typeof row !== 'object' || row.device_name !== 'Netatmo Weather Station' ||
      typeof row.device_number !== 'string' || !/^netatmo-[0-9a-f]{32}$/.test(row.device_number) ||
      typeof row.is_bind !== 'boolean' || row.protocol_config !== JSON.stringify({ device_number: row.device_number })) throw new Error('connection unavailable')
  return { device_name: row.device_name, device_number: row.device_number, is_bind: row.is_bind }
}
export function parseImport(value: unknown) {
  if (!value || typeof value !== 'object') throw new Error('device import unavailable')
  const v = value as { device_id?: unknown; created?: unknown }
  if (typeof v.device_id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v.device_id) || typeof v.created !== 'boolean') throw new Error('device import unavailable')
  return { device_id: v.device_id, created: v.created }
}
