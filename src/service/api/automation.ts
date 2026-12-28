import { templateNative } from './template-native'
import { deviceMetrics, templateMetrics } from './device-metrics-native'

/** 获取设备配置下拉菜单 */
export const deviceConfigAll = async (params: any) => {
  try {
    const data: { id: string; name: string }[] = []
    const search = String(params?.device_config_name || '')
      .trim()
      .toLowerCase()
    for (let page = 1; ; page++) {
      const result = await templateNative.list({ page, pageSize: 100 })
      for (const template of result.items) {
        const model = template.configuration.model
        if (model?.modelId && model.publishedRevision > 0 && template.name.toLowerCase().includes(search)) {
          data.push({ id: template.id, name: template.name })
        }
      }
      if (!result.items.length || page * 100 >= result.total) break
    }
    return { data, error: null }
  } catch (error) {
    window.$message?.error('设备模板列表读取失败，请重试')
    return { data: [], error }
  }
}

/** 单个设备条件选择下拉菜单 */
export const deviceMetricsConditionMenu = async (params: any) => {
  return deviceMetrics(params.device_id, ['TELEMETRY', 'ATTRIBUTE', 'EVENT'])
}

/** 单类设备条件选择下拉菜单 */
export const configMetricsConditionMenu = async (params: any) => {
  return templateMetrics(params.device_config_id, ['TELEMETRY', 'ATTRIBUTE', 'EVENT'])
}

/** 单个设备动作选择下拉菜单 */
export const deviceMetricsMenu = async (params: any) => {
  return deviceMetrics(params.device_id, ['COMMAND'])
}

/** 单类设备动作选择下拉菜单 */
export const deviceConfigMetricsMenu = async (params: any) => {
  return templateMetrics(params.device_config_id, ['COMMAND'])
}
