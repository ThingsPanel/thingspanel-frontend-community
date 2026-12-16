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
import serviceConfigModal from './components/serviceConfigModal.vue'
import serviceModal from './components/serviceModal.vue'
import NotificationAvailablePlugins from '@/views/alarm/notification-group/NotificationAvailablePlugins.vue'
import NotificationPlugins from './NotificationPlugins.vue'
import InstallPlugins from './InstallPlugins.vue'
const router = useRouter()
const route = useRoute()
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
const serviceConfigModalRef = ref<any>(null)
const rowKey = (row: { id: string }) => row.id

const keyword = ref('')
const registration = ref<InstanceType<typeof NotificationPlugins>>()
const localDevice = computed(() => !available.value && !notification.value && !forwarding.value)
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
  page: 1,
  page_size: 10,
  service_type: '',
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

const edit: (row: any) => void = row => {
  serviceModalRef.value.openModal(row)
}
const del: (row: any) => void = async row => {
  await delRegisterService(row)
  getList()
}
const config: (row: any) => void = async row => {
  serviceConfigModalRef.value.openModal(row)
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
          {
            <NButton size={'small'} type="primary" onClick={() => edit(row)}>
              {$t('common.edit')}
            </NButton>
          }
          {
            <NButton size={'small'} type="primary" onClick={() => config(row)}>
              {$t('common.pluginConfig')}
            </NButton>
          }
          <NPopconfirm
            negative-text={$t('common.cancel')}
            positive-text={$t('common.confirm')}
            onPositiveClick={() => del(row.id)}
          >
            {{
              default: () => $t('common.confirmDelete'),
              trigger: () => (
                <NButton type="error" size={'small'}>
                  {$t('common.delete')}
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
  ([active]) => {
    if (!active) return
    queryInfo.value.page = 1
    void getList()
  },
  { immediate: true }
)
</script>

<template>
  <div class="resource-hub-page plugin-hub">
    <ResourceHubNav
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
      </template>
    </ResourceHubNav>
    <div class="p-4">
      <NCard v-if="available && (forwarding || (notification && !capabilities.canManagePlugins))">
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
      <NorthboundPlugins v-else-if="forwarding" :keyword="keyword" :grid="filters.grid" />
      <template v-else-if="notification">
        <NotificationPlugins
          v-if="capabilities.canManagePlugins"
          ref="registration"
          :keyword="keyword"
          :hub-mode="available ? 'available' : 'local'"
          :grid="filters.grid"
          @configure-tenant="configureTenant"
        />
        <NotificationAvailablePlugins v-else :keyword="keyword" :grid="filters.grid" />
      </template>
      <NCard v-else-if="available" :bordered="false"><InstallPlugins :keyword="keyword" :grid="filters.grid" /></NCard>
      <div v-else>
        <NCard :bordered="false" class="h-full rounded-8px shadow-sm">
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
        <serviceConfigModal ref="serviceConfigModalRef" @get-list="getList"></serviceConfigModal>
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
