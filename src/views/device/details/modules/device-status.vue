<script setup lang="ts">
import { tableThemeOverrides } from '@/utils/table-theme'
import { computed, h, nextTick, reactive, ref, watch } from 'vue'
import { useLoading } from '@sa/hooks'
import { deviceRuntimeNative } from '@/service/api/device-runtime-native'
import { $t } from '@/locales'
import dayjs from 'dayjs'
import { NDataTable, NEmpty, NTag } from 'naive-ui'
import type { DataTableColumns, PaginationProps } from 'naive-ui'

/**
 * 设备状态历史记录类型定义
 * @interface StatusHistoryItem
 * @property {number} status - 状态 0: 离线 1: 在线
 * @property {string | number} change_time - 状态改变时间
 */
interface StatusHistoryItem {
  status: 0 | 1 | null
  change_time?: string | number
}

const props = defineProps<{
  deviceId: string
  visible: boolean
}>()

const emit = defineEmits<{
  'update:visible': [value: boolean]
}>()

const { loading, startLoading, endLoading } = useLoading()
const tableData = ref<StatusHistoryItem[]>([])
const total = ref(0)
const loadError = ref('')

const statusRowKey = (row: StatusHistoryItem) => `${row.change_time ?? ''}-${row.status}`

const queryParams = reactive({
  device_id: '',
  page: 1,
  page_size: 20,
  start_time: undefined as number | undefined,
  end_time: undefined as number | undefined,
  status: null as number | null | undefined
})

const dateRangeValue = ref<number | null>(null)

const statusOptions = [
  { label: $t('custom.device_details.online'), value: 1 },
  { label: $t('custom.device_details.offline'), value: 0 }
]

const pagination = reactive<PaginationProps>({
  page: 1,
  pageSize: 20,
  showSizePicker: true,
  pageSizes: [10, 20, 30, 50, 100],
  itemCount: 0,
  onChange: (page: number) => {
    queryParams.page = page
    pagination.page = page
    fetchData()
  },
  onUpdatePageSize: (pageSize: number) => {
    queryParams.page_size = pageSize
    queryParams.page = 1
    pagination.pageSize = pageSize
    pagination.page = 1
    fetchData()
  }
})

const columns: DataTableColumns<StatusHistoryItem> = [
  {
    title: $t('common.index'),
    key: 'index',
    width: '20%',
    render: (_row: StatusHistoryItem, index: number) => {
      return index + 1
    }
  },
  {
    title: $t('common.status'),
    key: 'status',
    width: '24%',
    render: (row: StatusHistoryItem) => {
      if (row.status === null) return h(NTag, { type: 'warning', size: 'small' }, { default: () => '未知' })
      const isOnline = row.status === 1
      const text = isOnline ? $t('custom.device_details.online') : $t('custom.device_details.offline')
      return h(NTag, { type: isOnline ? 'success' : 'default', size: 'small' }, { default: () => text })
    }
  },
  {
    title: $t('common.time'),
    key: 'change_time',
    render: (row: StatusHistoryItem) => {
      if (row.change_time) {
        return dayjs(row.change_time).format('YYYY-MM-DD HH:mm:ss')
      }
      return '--'
    }
  }
]

const fetchData = async () => {
  startLoading()
  try {
    const fromSeconds = queryParams.start_time
    const connectivity = queryParams.status === 1 ? 'online' : queryParams.status === 0 ? 'offline' : undefined
    const page = await deviceRuntimeNative.listStatusHistory(props.deviceId, {
      page: queryParams.page,
      pageSize: queryParams.page_size,
      ...(fromSeconds ? { from: new Date(fromSeconds * 1000).toISOString().replace(/\.\d{3}Z$/, 'Z') } : {}),
      ...(connectivity ? { connectivity } : {})
    })
    loadError.value = ''
    tableData.value = page.items.map(item => ({
      status: item.connectivity === 'online' ? 1 : item.connectivity === 'offline' ? 0 : null,
      change_time: item.observedAt
    }))
    total.value = page.total
    pagination.itemCount = page.total
  } catch (error) {
    loadError.value = error instanceof Error ? error.message : '状态历史读取失败'
    tableData.value = []
  } finally {
    endLoading()
  }
}

const handleSearch = () => {
  queryParams.page = 1
  pagination.page = 1
  fetchData()
}

const handleReset = () => {
  dateRangeValue.value = null
  queryParams.start_time = undefined
  queryParams.end_time = undefined
  queryParams.status = null
  queryParams.page = 1
  pagination.page = 1
  nextTick(() => {
    fetchData()
  })
}

const handleDateRangeChange = (value: number | null) => {
  dateRangeValue.value = value
  queryParams.start_time = value ? Math.floor(value / 1000) : undefined
  queryParams.end_time = undefined
}

const showModal = computed({
  get: () => props.visible,
  set: value => emit('update:visible', value)
})

watch(
  () => props.visible,
  newVal => {
    if (newVal && props.deviceId) {
      queryParams.device_id = props.deviceId
      queryParams.page = 1
      pagination.page = 1
      fetchData()
    }
  },
  { immediate: true }
)

watch(
  () => props.deviceId,
  newVal => {
    if (newVal && props.visible) {
      queryParams.device_id = newVal
      queryParams.page = 1
      pagination.page = 1
      fetchData()
    }
  }
)
</script>

<template>
  <NModal
    v-model:show="showModal"
    preset="card"
    class="activity-modal"
    :bordered="false"
    :title="$t('common.deviceActiveTime')"
    :style="{ width: 'min(720px, 96vw)' }"
  >
    <NForm class="activity-filters" :model="queryParams" :show-feedback="false" label-placement="top">
      <NFormItem label="起始时间">
        <NDatePicker
          v-model:value="dateRangeValue"
          type="datetime"
          clearable
          class="activity-range"
          @update:value="handleDateRangeChange"
        />
      </NFormItem>
      <NFormItem :label="$t('common.status')">
        <NSelect
          v-model:value="queryParams.status"
          :options="statusOptions"
          clearable
          :placeholder="$t('generate.selectStatus')"
        />
      </NFormItem>
      <NFlex class="activity-actions" :size="8">
        <NButton type="primary" @click="handleSearch">{{ $t('common.search') }}</NButton>
        <NButton @click="handleReset">{{ $t('common.reset') }}</NButton>
      </NFlex>
    </NForm>

    <NAlert v-if="loadError" type="warning" :show-icon="false" class="mb-4">{{ loadError }}</NAlert>
    <NDataTable
      class="device-detail-table"
      :columns="columns"
      :data="tableData"
      :loading="loading"
      :pagination="pagination"
      size="medium"
      :theme-overrides="tableThemeOverrides"
      :bordered="true"
      :bottom-bordered="true"
      :single-column="false"
      :single-line="true"
      :scroll-x="320"
      :row-key="statusRowKey"
      max-height="min(42vh, 400px)"
      remote
    >
      <template #empty>
        <NEmpty size="small" :description="$t('common.noData')" />
      </template>
    </NDataTable>
  </NModal>
</template>

<style scoped lang="scss">
.activity-modal {
  max-height: 92vh;
  overflow-y: auto;
  container-type: inline-size;
}

.activity-filters {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 152px auto;
  align-items: end;
  gap: 16px;
  margin-bottom: 20px;
}

.activity-range {
  width: 100%;
  min-width: 0;
}

@container (max-width: 650px) {
  .activity-filters {
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 12px;
  }

  .activity-filters > :first-child {
    grid-column: 1 / -1;
  }
}

@container (max-width: 420px) {
  .activity-filters {
    grid-template-columns: minmax(0, 1fr);
  }

  .activity-actions {
    justify-self: end;
  }
}
</style>
