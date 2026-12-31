<script setup lang="tsx">
/**
 * 设备详情 - 图表Tab
 * 使用 ThingsVis 嵌入式编辑器预览模式展示图表
 *
 * 数据推送策略：
 *  - tp-03: 遥测 WebSocket 实时推送，属性当前值在可见页面定期读取
 *  - tp-02: ThingsVis ready 后历史数据回填
 *  - tp-04: 告警/事件字段 30s 轮询推送
 */

import { onMounted, onBeforeUnmount, ref, watch, computed } from 'vue'
import { NEmpty, NCard, NSkeleton } from 'naive-ui'
import ThingsVisWidget from '@/components/thingsvis/ThingsVisWidget.vue'
import { fetchLatestReadings } from '@/service/api/latest-readings'
import type { PlatformField } from '@/utils/thingsvis/types'
import { useRealtimePush } from '@/hooks/thingsvis/useRealtimePush'
import { useAlarmPush } from '@/hooks/thingsvis/useAlarmPush'
import { resolveDeviceNativeModel } from '@/views/device/native-model-consumption'
import { createObservedAttributePoller } from '@/utils/thingsvis/observed-attribute-poller'
import type { DeviceConfigNativeBinding } from '@/service/api/native-template-binding'

import { normalizeTemplateChartConfig } from '~/packages/thingsvis-ui/src/device-chart'


const props = defineProps<{
  /** 设备ID */
  id: string
  /** 设备详情数据 (可选) */
  deviceData?: Record<string, any>
}>()

// 动态计算图表容器高度：基于元素在视口中的位置自适应
const chartCardRef = ref<InstanceType<typeof NCard> | null>(null)
const availableHeight = ref(0)
let resizeObserver: ResizeObserver | null = null

function updateAvailableHeight() {
  const el = chartCardRef.value?.$el as HTMLElement | undefined
  if (!el) return
  const rect = el.getBoundingClientRect()
  const cardPaddingTop = 24
  availableHeight.value = Math.max(window.innerHeight - rect.top - cardPaddingTop - 24, 200)
}

const chartHeight = computed(() => {
  if (availableHeight.value > 0) {
    return `${availableHeight.value}px`
  }
  return 'calc(100vh - 200px)'
})

// 状态
const chartLoading = ref(true)
const hasTemplate = ref(false)
const initialConfig = ref<any>(null)
const platformFields = ref<PlatformField[]>([])
const visWidgetRef = ref<InstanceType<typeof ThingsVisWidget> | null>(null)

// 当前数据（轮询回退使用）
const currentData = ref<Record<string, any>>({})
const currentDataDeviceId = ref('')
const viewerPlatformDevices = computed(() => {
  if (!props.id || platformFields.value.length === 0) return []
  return [
    {
      deviceId: props.id,
      deviceName: props.deviceData?.name || 'Device',
      fields: platformFields.value
    }
  ]
})

const deviceIdRef = computed(() => props.id)
const templateContextResolved = computed(() => {
  return Boolean(props.deviceData)
})
const hasLoadedInitialSnapshot = computed(() => {
  return currentDataDeviceId.value === props.id && Object.keys(currentData.value).length > 0
})

// ─── tp-03: 实时 WebSocket 推送 ──────────────────────────────────────────────

const fetchAndUpdateData = async (expectedSequence = initSequence, deviceId = props.id) => {
  const fields = platformFields.value
  if (!deviceId || fields.length === 0) return

  try {
    const hasAttributes = fields.some(f => f.dataType === 'attribute')

    const [telemetryList, attributeList] = await Promise.all([
      fetchLatestReadings(deviceId, 'telemetry'),
      hasAttributes ? fetchLatestReadings(deviceId, 'attribute') : Promise.resolve([])
    ])
    if (expectedSequence !== initSequence || deviceId !== props.id || fields !== platformFields.value) return

    const kvMap: Record<string, any> = {}

    const processItem = (item: { key: string; value: unknown }) => {
      kvMap[item.key] = item.value
    }

    if (Array.isArray(telemetryList)) telemetryList.forEach(processItem)
    if (Array.isArray(attributeList)) attributeList.forEach(processItem)

    const dataMap: Record<string, any> = {}
    fields.forEach(field => {
      const val = kvMap[field.id] ?? kvMap[field.name]
      if (val !== undefined) {
        dataMap[field.id] = val
      }
    })

    if (Object.keys(dataMap).length > 0) {
      currentData.value = {
        ...currentData.value,
        ...dataMap
      }
      currentDataDeviceId.value = deviceId
      pushDataToVis(dataMap, deviceId, expectedSequence)
    }
  } catch (err) {
    console.error('[TelemetryChart] 获取设备实时数据失败:', err)
  }
}

// WebSocket 推送数据到 ThingsVis
const pushDataToVis = (fields: Record<string, unknown>, deviceId = props.id, expectedSequence = initSequence) => {
  if (expectedSequence !== initSequence || deviceId !== props.id) return
  if (Object.keys(fields).length === 0) return
  currentData.value = {
    ...currentData.value,
    ...fields
  }
  visWidgetRef.value?.pushPlatformData(fields, deviceId)
}

// 历史推送方法
const realtimePush = ref<ReturnType<typeof useRealtimePush> | null>(null)
const alarmPush = ref<ReturnType<typeof useAlarmPush> | null>(null)
let attributePoller: ReturnType<typeof createObservedAttributePoller> | null = null
let initSequence = 0

// ─── 加载模板和配置 ───────────────────────────────────────────────────────────

const initTemplateData = async (
  deviceConfig: Record<string, any> | undefined,
  expectedSequence: number,
  deviceId: string
) => {
  if (!deviceConfig) {
    if (expectedSequence === initSequence) {
      hasTemplate.value = false
      chartLoading.value = false
    }
    return
  }

  try {
    const resolved = await resolveDeviceNativeModel(deviceConfig as DeviceConfigNativeBinding)
    if (expectedSequence !== initSequence || deviceId !== props.id) return
    if (!resolved) {
      hasTemplate.value = false
      return
    }
    platformFields.value = resolved.platformFields
    const availableFieldIds = new Set(platformFields.value.map(field => field.id).filter(Boolean))
    const webChartConfig = resolved.snapshot.resources.webChartConfig
    if (!webChartConfig) {
      hasTemplate.value = false
      return
    }
    const configJson = normalizeTemplateChartConfig(webChartConfig, deviceId, availableFieldIds)
    initialConfig.value = configJson
    hasTemplate.value = true
    await fetchAndUpdateData(expectedSequence, deviceId)
  } catch (error) {
    if (expectedSequence !== initSequence || deviceId !== props.id) return
    console.error('[TelemetryChart] 加载绑定物模型快照失败:', error)
    hasTemplate.value = false
  } finally {
    if (expectedSequence === initSequence && deviceId === props.id) chartLoading.value = false
  }
}

// ─── ThingsVis ready 回调 ─────────────────────────────────────────────────────

const onVisReady = async () => {
  // tp-02: 历史数据回填
  // tp-04: 告警历史回填
  // Push current snapshot so widgets show real values immediately after ready
  if (!hasLoadedInitialSnapshot.value) {
    await fetchAndUpdateData()
  }
}

// ─── 监听模板ID变化重新加载 ───────────────────────────────────────────────────

watch(
  [() => props.deviceData?.device_config, templateContextResolved, () => props.id],
  async ([newVal]) => {
    const currentSequence = ++initSequence

    // 先停止旧的推送
    realtimePush.value?.stop()
    alarmPush.value?.stop()
    attributePoller?.stop()
    attributePoller = null
    realtimePush.value = null
    alarmPush.value = null
    currentData.value = {}
    currentDataDeviceId.value = ''
    platformFields.value = []
    initialConfig.value = null
    hasTemplate.value = false

    if (!templateContextResolved.value) {
      chartLoading.value = true
      return
    }

    if (!newVal) {
      chartLoading.value = false
      return
    }

    chartLoading.value = true

    const deviceId = props.id
    await initTemplateData(newVal, currentSequence, deviceId)

    if (currentSequence !== initSequence || !hasTemplate.value) {
      return
    }

    // 初始化 composables
    const pushForCurrentDevice = (fields: Record<string, unknown>) => pushDataToVis(fields, deviceId, currentSequence)
    realtimePush.value = useRealtimePush(deviceIdRef, platformFields, pushForCurrentDevice, async () => {
      if (!hasLoadedInitialSnapshot.value) {
        await fetchAndUpdateData(currentSequence, deviceId)
      }
    })

    alarmPush.value = useAlarmPush(deviceIdRef, platformFields, pushForCurrentDevice)

    const attributeIds = new Set(
      platformFields.value.filter(field => field.dataType === 'attribute').map(field => field.id)
    )
    if (attributeIds.size > 0) {
      attributePoller = createObservedAttributePoller({
        read: async () =>
          Object.fromEntries(
            (await fetchLatestReadings(deviceId, 'attribute'))
              .filter(row => attributeIds.has(row.key))
              .map(row => [row.key, row.value])
          ),
        push: pushForCurrentDevice,
        isVisible: () => !document.hidden && Boolean(chartCardRef.value?.$el?.getClientRects().length),
        onError: error => console.error('[TelemetryChart] 属性当前值刷新失败:', error)
      })
      attributePoller.start()
    }

    // 启动实时推送
    realtimePush.value?.start()
    // 启动告警轮询
    alarmPush.value?.start()
  },
  { immediate: true }
)

onMounted(() => {
  const el = chartCardRef.value?.$el as HTMLElement | undefined
  if (el) {
    resizeObserver = new ResizeObserver(() => updateAvailableHeight())
    resizeObserver.observe(el.parentElement || el)
  }
  window.addEventListener('resize', updateAvailableHeight)
  updateAvailableHeight()
})

onBeforeUnmount(() => {
  // Also invalidate an initial snapshot request that has not started its pollers yet.
  initSequence++
  realtimePush.value?.stop()
  alarmPush.value?.stop()
  attributePoller?.stop()
  resizeObserver?.disconnect()
  window.removeEventListener('resize', updateAvailableHeight)
})
</script>

<template>
  <NCard ref="chartCardRef" class="device-chart-panel w-full h-full" :bordered="false" content-style="padding: 0;">
    <template v-if="chartLoading">
      <div class="device-chart-panel__state">
        <NSkeleton text :repeat="3" />
        <NSkeleton height="180px" class="mt-12px" />
      </div>
    </template>

    <template v-else-if="!hasTemplate">
      <div class="device-chart-panel__state">
        <NEmpty description="未配置图表数据或设备未绑定模板" />
      </div>
    </template>

    <template v-else>
      <ThingsVisWidget
        ref="visWidgetRef"
        native-device
        mode="viewer"
        :config="initialConfig"
        :data="currentData"
        :platform-fields="platformFields"
        :platform-devices="viewerPlatformDevices"
        :height="chartHeight"
        :buffer-size="100"
        :device-id="props.id"
        @ready="onVisReady"
      />
    </template>
  </NCard>
</template>

<style scoped>
.device-chart-panel {
  overflow: hidden;
  border-radius: var(--tp-panel-radius);
  background: var(--tp-surface);
}

.device-chart-panel__state {
  padding: 18px 20px;
}
</style>
