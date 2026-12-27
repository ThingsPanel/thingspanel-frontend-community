<template>
  <div ref="container" class="thingsvis-widget-container"></div>
</template>

<script setup lang="ts">
import { buildRequestedAlarmStatusData, DEVICE_ALARM_STATUS_FIELD_IDS } from '@/utils/thingsvis/device-alarms'
import { ref, onMounted, onBeforeUnmount, watch } from 'vue'
import { ThingsVisClient } from '@/utils/thingsvis/sdk/client'
import { attributeDataPub, commandDataPub, telemetryDataHistoryList } from '@/service/api/device'
import { getPlatformApiBase, getThingsVisApiBase } from '@/utils/thingsvis/constants'
import { canonicalizeThingsVisConfig } from '@/utils/thingsvis/chart-config-normalizer'
import { normalizePlatformWriteValue } from '@/utils/thingsvis/platform-fields'
import {
  assertWriteSource,
  createWriteGuard,
  isPublishSuccess,
  normalizeChartActions,
  resolveChartWrite,
  viewerChart,
  waitForPublish
} from '@/utils/thingsvis/chart-control'
import { localStg } from '@/utils/storage'
import { deviceRuntimeNative } from '@/service/api/device-runtime-native'
import { fetchNativeHistoryRows } from '@/utils/thingsvis/native-history'
import { nativeChartCommandWriter } from '@/utils/thingsvis/native-command-write-client'

const writeNativeCommand = nativeChartCommandWriter()

const FIELD_BINDING_EXPR_RE = /^\{\{\s*ds\.([^.\s]+)\.data(?:\.(.+?))?\s*\}\}$/
const FIELD_BINDING_EXPR_GLOBAL_RE = /\{\{\s*ds\.([^.\s]+)\.data(?:\.(.+?))?\s*\}\}/g
const HISTORY_FIELD_SUFFIX = '__history'
const TEMPLATE_DEVICE_ID = '__template__'
const RUNTIME_STATUS_FIELD_IDS = new Set(['is_online', 'online_text', 'online_status_updated_at'])
const HISTORY_TIME_RANGE_BY_PRESET: Record<string, string> = {
  '1h': 'last_1h',
  '6h': 'last_6h',
  '24h': 'last_24h',
  '7d': 'last_7d',
  '30d': 'last_30d',
  all: 'last_30d'
}
const HISTORY_TIME_RANGE_WEIGHT: Record<string, number> = {
  last_1h: 1,
  last_6h: 2,
  last_24h: 3,
  last_7d: 4,
  last_30d: 5
}
const EZUIKIT_PLAYBACK_COMMAND = 'playback'
/** Default cloud-recording spaceId for EZVIZ 云录制 playback (direct fill, not from telemetry). */
const EZUIKIT_DEFAULT_SPACE_ID = '361254'
const firstWrite = createWriteGuard()

const props = defineProps<{
  /** Initial configuration (JSON page schema) */
  config: any
  /** Optional: real-time data pushed by the host */
  data?: Record<string, any>
  /** Optional: platform field schema forwarded to the ThingsVis editor */
  platformFields?: any[]
  /** Optional: device entries forwarded to the ThingsVis editor (enables Device Fields in Field Picker) */
  platformDevices?: any[]
  /** Optional: iframe height */
  /** Render mode: 'viewer' (read-only preview) | 'editor' (visual editor) */
  mode?: 'viewer' | 'editor'
  /** Optional: current device ID — used to route tv:platform-write back to the platform API */
  deviceId?: string
  /** Native device context must never fall back to a legacy write transport. */
  nativeDevice?: boolean
  /** Optional: ring buffer capacity for current device platform data. */
  bufferSize?: number
}>()

const emit = defineEmits<{
  (e: 'save', config: any): void
  (e: 'change', config: any): void
  (e: 'ready'): void
}>()

const container = ref<HTMLElement | null>(null)
let client: ThingsVisClient | null = null
let viewerResizeObserver: ResizeObserver | null = null

const getPreviewDeviceId = () => {
  if (typeof props.deviceId === 'string' && props.deviceId.trim()) return props.deviceId

  if (props.platformDevices?.length === 1) {
    const deviceId = props.platformDevices[0]?.deviceId
    if (typeof deviceId === 'string' && deviceId.trim()) return deviceId
  }

  return undefined
}

const getEmbeddedContext = () => {
  if (props.deviceId === TEMPLATE_DEVICE_ID) return 'device-template'
  if (getPreviewDeviceId()) return 'current-device'
  return 'dashboard'
}

const getPlatformDevices = () => {
  if (Array.isArray(props.platformDevices) && props.platformDevices.length > 0) return clone(props.platformDevices)
  if (getEmbeddedContext() !== 'device-template') return []
  return [
    {
      deviceId: TEMPLATE_DEVICE_ID,
      deviceName: '物模型字段',
      groupId: TEMPLATE_DEVICE_ID,
      groupName: '物模型字段',
      fields: clone(props.platformFields || [])
    }
  ]
}

const isPlatformFieldDataSource = (dataSource: any) => {
  const type = typeof dataSource?.type === 'string' ? dataSource.type.toUpperCase() : ''
  return type === 'PLATFORM_FIELD' || type === 'PLATFORM'
}

const getFieldDataTypeMap = () => {
  return getPlatformFields().reduce<Record<string, string>>((acc, field) => {
    const fieldDataType = typeof field?.dataType === 'string' ? field.dataType : ''
    for (const key of [field?.id, field?.name]) {
      if (typeof key === 'string' && key.trim() && acc[key] === undefined) acc[key] = fieldDataType
    }
    return acc
  }, {})
}

const getPlatformFields = () => {
  const candidates = [
    ...(Array.isArray(props.platformFields) ? props.platformFields : []),
    ...(Array.isArray(props.config?.platformFields) ? props.config.platformFields : []),
    ...(Array.isArray(props.platformDevices)
      ? props.platformDevices.flatMap((device: any) => (Array.isArray(device?.fields) ? device.fields : []))
      : [])
  ]
  const seen = new Set<string>()
  return candidates.filter(field => {
    const identity = `${String(field?.dataType || '')}\u0000${String(field?.id || '')}\u0000${String(field?.name || '')}`
    if (!field || seen.has(identity)) return false
    seen.add(identity)
    return true
  })
}

const parseFieldBindingExpression = (expression: unknown) => {
  if (typeof expression !== 'string') return null
  const match = FIELD_BINDING_EXPR_RE.exec(expression.trim())
  if (!match?.[1] || !match?.[2]) return null

  return {
    dataSourceId: match[1],
    fieldPath: match[2]
  }
}

const normalizeViewerPlatformDataSources = (config: any) => {
  if (!config || props.mode !== 'viewer' || !Array.isArray(config.dataSources)) return config

  const previewDeviceId = getPreviewDeviceId()
  if (!previewDeviceId) return config

  return {
    ...config,
    dataSources: config.dataSources.map((dataSource: any) => {
      if (!isPlatformFieldDataSource(dataSource)) return dataSource
      if (dataSource?.config?.deviceId) return dataSource

      return {
        ...dataSource,
        config: {
          ...(dataSource.config || {}),
          deviceId: previewDeviceId
        }
      }
    })
  }
}

const normalizeTelemetryHistoryRows = (payload: any) => {
  const source = payload?.data !== undefined ? payload.data : payload
  const rows = Array.isArray(source)
    ? source
    : Array.isArray(source?.list)
      ? source.list
      : Array.isArray(source?.data)
        ? source.data
        : []

  return rows
    .map((item: any) => {
      const timestamp = item?.timestamp ?? item?.time ?? item?.ts ?? item?.x
      const value = item?.value ?? item?.y ?? item?.avg
      const ts =
        typeof timestamp === 'number'
          ? timestamp
          : typeof timestamp === 'string'
            ? Date.parse(timestamp)
            : Number(timestamp)
      return { timestamp, ts, value: Number(value) }
    })
    .filter((item: any) => Number.isFinite(item.ts) && Number.isFinite(item.value))
}

const ensureInteractiveWriteEvents = (config: any) =>
  props.mode === 'viewer' ? viewerChart(config, false) : normalizeChartActions(config)

const resolvePlatformDataSourceId = (config: any): string | undefined => {
  const dataSources = Array.isArray(config?.dataSources) ? config.dataSources : []
  const platformDs = dataSources.find((dataSource: any) => isPlatformFieldDataSource(dataSource))
  return typeof platformDs?.id === 'string' ? platformDs.id : undefined
}

const ensureEzuikitPlaybackEvents = (config: any) => {
  if (!config || !Array.isArray(config.nodes)) return config

  const dataSourceId = resolvePlatformDataSourceId(config)
  if (!dataSourceId) return config

  const upsertEvent = (events: any[], eventName: string, payload: string) => {
    const nextEvents = [...events]
    const index = nextEvents.findIndex(handler => handler?.event === eventName)
    const action = {
      type: 'callWrite',
      dataSourceId,
      payload
    }

    if (index >= 0) {
      const existing = nextEvents[index]
      const actions = Array.isArray(existing?.actions) ? existing.actions : []
      if (actions.length === 0) {
        nextEvents[index] = { ...existing, actions: [action] }
      }
      return nextEvents
    }

    nextEvents.push({ event: eventName, actions: [action] })
    return nextEvents
  }

  return {
    ...config,
    nodes: config.nodes.map((node: any) => {
      if (node?.type !== 'media/ezuikit-player') return node
      const events = Array.isArray(node?.events) ? node.events : []
      let nextEvents = upsertEvent(
        events,
        'playbackRequest',
        `({ ${JSON.stringify(EZUIKIT_PLAYBACK_COMMAND)}: payload })`
      )
      nextEvents = upsertEvent(
        nextEvents,
        'liveRequest',
        `({ ${JSON.stringify(EZUIKIT_PLAYBACK_COMMAND)}: { type: "live" } })`
      )

      const props = { ...(node.props || {}) }
      delete props.ezopenUrl
      delete props.playbackBegin
      delete props.playbackEnd
      delete props.streamSuffix
      delete props.playbackParamsUrl
      if (!String(props.spaceId ?? '').trim()) {
        props.spaceId = EZUIKIT_DEFAULT_SPACE_ID
      }
      if (!String(props.busType ?? '').trim()) {
        props.busType = '7'
      }

      const data = (Array.isArray(node?.data) ? node.data : []).filter(
        (binding: any) => !['ezopenUrl', 'playbackParamsUrl', 'spaceId', 'busType'].includes(binding?.targetProp)
      )
      const ensureBinding = (targetProp: string, fieldId: string) => {
        if (data.some((binding: any) => binding?.targetProp === targetProp)) return
        data.push({
          targetProp,
          expression: `{{ ds.${dataSourceId}.data.${fieldId} }}`
        })
      }
      ensureBinding('accessToken', 'ys7_playback_access_token')
      ensureBinding('deviceSerial', 'ys7_device_serial')
      ensureBinding('channelNo', 'ys7_channel_no')

      return { ...node, props, data, events: nextEvents }
    })
  }
}

const normalizeHistoryTimeRange = (value: unknown) => {
  if (typeof value !== 'string') return 'last_30d'
  if (value.startsWith('last_')) return value
  return HISTORY_TIME_RANGE_BY_PRESET[value] || 'last_30d'
}

const mergeHistoryTimeRange = (current: string | undefined, next: string) => {
  if (!current) return next
  const currentWeight = HISTORY_TIME_RANGE_WEIGHT[current] ?? 0
  const nextWeight = HISTORY_TIME_RANGE_WEIGHT[next] ?? 0
  return nextWeight > currentWeight ? next : current
}

const registerHistoryTimeRange = (requests: Map<string, string | undefined>, fieldId: string, timeRange?: string) => {
  const current = requests.get(fieldId)
  if (!timeRange) {
    if (!requests.has(fieldId)) requests.set(fieldId, current)
    return
  }

  requests.set(fieldId, mergeHistoryTimeRange(current, timeRange))
}

type HistoryRequestConfig = {
  timeRange?: string
  aggFunction?: string
  aggWindow?: string
}

const HISTORY_AGGREGATE_WINDOW_BY_RANGE: Record<string, string> = {
  last_5m: '30s',
  last_15m: '30s',
  last_30m: '30s',
  last_1h: '30s',
  last_3h: '30s',
  last_6h: '1m',
  last_12h: '2m',
  last_24h: '5m',
  last_3d: '10m',
  last_7d: '30m',
  last_15d: '1h',
  last_30d: '3h',
  last_60d: '6h',
  last_90d: '1d',
  last_6m: '7d',
  last_1y: '1mo'
}

const HISTORY_AGGREGATE_WINDOW_WEIGHT: Record<string, number> = {
  '30s': 1,
  '1m': 2,
  '2m': 3,
  '5m': 4,
  '10m': 5,
  '30m': 6,
  '1h': 7,
  '3h': 8,
  '6h': 9,
  '1d': 10,
  '7d': 11,
  '1mo': 12
}

const normalizeHistoryAggregateFunction = (value: unknown) => {
  const normalized = typeof value === 'string' ? value.trim().toLowerCase() : ''
  return ['avg', 'max', 'min', 'sum', 'diff'].includes(normalized) ? normalized : 'avg'
}

const resolveHistoryAggregateWindow = (timeRange: string, requestedWindow?: string) => {
  const minimumWindow = HISTORY_AGGREGATE_WINDOW_BY_RANGE[timeRange] || '30s'
  const requestedWeight = requestedWindow ? HISTORY_AGGREGATE_WINDOW_WEIGHT[requestedWindow] : undefined
  const minimumWeight = HISTORY_AGGREGATE_WINDOW_WEIGHT[minimumWindow] || 1

  // Every history request uses the aggregate API path. This also upgrades old
  // bindings that omitted aggWindow or explicitly persisted no_aggregate.
  if (requestedWeight && requestedWeight >= minimumWeight && requestedWindow) return requestedWindow
  return minimumWindow
}

const normalizeHistoryConfig = (config?: HistoryRequestConfig): Required<HistoryRequestConfig> => ({
  timeRange: normalizeHistoryTimeRange(config?.timeRange),
  aggFunction: normalizeHistoryAggregateFunction(config?.aggFunction),
  aggWindow: resolveHistoryAggregateWindow(normalizeHistoryTimeRange(config?.timeRange), config?.aggWindow)
})

const resolveNodeHistoryTimeRange = (node: any) => {
  return normalizeHistoryTimeRange(node?.props?.timeRangePreset)
}

const fetchTelemetryHistoryField = async (deviceId: string, fieldId: string, config?: HistoryRequestConfig) => {
  if (!deviceId || deviceId === TEMPLATE_DEVICE_ID || !fieldId) return []
  if (RUNTIME_STATUS_FIELD_IDS.has(fieldId)) return []

  const fieldDataTypeMap = getFieldDataTypeMap()
  if (fieldDataTypeMap[fieldId] && fieldDataTypeMap[fieldId] !== 'telemetry') return []

  try {
    const historyConfig = normalizeHistoryConfig(config)
    const native = await fetchNativeHistoryRows(deviceRuntimeNative, deviceId, fieldId, {
      timeRange: historyConfig.timeRange,
      aggFunction: historyConfig.aggFunction,
      aggWindow: historyConfig.aggWindow
    })
    if (native) return native
    const response = await telemetryDataHistoryList(
      {
        device_id: deviceId,
        key: fieldId,
        time_range: historyConfig.timeRange,
        aggregate_window: historyConfig.aggWindow,
        aggregate_function: historyConfig.aggFunction
      },
      { silentError: true } as any
    )
    if (response?.error) return []
    return normalizeTelemetryHistoryRows(response)
  } catch (error) {
    console.warn('[ThingsVisWidget] telemetry history request failed:', fieldId, error)
    return []
  }
}

const getFieldRoot = (fieldPath?: string) => {
  if (!fieldPath) return ''
  return fieldPath.split(/[.[\]]/).filter(Boolean)[0] || ''
}

const visitStringLeaves = (value: unknown, visitor: (input: string) => void) => {
  if (typeof value === 'string') {
    visitor(value)
    return
  }

  if (Array.isArray(value)) {
    value.forEach(item => visitStringLeaves(item, visitor))
    return
  }

  if (value && typeof value === 'object') {
    Object.values(value).forEach(item => visitStringLeaves(item, visitor))
  }
}

const collectConfiguredHistoryFields = (dataSourceId?: string) => {
  const requests = new Map<string, string>()
  const nodes = Array.isArray(props.config?.nodes) ? props.config.nodes : []

  nodes.forEach((node: any) => {
    const historyTimeRange = resolveNodeHistoryTimeRange(node)
    const bindings = Array.isArray(node?.data) ? node.data : []
    bindings.forEach((binding: any) => {
      const parsed = parseFieldBindingExpression(binding?.expression)
      if (!parsed || (dataSourceId && parsed.dataSourceId !== dataSourceId)) return

      const fieldRoot = getFieldRoot(parsed.fieldPath)
      if (!fieldRoot.endsWith(HISTORY_FIELD_SUFFIX)) return

      const sourceFieldId = fieldRoot.slice(0, -HISTORY_FIELD_SUFFIX.length)
      if (!sourceFieldId) return

      const bindingTimeRange = normalizeHistoryTimeRange(
        binding?.historyConfig?.timeRange || node?.props?.timeRangePreset
      )
      requests.set(sourceFieldId, mergeHistoryTimeRange(requests.get(sourceFieldId), bindingTimeRange))
    })

    // data 绑定已按自身的 historyConfig 处理，不能再次用图表的 all（30 天）覆盖。
    const { data: _bindings, ...nonBindingConfig } = node
    visitStringLeaves(nonBindingConfig, input => {
      FIELD_BINDING_EXPR_GLOBAL_RE.lastIndex = 0

      let match: RegExpExecArray | null
      while ((match = FIELD_BINDING_EXPR_GLOBAL_RE.exec(input)) !== null) {
        const matchedDataSourceId = match[1]
        if (!matchedDataSourceId || (dataSourceId && matchedDataSourceId !== dataSourceId)) continue

        const fieldRoot = getFieldRoot(match[2])
        if (!fieldRoot.endsWith(HISTORY_FIELD_SUFFIX)) continue

        const sourceFieldId = fieldRoot.slice(0, -HISTORY_FIELD_SUFFIX.length)
        if (!sourceFieldId) continue

        requests.set(sourceFieldId, mergeHistoryTimeRange(requests.get(sourceFieldId), historyTimeRange))
      }
    })
  })

  return requests
}

const getConfiguredPlatformDataSource = (dataSourceId?: string) => {
  if (!dataSourceId) return null
  const dataSources = Array.isArray(props.config?.dataSources) ? props.config.dataSources : []
  return dataSources.find((dataSource: any) => dataSource?.id === dataSourceId) || null
}

const shouldPrefillHistoryForDataSource = (dataSourceId?: string) => {
  const dataSource = getConfiguredPlatformDataSource(dataSourceId)
  const bufferSize = dataSource?.config?.bufferSize
  return typeof bufferSize === 'number' && Number.isFinite(bufferSize) && bufferSize > 0
}

const buildRequestedFieldData = async (fieldIds: string[], deviceId?: string) => {
  const currentData = props.data
  if (!fieldIds.length) return {}

  const result: Record<string, unknown> = {}

  fieldIds.forEach(fieldId => {
    if (fieldId.endsWith(HISTORY_FIELD_SUFFIX)) return
    if (currentData && Object.prototype.hasOwnProperty.call(currentData, fieldId)) {
      result[fieldId] = currentData[fieldId]
    }
  })

  return result
}

function normalizeViewerConfig(config: any) {
  if (!config || props.mode !== 'viewer') return config

  const platformNormalizedConfig = normalizeViewerPlatformDataSources(
    ensureEzuikitPlaybackEvents(ensureInteractiveWriteEvents(config))
  )

  const canvas = platformNormalizedConfig.canvas || platformNormalizedConfig.canvasConfig
  if (!canvas || canvas.mode !== 'infinite') return platformNormalizedConfig

  const nodes = Array.isArray(platformNormalizedConfig.nodes) ? platformNormalizedConfig.nodes : []
  const positionedNodes = nodes.filter((node: any) => {
    return [node?.x, node?.y, node?.width, node?.height].every(value => typeof value === 'number')
  })

  if (positionedNodes.length === 0) {
    return {
      ...platformNormalizedConfig,
      canvas: {
        ...canvas,
        scaleMode: canvas.scaleMode || 'fit-min'
      }
    }
  }

  const padding = 48
  const minX = Math.min(...positionedNodes.map((node: any) => node.x))
  const minY = Math.min(...positionedNodes.map((node: any) => node.y))
  const maxX = Math.max(...positionedNodes.map((node: any) => node.x + node.width))
  const maxY = Math.max(...positionedNodes.map((node: any) => node.y + node.height))

  const offsetX = padding - minX
  const offsetY = padding - minY

  return {
    ...platformNormalizedConfig,
    canvas: {
      ...canvas,
      width: Math.max(canvas.width || 0, Math.ceil(maxX - minX + padding * 2)),
      height: Math.max(canvas.height || 0, Math.ceil(maxY - minY + padding * 2)),
      scaleMode: canvas.scaleMode || 'fit-min'
    },
    nodes: nodes.map((node: any) => {
      if ([node?.x, node?.y].every(value => typeof value === 'number')) {
        return {
          ...node,
          x: node.x + offsetX,
          y: node.y + offsetY
        }
      }
      return node
    })
  }
}

const getLoadOptions = () => ({
  platformBufferSize: props.bufferSize ?? 0,
  platformDevices: getPlatformDevices(),
  deviceId: props.deviceId || getPreviewDeviceId(),
  thingsvisApiBaseUrl: getThingsVisApiBase(),
  platformApiBaseUrl: getPlatformApiBase(),
  platformToken: localStg.get('token') as string | undefined
})

const pushPlatformFieldData = (fields: Record<string, unknown>, deviceId?: string) => {
  if (!client) return
  if (!deviceId) return
  const payload = clone(fields) || {}
  client.pushPlatformFieldData(payload, deviceId)
}

function normalizeLoadConfig(config: any) {
  const canonicalConfig = canonicalizeThingsVisConfig(config)
  const writeNormalizedConfig = ensureInteractiveWriteEvents(ensureEzuikitPlaybackEvents(canonicalConfig))
  return normalizeViewerConfig(writeNormalizedConfig)
}

const pushPlatformFieldHistory = (
  fieldId: string,
  history: Array<{ value: unknown; ts: number }>,
  deviceId?: string
) => {
  if (!client) return
  if (!deviceId) return
  client.pushPlatformFieldHistory(fieldId, clone(history) || [], deviceId)
}

const postPlatformWriteResult = (
  requestId: string | undefined,
  source: MessageEventSource | null,
  origin: string,
  payload: Record<string, unknown>
) => {
  if (!requestId || !source || !('postMessage' in source)) return
  ;(source as Window).postMessage(
    {
      type: 'tv:platform-write-result',
      requestId,
      ...payload
    },
    origin
  )
}

const handlePlatformWrite = async (event: MessageEvent) => {
  if (event.data?.type !== 'tv:platform-write') return
  const frame = container.value?.querySelector('iframe')
  if (!frame || !event.source || event.source !== frame.contentWindow || event.origin !== new URL(frame.src).origin)
    return
  const { requestId, payload } = event.data
  if (typeof requestId !== 'string' || !firstWrite(requestId)) return
  const deviceId = props.deviceId
  try {
    if (
      props.mode !== 'viewer' ||
      !deviceId ||
      deviceId === TEMPLATE_DEVICE_ID ||
      (payload?.deviceId && payload.deviceId !== deviceId)
    )
      throw new Error('当前图表没有此设备的控制权限')
    assertWriteSource(props.config, payload?.dataSourceId, deviceId)
    const fields = props.platformFields || []
    const write = resolveChartWrite(fields, payload.data, props.nativeDevice)
    const field = fields.find(item => item.id === write.id && item.dataType === write.kind)
    if (!field) throw new Error('设备控制目标不存在')
    if (props.nativeDevice || field.nativeSchema) {
      const receipt = await waitForPublish(writeNativeCommand(deviceId, write.id, JSON.stringify(write.value)))
      if (!receipt.success) throw new Error(receipt.error || '设备命令未成功')
      postPlatformWriteResult(requestId, event.source, event.origin, receipt)
      return
    }
    const result = await waitForPublish(
      write.kind === 'command'
        ? commandDataPub({ device_id: deviceId, identify: write.id, value: JSON.stringify(write.value) })
        : attributeDataPub({
            device_id: deviceId,
            value: JSON.stringify({ [write.id]: normalizePlatformWriteValue(field, write.value) })
          })
    )
    if (!isPublishSuccess(result)) throw new Error('下发未成功，请检查权限及设备状态')
    postPlatformWriteResult(requestId, event.source, event.origin, { success: true })
  } catch (e) {
    const error = e instanceof Error ? e.message : '下发失败'
    postPlatformWriteResult(requestId, event.source, event.origin, { success: false, error })
    if (deviceId === props.deviceId) {
      window.$message?.error(error)
      if (props.data && deviceId) pushPlatformFieldData(props.data, deviceId)
    }
  }
}

const handleFieldDataRequest = async (event: MessageEvent) => {
  if (event.data?.type !== 'thingsvis:requestFieldData') return

  const payload = event.data?.payload as
    | {
        dataSourceId?: string
        deviceId?: string
        fieldIds?: string[]
        historyConfig?: HistoryRequestConfig
      }
    | undefined
  const fieldIds = Array.isArray(payload?.fieldIds)
    ? payload.fieldIds.filter((fieldId): fieldId is string => typeof fieldId === 'string')
    : []
  if (fieldIds.length === 0) return

  const previewDeviceId = getPreviewDeviceId()
  if (payload?.deviceId && previewDeviceId && payload.deviceId !== previewDeviceId) return
  const targetDeviceId = payload?.deviceId || previewDeviceId

  const currentFieldIds: string[] = []
  const explicitHistoryFieldIds: string[] = []
  const explicitHistorySourceFieldIds = new Set<string>()
  const historyRequests = new Map<string, string | undefined>()

  fieldIds.forEach(fieldId => {
    if (fieldId.endsWith(HISTORY_FIELD_SUFFIX)) {
      explicitHistoryFieldIds.push(fieldId)
      const sourceFieldId = fieldId.slice(0, -HISTORY_FIELD_SUFFIX.length)
      if (sourceFieldId) {
        explicitHistorySourceFieldIds.add(sourceFieldId)
        registerHistoryTimeRange(historyRequests, sourceFieldId)
      }
      return
    }

    currentFieldIds.push(fieldId)
  })

  const configuredHistoryFields = collectConfiguredHistoryFields(payload?.dataSourceId)

  if (shouldPrefillHistoryForDataSource(payload?.dataSourceId)) {
    const historyBoundFieldIds = new Set<string>([
      ...explicitHistorySourceFieldIds,
      ...Array.from(configuredHistoryFields.keys())
    ])

    const prefillFieldIds =
      historyBoundFieldIds.size > 0
        ? currentFieldIds.filter(fieldId => historyBoundFieldIds.has(fieldId))
        : currentFieldIds
    prefillFieldIds.forEach(fieldId => {
      if (!DEVICE_ALARM_STATUS_FIELD_IDS.has(fieldId)) registerHistoryTimeRange(historyRequests, fieldId)
    })
  }

  configuredHistoryFields.forEach((timeRange, fieldId) => {
    registerHistoryTimeRange(historyRequests, fieldId, timeRange)
  })

  const fields = {
    ...(await buildRequestedFieldData(currentFieldIds, targetDeviceId)),
    ...(await buildRequestedAlarmStatusData(currentFieldIds, targetDeviceId))
  }

  if (historyRequests.size > 0 && targetDeviceId) {
    const historyEntries = await Promise.all(
      Array.from(historyRequests.entries()).map(async ([fieldId, timeRange]) => {
        const rows = await fetchTelemetryHistoryField(targetDeviceId, fieldId, {
          ...(payload?.historyConfig || {}),
          timeRange: payload?.historyConfig?.timeRange || timeRange || 'last_30d'
        })
        return [fieldId, rows] as const
      })
    )

    historyEntries.forEach(([fieldId, rows]) => {
      if (rows.length > 0) {
        pushPlatformFieldHistory(fieldId, rows, targetDeviceId)
      }
      if (explicitHistoryFieldIds.includes(`${fieldId}${HISTORY_FIELD_SUFFIX}`)) {
        fields[`${fieldId}${HISTORY_FIELD_SUFFIX}`] = rows
      }
    })
  }

  if (Object.keys(fields).length === 0) return

  pushPlatformFieldData(fields, targetDeviceId)
}

// 辅助函数: 深拷贝以去除 Vue Proxy，防止 DataCloneError
const clone = (obj: any) => {
  if (!obj) return null
  try {
    return JSON.parse(JSON.stringify(obj))
  } catch (e) {
    console.error('JSON clone failed:', e)
    return {}
  }
}

import { getThingsVisToken } from '@/utils/thingsvis'

// 初始化客户端
onMounted(async () => {
  if (!container.value) return

  // Register platform-write listener for the lifetime of this component instance.
  window.addEventListener('message', handlePlatformWrite)
  window.addEventListener('message', handleFieldDataRequest)

  // 从环境变量读取 ThingsVis Studio URL
  let baseUrl = import.meta.env.VITE_THINGSVIS_STUDIO_URL || 'http://localhost:3000/main'
  // 移除可能的 hash 部分
  const hashIdx = baseUrl.indexOf('#')
  if (hashIdx !== -1) baseUrl = baseUrl.substring(0, hashIdx)

  // 获取 Token 以便 URL 优先鉴权
  let token = ''
  try {
    token = (await getThingsVisToken()) || ''
  } catch (error) {
    console.error('[ThingsVisWidget] getThingsVisToken failed, continuing without URL token:', error)
  }
  const tokenParams = token ? `&token=${token}` : ''
  const thingsvisApiBaseUrl = encodeURIComponent(getThingsVisApiBase())
  const platformApiBaseUrl = encodeURIComponent(getPlatformApiBase())
  const embeddedContext = getEmbeddedContext()
  const canvas = props.config?.canvas || {}
  const canvasWidth = Number(canvas.width) || 1920
  const canvasHeight = Number(canvas.height) || 1080
  const initialZoom =
    props.mode === 'editor' && embeddedContext === 'device-template'
      ? Math.max(
          0.1,
          Math.min(1, (window.innerWidth * 0.94 - 680) / canvasWidth, (window.innerHeight * 0.92 - 170) / canvasHeight)
        )
      : undefined
  const runtimeParams = `&context=${embeddedContext}&thingsvisApiBaseUrl=${thingsvisApiBaseUrl}&platformApiBaseUrl=${platformApiBaseUrl}${initialZoom ? `&initialZoom=${initialZoom}` : ''}`

  // 追加 saveTarget=host，告知 Editor 进入宿主托管模式
  const targetUrl =
    props.mode === 'editor'
      ? `${baseUrl}#/editor?mode=embedded&provider=thingspanel&saveTarget=host${tokenParams}${runtimeParams}`
      : `${baseUrl}#/embed?mode=embedded&provider=thingspanel&saveTarget=host${tokenParams}${runtimeParams}`

  client = new ThingsVisClient({
    container: container.value,
    mode: 'widget', // 始终是 widget 模式 (数据透传)
    url: targetUrl,
    style: {
      height: props.mode === 'viewer' ? '400px' : '100%',
      minHeight: '400px'
    }
  })

  if (props.mode === 'viewer') {
    const syncViewerHeight = () => {
      if (!container.value || !client) return
      const width = container.value.getBoundingClientRect().width
      client.setFrameHeight((canvasHeight * width) / canvasWidth)
    }
    syncViewerHeight()
    viewerResizeObserver = new ResizeObserver(syncViewerHeight)
    viewerResizeObserver.observe(container.value)
  }

  // Client Ready 时，发送初始数据
  // NOTE: loadWidgetConfig (tv:init) MUST be called before emit('ready') so that
  // when the parent's onVisReady fires and pushes platform-data, the PlatformFieldAdapter
  // is already being set up in the iframe (tv:init triggers datasource registration).
  client.on('ready', () => {
    client?.loadWidgetConfig(
      normalizeLoadConfig(clone(props.config || {})),
      clone(props.platformFields || []),
      getLoadOptions()
    )
    if (props.platformFields) client?.updateSchema(clone(props.platformFields))
    if (props.data) pushPlatformFieldData(props.data, props.deviceId || getPreviewDeviceId())
    emit('ready')
  })

  // 监听保存 (Guest -> Host)
  client.on('tv:save-config', (payload: any) => {
    // 兼容两种 payload 格式:
    // 1. triggerSave 路径: payload = { canvas, nodes, dataBindings, thumbnail, meta }
    // 2. request-save 路径: payload = { config: { meta, canvas, nodes, dataSources } }
    const config = payload?.config || payload
    emit('save', config)
    emit('change', config)
  })
})

// 响应式监听配置变化
watch(
  () => props.config,
  newVal => {
    if (client?.ready && newVal) {
      client.loadWidgetConfig(normalizeLoadConfig(clone(newVal)), clone(props.platformFields || []), getLoadOptions())
    }
  },
  { deep: true }
)

// 响应式监听数据变化
watch(
  () => props.data,
  newVal => {
    if (client?.ready && newVal) {
      pushPlatformFieldData(newVal, props.deviceId || getPreviewDeviceId())
    }
  },
  { deep: true }
)

// 响应式监听 Schema 变化
watch(
  () => props.platformFields,
  newVal => {
    if (client?.ready && newVal) {
      client.updateSchema(clone(newVal))
    }
  },
  { deep: true }
)

// 主动触发保存 (Host -> Guest -> Host:save)
const triggerSave = () => {
  client?.requestSave()
}

/**
 * Forward a real-time field value batch to the embedded ThingsVis widget.
 * Uses closure reference to `client` so it always reflects the live instance,
 * unlike the exposed `client` property which is snapshotted as null at setup time.
 */
const pushPlatformData = (fields: Record<string, unknown>, deviceId?: string) => {
  pushPlatformFieldData(fields, deviceId)
}

onBeforeUnmount(() => {
  viewerResizeObserver?.disconnect()
  viewerResizeObserver = null
  window.removeEventListener('message', handlePlatformWrite)
  window.removeEventListener('message', handleFieldDataRequest)
  if (client) {
    client.destroy()
    client = null
  }
})

defineExpose({
  triggerSave,
  client,
  pushPlatformData
})
</script>

<style scoped>
.thingsvis-widget-container {
  width: 100%;
  min-height: 100%;
  position: relative;
  /* 不设 overflow:hidden，避免截断内容 */
  overflow: auto;
  /* 确保有最小高度，否则iframe可能塌陷 */
  min-height: 400px;
}
</style>
