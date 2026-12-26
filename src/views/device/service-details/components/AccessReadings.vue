<script setup lang="ts">
import { ref, onBeforeUnmount, computed } from 'vue'
import { serviceReportTime } from '@/views/device/service-devices'
import { request } from '@/service/request'
import { telemetryDataCurrent } from '@/service/api/device'

type Device = { id: string; name: string; is_online: number }
type Reading = { key: string; value: unknown; ts: string }
const open = ref(false)
const access = ref({ id: '', name: '' })
const devices = ref<Device[]>([])
const selected = ref('')
const rows = ref<Reading[]>([])
const page = ref(1)
const total = ref(0)
const busy = ref(false)
const message = ref('')
const filter = ref('')
const filtered = computed(() => rows.value.filter(r => r.key.toLowerCase().includes(filter.value.trim().toLowerCase())))
let version = 0
let timer: ReturnType<typeof setTimeout> | undefined
function stop() {
  version += 1
  clearTimeout(timer)
}
onBeforeUnmount(stop)
async function refresh() {
  stop()
  const current = version
  const id = access.value.id
  busy.value = true
  try {
    const { data, error } = await request.get<{ list: Device[]; total: number }>('/device', {
      params: { service_access_id: id, page: page.value, page_size: 20 }
    })
    if (current !== version) return
    if (error || !data) throw new Error()
    // The server filters by tenant and access point. The list DTO omits service_access_id.
    devices.value = data.list || []
    total.value = data.total
    if (!devices.value.some(d => d.id === selected.value)) {
      selected.value = devices.value[0]?.id || ''
      rows.value = []
    }
    message.value = ''
    if (!selected.value) return
    const result = await telemetryDataCurrent(selected.value)
    if (current !== version) return
    if (result.error) throw new Error()
    rows.value = Array.isArray(result.data) ? result.data : []
  } catch {
    if (version === current) message.value = '暂时无法读取数据，请刷新重试'
  } finally {
    if (version === current) {
      busy.value = false
      if (open.value) timer = setTimeout(refresh, 5000)
    }
  }
}
function show(item: { id: string; name: string }) {
  access.value = { id: item.id, name: item.name }
  page.value = 1
  devices.value = []
  rows.value = []
  filter.value = ''
  selected.value = ''
  total.value = 0
  message.value = ''
  open.value = true
  refresh()
}
function selectDevice(id: string) {
  selected.value = id
  rows.value = []
  filter.value = ''
  refresh()
}
defineExpose({ show })
</script>
<template>
  <n-modal
    v-model:show="open"
    preset="card"
    style="width: min(1024px, 94vw)"
    :title="access.name + ' · 设备数据'"
    @after-leave="stop"
  >
    <n-space justify="space-between" align="center" class="mb-16px">
      <n-space align="center">
        <n-select
          :value="selected || null"
          style="width: 300px"
          placeholder="请选择设备"
          :options="devices.map(d => ({ label: d.name, value: d.id }))"
          @update:value="selectDevice"
        />
        <n-tag v-if="selected" :type="devices.find(d => d.id === selected)?.is_online === 1 ? 'success' : 'default'">
          {{ devices.find(d => d.id === selected)?.is_online === 1 ? '在线' : '离线' }}
        </n-tag>
        <n-pagination
          v-if="total > 20"
          v-model:page="page"
          :item-count="total"
          :page-size="20"
          @update:page="refresh"
        />
      </n-space>
      <n-space align="center">
        <n-text depth="3">每 5 秒刷新</n-text>
        <n-button :loading="busy" @click="refresh">刷新数据</n-button>
      </n-space>
    </n-space>
    <n-alert v-if="message" type="warning">{{ message }}</n-alert>
    <n-input v-if="rows.length" v-model:value="filter" placeholder="搜索遥测字段" clearable class="mb-12px" />
    <div style="max-height: 50vh; overflow: auto">
      <n-table v-if="filtered.length" size="medium" style="table-layout: fixed" data-testid="access-readings">
        <thead>
          <tr>
            <th style="width: 44%">遥测字段</th>
            <th>当前值</th>
            <th style="width: 220px">上报时间</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="r in filtered" :key="r.key">
            <td style="overflow-wrap: anywhere">{{ r.key }}</td>
            <td style="overflow-wrap: anywhere">
              <n-text type="info" strong>
                {{ typeof r.value === 'object' ? JSON.stringify(r.value) : String(r.value) }}
              </n-text>
            </td>
            <td>{{ serviceReportTime(r.ts) }}</td>
          </tr>
        </tbody>
      </n-table>
      <n-empty
        v-else-if="!message"
        class="my-24px"
        :description="
          busy ? '正在读取设备数据' : !selected ? '暂无已绑定设备' : filter ? '没有符合条件的字段' : '等待设备上报数据'
        "
      />
    </div>
  </n-modal>
</template>
