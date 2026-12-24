import { fetchLatestReadings } from './latest-readings'
import { deviceNative } from './device-native'
import { thingModelNative } from './thingmodel-native'
import { request } from '../request'
// Remove the incorrect import, as DeviceData is defined locally
// import type { DeviceData } from '@/views/device/utils/types';

// --- 添加接口定义 ---
// (如果这些类型已在全局定义，例如 src/types/api.d.ts，则应从那里导入)
export interface TelemetryItem {
  key: string
  label: string | null
  unit: string | null
  value: any
}

export interface DeviceData {
  device_id: string
  device_name: string
  is_online: number
  last_push_time: string
  telemetry_data: TelemetryItem[]
}

export interface ApiLatestTelemetryResponse {
  data: DeviceData[] | null
  error: string | object | null // 允许不同的错误类型
}

// Reintroduce the interface for the expected API response structure

// --- 接口定义结束 ---

// --- 定义 /board/tenant 返回的 data 类型 ---

// --- 类型定义结束 ---

/** 获取租户总数、昨日新增、本月新增以及月历史数据 */
export const tenant = async () => {
  const data = await request.get<Api.BaseApi.Data | null>('/board/tenant')
  return data
}

/** 获取租户看板数据 /board/tenant */

/** 更新模型详情数据 */
export const putTemplat = async (params: any) => {
  const data = await request.put<any>(`/device/template`, params)
  return data
}

/** 获取物模型详情数据 */
export const getTemplat = async (id: any) => {
  const data = await request.get<any>(`/device/template/detail/${id}`)
  return data
}

/** 获取遥测数据 */
export const telemetryApi = async (params: any) => {
  const data = await request.get<Api.BaseApi.ListData | null>('/device/model/telemetry', { params })
  return data
}
/** 获取遥测数据 */
export const telemetryLatestApi = async (id: string) => {
  try {
    const rows = await fetchLatestReadings(id, 'telemetry')
    if (!rows.length) return { data: rows, error: null }
    const labels = new Map<string, { label: string; unit?: string | null }>()
    try {
      const { binding } = await deviceNative.readTemplateBinding(id)
      const model = binding.modelBinding
      if (model?.snapshotId) {
        const version = await thingModelNative.version(model.modelId, model.publishedRevision)
        if (
          version.snapshotID === model.snapshotId &&
          version.modelID === model.modelId &&
          version.publishedRevision === model.publishedRevision
        ) {
          for (const field of version.model.fields) {
            if (field.kind === 'TELEMETRY' && field.access.read) {
              labels.set(field.identifier, { label: field.nameI18n.default, unit: field.unit })
            }
          }
        }
      }
    } catch {
      // Devices without a readable model still show their identifiers.
    }
    return { data: rows.map(row => ({ ...row, ...labels.get(row.key) })), error: null }
  } catch (error) {
    return { data: null, error }
  }
}

/** 获取最新的遥测数据 - Simplified Implementation */
export const getLatestTelemetryData = async () => {
  // 1. 调用 request.get，获取包装后的响应
  const data = await request.get<any>(`/device/telemetry/latest`) // 使用 any 避免复杂的包装类型

  // 3. 检查提取的 data 是否为数组或 null，然后返回
  return data
}

/** 获取属性数据 */
export const attributesApi = async (params: any) => {
  const data = await request.get<Api.BaseApi.ListData | null>('/device/model/attributes', { params })
  return data
}

/** 获取事件数据 */
export const eventsApi = async (params: any) => {
  const data = await request.get<Api.BaseApi.ListData | null>('/device/model/events', { params })
  return data
}

/** 获取命令数据 */
export const commandsApi = async (params: any) => {
  const data = await request.get<Api.BaseApi.ListData | null>('/device/model/commands', { params })
  return data
}

/** 获取设备在线趋势 */
export const getOnlineDeviceTrend = async () => {
  const data = await request.get<Api.BaseApi.Data | null>('/board/trend')
  return data
}

/** 获取告警数量 */
export const getAlarmCount = async () => {
  const data = await request.get<Api.BaseApi.Data | null>('/alarm/device/counts')
  return data
}

/** 获取当前系统指标 */
export const getSystemMetricsCurrent = async (params?: any): Promise<any> => {
  // Assuming the endpoint returns a generic structure or the exact structure is unknown
  const data = await request.get<any>('/system/metrics/current', { params })
  return data
}

/** 获取当前系统指标 */
export const getSysVersion = async (params?: any): Promise<any> => {
  // Assuming the endpoint returns a generic structure or the exact structure is unknown
  const data = await request.get<any>('/sys_version', {
    params
  })
  return data
}

/** 获取系统指标历史数据 */
export const getSystemMetricsHistory = async (params?: any): Promise<any> => {
  try {
    const data = await request.get<any>('/system/metrics/history', { params })
    // Log raw response
    return data
  } catch (error) {
    console.error('Error fetching system metrics history:', error)
    throw error // Re-throw the error after logging
  }
}
