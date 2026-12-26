<script setup lang="tsx">
import { computed, defineAsyncComponent, onMounted, onUnmounted, ref, watch } from 'vue'
import type { NumberAnimationInst } from 'naive-ui'
import dayjs from 'dayjs'
import { useWebSocket } from '@vueuse/core'
import { MovingNumbers } from 'moving-numbers-vue3'
import { telemetryDataCurrent } from '@/service/api/device'
import { serviceReadings, serviceReportTime } from '@/views/device/service-devices'
import { deviceRuntimeNative } from '@/service/api/device-runtime-native'
import NativeDeviceSimulator from './native-device-simulator.vue'
import { latestRowsFromReadings } from '@/service/api/device-runtime-rows'
import { localStg } from '@/utils/storage'
import { getWebsocketServerUrl, isJSON } from '@/utils/common/tool'
import { deviceBindingRequiresNativeModel, resolveDeviceNativeModel } from '@/views/device/native-model-consumption'
import { decorateNativeTelemetryRows } from '@/views/device/native-device-model-contract'
import { ListOutline, PulseOutline } from '@vicons/ionicons5'
import { getReadingDisplayValue, isNumericReading } from '@/utils/device-readings'
import { $t } from '@/locales'
const HistoryData = defineAsyncComponent(() => import('./modules/history-data.vue'))
const TimeSeriesData = defineAsyncComponent(() => import('./modules/time-series-data.vue'))
const curve = ref<{ exportData: () => void; canExport: boolean } | null>(null)
const readingView = ref<{ item: DeviceManagement.telemetryData; mode: 'history' | 'curve' } | null>(null)

const props = defineProps<{
  id: string
  deviceData?: Record<string, any>
}>()

const serviceSource = computed(() => props.deviceData?.access_way === 'B')
const search = ref('')
const displayed = computed(() =>
  telemetryData.value.filter(item => item.key.toLowerCase().includes(search.value.trim().toLowerCase()))
)
let wsUrl = getWebsocketServerUrl()
wsUrl += '/telemetry/datas/current/ws'

const telemetryData = ref<DeviceManagement.telemetryData[]>([])
const nativeTelemetryFields = ref(new Map<string, any>())
const nativeMetadataError = ref('')
const truncated = ref(false)
const showSimulator = ref(false)
const fetching = ref(false)
let nativeMetadataRequestId = 0
const initTelemetryData = ref<any>()
const numberAnimationInstRef = ref<NumberAnimationInst[] | []>([])
const nowTime = ref<any>()
const cardHeight = ref(160) // 卡片的高度
const cardMargin = ref(15) // 卡片的间距
const { close, open } = useWebSocket(wsUrl, {
  immediate: false,
  autoReconnect: true,
  heartbeat: {
    message: 'ping',
    interval: 8000,
    pongTimeout: 3000
  },
  onConnected(ws: WebSocket) {
    // The server binds the device from the first message of each connection.
    ws.send(JSON.stringify({ device_id: props.id, token: localStg.get('token') }))
  },
  // eslint-disable-next-line
  onMessage(ws: WebSocket, event: MessageEvent) {
    if (event.data && event.data !== 'pong') {
      if (!isJSON(event.data)) return
      const info = JSON.parse(event.data)
      const currTelemetryKey = telemetryData.value
        .map(item => {
          return item.key === 'systime' ? false : item.key
        })
        .filter(item => Boolean(item))
      const newData = telemetryData.value.map(item => {
        return {
          ...item,
          value:
            info[item.key] === null || info[item.key] === undefined || info[item.key] === ''
              ? item.value
              : info[item.key],
          ts: info[item.key] && info.systime ? info.systime : item.ts || ''
        }
      })
      const newTelemetry: any[] = []
      for (const key in info) {
        if (key !== 'systime' && !currTelemetryKey.includes(key)) {
          const { key: _originKey, label: _label, ...rest } = initTelemetryData.value || {}
          newTelemetry.push({
            ...rest,
            key,
            value: info[key],
            ts: info.systime,
            unit: ''
          })
        }
      }
      telemetryData.value = decorateTelemetry([...newData, ...newTelemetry])
    }
  }
})

const fetchError = ref('')
// 当前值来自原生 readings（latestOnly）；Community 适配器只提供最新值，没有历史、聚合或总数窗口。
const fetchTelemetry = async () => {
  if (fetching.value) return
  let page
  fetching.value = true
  try {
    if (serviceSource.value) {
      const id = props.id
      const result = await telemetryDataCurrent(id)
      if (disposed || id !== props.id) return
      if (result.error) throw result.error
      telemetryData.value = serviceReadings(result.data, id) as DeviceManagement.telemetryData[]
      fetchError.value = ''
      return
    }
    page = await deviceRuntimeNative.listReadings(props.id, {
      kind: 'telemetry',
      latestOnly: true,
      page: 1,
      pageSize: 100
    })
  } catch (error) {
    fetchError.value = error instanceof Error ? error.message : '遥测读取失败'
    return
  } finally {
    fetching.value = false
  }
  fetchError.value = ''
  const rows = latestRowsFromReadings(page, 'telemetry')
  truncated.value = rows.truncated
  telemetryData.value = decorateTelemetry(
    rows.list.map(row => ({ key: row.key, ts: row.ts, value: row.value, unit: '', device_id: props.id })) as any
  )
  initTelemetryData.value = telemetryData.value[0] || {} // 存储一份模板
  initTelemetryData.value.device_id = props.id
}
const setItemRef = el => {
  if (el) {
    const index = el.$attrs['data-index']
    numberAnimationInstRef.value[index] = el
  }
}
const isEnumTelemetry = (item: DeviceManagement.telemetryData) =>
  item.data_type?.toLowerCase() === 'enum' && Array.isArray(item.enum)

const getTelemetryDisplayValue = getReadingDisplayValue

const isTextTelemetry = (item: DeviceManagement.telemetryData) =>
  isEnumTelemetry(item) || typeof item.value !== 'number'

function decorateTelemetry(rows: DeviceManagement.telemetryData[]) {
  if (!deviceBindingRequiresNativeModel(props.deviceData?.device_config)) return rows
  return decorateNativeTelemetryRows(rows, [...nativeTelemetryFields.value.values()])
}

async function loadNativeTelemetryMetadata() {
  const requestId = ++nativeMetadataRequestId
  try {
    const resolved = await resolveDeviceNativeModel(props.deviceData?.device_config)
    if (requestId !== nativeMetadataRequestId) return
    nativeMetadataError.value =
      !resolved && deviceBindingRequiresNativeModel(props.deviceData?.device_config)
        ? '此设备模板尚未绑定固定版本的原生物模型，展示原始遥测标识。'
        : ''
    nativeTelemetryFields.value = new Map(
      (resolved?.platformFields || []).filter(field => field.dataType === 'telemetry').map(field => [field.id, field])
    )
    telemetryData.value = decorateTelemetry(telemetryData.value)
  } catch (error) {
    if (requestId !== nativeMetadataRequestId) return
    nativeTelemetryFields.value = new Map()
    nativeMetadataError.value = error instanceof Error ? error.message : '读取设备绑定的物模型失败'
    telemetryData.value = decorateTelemetry(telemetryData.value)
    console.error('[DeviceTelemetry] 加载绑定物模型字段失败:', error)
  }
}

watch([() => props.id, () => props.deviceData?.device_config], () => void loadNativeTelemetryMetadata(), {
  immediate: true,
  deep: true
})

watch(
  () => props.id,
  () => {
    readingView.value = null
  }
)

let disposed = false
let timer: ReturnType<typeof setInterval> | undefined
onMounted(async () => {
  await fetchTelemetry()
  if (disposed) return
  if (serviceSource.value) {
    timer = setInterval(() => {
      if (!document.hidden) void fetchTelemetry()
    }, 5000)
  } else open()
})

onUnmounted(() => {
  disposed = true
  clearInterval(timer)
  close()
})
</script>

<template>
  <section class="telemetry-panel" :data-testid="serviceSource ? 'service-telemetry' : undefined">
    <div class="telemetry-toolbar">
      <span class="telemetry-heading">当前遥测</span>
      <n-space>
        <n-input v-if="serviceSource" v-model:value="search" placeholder="搜索遥测字段" clearable />
        <n-button :loading="fetching" @click="fetchTelemetry">刷新</n-button>
        <n-button v-if="!serviceSource" :aria-expanded="showSimulator" @click="showSimulator = !showSimulator">
          {{ showSimulator ? '收起模拟上报' : '模拟上报' }}
        </n-button>
      </n-space>
    </div>
    <n-alert v-if="nativeMetadataError" type="error" :show-icon="false" class="mb-4">
      {{ nativeMetadataError }}
    </n-alert>
    <n-alert v-if="fetchError" type="warning" :show-icon="false" class="mb-4">{{ fetchError }}</n-alert>
    <n-alert v-if="truncated" type="info" :show-icon="false" class="mb-4">仅显示前 100 个遥测值。</n-alert>
    <n-collapse-transition :show="showSimulator">
      <NativeDeviceSimulator v-if="showSimulator" :id="props.id" />
    </n-collapse-transition>
    <n-empty v-if="!fetching && !fetchError && !telemetryData.length" description="暂无遥测数据" class="py-8" />
    <n-empty v-if="search && !displayed.length" description="没有符合条件的字段" class="py-8" />
    <n-grid :x-gap="cardMargin" :y-gap="cardMargin" cols="1 600:2 900:3 1200:4">
      <n-gi v-for="(i, index) in displayed" :key="i.key">
        <n-card
          :data-reading-key="i.key"
          header-class="border-b h-36px"
          hoverable
          :style="{ height: cardHeight + 'px' }"
        >
          <div class="telemetry-card-body">
            <n-tooltip v-if="serviceSource || isTextTelemetry(i)" trigger="hover" placement="top">
              <template #trigger>
                <span class="value-display-ellipsis" style="font-size: 24px">
                  {{ getTelemetryDisplayValue(i) }}
                </span>
              </template>
              <div style="max-width: 300px; word-break: break-all">
                {{ getTelemetryDisplayValue(i) }}
                <template v-if="isEnumTelemetry(i)">（{{ i.value }}）</template>
              </div>
            </n-tooltip>
            <MovingNumbers
              v-else
              :ref="setItemRef"
              :data-index="index"
              :m-num="i.value"
              :quantile-show="true"
            ></MovingNumbers>
            <span v-if="i.unit">{{ i.unit }}</span>
          </div>
          <template #header>
            <div class="line1" :title="i.key">
              <template v-if="i.label">
                <span v-if="i.label">{{ i.label }}</span>
                <span>({{ i.key }})</span>
              </template>
              <template v-else>
                <span>{{ i.key }}</span>
              </template>
            </div>
          </template>
          <template v-if="!serviceSource" #header-extra>
            <n-button
              quaternary
              circle
              size="small"
              :aria-label="(i.label || i.key) + ' · ' + $t('custom.device_details.history')"
              :title="$t('custom.device_details.history')"
              @click="readingView = { item: i, mode: 'history' }"
            >
              <template #icon>
                <n-icon><ListOutline /></n-icon>
              </template>
            </n-button>
            <n-button
              v-if="isNumericReading(i) && !isEnumTelemetry(i)"
              quaternary
              circle
              size="small"
              :aria-label="(i.label || i.key) + ' · ' + $t('card.curve')"
              :title="$t('card.curve')"
              @click="readingView = { item: i, mode: 'curve' }"
            >
              <template #icon>
                <n-icon><PulseOutline /></n-icon>
              </template>
            </n-button>
          </template>
          <template #footer>
            <div class="flex justify-end">
              {{ serviceSource ? serviceReportTime(i.ts) : i.ts ? dayjs(i.ts).format('YYYY-MM-DD HH:mm:ss') : nowTime }}
            </div>
          </template>
        </n-card>
      </n-gi>
    </n-grid>
    <n-modal
      :show="Boolean(readingView)"
      preset="card"
      :style="{ width: readingView?.mode === 'curve' ? 'min(92vw, 1520px)' : 'min(92vw, 880px)' }"
      :content-style="{ maxHeight: '76vh', overflow: 'auto' }"
      @update:show="
        visible => {
          if (!visible) readingView = null
        }
      "
    >
      <template #header>
        <div v-if="readingView" class="reading-heading">
          <strong>
            {{ readingView.item.label || readingView.item.key }}
            {{ $t(readingView.mode === 'curve' ? 'card.trendTitle' : 'card.historyTitle') }}
          </strong>
          <small>{{ deviceData?.name }}</small>
        </div>
      </template>
      <template #header-extra>
        <n-button v-if="readingView?.mode === 'curve'" :disabled="!curve?.canExport" @click="curve?.exportData()">
          {{ $t('card.exportData') }}
        </n-button>
      </template>
      <template v-if="readingView">
        <TimeSeriesData
          v-if="readingView.mode === 'curve'"
          ref="curve"
          header-export
          :device-id="id"
          :the-key="readingView.item.key"
          :the-name="readingView.item.label || readingView.item.key"
          :the-unit="readingView.item.unit || ''"
        />
        <HistoryData
          v-else
          :the-name="readingView.item.label"
          :the-unit="readingView.item.unit"
          :device-id="id"
          :the-key="readingView.item.key"
        />
      </template>
    </n-modal>
  </section>
</template>

<style lang="scss">
.reading-heading {
  display: grid;
  gap: 3px;
}
.reading-heading strong {
  font-size: 21px;
}
.reading-heading small {
  font-size: 14px;
  font-weight: 400;
}
.telemetry-panel {
  width: 100%;
}

.telemetry-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 16px;
}

.telemetry-heading {
  font-weight: 600;
  font-size: 16px;
}

.line1 {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;

  span {
    &:nth-child(2) {
      color: #ccc;
      padding-left: 5px;
    }
  }
}

.telemetry-panel .n-card:not(:hover) {
  box-shadow: var(--tp-shadow);
}
.telemetry-panel .n-card-header {
  background: var(--tp-subtle);
  border-color: var(--tp-divider);
}
.telemetry-panel .line1 {
  font-size: 14px;
  font-weight: 500;
  color: var(--tp-heading);
}
.telemetry-panel .n-card__action {
  background: var(--tp-surface);
  border-color: var(--tp-divider);
}
.telemetry-card-body {
  font-variant-numeric: tabular-nums;
  color: var(--tp-title);
  font-weight: 600;
  padding: 10px 0 10px;
  display: flex;
  align-items: end;
  gap: 4px;

  span {
    &:first-child {
      font-size: 32px;
      line-height: 1;
    }
  }
}
.ml-20px {
  margin-left: 20px;
}
.flex-ai-c {
  align-items: center;
}
.w-80px {
  width: 80px;
}
.fs-0 {
  flex-shrink: 0;
}
.chart-table-dialog {
  width: 80%;
  max-width: 1000px;
}

.value-display-ellipsis {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  text-overflow: ellipsis;
  word-break: break-all; /* Or 'break-word' if preferred */
}

.simulation-layout-modal {
  width: min(920px, calc(100vw - 48px));
}

.simulation-layout-modal--platform {
  width: min(1040px, 90vw);
}

.simulation-layout-card {
  max-height: min(82vh, 760px);
  display: flex;
  flex-direction: column;
}

.simulation-layout-card > .n-card__content {
  min-height: 0;
  padding: 20px 24px 18px;
  overflow: auto;
}

.simulation-layout-form {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.simulation-layout-form .n-alert {
  margin-bottom: 0;
}

.simulation-layout-section {
  margin-bottom: 0;
  padding: 14px 16px;
  border: 1px solid var(--tp-edge);
  border-radius: var(--tp-panel-radius);
  background: var(--tp-surface);
}

.simulation-layout-section .n-form-item:last-child {
  margin-bottom: 0;
}

.simulation-data-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.simulation-data-input .n-input__textarea-el {
  min-height: 150px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace;
  font-size: 13px;
  line-height: 1.55;
}

.simulation-advanced-section {
  padding-block: 12px;
}

.simulation-advanced-section .n-collapse-transition {
  margin-top: 12px;
}

.simulation-advanced-fields .n-form-item {
  display: grid;
  grid-template-columns: 280px minmax(0, 480px);
  align-items: center;
  justify-content: start;
  column-gap: 12px;
}

.simulation-advanced-fields .n-form-item-label {
  width: 100%;
  justify-content: flex-start;
  padding-right: 0;
  overflow-wrap: anywhere;
  white-space: normal;
}

.simulation-advanced-fields .n-form-item-blank,
.simulation-advanced-fields .n-input-number {
  width: 100%;
}

.simulation-layout-actions {
  padding-top: 2px;
}

.simulation-error {
  margin-top: 0;
  padding: 10px 12px;
  border: 1px solid rgba(208, 48, 80, 0.22);
  border-radius: var(--tp-control-radius);
  background: rgba(208, 48, 80, 0.06);
}

@media (max-width: 768px) {
  .simulation-layout-modal,
  .simulation-layout-modal--platform {
    width: calc(100vw - 24px);
  }

  .simulation-layout-card > .n-card__content {
    padding: 16px;
  }

  .simulation-data-header {
    align-items: flex-start;
    flex-direction: column;
  }

  .simulation-advanced-fields .n-form-item {
    grid-template-columns: 1fr;
    row-gap: 6px;
  }
}
</style>
