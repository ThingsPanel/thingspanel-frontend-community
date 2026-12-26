<script setup lang="ts">
import { computed, ref, watch, defineAsyncComponent } from 'vue'
import { useRoute } from 'vue-router'
import { NCard, NAlert, NSpin } from 'naive-ui'
import { request } from '@/service/request'
import { installation, gatewayLink, type Installation } from './edge-install'

const Device = defineAsyncComponent(() => import('@/views/device/details/index.vue'))
const Template = defineAsyncComponent(() => import('@/views/device/config-detail/index.vue'))
const route = useRoute()
const record = ref<Installation | null>(null)
const error = ref('')
const title = ref('')
const description = ref('')
const rows = ref<Array<{ key: string; label: string; value: number; unit: string; ts: string }>>([])
const modelLabel = computed(() => record.value?.model || record.value?.template_name || record.value?.device_name || '网关设备')
const protocolLabel = computed(() => {
  const value = `${record.value?.protocol || record.value?.protocol_type || ''} ${record.value?.model || ''}`.toLowerCase()
  if (value.includes('dlt645') || value.includes('dl/t 645') || value.includes('645-2007')) return 'DL/T 645-2007'
  if (value.includes('xssg') || value.includes('modbus')) return 'Modbus RTU'
  return record.value?.protocol || record.value?.protocol_type || '—'
})
const isDevice = () => route.path === '/device/details'
const isGateway = () => route.query.source === 'community-gateway'
watch(
  () => route.fullPath,
  async (_, __, cleanup) => {
    if (!isGateway() || !['/device/details', '/device/template/detail', '/device/config-detail'].includes(route.path))
      return
    let active = true
    cleanup(() => {
      active = false
    })
    error.value = ''
    record.value = null
    const device = isDevice()
    const id = device ? route.query.d_id : route.query.id
    try {
      const saved = await installation(String(id || ''))
      if (!saved || id !== (device ? saved.device_id : saved.local_template_id)) throw new Error()
      const [detail, readings] = await Promise.all([
        request.get<any>(device ? '/device/detail/' + id : '/device/template/detail/' + id),
        request.get<any[]>('/telemetry/datas/current/' + saved.device_id)
      ])
      if (!active) return
      if (detail.data?.id !== id || !Array.isArray(readings.data)) throw new Error()
      title.value = detail.data.name
      description.value = device ? detail.data.gateway_device_name : detail.data.description
      rows.value = readings.data
      record.value = saved
    } catch {
      if (active) error.value = '无法读取本机网关安装记录，请确认设备和模板仍在当前租户中。'
    }
  },
  { immediate: true }
)
</script>
<template>
  <component v-if="!isGateway()" :is="isDevice() ? Device : Template" />
  <NAlert v-else-if="error" type="error">{{ error }}</NAlert>
  <NSpin v-else-if="!record" />
  <NCard v-else :title="title">
    <p>{{ isDevice() ? '网关子设备' : '本地设备模板' }} · {{ modelLabel }} · {{ protocolLabel }}</p>
    <p v-if="description">{{ description }}</p>
    <p class="my-3">ID　{{ isDevice() ? record.device_id : record.local_template_id }}</p>
    <div class="flex gap-5 text-primary">
      <RouterLink v-if="isDevice()" :to="gatewayLink('template', record.local_template_id)">查看设备模板</RouterLink>
      <RouterLink v-else :to="gatewayLink('device', record.device_id)">关联设备 · {{ record.device_name }}</RouterLink>
      <RouterLink :to="gatewayLink('dashboard', record.dashboard_id)">查看看板</RouterLink>
    </div>
    <table class="w-full text-left mt-5">
      <thead>
        <tr>
          <th>测点</th>
          <th>标识</th>
          <th>{{ isDevice() ? '最新值' : '关联设备最新值' }}</th>
          <th>采集时间</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="row in rows" :key="row.key">
          <td>{{ row.label }}</td>
          <td>{{ row.key }}</td>
          <td>{{ row.value }} {{ row.unit }}</td>
          <td>{{ new Date(row.ts).toLocaleString() }}</td>
        </tr>
      </tbody>
    </table>
  </NCard>
</template>
<style scoped>
td,
th {
  padding: 12px 6px;
  border-bottom: 1px solid var(--n-border-color);
}
</style>
