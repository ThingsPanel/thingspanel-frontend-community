<script setup lang="ts">
import { h, ref, watch, onBeforeUnmount } from 'vue'
import { NButton, NTag, type DataTableColumns } from 'naive-ui'
import { useRouter } from 'vue-router'
import { deviceList } from '@/service/api/device'
import { formatDateTime } from '@/utils/common/datetime'
import { serviceDeviceFilters, serviceDevicePage, type ServiceDeviceRow } from '@/views/device/service-devices'

const props = defineProps<{ accessId: string; accessName: string }>()
const router = useRouter()
const rows = ref<ServiceDeviceRow[]>([])
const page = ref(1)
const pageSize = 20
const total = ref(0)
const search = ref('')
const online = ref<number | null>(null)
const busy = ref(false)
const error = ref('')
let generation = 0

async function load(nextPage = 1) {
  const request = ++generation
  page.value = nextPage
  busy.value = true
  error.value = ''
  try {
    const result = await deviceList(
      serviceDeviceFilters(nextPage, pageSize, props.accessId, search.value, online.value)
    )
    if (generation !== request) return
    if (result.error) throw result.error
    const data = serviceDevicePage(result.data)
    rows.value = data.rows
    total.value = data.total
  } catch {
    if (generation !== request) return
    rows.value = []
    total.value = 0
    error.value = '无法读取三方接入设备，请重新查询'
  } finally {
    if (generation === request) busy.value = false
  }
}

watch(
  () => props.accessId,
  () => {
    search.value = ''
    online.value = null
    rows.value = []
    total.value = 0
    void load()
  },
  { immediate: true }
)
onBeforeUnmount(() => {
  generation++
})

function details(id: string) {
  router.push({ path: '/device/details', query: { d_id: id, source: 'service', tab: 'telemetry' } })
}

const columns: DataTableColumns<ServiceDeviceRow> = [
  {
    title: '设备名称',
    key: 'name',
    minWidth: 180,
    render: row =>
      h(
        NButton,
        {
          text: true,
          type: 'primary',
          'data-testid': 'service-device-name',
          disabled: busy.value,
          onClick: () => details(row.id)
        },
        { default: () => row.name || row.device_number }
      )
  },
  {
    title: '在线状态',
    key: 'is_online',
    width: 110,
    render: row =>
      h(
        NTag,
        { type: row.is_online === 1 ? 'success' : 'default' },
        {
          default: () => (row.is_online === 1 ? '在线' : '离线')
        }
      )
  },
  { title: '设备编号', key: 'device_number', minWidth: 220 },
  {
    title: '设备模板',
    key: 'device_config_name',
    minWidth: 140,
    render: row => row.device_config_name || '未绑定模板'
  },
  { title: '最近上报', key: 'ts', minWidth: 180, render: row => (row.ts ? formatDateTime(row.ts) : '暂无数据') }
]
</script>

<template>
  <n-card title="设备管理 · 三方接入设备" :bordered="false" data-testid="service-device-list">
    <template #header-extra>
      <n-button @click="router.push('/device/manage')">返回设备管理</n-button>
    </template>
    <n-space align="center" class="mb-16px">
      <n-tag v-if="accessId" closable @close="router.push({ path: '/device/manage', query: { source: 'service' } })">
        接入点 · {{ accessName || accessId }}
      </n-tag>
      <n-input
        v-model:value="search"
        clearable
        placeholder="搜索设备名称或编号"
        :maxlength="36"
        @keyup.enter="load()"
        @clear="
          search = ''
          load()
        "
      />
      <n-select
        v-model:value="online"
        clearable
        placeholder="在线状态"
        style="width: 140px"
        :options="[
          { label: '在线', value: 1 },
          { label: '离线', value: 0 }
        ]"
      />
      <n-button type="primary" :loading="busy" @click="load()">查询</n-button>
      <n-button
        :disabled="busy"
        @click="
          search = ''
          online = null
          load()
        "
      >
        重置
      </n-button>
    </n-space>
    <n-alert v-if="error" type="error" class="mb-12px">{{ error }}</n-alert>
    <n-data-table
      remote
      :columns="columns"
      :data="rows"
      :loading="busy"
      :row-key="row => row.id"
      :scroll-x="850"
      :pagination="{ page, pageSize, itemCount: total, prefix: () => '共 ' + total + ' 个设备' }"
      @update:page="load"
    />
  </n-card>
</template>
