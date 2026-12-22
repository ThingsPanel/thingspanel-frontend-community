<!-- eslint-disable require-atomic-updates -->
<script setup lang="tsx">
import { computed, ref, watch } from 'vue'
import HubCards from '@/components/HubCards.vue'
import { pluginFilters, pluginQuery } from './hub-query'
import ResourceHubNav from '@/components/ResourceHubNav.vue'
import NorthboundPlugins from './NorthboundPlugins.vue'
import { useRoute, useRouter } from 'vue-router'
import { getNotificationUiCapabilities } from '@/service/api/notification-v2'
import { NButton, NEmpty, NPopconfirm, NSpace, NTag } from 'naive-ui'
import { delRegisterService, getServices } from '@/service/api/plugin'
import { $t } from '@/locales'
import { tableThemeOverrides } from '@/utils/table-theme'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '@/store/modules/auth'
import { canManageMcp } from '@/service/api/mcp-access'
import DeviceSettings from './components/DeviceSettings.vue'
import serviceModal from './components/serviceModal.vue'
import NotificationAvailablePlugins from '@/views/alarm/notification-group/NotificationAvailablePlugins.vue'
import NotificationPlugins from './NotificationPlugins.vue'
import InstallPlugins from './InstallPlugins.vue'
import McpManagement from '@/views/device/market/McpManagement.vue'
const router = useRouter()
const route = useRoute()
const auth = useAuthStore()
const isSuperAdmin = computed(() => canManageMcp(auth.userInfo))
const mcpManagement = computed(() => route.query.tab === 'mcp' && isSuperAdmin.value)
const filters = computed(() => pluginFilters(route.query))
function updateFilters(change: Partial<ReturnType<typeof pluginFilters>>) {
  void router.push({ name: 'apply_plugin', query: pluginQuery(route.query, change) })
}
const canForward = router.hasRoute('data-service_northbound')
const forwarding = computed(() => canForward && filters.value.category === 'northbound')
const available = computed(() => filters.value.available)
const notification = computed(() => capabilities.value.canRead && filters.value.category === 'notification')
const capabilities = computed(() => getNotificationUiCapabilities())
function configureTenant(tenant: string) {
  return router.push({ path: '/management/notification', query: { tenant } })
}
const { locale } = useI18n()
const tx = (zh: string, en: string) => (locale.value.toLowerCase().startsWith('zh') ? zh : en)
const serviceModalRef = ref<any>(null)

const rowKey = (row: { id: string }) => row.id

const snapshot = route.query.configure ? window.history.state?.pluginList : undefined
const keyword = ref<string>(snapshot?.keyword ?? '')
const registration = ref<InstanceType<typeof NotificationPlugins>>()
const localDevice = computed(() => !available.value && !notification.value && !forwarding.value && !mcpManagement.value)
const canAdd = computed(
  () => localDevice.value || (!available.value && notification.value && capabilities.value.canManagePlugins)
)
const pageData = ref<any>({ loading: false, tableData: [] })
const accessOptions = computed(() => [
  { label: tx('全部', 'All'), value: '' },
  { label: tx('协议接入', 'Protocol access'), value: 1 },
  { label: tx('三方接入', 'Third-party access'), value: 2 }
])

const queryInfo = ref<any>({
  page: snapshot?.page ?? 1,
  page_size: snapshot?.page_size ?? 10,
  service_type: snapshot?.service_type ?? '',
  total: 0,
  showSizePicker: true,
  pageSizes: [10, 15, 20, 25, 30],
  itemCount: 0,
  onChange: (page: number) => {
    queryInfo.value.page = page
    // eslint-disable-next-line @typescript-eslint/no-use-before-define
    getList()
  },
  onUpdatePageSize: (pageSize: number) => {
    queryInfo.value.page_size = pageSize
    queryInfo.value.page = 1
    // eslint-disable-next-line @typescript-eslint/no-use-before-define
    getList()
  }
})

let requestId = 0
const getList = async () => {
  const current = ++requestId
  const { page, page_size, service_type } = queryInfo.value
  pageData.value.loading = true
  try {
    const { data } = await getServices({ page, page_size, service_type, search: keyword.value })
    if (current === requestId && data) {
      pageData.value.tableData = data.list || []
      queryInfo.value.itemCount = data.total
    }
  } finally {
    if (current === requestId) pageData.value.loading = false
  }
}

function edit(row: any) {
  serviceModalRef.value.openModal(row)
}
async function del(id: string) {
  await delRegisterService(id)
  getList()
}
const configId = computed(() => {
  if (available.value || (notification.value && !capabilities.value.canManagePlugins)) return ''
  return typeof route.query.configure === 'string' ? route.query.configure : ''
})
const device = computed(() => pageData.value.tableData.find(row => String(row.id) === configId.value))
function configure(id: string) {
  const { page, page_size, service_type } = queryInfo.value
  void router.push({
    query: { ...route.query, configure: id },
    state: { pluginList: { page, page_size, service_type, keyword: keyword.value } }
  })
}
function backToHub() {
  if (window.history.state?.pluginList) router.back()
  else void router.replace({ query: { ...route.query, configure: undefined } })
}
const columns: any = ref([
  {
    title: $t('card.pluginName'),
    key: 'name',
    minWidth: '200px'
  },
  {
    title: $t('card.type'),
    key: 'service_type',
    minWidth: '140px',
    align: 'center',
    render: row => {
      if (row.service_type) {
        return <span>{accessOptions.value.find(option => option.value === row.service_type)?.label}</span>
      }
      return <span></span>
    }
  },
  {
    title: $t('card.description'),
    key: 'description'
  },
  {
    title: $t('card.version'),
    key: 'version'
  },
  {
    title: $t('generate.status'),
    key: 'service_heartbeat',
    minWidth: '140px',
    align: 'center',
    render: row => {
      if (row.service_heartbeat) {
        return (
          <NTag type={row.service_heartbeat === 1 ? 'success' : 'error'}>
            {row.service_heartbeat === 1 ? $t('card.running') : $t('card.stopped')}
          </NTag>
        )
      }
      return <span></span>
    }
  },
  {
    key: 'actions',
    title: () => $t('common.actions'),
    align: 'right',
    minWidth: '256px',
    render: row => {
      return (
        <NSpace justify={'end'}>
          <NButton size="small" type="primary" onClick={() => configure(String(row.id))}>
            {tx('配置', 'Configure')}
          </NButton>
          <NPopconfirm
            negative-text={$t('common.cancel')}
            positive-text={$t('common.confirm')}
            onPositiveClick={() => del(row.id)}
          >
            {{
              default: () => $t('common.confirmDelete'),
              trigger: () => (
                <NButton type="error" size={'small'}>
                  {tx('移除登记', 'Unregister')}
                </NButton>
              )
            }}
          </NPopconfirm>
        </NSpace>
      )
    }
  }
])

function addPlugin() {
  if (notification.value) registration.value?.openRegistration()
  else if (localDevice.value) serviceModalRef.value.openModal()
}
function resetSearch() {
  keyword.value = ''
  queryInfo.value.service_type = ''
}
watch(() => [filters.value.category, filters.value.available].join('/'), resetSearch)
watch(
  [localDevice, keyword, () => queryInfo.value.service_type],
  ([active], previous) => {
    if (!active) return
    if (previous?.length) queryInfo.value.page = 1
    void getList()
  },
  { immediate: true }
)
</script>

<template>
  <div class="resource-hub-page plugin-hub">
    <div v-if="configId" class="px-4 pt-4">
      <NButton text type="primary" @click="backToHub">← {{ tx('返回资源中心', 'Back to resource center') }}</NButton>
    </div>
    <ResourceHubNav
      v-else
      :key="filters.category + String(available)"
      :keyword="keyword"
      :hide-search="available && (forwarding || (notification && !capabilities.canManagePlugins))"
      :add-label="canAdd ? tx('添加插件', 'Add plugin') : undefined"
      @add="addPlugin"
      @search="keyword = $event"
      @reset="resetSearch"
    >
      <template v-if="localDevice" #access>
        <button
          v-for="option in accessOptions"
          :key="option.value"
          type="button"
          :aria-pressed="queryInfo.service_type === option.value"
          @click="queryInfo.service_type = option.value"
        >
          {{ option.label }}
        </button>
      </template>
      <template #category>
        <button
          type="button"
          :aria-pressed="!notification && !forwarding"
          @click="updateFilters({ category: 'device' })"
        >
          {{ tx('设备接入', 'Device access') }}
        </button>
        <button
          v-if="capabilities.canRead"
          type="button"
          :aria-pressed="notification"
          @click="updateFilters({ category: 'notification' })"
        >
          {{ tx('消息通知', 'Notifications') }}
        </button>
        <button
          v-if="canForward"
          type="button"
          :aria-pressed="forwarding"
          @click="updateFilters({ category: 'northbound' })"
        >
          {{ tx('北向转发', 'Northbound forwarding') }}
        </button>
        <button
          v-if="isSuperAdmin"
          type="button"
          :aria-pressed="mcpManagement"
          @click="router.push({ name: 'apply_plugin', query: { tab: 'mcp' } })"
        >
          {{ tx('MCP 接入', 'MCP access') }}
        </button>
      </template>
    </ResourceHubNav>
    <div class="p-4">
      <McpManagement v-if="mcpManagement" />
      <NCard v-else-if="available && (forwarding || (notification && !capabilities.canManagePlugins))">
        <NEmpty
          :description="
            forwarding
              ? tx(
                  'MQTT 和 HTTP 由北向服务提供，无需单独安装。',
                  'MQTT and HTTP are provided by the northbound service.'
                )
              : tx(
                  '通知插件由平台管理员登记并授权。',
                  'Notification plugins are registered and granted by a platform administrator.'
                )
          "
        >
          <template #extra>
            <NButton type="primary" @click="updateFilters({ available: false })">
              {{ tx('查看本地', 'View local') }}
            </NButton>
          </template>
        </NEmpty>
      </NCard>
      <NorthboundPlugins
        v-else-if="forwarding"
        :config-id="configId"
        :keyword="keyword"
        :grid="filters.grid"
        @configure="configure"
      />
      <template v-else-if="notification">
        <NotificationPlugins
          v-if="capabilities.canManagePlugins"
          ref="registration"
          :config-id="configId"
          :keyword="keyword"
          :hub-mode="available ? 'available' : 'local'"
          :grid="filters.grid"
          @configure="configure"
          @configure-tenant="configureTenant"
        />
        <NotificationAvailablePlugins v-else :keyword="keyword" :grid="filters.grid" />
      </template>
      <NCard v-else-if="available" :bordered="false">
        <InstallPlugins
          :keyword="keyword"
          :grid="filters.grid"
          :requested-plugin="typeof route.query.plugin === 'string' ? route.query.plugin : undefined"
        />
      </NCard>
      <div v-else>
        <NCard
          v-if="configId"
          :bordered="false"
          :title="device ? device.name + ' · ' + tx('插件配置', 'Plugin settings') : ''"
        >
          <template v-if="device" #header-extra>
            <NButton size="small" @click="edit(device)">{{ tx('编辑登记信息', 'Edit registration') }}</NButton>
          </template>
          <DeviceSettings v-if="device" :key="configId" :row="device" @get-list="getList" @close="backToHub" />
          <NEmpty v-else-if="!pageData.loading" :description="tx('未找到插件', 'Plugin not found')" />
        </NCard>
        <NCard v-else :bordered="false" class="h-full tp-panel">
          <div class="h">
            <template v-if="filters.grid && pageData.tableData.length">
              <HubCards :columns="columns" :rows="pageData.tableData" />
              <NPagination
                :page="queryInfo.page"
                :page-size="queryInfo.page_size"
                :item-count="queryInfo.itemCount"
                @update:page="queryInfo.onChange"
              />
            </template>
            <NDataTable
              v-else
              class="table-standard flex-1-hidden"
              size="medium"
              :theme-overrides="tableThemeOverrides"
              :bordered="true"
              :bottom-bordered="true"
              :single-column="false"
              :single-line="true"
              :striped="false"
              :scroll-x="960"
              :row-key="rowKey"
              :remote="true"
              :columns="columns"
              :data="pageData.tableData"
              :loading="pageData.loading"
              :pagination="queryInfo"
            >
              <template #empty>
                <NEmpty size="small" :description="$t('common.noData')" />
              </template>
            </NDataTable>
          </div>
        </NCard>
        <serviceModal ref="serviceModalRef" @get-list="getList"></serviceModal>
      </div>
    </div>
  </div>
</template>
<style lang="scss" scoped>
:deep(.n-data-table__pagination) {
  height: 80px;
}
.h {
  height: max-content;
}
</style>
