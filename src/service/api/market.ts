import { request } from '../request'

/** 市场登录 */
export interface MarketAuthResponse {
  token: string
  refresh_token?: string
  expires_in?: number
  expires_at?: number
}

export const marketLogin = async (data: { username: string; password: string }) => {
  return await request.post<MarketAuthResponse>('/device/template/market/login', data)
}

export const marketRefresh = async (refresh_token: string) => {
  return await request.post<MarketAuthResponse>('/device/template/market/refresh', { refresh_token })
}

/** 发布设备配置到市场（同时发布 DeviceConfig 凭证协议 + DeviceTemplate 物模型+面板） */
export const publishToMarket = async (data: {
  device_config_id: string
  market_token: string
  market_name?: string
  brand?: string
  model?: string
  category?: string
  version?: string
  author?: string
  description?: string
  cover_url?: string
}) => {
  return await request.post<{ market_template_id: string }>('/device/template/market/publish', data)
}

/** 获取市场模板列表（通过后端代理） */
export const getMarketTemplates = async (params: {
  keyword?: string
  category?: string
  sort_by?: string
  page: number
  page_size: number
}) => {
  return await request.get<any>('/device/template/market/list', { params })
}

/** 获取市场模板详情 */
export const getMarketTemplateDetail = async (marketId: string) => {
  return await request.get<any>(`/device/template/market/detail/${marketId}`)
}

/** 从市场安装模板 */
export const installFromMarket = async (data: {
  market_template_id: string
  version: string
  market_token: string
}) => {
  const result = await request.post<any>('/device/template/market/install', data)
  const config = result.data?.device_config
  if (!result.error && config?.protocol_type === 'MODBUS_TCP' && config.device_type === '1') {
    const [{ templateNative }, { importMarketModbus }] = await Promise.all([
      import('./template-native'),
      import('./market-modbus')
    ])
    result.data.device_config_id = await importMarketModbus(templateNative, data.market_template_id, config)
  }
  return result
}
