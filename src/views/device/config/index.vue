<script lang="tsx" setup>
import DeviceActions from '../shared/DeviceActions.vue'
import ResourceHubNav from '@/components/ResourceHubNav.vue'
import { useRoute, useRouter } from 'vue-router'
import { computed, h } from 'vue'
import { NButton, NInput, NIcon, NPagination, NDataTable, NTag, NEmpty } from 'naive-ui'
import { IosSearch } from '@vicons/ionicons4'
import { templateNative, type DeviceAccessTemplate } from '@/service/api/template-native'
import { useTemplateCatalog } from '@tp/device-management/template-catalog'
import TemplateCopy from '@tp/device-management/TemplateCopy.vue'
import { newIdempotencyKey } from '@/service/api/device-write-attempt'
import { fileAssetsNative } from '@/service/api/file-assets-native'
import { useAuthStore } from '@/store/modules/auth'
import { canManageDeviceGroups } from '@/service/api/device-group-editor-state'
import { useRouterPush } from '@/hooks/common/router'
import { $t } from '@/locales'
import AdvancedListLayout from '@/components/list-page/index.vue'
import ItemCard from '@/components/dev-card-item/index.vue'
import CardGrid from '@/components/card-grid/index.vue'
import { tableThemeOverrides } from '@/utils/table-theme'
import { gatewayLink, installations, type Installation } from '@/views/resource-hub/device/edge-install'

defineProps<{ hubView?: string }>()
const route = useRoute()
const router = useRouter()
const { routerPushByKey } = useRouterPush()
const authStore = useAuthStore()
const canWrite = computed(() => canManageDeviceGroups(authStore.userInfo.roles))

type GatewayTemplateRow = DeviceAccessTemplate & { gatewayInstallation?: Installation }

function installedTemplateRow(record: Installation): GatewayTemplateRow {
  return {
    id: record.local_template_id,
    tenantId: '',
    createdAt: '',
    updatedAt: '',
    createdBy: '',
    updatedBy: '',
    resourceVersion: 0,
    name: record.template_name || record.model || record.device_name || '网关设备模板',
    description: null,
    brand: null,
    productName: null,
    modelNumber: record.model || null,
    tags: [],
    configuration: { deviceKind: 'subdevice' } as DeviceAccessTemplate['configuration'],
    administrativeState: 'enabled',
    imageAssetId: null,
    deviceCount: 1,
    gatewayInstallation: record
  }
}

function matchesInstalledTemplate(row: GatewayTemplateRow, keyword: string) {
  if (!keyword) return true
  const record = row.gatewayInstallation
  return [row.name, row.modelNumber, record?.model, record?.device_name, record?.template_name]
    .some(value => String(value || '').toLowerCase().includes(keyword.toLowerCase()))
}

async function loadPage(page: number, pageSize: number, keyword: string) {
  const [installedRecords, firstPage] = await Promise.all([
    installations().catch(() => []),
    templateNative.list({
      page: 1,
      pageSize,
      ...(keyword ? { search: keyword } : {})
    })
  ])
  const installedRows: GatewayTemplateRow[] = [...new Map<string, GatewayTemplateRow>(
    installedRecords.map(record => [record.local_template_id, installedTemplateRow(record)] as const)
  ).values()]
    .filter(row => matchesInstalledTemplate(row, keyword))
    .filter(row => !firstPage.items.some(item => item.id === row.id))
  const offset = (page - 1) * pageSize
  const pageInstalled = installedRows.slice(offset, offset + pageSize)
  const remainingCount = pageSize - pageInstalled.length
  const nativeOffset = Math.max(0, offset - installedRows.length)
  const nativeStartPage = Math.floor(nativeOffset / pageSize) + 1
  let nativeItems: DeviceAccessTemplate[] = []
  let nativeTotal = firstPage.total
  let remotePage = nativeStartPage
  let remoteOffset = nativeOffset % pageSize
  while (nativeItems.length < remainingCount && remotePage <= Math.ceil(nativeTotal / pageSize)) {
    const result = remotePage === 1 ? firstPage : await templateNative.list({
      page: remotePage,
      pageSize,
      ...(keyword ? { search: keyword } : {})
    })
    nativeTotal = result.total
    nativeItems.push(...result.items.slice(remoteOffset, remoteOffset + remainingCount - nativeItems.length))
    if (!result.items.length) break
    remoteOffset = 0
    remotePage += 1
  }
  return { items: [...pageInstalled, ...nativeItems], total: installedRows.length + nativeTotal }
}

const {
  queryData, deviceConfigList, dataTotal, loading, listError, coverUrls, handleQuery, handleReset,
  copyTarget, copyName, copying, openCopy, submitCopy, handleDelete, handlePageChange, handlePageSizeChange
} = useTemplateCatalog<GatewayTemplateRow>({
  templateNative, newIdempotencyKey,
  loadPage,
  getAsset: id => fileAssetsNative.get(id),
  canWrite: () => canWrite.value,
  edit: id => handleEdit(id),
  confirm: options => window.$dialog?.warning(options),
  success: message => window.$message?.success(message),
  error: (message, options) => window.$message?.error(message, options)
})

// 新建配置
const handleAddNew = () => {
  if (!canWrite.value) return
  void router.push('/device/template/create')
}

// Open the native template detail; editing remains a separate explicit action.
const openTemplateEditor = (id: string) => {
  const algorithm = route.query.algorithm
  routerPushByKey('device_config-detail', {
    query: typeof algorithm === 'string' && algorithm ? { id, tab: 'algorithms', algorithm } : { id }
  })
}

const openTemplate = (row: GatewayTemplateRow) => {
  if (row.gatewayInstallation) {
    void router.push(gatewayLink('template', row.gatewayInstallation.local_template_id))
    return
  }
  openTemplateEditor(row.id)
}

// 设备类型映射
const deviceTypeMap = {
  standalone: $t('generate.direct-connected-device'),
  gateway: $t('generate.gateway'),
  subdevice: $t('generate.gateway-sub-device')
}

// 表格列定义
const columns = computed(() => [
  {
    title: $t('device_template.templateName'),
    key: 'name',
    minWidth: 280,
    ellipsis: {
      tooltip: true
    },
    render: (row: GatewayTemplateRow) => {
      return h(
        NButton,
        {
          text: true,
          type: 'primary',
          onClick: () => openTemplate(row)
        },
        { default: () => row.name }
      )
    }
  },
  {
    title: $t('generate.device-type'),
    key: 'deviceKind',
    width: 220,
    render: (row: any) => {
      const kind = row.configuration.deviceKind
      const typeText = deviceTypeMap[kind] || kind
      const type = kind === 'standalone' ? 'info' : kind === 'gateway' ? 'success' : 'warning'
      return h(NTag, { type }, { default: () => typeText })
    }
  },
  {
    title: $t('generate.device-count'),
    key: 'deviceCount',
    width: 180,
    render: (row: DeviceAccessTemplate) => `${row.deviceCount} ${$t('generate.individual')}`
  },
  {
    title: $t('common.actions'),
    key: 'actions',
    width: 240,
    render: (row: GatewayTemplateRow) =>
      canWrite.value && !row.gatewayInstallation
        ? h(DeviceActions, {
            name: row.name,
            allowCopy: true,
            onEdit: () => handleEdit(row.id),
            onCopy: () => openCopy(row),
            onRemove: () => handleDelete(row)
          })
        : null
  }
])

// 编辑处理
const handleEdit = (id: string) => {
  if (!canWrite.value) return
  routerPushByKey('device_config-edit', { query: { id } })
}

// 排序处理
const handleSorterChange = () => {
  // 根据需要实现排序逻辑
}

import { ListOutline, GridOutline as CardIcon } from '@vicons/ionicons5'
import SvgIcon from '@/components/custom/svg-icon.vue'

// 注释：已移除defaultConfigSvg导入和svgToDataUrl函数，现在使用SvgIcon组件处理SVG图标

// 设备类型图标映射 - 使用本地SVG图标名称
const deviceTypeIcons = {
  standalone: 'direct',
  gateway: 'gateway',
  subdevice: 'subdevice',
  default: 'defaultdevice' // 默认设备图标
}

// 获取设备图标名称的函数
const getDeviceIconName = (deviceType: string): string => {
  return deviceTypeIcons[deviceType] || deviceTypeIcons.default
}

const availableViews = [
  { key: 'card', icon: CardIcon, label: 'common.viewCard' },
  { key: 'list', icon: ListOutline, label: 'common.viewList' }
]
</script>

<template>
  <ResourceHubNav
    v-if="hubView"
    :keyword="queryData.name"
    :add-label="canWrite ? $t('generate.createDeviceConfig') : undefined"
    @search="
      value => {
        queryData.name = value
        handleQuery()
      }
    "
    @reset="handleReset"
    @add="handleAddNew"
  />
  <div class="p-4">
    <NButton
      v-if="route.name === 'resource-hub_device' && !loading && !listError && !queryData.name && !dataTotal"
      secondary
      type="primary"
      @click="routerPushByKey('resource-hub_device', { query: { tab: 'resources' } })"
    >
      {{ $t('route.hubBrowse') }}
    </NButton>
    <AdvancedListLayout
      :loading="loading"
      :inline-header="true"
      :show-query-button="false"
      :show-reset-button="false"
      :controlled-view="hubView"
      :available-views="availableViews"
      @add-new="handleAddNew"
      @query="handleQuery"
      @reset="handleReset"
    >
      <template v-if="!hubView" #header-title>
        <div class="device-template-header">
          <div class="flex items-center gap-3">
            <h2 v-if="!hubView" class="text-xl font-bold">设备模板</h2>
            <span class="tp-secondary">{{ dataTotal }} 个模板</span>
          </div>
          <NButton v-if="canWrite" type="primary" @click="handleAddNew">
            {{ $t('generate.createDeviceConfig') }}
          </NButton>
        </div>
      </template>
      <!-- 搜索表单内容 -->
      <template v-if="!hubView" #search-form-content>
        <div class="device-filter-toolbar">
          <div class="device-filter-field device-filter-field--search">
            <NInput
              v-model:value="queryData.name"
              :placeholder="$t('generate.enter-config-name')"
              type="text"
              clearable
              @clear="handleReset"
              @keydown.enter="handleQuery"
            >
              <template #prefix>
                <NIcon>
                  <IosSearch />
                </NIcon>
              </template>
            </NInput>
          </div>
          <div class="device-filter-actions">
            <NButton type="primary" @click="handleQuery">{{ $t('common.search') }}</NButton>
            <NButton quaternary @click="handleReset">{{ $t('generate.reset') }}</NButton>
          </div>
        </div>
      </template>

      <!-- 卡片视图 -->
      <template #card-view>
        <div v-if="listError" class="mb-3 text-red-500">设备模板加载失败：{{ listError }}</div>
        <n-spin :show="loading">
          <div v-if="deviceConfigList.length === 0 && !loading" class="empty-state">
            <NEmpty size="huge" :description="$t('common.nodata')" class="min-h-60" />
          </div>
          <CardGrid>
            <div v-for="item in deviceConfigList" :key="item.id">
              <ItemCard
                class="device-template-card"
                :title="item.name"
                :footer-text="`${item.deviceCount} ${$t('generate.individual')} ${$t('generate.device')}`"
                :subtitle="deviceTypeMap[item.configuration.deviceKind]"
                :device-config-id="item.id"
                :isStatus="false"
                @click-card="openTemplate(item)"
              >
                <template #subtitle-icon>
                  <SvgIcon :local-icon="getDeviceIconName(item.configuration.deviceKind)" class="image-icon" />
                </template>

                <!-- 模板操作固定在右上角 -->
                <template #top-right-icon>
                  <DeviceActions
                    v-if="canWrite && !item.gatewayInstallation"
                    :name="item.name"
                    allow-copy
                    @edit="handleEdit(item.id)"
                    @copy="openCopy(item)"
                    @remove="handleDelete(item)"
                  />
                </template>

                <!-- 底部图标 - 左下角显示配置图片 -->
                <template #footer-icon>
                  <div class="footer-icon-container">
                    <img
                      v-if="coverUrls[item.id]"
                      :src="coverUrls[item.id]"
                      alt="template cover"
                      class="config-image"
                    />
                    <SvgIcon v-else local-icon="default-config" class="config-image" />
                  </div>
                </template>
              </ItemCard>
            </div>
          </CardGrid>
        </n-spin>
      </template>

      <!-- 表格视图 -->
      <template #list-view>
        <div v-if="listError" class="mb-3 text-red-500">设备模板加载失败：{{ listError }}</div>
        <n-scrollbar class="device-table-scroll" :size="1">
          <NDataTable
            class="device-data-table thingspanel-data-table device-config-data-table"
            :columns="columns"
            :data="deviceConfigList"
            :loading="loading"
            size="medium"
            :theme-overrides="tableThemeOverrides"
            :pagination="false"
            :bordered="true"
            :bottom-bordered="true"
            :single-column="false"
            :single-line="true"
            :striped="false"
            :scroll-x="920"
            :row-key="row => row.id"
            @update:sorter="handleSorterChange"
          >
            <template #empty>
              <NEmpty size="small" :description="$t('common.noData')" />
            </template>
          </NDataTable>
        </n-scrollbar>
      </template>

      <!-- 底部分页 -->
      <template #footer>
        <NPagination
          v-model:page="queryData.page"
          :page-size="queryData.pageSize"
          :item-count="dataTotal"
          show-size-picker
          :page-sizes="[10, 20, 30, 50]"
          @update:page="handlePageChange"
          @update:page-size="handlePageSizeChange"
        />
      </template>
    </AdvancedListLayout>
    <TemplateCopy v-model:target="copyTarget" v-model:name="copyName" :copying="copying" @submit="submitCopy" />
  </div>
</template>

<style scoped>
:deep(.item-card.device-template-card) {
  border-radius: var(--tp-panel-radius);
}

.device-template-header {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 10px;
  min-width: max-content;
}

.device-filter-toolbar {
  display: grid;
  grid-template-columns: minmax(160px, 220px) auto;
  gap: 10px;
  align-items: center;
  justify-content: end;
  max-width: 100%;
}

.device-filter-field {
  min-width: 0;
}

.device-filter-field--search {
  min-width: 160px;
}

.device-filter-toolbar :deep(.n-input) {
  min-height: 36px;
  border-radius: var(--tp-control-radius);
  background: var(--tp-surface);
}

.device-filter-toolbar :deep(.n-input:hover) {
  border-color: var(--primary-color);
}

.device-filter-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
}

.device-filter-actions :deep(.n-button) {
  height: 36px;
  padding: 0 16px;
  border-radius: var(--tp-control-radius);
}

.device-config-data-table {
  min-width: 100%;

  :deep(.n-data-table-th) {
    letter-spacing: 0.01em;
  }

  :deep(.n-data-table-td--last-col),
  :deep(.n-data-table-th--last-col) {
    padding-right: 20px;
    white-space: nowrap;
  }
}

.device-table-scroll {
  height: 100%;
  min-height: 220px;
}

@media (max-width: 768px) {
  .device-filter-toolbar {
    grid-template-columns: 1fr;
  }

  .device-filter-field--search {
    min-width: 0;
  }

  .device-filter-actions {
    justify-content: stretch;
  }

  .device-filter-actions :deep(.n-button) {
    flex: 1;
  }
}

.device-template-card :deep(.top-right-icon-container) {
  height: auto;
}

.device-template-card :deep(.title-content .n-ellipsis) {
  min-width: 0;
  max-width: 100%;
}
</style>

<style scoped lang="scss">
.empty-state {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 300px;
}

.card-extra-info {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 8px;
}

.info-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 14px;
}

.info-label {
  color: var(--tp-secondary);
  font-weight: 500;
}

.info-value {
  color: var(--tp-body);
}

// 设备类型图标样式
.image-icon {
  width: 24px;
  height: 24px;
  object-fit: contain;
  vertical-align: middle;
}

// 底部图标容器 - 固定40x40正方形
.footer-icon-container {
  width: 40px;
  height: 40px;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  border-radius: 6px;
  background-color: var(--tp-subtle);
  border: 1px solid var(--tp-edge);
}

.config-image {
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center;
}
</style>
