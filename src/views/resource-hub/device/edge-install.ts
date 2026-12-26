import { localStg } from '@/utils/storage'

export type Installation = {
  status: string
  template_id?: string
  market_id?: string
  model?: string
  protocol?: string
  protocol_type?: string
  template_name?: string
  gateway_id?: string
  local_template_id: string
  device_id: string
  device_name: string
  dashboard_id: string
}

type EdgeTemplateRef = { id: string; market_id?: string; model?: string; name?: string }
type EdgeGatewayRef = { id: string }

async function edgeGet<T>(path: string): Promise<T | null> {
  const response = await fetch(path, {
    headers: { Accept: 'application/json', 'x-token': localStg.get('token') || '' },
    credentials: 'same-origin'
  })
  if (!response.ok) return null
  return response.json().catch(() => null)
}

/** Read every registered gateway/template pair so multiple installed resources survive refreshes. */
export async function installations(): Promise<Installation[]> {
  if (import.meta.env.VITE_EDGE_ENABLED !== 'Y') return []
  const catalog = await edgeGet<{ items?: EdgeTemplateRef[]; gateways?: EdgeGatewayRef[] }>('/api/edge/v1/catalog')
  const items = Array.isArray(catalog?.items) ? catalog.items.filter(item => item?.id) : []
  const gateways = Array.isArray(catalog?.gateways) ? catalog.gateways.filter(item => item?.id) : []
  const results = await Promise.all(items.flatMap(template => gateways.map(async (gateway): Promise<Installation | null> => {
    const query = new URLSearchParams({ gateway_id: gateway.id, template_id: template.id })
    const status = await edgeGet<Installation>(`/api/edge/v1/status?${query}`)
    if (!status || status.status !== 'ready') return null
    return {
      ...status,
      template_id: status.template_id || template.id,
      market_id: status.market_id || template.market_id,
      model: status.model || template.model,
      template_name: status.template_name || template.name,
      gateway_id: status.gateway_id || gateway.id
    }
  })))
  return results.filter(isInstallation)
}

function isInstallation(value: Installation | null): value is Installation {
  return value !== null
}

export async function installation(referenceId?: string): Promise<Installation | null> {
  const results = await installations()
  if (!referenceId) return results[0] || null
  return results.find(result => [result.device_id, result.local_template_id, result.dashboard_id, result.template_id, result.market_id].includes(referenceId)) || null
}

export function gatewayLink(kind: 'device' | 'template' | 'dashboard', id: string) {
  const path = {
    device: '/device/details',
    template: '/device/template/detail',
    dashboard: '/visualization/thingsvis'
  }[kind]
  return { path, query: { [kind === 'device' ? 'd_id' : 'id']: id, source: 'community-gateway' } }
}
