<template>
  <div class="thingsvis-frame-container" :class="{ 'thingsvis-frame-container--auto-height': autoHeight }">
    <iframe
      v-if="url"
      ref="iframeRef"
      :src="url"
      class="thingsvis-frame"
      frameborder="0"
      scrolling="no"
      allow="fullscreen; autoplay; clipboard-write"
      allowfullscreen
      @load="handleIframeLoad"
    ></iframe>
  </div>
</template>

<script setup lang="ts">
import { buildRequestedAlarmStatusData, DEVICE_ALARM_STATUS_FIELD_IDS } from '@/utils/thingsvis/device-alarms'
import { ref, onMounted, onBeforeUnmount, watch } from 'vue'
import { useRouter } from 'vue-router'
import { clearThingsVisToken, getThingsVisToken } from '@/utils/thingsvis'
import {
  deviceGroupTree,
  deviceList,
  deviceListByGroup,
  deviceDictProtocolServiceFirstLevel,
  deviceConfigInfo,
  telemetryDataCurrent,
  getAttributeDataSet,
  attributeDataPub,
  commandDataPub
} from '@/service/api/device'
import { getSelectServiceMenuList } from '@/service/api/plugin'
import { resolveDeviceNativeModel, hasNativeDeviceBinding } from '@/views/device/native-model-consumption'
import { nativeChartCommandWriter } from '@/utils/thingsvis/native-command-write-client'
import type { DeviceConfigNativeBinding } from '@/service/api/native-template-binding'
import { getThingsVisDashboard, updateThingsVisDashboard, type UpdateDashboardData } from '@/service/api/thingsvis'
import { getPlatformApiBase, getThingsVisApiBase } from '@/utils/thingsvis/constants'
import { findPlatformWriteTarget, normalizePlatformWriteValue } from '@/utils/thingsvis/platform-fields'
import {
  canHydrateThingsVisPreview,
  canonicalizeThingsVisConfig,
  ensureInteractiveWriteEvents
} from '@/utils/thingsvis/chart-config-normalizer'
import type { PlatformField } from '@/utils/thingsvis/types'
import { localStg } from '@/utils/storage'
import { getCurrentUserInfo, resolveThingsVisSpaceId } from '@/utils/thingsvis/space'
import { getWebsocketServerUrl } from '@/utils/common/tool'
import { resolveHostPreviewUrl } from '@/utils/thingsvis/share-url'

const EDITOR_GROUP_DEVICE_PAGE_SIZE = 1000
const DEFAULT_PLATFORM_BUFFER_SIZE = 100
const GENERATED_HOST_DATA_SOURCE_ID_RE = /^(?:__platform_.+__|thingspanel_.+)$/
const DATA_SOURCE_EXPRESSION_RE = /ds\.([^\s.}]+)\./g
const PLATFORM_DEVICE_DATA_SOURCE_ID_RE = /^__platform_(.+)__$/

const props = defineProps<{
  id: string
  mode?: string
  /** Resize iframe to reported content height (home embed uses outer page scroll) */
  autoHeight?: boolean
  schema?: {
    id?: string
    name?: string
    thumbnail?: string | null
    canvasConfig?: Record<string, unknown>
    nodes?: unknown[]
    dataSources?: unknown[]
    variables?: unknown[]
  } | null
}>()
const emit = defineEmits<{
  hostSaveSuccess: [payload: { id: string; name?: string }]
}>()

const router = useRouter()

// Device WebSocket management

const PING_INTERVAL_MS = 8_000
const WS_RECONNECT_DELAY_MS = 3_000

interface DeviceWsEntry {
  ws: WebSocket | null
  pingTimer: ReturnType<typeof setInterval> | null
  reconnectTimer: ReturnType<typeof setTimeout> | null
  destroyed: boolean
  device: { deviceId: string; fields: PlatformDeviceField[] }
}

interface DeviceStatusWsEntry {
  ws: WebSocket | null
  pingTimer: ReturnType<typeof setInterval> | null
  reconnectTimer: ReturnType<typeof setTimeout> | null
  destroyed: boolean
  deviceId: string
}

type PlatformDeviceField = Pick<
  PlatformField,
  'id' | 'name' | 'dataType' | 'type' | 'unit' | 'options' | 'writable' | 'nativeSchema'
> & { nativeDevice?: boolean }

type PlatformDeviceEntry = {
  deviceId: string
  deviceName: string
  groupId: string
  groupName: string
  deviceConfigId?: string
  deviceConfigName?: string
  isOnline?: number | string | boolean
  warnStatus?: string
  deviceType?: string
  accessWay?: string
  protocolType?: string
  lastPushTime?: string
  metadataError?: string
  nativeModelID?: string
  nativeSnapshotID?: string
  nativeRevision?: number
  nativeBindingRevision?: number
  fields: PlatformDeviceField[]
  presets: any[]
}

type PlatformDeviceGroupEntry = {
  groupId: string
  groupName: string
  deviceCount?: number
  parentId?: string | null
}

type DeviceFilterOption = {
  value: string
  label: string
}

const deviceWsMap = new Map<string, DeviceWsEntry>()
const deviceStatusWsMap = new Map<string, DeviceStatusWsEntry>()
const activePlatformDevices = new Map<string, { deviceId: string; fields: PlatformDeviceField[] }>()
const platformDeviceByIdPromise = new Map<string, Promise<PlatformDeviceEntry | null>>()
const currentDeviceFieldsCache = new Map<string, PlatformField[]>()
const currentDeviceFieldsPromise = new Map<string, Promise<PlatformField[]>>()
const requestedFieldDataPromise = new Map<string, Promise<Record<string, unknown>>>()
let platformDeviceGroupsCache: PlatformDeviceGroupEntry[] | null = null
let platformDeviceGroupsCachePromise: Promise<PlatformDeviceGroupEntry[]> | null = null
// Keep only the most recent picker page and field catalog while binding multiple properties.
let lastPickerPage: { key: string; expires: number; devices: PlatformDeviceEntry[]; total: number } | null = null
let lastPickerFields: { key: string; expires: number; data: PlatformDeviceMetadata } | null = null
let filterOptionsCache: {
  language: string
  expires: number
  request: ReturnType<typeof fetchDeviceFilterOptions>
} | null = null
const platformDevicesByGroupPromise = new Map<string, Promise<PlatformDeviceEntry[]>>()
const SILENT_REQUEST_CONFIG = { silentError: true } as const
let lastPlatformCacheScope: string | null | undefined

function resolvePlatformCacheScope(): string | null {
  const user = getCurrentUserInfo()
  const tenantId = String(user?.tenantId || user?.tenant_id || '').trim()
  const userId = firstString(user?.id, (user as any)?.userId, (user as any)?.user_id)
  if (!userId || (!tenantId && !user?.roles?.includes('SYS_ADMIN'))) return null
  return `${resolveThingsVisSpaceId(user)}:${tenantId || 'sys-admin'}:${user?.authority || ''}:${userId}`
}

function scopedPlatformCacheKey(key: string): string | null {
  const scope = resolvePlatformCacheScope()
  return scope ? `${scope}:${key}` : null
}

function assertPlatformCacheScope(scope: string | null) {
  if (resolvePlatformCacheScope() !== scope) throw new Error('会话已切换')
}

function clearPlatformMetadataCaches() {
  filterOptionsCache = null
  lastPickerPage = null
  lastPickerFields = null
  activePlatformDevices.clear()
  disconnectAllDeviceWs()
  deviceWsMap.clear()
  deviceStatusWsMap.clear()
  platformDeviceByIdPromise.clear()
  platformDeviceGroupsCache = null
  platformDeviceGroupsCachePromise = null
  platformDevicesByGroupPromise.clear()
  currentDeviceFieldsCache.clear()
  currentDeviceFieldsPromise.clear()
  requestedFieldDataPromise.clear()
}

function ensurePlatformCacheScope() {
  const scope = resolvePlatformCacheScope()
  if (lastPlatformCacheScope !== scope) {
    clearPlatformMetadataCaches()
    lastPlatformCacheScope = scope
  }
  return scope
}

function resolvePlatformBufferSize(dataSources: unknown): number {
  if (!Array.isArray(dataSources)) return 0
  return Math.max(
    0,
    ...dataSources.map((dataSource: any) => {
      const normalizedType = typeof dataSource?.type === 'string' ? dataSource.type.toUpperCase() : ''
      if (normalizedType !== 'PLATFORM_FIELD' && normalizedType !== 'PLATFORM') return 0
      const bufferSize = dataSource?.config?.bufferSize
      return typeof bufferSize === 'number' && Number.isFinite(bufferSize) ? Math.max(0, Math.trunc(bufferSize)) : 0
    })
  )
}

/** Extract flat key-value map from various WS response shapes. */
function extractWsFields(payload: unknown): Record<string, unknown> {
  if (!payload || typeof payload !== 'object') return {}
  const obj = payload as Record<string, unknown>

  // Unwrap envelope formats
  if (obj.fields && typeof obj.fields === 'object' && !Array.isArray(obj.fields)) {
    return extractWsFields(obj.fields)
  }
  if (obj.data !== undefined) return extractWsFields(obj.data)
  if (obj.payload !== undefined) return extractWsFields(obj.payload)

  // Array of { key, value } items
  if (Array.isArray(payload)) {
    const fields: Record<string, unknown> = {}
    ;(payload as Array<{ key?: string; label?: string; value?: unknown }>).forEach(item => {
      if (!item) return
      const k = item.key ?? item.label
      if (!k || k === 'systime') return
      if (item.value !== undefined) fields[k] = item.value
    })
    return fields
  }

  // Flat object
  const fields: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(obj)) {
    if (k !== 'systime') fields[k] = v
  }
  return fields
}

/**
 * Map raw WS field keys to canonical platform field IDs.
 * Tries field.id first, then field.name as fallback.
 * Retains raw keys so fields absent from the thing model remain available.
 */
function mapFieldIds(rawFields: Record<string, unknown>, deviceFields: PlatformDeviceField[]): Record<string, unknown> {
  if (deviceFields.length === 0) return rawFields
  const mapped: Record<string, unknown> = { ...rawFields }
  for (const field of deviceFields) {
    if (!field.id) continue
    const byId = rawFields[field.id]
    const byName = field.name !== undefined ? rawFields[field.name] : undefined
    if (byId !== undefined) mapped[field.id] = byId
    else if (byName !== undefined) mapped[field.id] = byName
  }
  return mapped
}

/** Open (or re-open) a telemetry WebSocket for one device. */
function connectDeviceWs(device: { deviceId: string; fields: PlatformDeviceField[] }) {
  const { deviceId } = device

  // Tear down any existing connection for this device
  const prev = deviceWsMap.get(deviceId)
  if (prev) {
    prev.destroyed = true
    if (prev.pingTimer) clearInterval(prev.pingTimer)
    if (prev.reconnectTimer) clearTimeout(prev.reconnectTimer)
    prev.ws?.close()
  }

  const entry: DeviceWsEntry = {
    ws: null,
    pingTimer: null,
    reconnectTimer: null,
    destroyed: false,
    device
  }
  deviceWsMap.set(deviceId, entry)

  function openWs() {
    if (entry.destroyed) return

    const token = localStg.get('token') as string | undefined
    if (!token) {
      entry.reconnectTimer = setTimeout(openWs, WS_RECONNECT_DELAY_MS)
      return
    }

    try {
      const wsUrl = `${getWebsocketServerUrl()}/telemetry/datas/current/ws`
      entry.ws = new WebSocket(wsUrl)
    } catch (err) {
      console.warn('[AppFrame] WS init failed for device', deviceId, err)
      entry.reconnectTimer = setTimeout(openWs, WS_RECONNECT_DELAY_MS)
      return
    }

    entry.ws.onopen = () => {
      if (!entry.ws) return
      entry.ws.send(JSON.stringify({ device_id: deviceId, token }))
      entry.pingTimer = setInterval(() => {
        if (entry.ws?.readyState === WebSocket.OPEN) entry.ws.send('ping')
      }, PING_INTERVAL_MS)
    }

    entry.ws.onmessage = evt => {
      if (typeof evt.data !== 'string' || evt.data === 'pong') return
      try {
        const msg = JSON.parse(evt.data)
        const rawFields = extractWsFields(msg)
        if (Object.keys(rawFields).length === 0) return
        const fields = mapFieldIds(rawFields, device.fields)
        postPlatformData(fields, deviceId)
      } catch {
        // ignore non-JSON frames
      }
    }

    entry.ws.onerror = () => {
      /* reconnect handled by onclose */
    }

    entry.ws.onclose = () => {
      if (entry.destroyed) return
      if (entry.pingTimer) {
        clearInterval(entry.pingTimer)
        entry.pingTimer = null
      }
      console.warn('[AppFrame] WS closed for device', deviceId, '- scheduling reconnect')
      entry.reconnectTimer = setTimeout(openWs, WS_RECONNECT_DELAY_MS)
    }
  }

  openWs()
}
function ensureDeviceWs(deviceId?: string) {
  if (!deviceId) return
  const device = activePlatformDevices.get(deviceId)
  if (!device) return
  const existing = deviceWsMap.get(deviceId)
  if (existing && !existing.destroyed) return
  connectDeviceWs(device)
}

function connectDeviceStatusWs(deviceId: string) {
  const prev = deviceStatusWsMap.get(deviceId)
  if (prev) {
    prev.destroyed = true
    if (prev.pingTimer) clearInterval(prev.pingTimer)
    if (prev.reconnectTimer) clearTimeout(prev.reconnectTimer)
    prev.ws?.close()
  }

  const entry: DeviceStatusWsEntry = {
    ws: null,
    pingTimer: null,
    reconnectTimer: null,
    destroyed: false,
    deviceId
  }
  deviceStatusWsMap.set(deviceId, entry)

  function openWs() {
    if (entry.destroyed) return
    const token = localStg.get('token') as string | undefined
    if (!token) {
      entry.reconnectTimer = setTimeout(openWs, WS_RECONNECT_DELAY_MS)
      return
    }
    try {
      entry.ws = new WebSocket(`${getWebsocketServerUrl()}/device/online/status/ws`)
    } catch (err) {
      console.warn('[AppFrame] Status WS init failed for device', deviceId, err)
      entry.reconnectTimer = setTimeout(openWs, WS_RECONNECT_DELAY_MS)
      return
    }
    entry.ws.onopen = () => {
      if (!entry.ws) return
      entry.ws.send(JSON.stringify({ device_id: deviceId, token }))
      entry.pingTimer = setInterval(() => {
        if (entry.ws?.readyState === WebSocket.OPEN) entry.ws.send('ping')
      }, PING_INTERVAL_MS)
    }
    entry.ws.onmessage = evt => {
      if (typeof evt.data !== 'string' || evt.data === 'pong') return
      try {
        const msg = JSON.parse(evt.data) as Record<string, unknown>
        if (typeof msg.is_online !== 'number') return
        postPlatformData(
          {
            is_online: msg.is_online,
            online_text: msg.is_online === 1 ? '在线' : '离线',
            online_status_updated_at: Date.now()
          },
          deviceId
        )
      } catch {
        // ignore non-JSON frames
      }
    }
    entry.ws.onerror = () => {
      /* reconnect handled by onclose */
    }
    entry.ws.onclose = () => {
      if (entry.destroyed) return
      if (entry.pingTimer) {
        clearInterval(entry.pingTimer)
        entry.pingTimer = null
      }
      entry.reconnectTimer = setTimeout(openWs, WS_RECONNECT_DELAY_MS)
    }
  }

  openWs()
}

function ensureDeviceStatusWs(deviceId?: string) {
  if (!deviceId) return
  const existing = deviceStatusWsMap.get(deviceId)
  if (existing && !existing.destroyed) return
  connectDeviceStatusWs(deviceId)
}

/** Disconnect and clean up all device WebSocket connections. */
function disconnectAllDeviceWs() {
  for (const entry of deviceWsMap.values()) {
    entry.destroyed = true
    if (entry.pingTimer) clearInterval(entry.pingTimer)
    if (entry.reconnectTimer) clearTimeout(entry.reconnectTimer)
    entry.ws?.close()
  }
  deviceWsMap.clear()

  for (const entry of deviceStatusWsMap.values()) {
    entry.destroyed = true
    if (entry.pingTimer) clearInterval(entry.pingTimer)
    if (entry.reconnectTimer) clearTimeout(entry.reconnectTimer)
    entry.ws?.close()
  }
  deviceStatusWsMap.clear()
}

// End WebSocket management

/**
 * Guard against concurrent tv:ready re-inits.
 * Studio sends tv:ready twice (once on load, once after bootstrap completes).
 * Both trigger editor/viewer bootstrap work. Without a guard,
 * the second call tears down WS while the first is still completing.
 */
let initInProgress = false
let pendingInitDebounceTimer: ReturnType<typeof setTimeout> | null = null
let pendingInitRetryTimer: ReturnType<typeof setTimeout> | null = null
let lastInitCompletedSignature = ''
let lastHostSaveSignature = ''
let pendingHostSaveSignature = ''
let pendingHostSavePromise: Promise<void> | null = null
let initRetryAttempt = 0

type PlatformSourceDescriptor = {
  id: string
  deviceId?: string
  requestedFields: string[]
}

const token = ref('')
const url = ref('')
const iframeRef = ref<HTMLIFrameElement>()
let reportedIframeHeight = 0

function computeGridEmbedHeightFromSchema(
  schema?: {
    canvasConfig?: Record<string, unknown>
    nodes?: unknown[]
  } | null
): number | null {
  const normalized = schema ? canonicalizeThingsVisConfig({ canvas: schema.canvasConfig, nodes: schema.nodes }) : null
  const canvas = normalized?.canvas
  const nodes = normalized?.nodes
  if (!canvas || !Array.isArray(nodes)) return null

  const mode = typeof canvas.mode === 'string' ? canvas.mode : ''
  const hasGrid = mode === 'grid' || typeof canvas.gridRowHeight === 'number' || typeof canvas.gridCols === 'number'
  if (!hasGrid) return null

  const rowHeight =
    typeof canvas.gridRowHeight === 'number'
      ? canvas.gridRowHeight
      : typeof canvas.rowHeight === 'number'
        ? canvas.rowHeight
        : 50
  const gap = typeof canvas.gridGap === 'number' ? canvas.gridGap : typeof canvas.gap === 'number' ? canvas.gap : 10
  const padding = typeof canvas.padding === 'number' ? canvas.padding : 0
  let maxRow = 0

  nodes.forEach(node => {
    const grid = (node as { grid?: { y?: number; h?: number } })?.grid
    if (grid && typeof grid.y === 'number' && typeof grid.h === 'number') {
      maxRow = Math.max(maxRow, grid.y + grid.h)
    }
  })

  if (maxRow <= 0) return null
  return maxRow * (rowHeight + gap) - gap + padding * 2
}

let pendingIframeHeightRaf = 0

function applyIframeHeight(height: number) {
  if (!iframeRef.value || !Number.isFinite(height) || height <= 0) return
  const next = Math.ceil(height)
  if (Math.abs(next - reportedIframeHeight) < 2) return

  if (pendingIframeHeightRaf) cancelAnimationFrame(pendingIframeHeightRaf)
  pendingIframeHeightRaf = requestAnimationFrame(() => {
    pendingIframeHeightRaf = 0
    if (!iframeRef.value) return
    reportedIframeHeight = next
    iframeRef.value.style.height = `${next}px`
    const container = iframeRef.value.parentElement as HTMLElement | null
    if (container) container.style.height = `${next}px`
  })
}
let viewerHydrationTimers: Array<ReturnType<typeof setTimeout>> = []
let viewerHydrationInFlight = false
let viewerHydrationDone = false
let thingsVisReady = false
let thingsVisLoaded = false

let viewerDashboardConfigCache: Record<string, unknown> | null = null
let viewerDashboardConfigPromise: Promise<Record<string, unknown> | null> | null = null
let viewerDashboardConfigCacheId: string | null = null

async function fetchDashboardWithRetry(id: string) {
  let result = await getThingsVisDashboard(id)

  if (result.error?.status === 401) {
    clearThingsVisToken()
    result = await getThingsVisDashboard(id)
  }

  return result
}

function cloneDashboardConfig<T>(config: T): T {
  if (!config || typeof config !== 'object') return config
  return JSON.parse(JSON.stringify(config))
}

function normalizeDashboardConfig<T>(config: T): T {
  return ensureInteractiveWriteEvents(canonicalizeThingsVisConfig(cloneDashboardConfig(config))) as T
}

function hasCompleteDashboardSchema<
  S extends {
    canvasConfig?: Record<string, unknown>
    nodes?: unknown[]
    dataSources?: unknown[]
    variables?: unknown[]
  }
>(schema?: S | null): schema is NonNullable<S> {
  if (!schema || !schema.canvasConfig || typeof schema.canvasConfig !== 'object') return false
  if (!Array.isArray(schema.nodes)) return false
  if (!Array.isArray(schema.dataSources)) return false
  return true
}

function normalizeEditorGroupId(groupId?: unknown, fallbackName?: unknown): string {
  const normalized = String(groupId || fallbackName || '__ungrouped__').trim()
  return normalized || '__ungrouped__'
}

function normalizeEditorGroupName(groupName?: unknown, fallbackId?: unknown): string {
  const normalized = String(groupName || fallbackId || 'Ungrouped').trim()
  return normalized || 'Ungrouped'
}

function firstString(...values: unknown[]): string | undefined {
  for (const value of values) {
    if (value === undefined || value === null) continue
    const normalized = String(value).trim()
    if (normalized) return normalized
  }
  return undefined
}

function firstNumber(...values: unknown[]): number | undefined {
  for (const value of values) {
    if (typeof value === 'number' && Number.isFinite(value)) return value
    if (typeof value === 'string' && value.trim()) {
      const parsed = Number(value)
      if (Number.isFinite(parsed)) return parsed
    }
  }
  return undefined
}

function asRecord(value: unknown): Record<string, any> {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, any>) : {}
}

function normalizeCanvasBackground(background: unknown): Record<string, unknown> {
  if (background && typeof background === 'object' && !Array.isArray(background)) {
    return background as Record<string, unknown>
  }

  const color = typeof background === 'string' && background.trim().length > 0 ? background : 'transparent'

  return { color }
}

function registerActivePlatformDevices(devices: PlatformDeviceEntry[]) {
  ensurePlatformCacheScope()
  devices.forEach(device => {
    if (!device?.deviceId) return
    activePlatformDevices.set(device.deviceId, {
      deviceId: device.deviceId,
      fields: Array.isArray(device.fields) ? device.fields : []
    })
  })
}

function updateActivePlatformDeviceFields(deviceId: string, fields: PlatformDeviceField[]) {
  ensurePlatformCacheScope()
  const normalizedFields = Array.isArray(fields) ? fields : []
  activePlatformDevices.set(deviceId, { deviceId, fields: normalizedFields })

  const wsEntry = deviceWsMap.get(deviceId)
  if (wsEntry) {
    wsEntry.device.fields = normalizedFields
  }
}

function flattenDeviceGroupTree(
  nodes: unknown[],
  groups = new Map<string, PlatformDeviceGroupEntry>()
): PlatformDeviceGroupEntry[] {
  nodes.forEach(node => {
    if (!node || typeof node !== 'object') return
    const treeNode = asRecord(node)
    const rawGroup = asRecord(treeNode.group || treeNode.data || treeNode)
    const groupId = normalizeEditorGroupId(
      firstString(rawGroup.id, rawGroup.group_id, rawGroup.groupId, rawGroup.value, treeNode.id, treeNode.group_id),
      firstString(rawGroup.name, rawGroup.group_name, rawGroup.groupName, rawGroup.label, treeNode.name, treeNode.label)
    )
    const groupName = normalizeEditorGroupName(
      firstString(
        rawGroup.name,
        rawGroup.group_name,
        rawGroup.groupName,
        rawGroup.label,
        treeNode.name,
        treeNode.label
      ),
      groupId
    )
    const parentId = firstString(rawGroup.parent_id, rawGroup.parentId, treeNode.parent_id, treeNode.parentId)
    const deviceCount = firstNumber(
      treeNode.deviceCount,
      treeNode.device_count,
      rawGroup.deviceCount,
      rawGroup.device_count
    )
    groups.set(groupId, {
      groupId,
      groupName,
      ...(deviceCount !== undefined ? { deviceCount } : {}),
      ...(parentId !== undefined ? { parentId } : {})
    })

    const children = Array.isArray(treeNode.children)
      ? treeNode.children
      : Array.isArray(treeNode.child)
        ? treeNode.child
        : Array.isArray(treeNode.list)
          ? treeNode.list
          : []

    if (children.length > 0) {
      flattenDeviceGroupTree(children, groups)
    }
  })

  return Array.from(groups.values()).sort((a, b) => a.groupName.localeCompare(b.groupName))
}

function clearViewerHydrationTimers() {
  viewerHydrationTimers.forEach(timer => clearTimeout(timer))
  viewerHydrationTimers = []
}

function resetViewerHydrationState() {
  clearViewerHydrationTimers()
  viewerHydrationInFlight = false
  viewerHydrationDone = false
}

function getThingsVisTargetOrigin(): string {
  try {
    return new URL(getStudioBase()).origin
  } catch {
    return window.location.origin
  }
}

function postToThingsVis(type: string, payload: Record<string, unknown>) {
  const win = iframeRef.value?.contentWindow
  if (!win) return
  win.postMessage({ type, payload }, getThingsVisTargetOrigin())
}

function postPlatformData(fields: Record<string, unknown>, deviceId?: string, dataSourceId?: string) {
  if (Object.keys(fields).length === 0) return
  // The embedded runtime installs PlatformFieldAdapter only immediately before
  // LOADED. Dropping an early hydration packet here is preferable to making the
  // first preview depend on a later user interaction.
  if (props.mode === 'viewer' && !canHydrateThingsVisPreview({ ready: thingsVisReady, loaded: thingsVisLoaded })) return

  postToThingsVis('tv:platform-data', {
    dataSourceId,
    deviceId,
    fields
  })

  if (deviceId) {
    postToThingsVis('tv:platform-data', { fields })
  }
}

function parsePlatformDeviceIdFromDataSourceId(dataSourceId: unknown): string | undefined {
  if (typeof dataSourceId !== 'string') return undefined
  const matched = PLATFORM_DEVICE_DATA_SOURCE_ID_RE.exec(dataSourceId)
  return firstString(matched?.[1])
}

const FIELD_BINDING_EXPR_RE = /\{\{\s*ds\.([^.\s}]+)\.([^}]+?)\s*\}\}/g

function collectRequestedFieldsFromValue(value: unknown, requests: Map<string, Set<string>>) {
  if (typeof value === 'string') {
    let match: RegExpExecArray | null = null
    FIELD_BINDING_EXPR_RE.lastIndex = 0
    while ((match = FIELD_BINDING_EXPR_RE.exec(value)) !== null) {
      const dataSourceId = match[1]
      const fieldPath = match[2]?.trim()
      if (!dataSourceId || !fieldPath) continue
      const normalizedPath = fieldPath.replace(/^data(?:\.|\[)/, '')
      const fieldId = normalizedPath.split(/[.[\]\s?:+\-*/=!<>&|(),]/).filter(Boolean)[0]
      if (!fieldId) continue
      const fields = requests.get(dataSourceId) ?? new Set<string>()
      fields.add(fieldId)
      requests.set(dataSourceId, fields)
    }
    return
  }

  if (Array.isArray(value)) {
    value.forEach(item => collectRequestedFieldsFromValue(item, requests))
    return
  }

  if (!value || typeof value !== 'object') return

  Object.values(value as Record<string, unknown>).forEach(item => {
    collectRequestedFieldsFromValue(item, requests)
  })
}

function collectPlatformSourceDescriptors(config: any): PlatformSourceDescriptor[] {
  const requests = new Map<string, Set<string>>()
  collectRequestedFieldsFromValue(config?.nodes, requests)

  const dataSources = Array.isArray(config?.dataSources) ? config.dataSources : []
  const descriptors = dataSources
    .filter((dataSource: any) => {
      const typeStr = typeof dataSource?.type === 'string' ? dataSource.type.toUpperCase() : ''
      return typeStr === 'PLATFORM_FIELD' || typeStr === 'PLATFORM'
    })
    .map((dataSource: any) => {
      const requestedFields = new Set<string>(
        Array.isArray(dataSource?.config?.requestedFields)
          ? dataSource.config.requestedFields.filter(
              (fieldId: unknown): fieldId is string => typeof fieldId === 'string'
            )
          : []
      )
      const bindingFields = requests.get(String(dataSource.id))
      if (bindingFields) {
        bindingFields.forEach(fieldId => requestedFields.add(fieldId))
      }

      const normalizedRequestedFields = Array.from(requestedFields)
      const configuredDeviceId =
        typeof dataSource?.config?.deviceId === 'string' ? dataSource.config.deviceId : undefined

      return {
        id: String(dataSource.id),
        deviceId: configuredDeviceId || parsePlatformDeviceIdFromDataSourceId(dataSource.id),
        requestedFields: normalizedRequestedFields
      }
    })

  return descriptors
}

function syncActivePlatformDevicesFromConfig(config: any) {
  ensurePlatformCacheScope()
  activePlatformDevices.clear()

  collectPlatformSourceDescriptors(config).forEach(descriptor => {
    if (!descriptor.deviceId || activePlatformDevices.has(descriptor.deviceId)) return

    activePlatformDevices.set(descriptor.deviceId, {
      deviceId: descriptor.deviceId,
      fields: []
    })
  })
}

async function loadViewerDashboardConfig(): Promise<Record<string, unknown> | null> {
  if (props.mode !== 'viewer') return null
  if (props.schema) {
    return normalizeDashboardConfig({
      id: props.schema.id || props.id,
      name: props.schema.name,
      canvas: props.schema.canvasConfig,
      nodes: Array.isArray(props.schema.nodes) ? props.schema.nodes : [],
      dataSources: Array.isArray(props.schema.dataSources) ? props.schema.dataSources : [],
      variables: Array.isArray(props.schema.variables) ? props.schema.variables : []
    })
  }
  if (viewerDashboardConfigCache && viewerDashboardConfigCacheId === props.id) return viewerDashboardConfigCache
  if (viewerDashboardConfigPromise) return viewerDashboardConfigPromise

  viewerDashboardConfigPromise = (async () => {
    try {
      const { data, error } = await fetchDashboardWithRetry(props.id)
      if (error || !data) return null

      viewerDashboardConfigCacheId = props.id
      viewerDashboardConfigCache = normalizeDashboardConfig({
        id: data.id,
        name: data.name,
        canvas: data.canvasConfig,
        nodes: Array.isArray(data.nodes) ? data.nodes : [],
        dataSources: Array.isArray(data.dataSources) ? data.dataSources : [],
        variables: Array.isArray(data.variables) ? data.variables : []
      })
      return viewerDashboardConfigCache
    } catch (error) {
      console.warn('[AppFrame] Failed to load viewer dashboard config for hydration:', props.id, error)
      return null
    } finally {
      viewerDashboardConfigPromise = null
    }
  })()

  return viewerDashboardConfigPromise
}

/** Strip any hash fragment and return the bare Studio HTML base URL. */
function getStudioBase(): string {
  const raw = (import.meta.env.VITE_THINGSVIS_STUDIO_URL as string) || 'http://localhost:3000/main'
  const hashIdx = raw.indexOf('#')
  return hashIdx !== -1 ? raw.substring(0, hashIdx) : raw
}

function buildThingsVisFrameUrl(thingsVisToken: string): string {
  const thingsvisApiBaseUrl = encodeURIComponent(getThingsVisApiBase())
  const platformApiBaseUrl = encodeURIComponent(getPlatformApiBase())
  const saveTarget = 'host'
  const embedSizing = props.autoHeight ? '&embedSizing=content' : ''
  const hostPreviewUrl = encodeURIComponent(
    resolveHostPreviewUrl(router.resolve({ path: '/tv-preview', query: { id: props.id } }).href, window.location.href)
  )
  const hostShare = `&hostPreviewUrl=${hostPreviewUrl}`

  if (props.mode === 'viewer') {
    return `${getStudioBase()}#/embed?mode=embedded&provider=thingspanel&context=dashboard&saveTarget=${saveTarget}&token=${thingsVisToken}&thingsvisApiBaseUrl=${thingsvisApiBaseUrl}&platformApiBaseUrl=${platformApiBaseUrl}${embedSizing}${hostShare}`
  }

  return `${getStudioBase()}#/editor?mode=embedded&provider=thingspanel&context=dashboard&saveTarget=${saveTarget}&token=${thingsVisToken}&thingsvisApiBaseUrl=${thingsvisApiBaseUrl}&platformApiBaseUrl=${platformApiBaseUrl}${embedSizing}${hostShare}`
}

function unwrapList(payload: any): any[] {
  if (Array.isArray(payload?.list)) return payload.list
  if (Array.isArray(payload)) return payload
  return []
}

function parseTemplateChartConfig(rawConfig: unknown): Record<string, unknown> | null {
  if (typeof rawConfig === 'string') {
    if (!rawConfig.trim()) return null
    try {
      const parsed = JSON.parse(rawConfig)
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null
    } catch (error) {
      console.warn('[AppFrame] Failed to parse template chart config', error)
      return null
    }
  }

  if (rawConfig && typeof rawConfig === 'object' && !Array.isArray(rawConfig)) {
    return rawConfig as Record<string, unknown>
  }

  return null
}

function buildDeviceWidgetPresets(sourceKey: string, rawConfig: unknown, fields: PlatformDeviceField[] = []): any[] {
  const config = parseTemplateChartConfig(rawConfig)
  const fieldMap = new Map(fields.map(field => [field.id, field]))
  const nodes = Array.isArray(config?.nodes)
    ? config.nodes.filter(
        (node): node is Record<string, unknown> => Boolean(node) && typeof node === 'object' && !Array.isArray(node)
      )
    : config?.nodesById && typeof config.nodesById === 'object' && !Array.isArray(config.nodesById)
      ? Object.values(config.nodesById).filter(
          (node): node is Record<string, unknown> => Boolean(node) && typeof node === 'object' && !Array.isArray(node)
        )
      : []

  const resolveNodePresetName = (node: Record<string, unknown>, index: number) => {
    const props =
      node.props && typeof node.props === 'object' && !Array.isArray(node.props)
        ? (node.props as Record<string, unknown>)
        : {}

    return String(
      node.name || props.title || props.label || props.text || props.placeholder || node.type || `组件 ${index + 1}`
    )
  }

  const resolveBoundField = (widget: Record<string, unknown>) => {
    const match = /\{\{\s*ds\.[^.\s}]+\.data\.([^.[\]\s}]+)/.exec(JSON.stringify(widget))
    const fieldId = match?.[1]
    if (!fieldId) return {}
    const field = fieldMap.get(fieldId)
    return { fieldId, fieldName: field?.name || fieldId }
  }

  const nodePresets = nodes.map((node, index) => ({
    id: `${sourceKey}-web-node-${String(node.id || index)}`,
    name: resolveNodePresetName(node, index),
    widget: node,
    ...resolveBoundField(node),
    ...(typeof node.thumbnail === 'string' ? { thumbnail: node.thumbnail } : {})
  }))

  const presetMap = config?.device_widget_presets
  if (!presetMap || typeof presetMap !== 'object' || Array.isArray(presetMap)) return nodePresets

  const storedPresets = Object.entries(presetMap).flatMap(([presetKey, entries]) => {
    if (!Array.isArray(entries)) return []

    return entries.flatMap((entry: any, index) => {
      if (!entry?.widget || typeof entry.widget !== 'object' || Array.isArray(entry.widget)) return []

      const presetKeyMatch = /^(?:telemetry|attributes)_(.+)$/.exec(presetKey)
      const fieldId = presetKeyMatch?.[1]
      const field = fieldId ? fieldMap.get(fieldId) : undefined

      return [
        {
          id: `${sourceKey}-stored-${String(entry.id || `${presetKey}-${index}`)}`,
          name: String(entry.name || '组件预设'),
          widget: entry.widget,
          ...(fieldId ? { fieldId, fieldName: field?.name || fieldId } : resolveBoundField(entry.widget)),
          ...(typeof entry.thumbnail === 'string' ? { thumbnail: entry.thumbnail } : {})
        }
      ]
    })
  })

  return [...nodePresets, ...storedPresets]
}

type PlatformDeviceMetadata = Pick<
  PlatformDeviceEntry,
  | 'fields'
  | 'presets'
  | 'metadataError'
  | 'nativeModelID'
  | 'nativeSnapshotID'
  | 'nativeRevision'
  | 'nativeBindingRevision'
>

async function loadDeviceFieldMetadata(
  deviceId: string,
  configId?: string,
  row?: any
): Promise<PlatformDeviceMetadata> {
  let config = asRecord(row?.device_config || row?.deviceConfig || row)
  if (configId) {
    config = await loadDeviceConfigBinding(configId)
  }

  const binding = { ...config, id: configId || String(config.id || '') } as DeviceConfigNativeBinding
  if (hasNativeDeviceBinding(binding)) {
    let resolved: Awaited<ReturnType<typeof resolveDeviceNativeModel>>
    try {
      resolved = await resolveDeviceNativeModel(binding)
    } catch {
      throw new Error('设备物模型配置不完整，请联系管理员检查')
    }
    if (!resolved) throw new Error('设备物模型配置不完整，请联系管理员检查')
    const fields = resolved.platformFields as PlatformDeviceField[]
    const sourceKey = `native-${configId || binding.id}-binding-${resolved.bindingRevision}`
    return {
      fields,
      presets: buildDeviceWidgetPresets(sourceKey, resolved.snapshot.resources?.webChartConfig, fields),
      nativeModelID: resolved.snapshot.modelID,
      nativeSnapshotID: resolved.snapshot.snapshotID,
      nativeRevision: resolved.snapshot.publishedRevision,
      nativeBindingRevision: resolved.bindingRevision
    }
  }

  const legacyTemplateId = firstString(
    config.device_template_id,
    config.deviceTemplateId,
    row?.device_template_id,
    row?.device_config?.device_template_id,
    row?.device_config?.deviceTemplateId
  )
  if (legacyTemplateId) {
    return {
      fields: [] as PlatformDeviceField[],
      presets: [],
      metadataError: '设备物模型配置不完整，请联系管理员检查'
    }
  }

  return { fields: (await loadCurrentDeviceFields(deviceId)) as PlatformDeviceField[], presets: [] as any[] }
}

async function loadDeviceConfigBinding(configId: string): Promise<DeviceConfigNativeBinding> {
  const response = await deviceConfigInfo({ id: configId })
  if (response?.error || !response?.data || typeof response.data !== 'object' || Array.isArray(response.data)) {
    throw new Error('设备物模型配置不完整，请联系管理员检查')
  }
  return { ...asRecord(response.data), id: configId } as DeviceConfigNativeBinding
}

function inferCurrentDeviceFieldType(value: unknown): PlatformField['type'] {
  if (typeof value === 'number' && Number.isFinite(value)) return 'number'
  if (typeof value === 'boolean') return 'boolean'
  if (value !== null && typeof value === 'object') return 'json'
  return 'string'
}

function buildCurrentDeviceFields(telemetryItems: unknown[], attributeItems: unknown[]): PlatformField[] {
  const fieldsById = new Map<string, PlatformField>()
  const collect = (item: any, dataType: 'telemetry' | 'attribute') => {
    const rawId = item?.key ?? item?.label
    if (typeof rawId !== 'string' && typeof rawId !== 'number') return
    const id = String(rawId).trim()
    if (!id || fieldsById.has(id)) return
    const label = typeof item?.label === 'string' ? item.label.trim() : ''
    fieldsById.set(id, {
      id,
      name: label || id,
      type: inferCurrentDeviceFieldType(item?.value),
      dataType
    })
  }

  telemetryItems.forEach(item => collect(item, 'telemetry'))
  attributeItems.forEach(item => collect(item, 'attribute'))
  return Array.from(fieldsById.values())
}

async function loadCurrentDeviceFields(deviceId: string): Promise<PlatformField[]> {
  const cacheScope = resolvePlatformCacheScope()
  const cacheKey = cacheScope ? `${cacheScope}:current-fields:${deviceId}` : null
  const cached = cacheKey ? currentDeviceFieldsCache.get(cacheKey) : undefined
  if (cached) return cached

  const pending = cacheKey ? currentDeviceFieldsPromise.get(cacheKey) : undefined
  if (pending) return pending

  const promise = (async () => {
    const [telemetryResult, attributeResult] = await Promise.allSettled([
      telemetryDataCurrent(deviceId, SILENT_REQUEST_CONFIG),
      getAttributeDataSet({ device_id: deviceId }, SILENT_REQUEST_CONFIG)
    ])
    if (
      telemetryResult.status !== 'fulfilled' ||
      telemetryResult.value?.error ||
      attributeResult.status !== 'fulfilled' ||
      attributeResult.value?.error
    ) {
      throw new Error('物模型字段读取失败')
    }
    const fields = buildCurrentDeviceFields(
      unwrapList(telemetryResult.value.data),
      unwrapList(attributeResult.value.data)
    )
    if (cacheKey && resolvePlatformCacheScope() === cacheScope) currentDeviceFieldsCache.set(cacheKey, fields)
    return fields
  })()

  if (cacheKey) currentDeviceFieldsPromise.set(cacheKey, promise)
  promise.then(
    () => {
      if (cacheKey) currentDeviceFieldsPromise.delete(cacheKey)
    },
    () => {
      if (cacheKey) currentDeviceFieldsPromise.delete(cacheKey)
    }
  )
  return promise
}

async function buildRequestedFieldData(fieldIds: unknown[], deviceId?: string): Promise<Record<string, unknown>> {
  const requestedFields = Array.isArray(fieldIds)
    ? fieldIds.filter((fieldId): fieldId is string => typeof fieldId === 'string')
    : []

  if (!deviceId || requestedFields.length === 0) return {}

  const requestKey = scopedPlatformCacheKey(`${deviceId}:${[...new Set(requestedFields)].sort().join(',')}`)
  const pending = requestKey ? requestedFieldDataPromise.get(requestKey) : undefined
  if (pending) return pending

  const promise = buildRequestedFieldDataUncached(requestedFields, deviceId)
  if (requestKey) requestedFieldDataPromise.set(requestKey, promise)
  promise.then(
    () => {
      if (requestKey) requestedFieldDataPromise.delete(requestKey)
    },
    () => {
      if (requestKey) requestedFieldDataPromise.delete(requestKey)
    }
  )
  return promise
}

async function buildRequestedFieldDataUncached(
  requestedFields: string[],
  deviceId: string
): Promise<Record<string, unknown>> {
  const alarmFieldIds = requestedFields.filter(fieldId => DEVICE_ALARM_STATUS_FIELD_IDS.has(fieldId))
  const currentFieldIds = requestedFields.filter(
    fieldId => !fieldId.endsWith('__history') && !DEVICE_ALARM_STATUS_FIELD_IDS.has(fieldId)
  )
  const result: Record<string, unknown> = {}

  if (alarmFieldIds.length > 0) {
    Object.assign(result, await buildRequestedAlarmStatusData(alarmFieldIds, deviceId))
  }

  if (currentFieldIds.length === 0) return result

  const [telemetryResult, attributeResult] = await Promise.allSettled([
    telemetryDataCurrent(deviceId, SILENT_REQUEST_CONFIG),
    getAttributeDataSet({ device_id: deviceId }, SILENT_REQUEST_CONFIG)
  ])

  const telemetryRes = telemetryResult.status === 'fulfilled' ? telemetryResult.value : null
  const attributeRes = attributeResult.status === 'fulfilled' ? attributeResult.value : null

  const kvMap: Record<string, unknown> = {}
  const collect = (item: any) => {
    if (item?.key !== undefined) kvMap[item.key] = item.value
    if (item?.label) kvMap[item.label] = item.value
  }

  if (Array.isArray(telemetryRes?.data)) telemetryRes.data.forEach(collect)
  if (Array.isArray(attributeRes?.data)) attributeRes.data.forEach(collect)

  currentFieldIds.forEach(fieldId => {
    if (kvMap[fieldId] !== undefined) result[fieldId] = kvMap[fieldId]
  })
  return result
}

async function hydrateConfiguredPlatformSources(): Promise<boolean> {
  const config = await loadViewerDashboardConfig()
  if (!config) return false

  const descriptors = collectPlatformSourceDescriptors(config)
  if (descriptors.length === 0) return true

  const handledDeviceIds = new Set<string>()

  for (const descriptor of descriptors) {
    const requestedFields = descriptor.requestedFields
    if (!descriptor.deviceId) continue

    if (handledDeviceIds.has(descriptor.deviceId)) continue
    handledDeviceIds.add(descriptor.deviceId)

    if (requestedFields.length === 0) continue

    ensureDeviceWs(descriptor.deviceId)
    ensureDeviceStatusWs(descriptor.deviceId)

    const fields = await buildRequestedFieldData(requestedFields, descriptor.deviceId)
    postPlatformData(fields, descriptor.deviceId, descriptor.id)
  }

  return true
}

function scheduleViewerHydration() {
  if (props.mode !== 'viewer') return
  if (viewerHydrationDone || viewerHydrationInFlight) return

  clearViewerHydrationTimers()

  const timer = setTimeout(async () => {
    if (viewerHydrationDone || viewerHydrationInFlight) return

    viewerHydrationInFlight = true
    try {
      const hasConfig = await hydrateConfiguredPlatformSources()
      if (hasConfig) {
        viewerHydrationDone = true
      }
    } finally {
      viewerHydrationInFlight = false
    }
  }, 200)

  viewerHydrationTimers.push(timer)
}

function resolveWriteDeviceId(payload: Record<string, unknown>): string | undefined {
  if (typeof payload.deviceId === 'string' && payload.deviceId) {
    return payload.deviceId
  }

  const dataSourceId = typeof payload.dataSourceId === 'string' ? payload.dataSourceId : ''
  const match = dataSourceId.match(/^__platform_(.+)__$/)
  if (match?.[1]) {
    return match[1]
  }

  return undefined
}

function resolveWriteFieldId(data: unknown): string | undefined {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return undefined
  const keys = Object.keys(data as Record<string, unknown>)
  return keys.length === 1 ? keys[0] : undefined
}

async function resolveWriteField(deviceId: string, fieldId?: string): Promise<PlatformDeviceField | undefined> {
  if (!fieldId) return undefined
  const loadedDevice = await buildPlatformDeviceById(deviceId)
  if (loadedDevice) {
    registerActivePlatformDevices([loadedDevice])
    const field = findPlatformWriteTarget(loadedDevice.fields, fieldId)
    return field
      ? { ...field, nativeDevice: Boolean(loadedDevice.nativeModelID || loadedDevice.nativeSnapshotID) }
      : undefined
  }
  return undefined
}

function normalizePlatformWriteData(field: PlatformDeviceField | undefined, data: unknown): unknown {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return data
  const entries = Object.entries(data as Record<string, unknown>)
  if (entries.length !== 1) return data
  const [fieldId, value] = entries[0]!
  return field ? { [fieldId]: normalizePlatformWriteValue(field, value) } : data
}

function resolveCommandWrite(data: unknown, fieldId?: string): { identify: string; value: string } | null {
  if (!fieldId || !data || typeof data !== 'object' || Array.isArray(data)) return null
  const params = (data as Record<string, unknown>)[fieldId]
  return {
    identify: fieldId,
    value: JSON.stringify(params ?? {})
  }
}

function postPlatformWriteResult(requestId: string | undefined, payload: Record<string, unknown>) {
  if (!requestId) return
  const win = iframeRef.value?.contentWindow
  if (!win) return
  win.postMessage(
    {
      type: 'tv:platform-write-result',
      requestId,
      ...payload
    },
    getThingsVisTargetOrigin()
  )
}

function isPlatformWriteSuccessful(result: any) {
  return result?.error == null && result?.success !== false
}

function collectReferencedDataSourceIds(value: unknown, referencedIds = new Set<string>()): Set<string> {
  if (typeof value === 'string') {
    DATA_SOURCE_EXPRESSION_RE.lastIndex = 0
    let match: RegExpExecArray | null
    while ((match = DATA_SOURCE_EXPRESSION_RE.exec(value))) {
      if (match[1]) referencedIds.add(match[1])
    }
    return referencedIds
  }

  if (Array.isArray(value)) {
    value.forEach(item => collectReferencedDataSourceIds(item, referencedIds))
    return referencedIds
  }

  if (value && typeof value === 'object') {
    Object.entries(value as Record<string, unknown>).forEach(([key, item]) => {
      if (key === 'dataSourceId' && typeof item === 'string') {
        referencedIds.add(item)
      }
      collectReferencedDataSourceIds(item, referencedIds)
    })
  }

  return referencedIds
}

function sanitizeDataSourcesForHostSave(nodes: unknown, dataSources: unknown): unknown[] {
  if (!Array.isArray(dataSources)) return []

  const referencedIds = collectReferencedDataSourceIds(nodes)
  return dataSources
    .filter((dataSource: any) => {
      const id = typeof dataSource?.id === 'string' ? dataSource.id : ''
      if (props.mode === 'editor' && /^thingspanel_.+$/.test(id)) return true
      if (!GENERATED_HOST_DATA_SOURCE_ID_RE.test(id)) return true
      return referencedIds.has(id)
    })
    .map((dataSource: any) => {
      const { __editorAutoManual: _editorMetadata, ...persistedDataSource } = dataSource
      return persistedDataSource
    })
}

const writeNativeCommand = nativeChartCommandWriter()

async function handlePlatformWrite(payload: Record<string, unknown>, requestId?: string) {
  const deviceId = resolveWriteDeviceId(payload)
  const fieldId = resolveWriteFieldId(payload.data)
  if (!deviceId || payload.data === undefined) {
    postPlatformWriteResult(requestId, {
      success: false,
      error: 'Missing deviceId or data'
    })
    return
  }

  const requestScope = ensurePlatformCacheScope()
  try {
    const field = await resolveWriteField(deviceId, fieldId)
    assertPlatformCacheScope(requestScope)
    if (!field || field.writable !== true || !['attribute', 'command'].includes(field.dataType)) {
      postPlatformWriteResult(requestId, { success: false, error: '该字段不能控制设备，请选择可写属性或命令' })
      return
    }
    const data = normalizePlatformWriteData(field, payload.data)
    const value = typeof data === 'string' ? data : JSON.stringify(data)
    const fieldType = field?.dataType
    let result: any

    if ((field.nativeDevice || field.nativeSchema) && fieldType !== 'command') {
      throw new Error('原生设备控制必须使用声明的命令')
    }
    if (fieldType === 'attribute') {
      result = await attributeDataPub({ device_id: deviceId, value })
    } else if (fieldType === 'command') {
      const commandWrite = resolveCommandWrite(data, fieldId)
      if (!commandWrite) {
        postPlatformWriteResult(requestId, {
          success: false,
          error: 'Command write requires a single command field payload'
        })
        return
      }
      if (field.nativeDevice || field.nativeSchema) {
        const accepted = await writeNativeCommand(deviceId, commandWrite.identify, commandWrite.value)
        assertPlatformCacheScope(requestScope)
        postPlatformWriteResult(requestId, accepted)
        return
      }
      result = await commandDataPub({ device_id: deviceId, identify: commandWrite.identify, value: commandWrite.value })
    } else {
      postPlatformWriteResult(requestId, {
        success: false,
        error: `Unsupported write field type '${fieldType}'`
      })
      return
    }

    if (!isPlatformWriteSuccessful(result)) {
      postPlatformWriteResult(requestId, {
        success: false,
        error: result?.error || 'Platform write failed'
      })
      return
    }

    // Keep writable attribute previews in sync after the platform accepts the write.
    if (fieldType !== 'command' && data && typeof data === 'object' && !Array.isArray(data)) {
      postPlatformData(data as Record<string, unknown>, deviceId, payload.dataSourceId as string | undefined)
    }

    postPlatformWriteResult(requestId, {
      success: true,
      echo: result?.data ?? data
    })
  } catch (error) {
    console.error('[AppFrame] Failed to publish platform write:', error)
    const message = error instanceof Error ? error.message : String(error || 'Platform write failed')
    postPlatformWriteResult(requestId, {
      success: false,
      error: message
    })
  }
}

async function handleHostSave(payload: Record<string, unknown>) {
  const rawConfig = payload.config && typeof payload.config === 'object' ? payload.config : payload
  const config = normalizeDashboardConfig(rawConfig) as Record<string, unknown>
  const meta = (config.meta as Record<string, unknown> | undefined) || {}
  const canvas = config.canvas
  const updatePayload: UpdateDashboardData = {}

  if (typeof meta.name === 'string') {
    updatePayload.name = meta.name
  }
  if (canvas && typeof canvas === 'object') {
    const normalizedCanvas = { ...(canvas as Record<string, unknown>) }
    normalizedCanvas.background = normalizeCanvasBackground(normalizedCanvas.background)
    updatePayload.canvasConfig = normalizedCanvas
  }
  if (Array.isArray(config.nodes)) {
    updatePayload.nodes = config.nodes
  }
  if (Array.isArray(config.dataSources)) {
    updatePayload.dataSources = sanitizeDataSourcesForHostSave(config.nodes, config.dataSources)
  }
  if (config.variables !== undefined) {
    updatePayload.variables = config.variables as unknown[]
  }

  const thumbnail =
    typeof meta.thumbnail === 'string'
      ? meta.thumbnail
      : typeof payload.thumbnail === 'string'
        ? payload.thumbnail
        : undefined

  if (thumbnail !== undefined) {
    updatePayload.thumbnail = thumbnail
  }

  const saveSignature = JSON.stringify({ id: props.id, payload: updatePayload })
  if (saveSignature === lastHostSaveSignature) return
  if (saveSignature === pendingHostSaveSignature && pendingHostSavePromise) {
    await pendingHostSavePromise
    return
  }

  pendingHostSaveSignature = saveSignature
  pendingHostSavePromise = (async () => {
    let result = await updateThingsVisDashboard(props.id, updatePayload)

    if (result.error?.status === 401) {
      clearThingsVisToken()
      result = await updateThingsVisDashboard(props.id, updatePayload)
    }

    if (!result.error) {
      lastHostSaveSignature = saveSignature
    }

    // if (result.error) {
    //   console.error('[AppFrame] Failed to save dashboard via host bridge:', result.error)
    //   if ((window as any).$message) {
    //     ;(window as any).$message.error(`保存失败: ${result.error.status} ${result.error.message || '未知错误'}`)
    //   }
    //   return
    // }

    // if ((window as any).$message) {
    //   ;(window as any).$message.success('保存成功')
    // }

    emit('hostSaveSuccess', {
      id: props.id,
      name: typeof updatePayload.name === 'string' ? updatePayload.name : undefined
    })
  })().finally(() => {
    if (pendingHostSaveSignature === saveSignature) {
      pendingHostSaveSignature = ''
      pendingHostSavePromise = null
    }
  })

  await pendingHostSavePromise
}

function resolveDeviceConfigName(config: any, configId: string): string {
  return (
    firstString(
      config?.name,
      config?.device_config_name,
      config?.deviceConfigName,
      config?.config_name,
      config?.configName,
      configId
    ) || configId
  )
}

function buildDeviceFilterOptions() {
  const scope = ensurePlatformCacheScope()
  const language = localStg.get('lang') ?? 'zh-CN'
  if (scope && filterOptionsCache?.language === language && filterOptionsCache.expires > Date.now()) {
    return filterOptionsCache.request
  }
  const request = fetchDeviceFilterOptions(language)
  if (scope) {
    filterOptionsCache = { language, expires: Date.now() + 60000, request }
    const invalidate = () => {
      if (filterOptionsCache?.request === request) filterOptionsCache = null
    }
    request.then(options => {
      if (!options.deviceConfigs.length || !options.serviceOptions.length) invalidate()
    }, invalidate)
  }
  return request
}

async function fetchDeviceFilterOptions(language: string): Promise<{
  deviceConfigs: DeviceFilterOption[]
  serviceOptions: DeviceFilterOption[]
}> {
  const [configRes, serviceRes] = await Promise.allSettled([
    getSelectServiceMenuList({}),
    deviceDictProtocolServiceFirstLevel({ language_code: language })
  ])

  const deviceConfigs =
    configRes.status === 'fulfilled'
      ? unwrapList(configRes.value?.data)
          .map((config: any): DeviceFilterOption | null => {
            const configId = firstString(config?.id, config?.device_config_id, config?.deviceConfigId)
            if (!configId) return null
            return {
              value: configId,
              label: resolveDeviceConfigName(config, configId)
            }
          })
          .filter((item): item is DeviceFilterOption => Boolean(item))
      : []

  const serviceData = serviceRes.status === 'fulfilled' ? asRecord(serviceRes.value?.data) : {}
  const protocolOptions = Array.isArray(serviceData.protocol)
    ? serviceData.protocol.map((item: any): DeviceFilterOption | null => {
        const value = firstString(item?.service_identifier, item?.serviceIdentifier, item?.id)
        const label = firstString(item?.name, item?.label, value)
        return value && label ? { value, label: `协议：${label}` } : null
      })
    : []
  const serviceOptions = Array.isArray(serviceData.service)
    ? serviceData.service.map((item: any): DeviceFilterOption | null => {
        const value = firstString(item?.service_identifier, item?.serviceIdentifier, item?.id)
        const label = firstString(item?.name, item?.label, value)
        return value && label ? { value, label: `服务：${label}` } : null
      })
    : []

  return {
    deviceConfigs,
    serviceOptions: [...protocolOptions, ...serviceOptions].filter((item): item is DeviceFilterOption => Boolean(item))
  }
}

async function buildPlatformDeviceGroups(): Promise<PlatformDeviceGroupEntry[]> {
  const cacheScope = ensurePlatformCacheScope()
  if (cacheScope && platformDeviceGroupsCache) {
    return platformDeviceGroupsCache
  }

  if (cacheScope && platformDeviceGroupsCachePromise) {
    return platformDeviceGroupsCachePromise
  }

  const promise = (async () => {
    try {
      const res = await deviceGroupTree({})
      const groups = flattenDeviceGroupTree(Array.isArray(res?.data) ? res.data : [])
      groups.unshift({
        groupId: '__all__',
        groupName: '不限设备分组',
        parentId: null
      })
      if (cacheScope && resolvePlatformCacheScope() === cacheScope) platformDeviceGroupsCache = groups
      return groups
    } catch (err) {
      console.error('[AppFrame] Failed to load platform device groups', err)
      throw err
    }
  })()

  if (cacheScope) {
    platformDeviceGroupsCachePromise = promise
    promise.then(
      () => {
        if (platformDeviceGroupsCachePromise === promise) platformDeviceGroupsCachePromise = null
      },
      () => {
        if (platformDeviceGroupsCachePromise === promise) platformDeviceGroupsCachePromise = null
      }
    )
  }
  return promise
}

function unwrapDeviceRow(row: any): Record<string, any> {
  return asRecord(row?.device || row?.device_info || row?.deviceInfo || row?.device_data || row?.deviceData || row)
}

function resolveDeviceId(row: any): string | undefined {
  const nestedDevice = row?.device || row?.device_info || row?.deviceInfo || row?.device_data || row?.deviceData
  if (nestedDevice && typeof nestedDevice === 'object') {
    const device = asRecord(nestedDevice)
    return firstString(device.id, device.device_id, device.deviceId)
  }

  return firstString(row?.device_id, row?.deviceId, row?.id)
}

function resolveDeviceName(row: any, deviceId: string): string {
  const device = unwrapDeviceRow(row)
  return firstString(
    device.device_name,
    device.deviceName,
    row?.device_name,
    row?.deviceName,
    device.name,
    row?.name,
    device.device_number,
    device.deviceNumber,
    row?.device_number,
    row?.deviceNumber,
    deviceId
  ) as string
}

function resolveDeviceConfigId(row: any): string | undefined {
  const device = unwrapDeviceRow(row)
  return firstString(
    device.device_config_id,
    device.deviceConfigId,
    row?.device_config_id,
    row?.deviceConfigId,
    device.device_config?.id,
    row?.device_config?.id
  )
}

function resolveDeviceConfigDisplayName(row: any): string | undefined {
  const device = unwrapDeviceRow(row)
  return firstString(
    device.device_config_name,
    device.deviceConfigName,
    row?.device_config_name,
    row?.deviceConfigName,
    device.device_config?.name,
    row?.device_config?.name
  )
}

function resolveDeviceOnlineStatus(row: any): number | string | boolean | undefined {
  const device = unwrapDeviceRow(row)
  return (
    firstNumber(device.is_online, device.isOnline, row?.is_online, row?.isOnline) ??
    (typeof device.is_online === 'boolean' ? device.is_online : undefined) ??
    (typeof row?.is_online === 'boolean' ? row.is_online : undefined)
  )
}

function resolveDeviceWarnStatus(row: any): string | undefined {
  const device = unwrapDeviceRow(row)
  return firstString(device.warn_status, device.warnStatus, row?.warn_status, row?.warnStatus)
}

function resolveDeviceType(row: any): string | undefined {
  const device = unwrapDeviceRow(row)
  return firstString(device.device_type, device.deviceType, row?.device_type, row?.deviceType)
}

function resolveDeviceAccessWay(row: any): string | undefined {
  const device = unwrapDeviceRow(row)
  return firstString(device.access_way, device.accessWay, row?.access_way, row?.accessWay)
}

function resolveDeviceProtocolType(row: any): string | undefined {
  const device = unwrapDeviceRow(row)
  return firstString(device.protocol_type, device.protocolType, row?.protocol_type, row?.protocolType)
}

function resolveDeviceLastPushTime(row: any): string | undefined {
  const device = unwrapDeviceRow(row)
  return firstString(
    device.ts,
    row?.ts,
    device.last_push_time,
    device.lastPushTime,
    row?.last_push_time,
    row?.lastPushTime
  )
}

function resolveDeviceGroupId(row: any): string | undefined {
  const device = unwrapDeviceRow(row)
  return firstString(
    device.group_id,
    device.groupId,
    row?.group_id,
    row?.groupId,
    device.device_group_id,
    device.deviceGroupId,
    row?.device_group_id,
    row?.deviceGroupId,
    device.group?.id,
    row?.group?.id
  )
}

function resolveDeviceGroupName(row: any): string | undefined {
  const device = unwrapDeviceRow(row)
  return firstString(
    device.group_name,
    device.groupName,
    row?.group_name,
    row?.groupName,
    device.device_group_name,
    device.deviceGroupName,
    row?.device_group_name,
    row?.deviceGroupName,
    device.group?.name,
    row?.group?.name
  )
}

function mapPlatformDeviceSummaries(
  rawDevices: any[],
  fallbackGroupId = '',
  fallbackGroupName = '',
  groups: PlatformDeviceGroupEntry[] = []
): PlatformDeviceEntry[] {
  const groupNameById = new Map(groups.map(group => [group.groupId, group.groupName]))
  return rawDevices
    .map((row: any): PlatformDeviceEntry | null => {
      const deviceId = resolveDeviceId(row)
      if (!deviceId) return null
      const deviceConfigId = resolveDeviceConfigId(row)
      const deviceConfigName = resolveDeviceConfigDisplayName(row)
      const rowGroupId = resolveDeviceGroupId(row) || fallbackGroupId
      const rowGroupName =
        resolveDeviceGroupName(row) || (rowGroupId ? groupNameById.get(rowGroupId) : undefined) || fallbackGroupName

      return {
        deviceId,
        deviceName: resolveDeviceName(row, deviceId),
        groupId: rowGroupId,
        groupName: rowGroupName,
        ...(deviceConfigId ? { deviceConfigId } : {}),
        ...(deviceConfigName ? { deviceConfigName } : {}),
        ...(resolveDeviceOnlineStatus(row) !== undefined ? { isOnline: resolveDeviceOnlineStatus(row) } : {}),
        ...(resolveDeviceWarnStatus(row) ? { warnStatus: resolveDeviceWarnStatus(row) } : {}),
        ...(resolveDeviceType(row) ? { deviceType: resolveDeviceType(row) } : {}),
        ...(resolveDeviceAccessWay(row) ? { accessWay: resolveDeviceAccessWay(row) } : {}),
        ...(resolveDeviceProtocolType(row) ? { protocolType: resolveDeviceProtocolType(row) } : {}),
        ...(resolveDeviceLastPushTime(row) ? { lastPushTime: resolveDeviceLastPushTime(row) } : {}),
        fields: [],
        presets: []
      }
    })
    .filter((item): item is PlatformDeviceEntry => Boolean(item))
}

async function mapPlatformDevicesForGroup(
  rawDevices: any[],
  fallbackGroupId = '',
  fallbackGroupName = '',
  groups: PlatformDeviceGroupEntry[] = []
): Promise<PlatformDeviceEntry[]> {
  const requestScope = resolvePlatformCacheScope()
  const devices = mapPlatformDeviceSummaries(rawDevices, fallbackGroupId, fallbackGroupName, groups)
  const configBindingPromises = new Map<string, Promise<DeviceConfigNativeBinding>>()
  const nativeMetadataPromises = new Map<string, Promise<Awaited<ReturnType<typeof loadDeviceFieldMetadata>>>>()
  const mappedDevices: PlatformDeviceEntry[] = new Array(devices.length)
  let nextIndex = 0
  const workers = Array.from({ length: Math.min(4, devices.length) }, async () => {
    while (nextIndex < devices.length) {
      assertPlatformCacheScope(requestScope)
      const index = nextIndex++
      const device = devices[index]!
      const row = rawDevices.find(candidate => resolveDeviceId(candidate) === device.deviceId)
      let metadata: Awaited<ReturnType<typeof loadDeviceFieldMetadata>>

      if (!device.deviceConfigId) {
        metadata = await loadDeviceFieldMetadata(device.deviceId, undefined, row)
      } else {
        let bindingPromise = configBindingPromises.get(device.deviceConfigId)
        if (!bindingPromise) {
          bindingPromise = loadDeviceConfigBinding(device.deviceConfigId)
          configBindingPromises.set(device.deviceConfigId, bindingPromise)
        }
        const binding = await bindingPromise
        assertPlatformCacheScope(requestScope)
        if (hasNativeDeviceBinding(binding) || firstString(binding.device_template_id)) {
          let metadataPromise = nativeMetadataPromises.get(device.deviceConfigId)
          if (!metadataPromise) {
            metadataPromise = loadDeviceFieldMetadata(device.deviceId, undefined, binding)
            nativeMetadataPromises.set(device.deviceConfigId, metadataPromise)
          }
          metadata = await metadataPromise
        } else {
          // Unbound devices need their own raw readings, even when they share a config ID.
          metadata = await loadDeviceFieldMetadata(device.deviceId, undefined, binding)
        }
      }

      mappedDevices[index] = {
        ...device,
        fields: metadata.fields,
        presets: metadata.presets,
        ...(metadata.metadataError ? { metadataError: metadata.metadataError } : {}),
        ...(metadata.nativeModelID ? { nativeModelID: metadata.nativeModelID } : {}),
        ...(metadata.nativeSnapshotID ? { nativeSnapshotID: metadata.nativeSnapshotID } : {}),
        ...(metadata.nativeRevision ? { nativeRevision: metadata.nativeRevision } : {}),
        ...(metadata.nativeBindingRevision ? { nativeBindingRevision: metadata.nativeBindingRevision } : {})
      }
    }
  })
  await Promise.all(workers)
  assertPlatformCacheScope(requestScope)
  if (mappedDevices.some(device => device.metadataError)) {
    window.$message?.warning('部分设备物模型配置不完整，请联系管理员检查')
  }
  return mappedDevices
}

async function buildFallbackPlatformDevicesForDefaultGroup(
  normalizedGroupId: string,
  groupName: string,
  groups: PlatformDeviceGroupEntry[]
): Promise<PlatformDeviceEntry[]> {
  const rootGroups = groups.filter(group => !group.parentId || String(group.parentId) === '0')
  if (rootGroups.length !== 1 || rootGroups[0]?.groupId !== normalizedGroupId) {
    return []
  }

  const deviceRes = await deviceList({ page: 1, page_size: EDITOR_GROUP_DEVICE_PAGE_SIZE })
  const rawDevices = unwrapList(deviceRes?.data)

  return mapPlatformDevicesForGroup(rawDevices, normalizedGroupId, groupName, groups)
}

async function buildPlatformDeviceById(deviceId: string): Promise<PlatformDeviceEntry | null> {
  const requestScope = ensurePlatformCacheScope()
  const normalizedDeviceId = firstString(deviceId)
  if (!normalizedDeviceId) return null

  const cacheKey = scopedPlatformCacheKey(`device:${normalizedDeviceId}`)
  const pending = cacheKey ? platformDeviceByIdPromise.get(cacheKey) : undefined
  if (pending) return pending

  const promise = (async () => {
    const groups = await buildPlatformDeviceGroups()
    assertPlatformCacheScope(requestScope)

    const findDevice = async (rawDevices: any[], fallbackGroupId = '', fallbackGroupName = '') => {
      const devices = await mapPlatformDevicesForGroup(rawDevices, fallbackGroupId, fallbackGroupName, groups)
      return devices.find(device => device.deviceId === normalizedDeviceId) || null
    }

    const searchRes = await deviceList({ page: 1, page_size: 20, search: normalizedDeviceId })
    assertPlatformCacheScope(requestScope)
    const searched = await findDevice(unwrapList(searchRes?.data))
    assertPlatformCacheScope(requestScope)
    if (searched) return searched

    const listRes = await deviceList({ page: 1, page_size: EDITOR_GROUP_DEVICE_PAGE_SIZE })
    assertPlatformCacheScope(requestScope)
    const listed = await findDevice(unwrapList(listRes?.data))
    assertPlatformCacheScope(requestScope)
    if (listed) return listed

    for (const group of groups) {
      const devices = await buildPlatformDevicesByGroup(group.groupId)
      assertPlatformCacheScope(requestScope)
      const matched = devices.find(device => device.deviceId === normalizedDeviceId)
      if (matched) return matched
    }

    return null
  })()
  if (cacheKey) {
    platformDeviceByIdPromise.set(cacheKey, promise)
    promise.then(
      () => platformDeviceByIdPromise.delete(cacheKey),
      () => platformDeviceByIdPromise.delete(cacheKey)
    )
  }
  return promise
}

async function buildPlatformDevicesByGroup(groupId: string): Promise<PlatformDeviceEntry[]> {
  const requestScope = ensurePlatformCacheScope()
  const normalizedGroupId = normalizeEditorGroupId(groupId)
  const cacheKey = scopedPlatformCacheKey(`group:${normalizedGroupId}`)

  const pending = cacheKey ? platformDevicesByGroupPromise.get(cacheKey) : undefined
  if (pending) {
    return pending
  }

  const promise = (async () => {
    try {
      const [deviceRes, groups] = await Promise.all([
        deviceListByGroup({ group_id: normalizedGroupId, page: 1, page_size: EDITOR_GROUP_DEVICE_PAGE_SIZE }),
        buildPlatformDeviceGroups()
      ])

      const groupName =
        groups.find(group => group.groupId === normalizedGroupId)?.groupName ||
        normalizeEditorGroupName(undefined, normalizedGroupId)

      const relationDevices = unwrapList(deviceRes?.data)
      const devices =
        relationDevices.length > 0
          ? await mapPlatformDevicesForGroup(relationDevices, normalizedGroupId, groupName, groups)
          : await buildFallbackPlatformDevicesForDefaultGroup(normalizedGroupId, groupName, groups)

      assertPlatformCacheScope(requestScope)
      return devices
    } catch (err) {
      console.error('[AppFrame] Failed to assemble platformDevices for group', normalizedGroupId, err)
      if (resolvePlatformCacheScope() === requestScope) {
        window.$message?.error(err instanceof Error ? err.message : '物模型字段读取失败')
      }
      return []
    } finally {
      if (cacheKey) platformDevicesByGroupPromise.delete(cacheKey)
    }
  })()

  if (cacheKey) platformDevicesByGroupPromise.set(cacheKey, promise)
  return promise
}

/** Full init sequence triggered once per tv:ready (debounced). */
async function doInit(): Promise<boolean> {
  if (!iframeRef.value?.contentWindow || !token.value || !props.id) return false

  thingsVisLoaded = false
  // `tv:ready` is emitted before this host-side initialization is scheduled.
  // Keep that lifecycle signal until the iframe actually reloads (handled in
  // handleIframeLoad); otherwise viewer hydration sees `ready: false` after
  // LOADED and drops every platform-data packet.
  resetViewerHydrationState()

  const initSignature = JSON.stringify({
    id: props.id,
    mode: props.mode,
    token: token.value,
    url: url.value
  })

  const thingsvisApiBaseUrl = getThingsVisApiBase()
  const platformApiBaseUrl = getPlatformApiBase()
  const platformToken = localStg.get('token') as string | undefined

  let dashboardPayload: Record<string, unknown> = { meta: { id: props.id } }

  try {
    const dashboardData =
      props.schema && hasCompleteDashboardSchema(props.schema)
        ? {
            id: props.schema.id || props.id,
            name: props.schema.name,
            thumbnail: props.schema.thumbnail ?? null,
            canvasConfig: props.schema.canvasConfig,
            nodes: props.schema.nodes,
            dataSources: props.schema.dataSources,
            variables: props.schema.variables
          }
        : null
    const fetched = dashboardData ? { data: dashboardData, error: null } : await fetchDashboardWithRetry(props.id)
    const { data, error } = fetched
    if (!error && data) {
      const nodes = Array.isArray(data.nodes) ? data.nodes : []
      dashboardPayload = normalizeDashboardConfig({
        meta: {
          id: data.id,
          name: data.name,
          thumbnail: data.thumbnail
        },
        canvas: data.canvasConfig,
        nodes,
        dataSources: sanitizeDataSourcesForHostSave(nodes, data.dataSources),
        variables: Array.isArray(data.variables) ? data.variables : []
      })
    } else if (!dashboardData) {
      console.warn('[AppFrame] Dashboard preload unavailable, deferring init:', props.id, error)
      return false
    }
  } catch (error) {
    console.warn('[AppFrame] Failed to preload dashboard schema for embed init:', props.id, error)
    return false
  }

  const platformBufferSize = Math.max(
    DEFAULT_PLATFORM_BUFFER_SIZE,
    resolvePlatformBufferSize(dashboardPayload.dataSources)
  )

  if (props.mode === 'viewer') {
    syncActivePlatformDevicesFromConfig(dashboardPayload)
  } else {
    activePlatformDevices.clear()
  }
  const runtimeDeviceId = activePlatformDevices.size === 1 ? Array.from(activePlatformDevices.keys())[0] : undefined

  iframeRef.value.contentWindow.postMessage(
    {
      type: 'tv:init',
      payload: {
        platformBufferSize,
        data: dashboardPayload,
        config: {
          mode: 'app',
          saveTarget: 'host',
          token: token.value,
          ...(platformToken ? { platformToken } : {}),
          thingsvisApiBaseUrl,
          platformApiBaseUrl,
          ...(runtimeDeviceId ? { deviceId: runtimeDeviceId } : {})
        }
      }
    },
    getThingsVisTargetOrigin()
  )

  if (props.mode !== 'viewer') {
    disconnectAllDeviceWs()
  }
  lastInitCompletedSignature = initSignature
  initRetryAttempt = 0
  if (pendingInitRetryTimer) {
    clearTimeout(pendingInitRetryTimer)
    pendingInitRetryTimer = null
  }
  return true
}

function scheduleInit(delay = 150) {
  if (!iframeRef.value?.contentWindow || !token.value || !props.id) return

  const nextSignature = JSON.stringify({
    id: props.id,
    mode: props.mode,
    token: token.value,
    url: url.value
  })

  if (!initInProgress && nextSignature === lastInitCompletedSignature) {
    return
  }

  if (pendingInitDebounceTimer) clearTimeout(pendingInitDebounceTimer)

  const runInit = async () => {
    if (initInProgress) return
    if (nextSignature === lastInitCompletedSignature) return
    initInProgress = true
    try {
      const initialized = await doInit()
      if (!initialized && iframeRef.value?.contentWindow && token.value && props.id) {
        const retryDelay = Math.min(4000, 400 * 2 ** initRetryAttempt)
        initRetryAttempt += 1
        if (pendingInitRetryTimer) clearTimeout(pendingInitRetryTimer)
        pendingInitRetryTimer = setTimeout(() => {
          pendingInitRetryTimer = null
          scheduleInit(retryDelay)
        }, retryDelay)
      }
    } finally {
      initInProgress = false
    }
  }

  pendingInitDebounceTimer = setTimeout(() => {
    pendingInitDebounceTimer = null
    void runInit()
  }, delay)
}

function handleIframeLoad() {
  initInProgress = false
  thingsVisReady = false
  thingsVisLoaded = false
  lastInitCompletedSignature = ''
  initRetryAttempt = 0
}

const handleMessage = async (event: MessageEvent) => {
  if (!event.data || typeof event.data !== 'object') return
  if (event.origin !== getThingsVisTargetOrigin()) return

  const { type, projectId } = event.data
  const requestId = typeof event.data.requestId === 'string' ? event.data.requestId : undefined
  const payload = event.data?.payload && typeof event.data.payload === 'object' ? event.data.payload : {}

  if (type === 'tv:save') {
    await handleHostSave(payload)
    return
  }

  if (type === 'tv:platform-write') {
    await handlePlatformWrite(payload, requestId)
    return
  }

  if (type === 'thingsvis:requestFieldData') {
    if (!iframeRef.value?.contentWindow) return

    try {
      const fieldIds = Array.isArray((payload as any).fieldIds) ? (payload as any).fieldIds : []
      const requestedDeviceId = typeof (payload as any).deviceId === 'string' ? (payload as any).deviceId : undefined
      const dataSourceId = typeof (payload as any).dataSourceId === 'string' ? (payload as any).dataSourceId : undefined
      const deviceId = requestedDeviceId

      if (deviceId && !activePlatformDevices.has(deviceId)) {
        activePlatformDevices.set(deviceId, { deviceId, fields: [] })
      }
      ensureDeviceWs(deviceId)
      ensureDeviceStatusWs(deviceId)
      const fields = await buildRequestedFieldData(fieldIds, deviceId)
      postPlatformData(fields, deviceId, dataSourceId)
    } catch {
      // Best effort only: ignore transient field-request failures to avoid console noise.
    }
    return
  }

  if (type === 'thingsvis:requestDeviceGroups') {
    try {
      const groups = await buildPlatformDeviceGroups()
      postToThingsVis('tv:device-groups', { groups })
    } catch (error) {
      console.warn('[AppFrame] Failed to load requested device groups:', error)
      postToThingsVis('tv:device-groups', { groups: [] })
    }
    return
  }

  if (type === 'thingsvis:requestDeviceFilterOptions') {
    const reqId = typeof (payload as any).reqId === 'string' ? (payload as any).reqId : ''
    const scope = ensurePlatformCacheScope()

    try {
      const options = await buildDeviceFilterOptions()
      if (scope !== resolvePlatformCacheScope()) return
      postToThingsVis('tv:device-filter-options', {
        reqId,
        ...options
      })
    } catch (error) {
      console.warn('[AppFrame] Failed to load requested device filter options:', error)
      postToThingsVis('tv:device-filter-options', {
        reqId,
        deviceConfigs: [],
        serviceOptions: []
      })
    }
    return
  }

  if (type === 'thingsvis:requestDeviceById') {
    const reqId = typeof (payload as any).reqId === 'string' ? (payload as any).reqId : ''
    const deviceId = typeof (payload as any).deviceId === 'string' ? (payload as any).deviceId : ''
    if (!deviceId) return

    try {
      const device = await buildPlatformDeviceById(deviceId)
      if (device) registerActivePlatformDevices([device])
      postToThingsVis('tv:device-by-id', {
        reqId,
        deviceId,
        device
      })
    } catch (error) {
      console.warn('[AppFrame] Failed to load requested device by id:', deviceId, error)
      postToThingsVis('tv:device-by-id', {
        reqId,
        deviceId,
        device: null
      })
    }
    return
  }

  if (type === 'thingsvis:requestDevicesByGroup') {
    const groupId = typeof (payload as any).groupId === 'string' ? (payload as any).groupId : undefined
    if (!groupId) return

    try {
      const devices = await buildPlatformDevicesByGroup(groupId)
      registerActivePlatformDevices(devices)
      postToThingsVis('tv:devices-by-group', { groupId, devices })
    } catch (error) {
      console.warn('[AppFrame] Failed to load requested device group:', groupId, error)
      postToThingsVis('tv:devices-by-group', { groupId, devices: [] })
    }
    return
  }

  if (type === 'thingsvis:searchDevicesPaged') {
    const keyword = typeof (payload as any).keyword === 'string' ? (payload as any).keyword : ''
    const groupId = typeof (payload as any).groupId === 'string' ? (payload as any).groupId : '__all__'
    const deviceConfigId = typeof (payload as any).deviceConfigId === 'string' ? (payload as any).deviceConfigId : ''
    const isOnline = typeof (payload as any).isOnline === 'string' ? (payload as any).isOnline : ''
    const warnStatus = typeof (payload as any).warnStatus === 'string' ? (payload as any).warnStatus : ''
    const deviceType = typeof (payload as any).deviceType === 'string' ? (payload as any).deviceType : ''
    const serviceIdentifier =
      typeof (payload as any).serviceIdentifier === 'string' ? (payload as any).serviceIdentifier : ''
    const label = typeof (payload as any).label === 'string' ? (payload as any).label : ''
    const page = typeof (payload as any).page === 'number' ? (payload as any).page : 1
    const pageSize = typeof (payload as any).pageSize === 'number' ? (payload as any).pageSize : 10
    const reqId = typeof (payload as any).reqId === 'string' ? (payload as any).reqId : ''
    const searchParams: Record<string, unknown> = {
      page,
      page_size: pageSize,
      search: keyword
    }

    if (groupId && groupId !== '__all__') {
      searchParams.group_id = groupId
    }
    if (deviceConfigId) searchParams.device_config_id = deviceConfigId
    if (isOnline) searchParams.is_online = Number(isOnline)
    if (warnStatus) searchParams.warn_status = warnStatus
    if (deviceType) searchParams.device_type = deviceType
    if (serviceIdentifier) searchParams.service_identifier = serviceIdentifier
    if (label) searchParams.label = label

    const scope = ensurePlatformCacheScope()
    const summaryOnly = (payload as any).summaryOnly === true
    const pageKey = scope && summaryOnly ? JSON.stringify(searchParams) : null
    try {
      if (pageKey && lastPickerPage?.key === pageKey && lastPickerPage.expires > Date.now()) {
        const { devices, total } = lastPickerPage
        postToThingsVis('tv:search-devices-paged-result', { reqId, devices, total, page, pageSize })
        return
      }
      const res = await deviceList(searchParams)
      if (res?.error || !res?.data) throw new Error('设备列表加载失败')
      assertPlatformCacheScope(scope)
      // Field pickers fetch one model on selection. Preset libraries still require full metadata.
      const groups = summaryOnly ? (platformDeviceGroupsCache ?? []) : await buildPlatformDeviceGroups()
      const fallbackGroupName =
        groupId && groupId !== '__all__'
          ? groups.find(group => group.groupId === groupId)?.groupName || normalizeEditorGroupName(undefined, groupId)
          : ''
      const rows = unwrapList(res.data)
      const fallbackGroupId = groupId === '__all__' ? '' : groupId
      const devices = summaryOnly
        ? mapPlatformDeviceSummaries(rows, fallbackGroupId, fallbackGroupName, groups)
        : await mapPlatformDevicesForGroup(rows, fallbackGroupId, fallbackGroupName, groups)
      if (pageKey && devices.length) {
        lastPickerPage = { key: pageKey, expires: Date.now() + 15000, devices, total: res.data.total || 0 }
      }
      if (!summaryOnly) registerActivePlatformDevices(devices)
      postToThingsVis('tv:search-devices-paged-result', {
        reqId,
        devices,
        total: res?.data?.total || 0,
        page,
        pageSize
      })
    } catch (error) {
      if (scope !== resolvePlatformCacheScope()) return
      console.warn('[AppFrame] Failed to search devices:', error)
      postToThingsVis('tv:search-devices-paged-result', {
        reqId,
        error: '设备列表加载失败，请重试',
        devices: [],
        total: 0,
        page,
        pageSize
      })
    }
    return
  }

  if (type === 'LOADED') {
    thingsVisLoaded = true
    if (props.mode === 'viewer') {
      scheduleViewerHydration()
    }
    return
  }

  if (type === 'tv:content-height' && props.autoHeight) {
    const height = Number((payload as { height?: unknown }).height)
    applyIframeHeight(height)
    return
  }

  if (type === 'tv:embed-wheel' && props.autoHeight) {
    const deltaY = Number((payload as { deltaY?: unknown }).deltaY)
    const deltaX = Number((payload as { deltaX?: unknown }).deltaX)
    const scrollEl = document.getElementById('__SCROLL_EL_ID__')
    if (scrollEl) {
      if (Number.isFinite(deltaY)) scrollEl.scrollTop += deltaY
      if (Number.isFinite(deltaX)) scrollEl.scrollLeft += deltaX
    }
    return
  }

  if (type === 'thingsvis:requestDeviceFields') {
    const deviceId = typeof (payload as any).deviceId === 'string' ? (payload as any).deviceId : undefined
    const directTemplateId = typeof (payload as any).templateId === 'string' ? (payload as any).templateId : undefined
    const deviceConfigId =
      typeof (payload as any).deviceConfigId === 'string' ? (payload as any).deviceConfigId : undefined
    if (!iframeRef.value?.contentWindow || !deviceId) return

    const requestScope = ensurePlatformCacheScope()
    try {
      let metadata: Awaited<ReturnType<typeof loadDeviceFieldMetadata>> | null = null
      if (deviceConfigId) {
        const key = JSON.stringify([deviceId, deviceConfigId])
        if (requestScope && lastPickerFields?.key === key && lastPickerFields.expires > Date.now()) {
          metadata = lastPickerFields.data
        } else {
          metadata = await loadDeviceFieldMetadata(deviceId, deviceConfigId)
          assertPlatformCacheScope(requestScope)
          if (requestScope && metadata.fields.length && !metadata.metadataError) {
            lastPickerFields = { key, expires: Date.now() + 30000, data: metadata }
          }
        }
      } else {
        const platformDevice = await buildPlatformDeviceById(deviceId)
        if (platformDevice) {
          if (platformDevice.metadataError) {
            throw new Error(platformDevice.metadataError)
          }
          metadata = {
            fields: platformDevice.fields,
            presets: platformDevice.presets,
            nativeModelID: platformDevice.nativeModelID,
            nativeSnapshotID: platformDevice.nativeSnapshotID,
            nativeRevision: platformDevice.nativeRevision,
            nativeBindingRevision: platformDevice.nativeBindingRevision
          }
        }
      }

      if (!metadata) {
        throw new Error(directTemplateId ? '设备物模型配置不完整，请联系管理员检查' : '未找到设备物模型配置')
      }
      assertPlatformCacheScope(requestScope)
      if (metadata.metadataError) throw new Error(metadata.metadataError)
      updateActivePlatformDeviceFields(deviceId, metadata.fields)
      postToThingsVis('tv:device-fields', {
        deviceId,
        templateId: '',
        fields: metadata.fields,
        ...(metadata.nativeModelID
          ? {
              modelID: metadata.nativeModelID,
              snapshotID: metadata.nativeSnapshotID,
              publishedRevision: metadata.nativeRevision,
              bindingRevision: metadata.nativeBindingRevision
            }
          : {})
      })
    } catch (error) {
      if (resolvePlatformCacheScope() !== requestScope) return
      const message = error instanceof Error ? error.message : '读取设备字段失败'
      if (message !== '会话已切换') window.$message?.error(message)
      postToThingsVis('tv:device-fields', { deviceId, templateId: '', fields: [], error: message })
    }
    return
  }

  if (type === 'tv:ready' || type === 'READY') {
    thingsVisReady = true
    thingsVisLoaded = false
    scheduleInit()
    return
  }

  if (type === 'tv:preview') {
    const target = router.resolve({
      path: '/visualization/thingsvis-preview',
      query: { id: projectId || props.id }
    })
    window.open(target.href, '_blank')
    return
  }

  if (type === 'tv:publish') {
    try {
      const { publishThingsVisDashboard } = await import('@/service/api/thingsvis')
      const res = await publishThingsVisDashboard(projectId || props.id)

      if (res.data) {
        if ((window as any).$message) {
          ;(window as any).$message.success('发布成功')
        } else {
          alert('发布成功')
        }
      } else {
        console.error('[AppFrame] Publish failed:', res.error)
        if ((window as any).$message) {
          ;(window as any).$message.error(`发布失败: ${res.error?.message || '未知错误'}`)
        }
      }
    } catch (e) {
      console.error('[AppFrame] Publish exception:', e)
    }
  }
}

onMounted(async () => {
  window.addEventListener('message', handleMessage)

  try {
    const tokenStr = await getThingsVisToken()
    if (tokenStr) {
      token.value = tokenStr
      url.value = buildThingsVisFrameUrl(tokenStr)
    } else {
      console.warn('[AppFrame] Token acquisition returned null')
    }
  } catch (error) {
    console.error('[AppFrame] Failed to acquire ThingsVis token:', error)
  }
})

watch(
  () => [props.autoHeight, props.schema] as const,
  () => {
    if (!props.autoHeight) return
    const initialHeight = computeGridEmbedHeightFromSchema(props.schema)
    if (initialHeight) applyIframeHeight(initialHeight)
  },
  { immediate: true, deep: true }
)

watch(
  () => props.id,
  nextId => {
    reportedIframeHeight = 0
    if (iframeRef.value) {
      iframeRef.value.style.height = ''
      const container = iframeRef.value.parentElement as HTMLElement | null
      if (container) container.style.height = ''
    }
    resetViewerHydrationState()
    if (!nextId || !token.value) return
    scheduleInit()
  }
)

onBeforeUnmount(() => {
  if (pendingIframeHeightRaf) cancelAnimationFrame(pendingIframeHeightRaf)
  window.removeEventListener('message', handleMessage)
  if (pendingInitDebounceTimer) clearTimeout(pendingInitDebounceTimer)
  if (pendingInitRetryTimer) clearTimeout(pendingInitRetryTimer)
  resetViewerHydrationState()
  lastInitCompletedSignature = ''
  thingsVisLoaded = false
  thingsVisReady = false
  activePlatformDevices.clear()
  platformDeviceGroupsCache = null
  platformDeviceGroupsCachePromise = null
  platformDevicesByGroupPromise.clear()
  platformDeviceByIdPromise.clear()
  viewerDashboardConfigCache = null
  viewerDashboardConfigCacheId = null
  viewerDashboardConfigPromise = null
  currentDeviceFieldsCache.clear()
  currentDeviceFieldsPromise.clear()
  requestedFieldDataPromise.clear()
  lastPlatformCacheScope = undefined
  disconnectAllDeviceWs()
})
</script>

<style scoped>
.thingsvis-frame-container {
  width: 100%;
  height: 100%;
  min-height: clamp(320px, 48vh, 560px);
  position: relative;
}

.thingsvis-frame-container.thingsvis-frame-container--auto-height {
  height: auto;
  min-height: 0;
}

.thingsvis-frame-container--auto-height .thingsvis-frame {
  height: auto;
  min-height: 0;
  border: 0;
  overflow: hidden;
}

.thingsvis-frame {
  width: 100%;
  height: 100%;
  display: block;
}
</style>
