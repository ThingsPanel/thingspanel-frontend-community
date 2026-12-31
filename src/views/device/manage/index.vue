<script setup lang="tsx">
import { createDeviceList } from '@tp/device-management/list-controller'
import { deviceFilters } from '@tp/device-management/list-filters'
import { deviceListParams, groupActions, restoreGroupSelection, type DeviceGroupSelection, type GroupScope } from '@tp/device-management/selection'
import { computed, onBeforeMount, onMounted, ref, watch } from 'vue'
import type { Ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import type { DrawerPlacement, StepsProps } from 'naive-ui'
import { NAlert, NIcon, NTag, NButton, NEllipsis, useMessage } from 'naive-ui'
import _ from 'lodash'
import DeviceGroupSidebar from '@tp/device-management/DeviceGroupSidebar.vue'
import { LayersOutline } from '@vicons/ionicons5'
import { localStg } from '@/utils/storage'
import { createObservedAttributePoller } from '@/utils/thingsvis/observed-attribute-poller'
import {
  deviceDictProtocolServiceFirstLevel,
  deviceDictProtocolServiceSecondLevel,
  putDeviceActive
} from '@/service/api/device'
import { deviceNative, DeviceNativeError } from '@/service/api/device-native'
import { deviceListRow, connectivityLabel, alarmLabel, absentTelemetryLabel } from '@/service/api/device-list-rows'
import { formatDateTime } from '@/utils/common/datetime'
import { deviceGroupNative } from '@/service/api/device-group-native'
import { templateNative } from '@/service/api/template-native'
import type { SearchConfig } from '@/components/data-table-page/index.vue'
import AddDevicesStep1 from '@/views/device/manage/modules/add-devices-step1.vue'
import AddDevicesServer1 from '@/views/device/manage/modules/add-devices-server1.vue'
import NativeDeviceRegistrationResult from '@/views/device/manage/modules/native-device-registration-result.vue'
import type { FirstCredentialKind } from './modules/native-device-registration'
import type { Device } from '@/service/api/device-native'
import DeviceReadingsCompact from '@/views/device/manage/modules/device-readings-compact.vue'
import { useRouterPush } from '@/hooks/common/router'
import { $t } from '@/locales'
import { usePageCache } from '../../../utils/usePageCache'

import { createListServiceSelector, findGroupName } from '@tp/device-management/list-options'
import { useListCatalog, useSummaryRefresh } from '@tp/device-management/list-catalog'

const addKey = ref()
const deviceNumber = ref()
const firstCredentialKind = ref<FirstCredentialKind | null>(null)
const registeredDevice = ref<Device | null>(null)
const tablePageRef = ref()
const buttonDisabled = ref(true)
const showMessage = ref(false)
const messageColor = ref('')
const route: any = useRoute()
const router: any = useRouter()
const message = useMessage()
const initialDeviceConfigId = ref(typeof route.query.deviceConfigId === 'string' ? route.query.deviceConfigId : '')

const queryOfServiceIdentifier = ref(route.query.service_identifier)
const queryOfServiceAccessId = ref(route.query.service_access_id)
const { cache: query, setCache } = usePageCache()

const {
  groupOptions, groupTreeError, groupTreeLoading, allDeviceCount, ungroupedDeviceCount, groupStatsError,
  getDeviceGroupOptions, getDeviceConfigOptions, loadGroupOptions, loadDeviceGroupCounts, configOptions
} = useListCatalog({
  tree: depth => deviceGroupNative.tree(depth),
  templates: query => templateNative.list(query),
  allTemplates: () => $t('custom.devicePage.allDeviceTemplates'),
  statistics: () => deviceNative.statistics({}).catch(async error => {
      if (!(error instanceof DeviceNativeError) || error.status !== 404) throw error

      const [all, ungrouped] = await Promise.all([
        deviceNative.list({ page: 1, pageSize: 1 }),
        deviceNative.list({ page: 1, pageSize: 1, groupScope: 'ungrouped' })
      ])
      return { total: all.total, ungrouped: ungrouped.total }
    })
})

const selectedGroupName = computed(() => {
  if (selectedGroupScope.value === 'ungrouped') return $t('custom.devicePage.ungroupedDevices')
  if (selectedGroupScope.value !== 'group') return $t('custom.devicePage.allDevices')

  return findGroupName(groupOptions.value, selectedGroupId.value) || $t('custom.devicePage.group')
})
const initialGroupSelection = restoreGroupSelection(
  query,
  localStg.get('deviceManageGroupSelection') as DeviceGroupSelection | null
)
const selectedGroupId = ref(initialGroupSelection.groupId)
const selectedGroupScope = ref<GroupScope>(initialGroupSelection.scope)
const deviceListError = ref('')
const deviceListRefreshing = ref(false)
const translateSidebar = $t as (key: string) => string
const groupPanelVisible = ref(false)

const onNativeDeviceRegistered = (device: Device, credentialKind: FirstCredentialKind | null) => {
  firstCredentialKind.value = credentialKind
  registeredDevice.value = device
}
const returnToNativeDeviceList = () => {
  active.value = false
}
const registeredConnector = computed(() =>
  Boolean(
    registeredDevice.value?.templateId &&
      configOptions.value.some(
        item => item.id === registeredDevice.value?.templateId && item.accessMode === 'protocol_connector'
      )
  )
)
const openNativeDeviceDetails = () => {
  if (!registeredDevice.value) return
  const device = registeredDevice.value
  active.value = false
  routerPushByKey('device_details', {
    query: { d_id: device.id, tab: registeredConnector.value ? 'telemetry' : 'join' }
  })
}
const columns_to_show: Ref<any> = ref([
  {
    key: 'name',
    width: 280,
    minWidth: 220,
    label: () => $t('custom.devicePage.deviceName'),
    render: (row: any) => {
      return (
        <div class="device-name-cell" title={row.name}>
          <span
            class={['device-status-dot', row?.is_online === 1 ? 'device-status-dot--online' : null]}
            aria-hidden="true"
          />
          <NButton
            class="device-name-button"
            type="primary"
            text
            disabled={Boolean(deviceListError.value || deviceListRefreshing.value)}
            onClick={() => goDeviceDetails(row)}
          >
            {row.name}
          </NButton>
        </div>
      )
    }
  },

  {
    key: 'is_online',
    minWidth: '100px',
    label: () => $t('custom.devicePage.onlineStatus'),
    render: row => {
      if (row?.is_online === 1) {
        return <NTag type="success">{$t('custom.devicePage.online')}</NTag>
      }
      if (row?.is_online === 0) return <NTag type="default">{$t('custom.devicePage.offline')}</NTag>
      return <NTag type="default">{$t(connectivityLabel(row))}</NTag>
    }
  },
  {
    key: 'warn_status',
    minWidth: '100px',
    label: () => $t('custom.devicePage.alarmStatus'),
    render: row => {
      if (row?.warn_status === 'Y') {
        return <NTag type="warning">{$t('custom.devicePage.alarmed')}</NTag>
      }
      if (row?.warn_status === 'N') return <NTag type="default">{$t('custom.devicePage.notAlarmed')}</NTag>
      return <NTag type="default">{$t(alarmLabel(row))}</NTag>
    }
  },
  {
    key: 'device_type',
    minWidth: '100px',
    label: () => $t('generate.device-type'),
    render: row => {
      if (row?.device_type === '1') {
        return $t('custom.devicePage.directConnectedDevices')
      } else if (row?.device_type === '2') {
        return $t('custom.devicePage.gateway')
      } else if (row?.device_type === '3') {
        return $t('custom.devicePage.gatewaySubEquipment')
      }
      return '-'
    }
  },
  {
    key: 'device_config_name',
    width: 280,
    minWidth: 200,
    label: () => $t('custom.devicePage.deviceConfig'),
    render: row => {
      return <NEllipsis tooltip>{deviceTemplateName(row)}</NEllipsis>
    }
  },
  {
    key: 'access_way',
    minWidth: '160px',
    label: () => $t('custom.devicePage.accessServiceProtocol'),
    render: row => {
      const template = configOptions.value.find(option => option.id === row?.device_config_id)
      if (!template || !template.accessMode) return '-'
      const accessLabel =
        template.accessMode === 'service_connector'
          ? $t('custom.devicePage.byService')
          : ['direct', 'protocol_connector', 'gateway'].includes(template.accessMode)
            ? $t('custom.devicePage.byProtocol')
            : ''
      if (!accessLabel) return '-'
      return `${accessLabel}(${template.protocol || '-'})`
    }
  },
  {
    key: 'ts',
    minWidth: '140px',
    label: () => $t('custom.devicePage.lastPushTime'),
    render: row => (row.ts ? formatDateTime(row.ts) : $t(absentTelemetryLabel(row)))
  }
]) as Ref<any>

const deviceTemplateName = (row: { device_config_id?: string | null }) => {
  if (!row.device_config_id) return $t('custom.devicePage.unboundTemplate')
  return (
    configOptions.value.find(option => option.id === row.device_config_id)?.name ||
    $t('custom.devicePage.summaryUnavailable')
  )
}

const { routerPushByKey } = useRouterPush()
const goDeviceDetails = row => {
  if (deviceListError.value || deviceListRefreshing.value) return
  routerPushByKey('device_details', {
    query: {
      d_id: row.id
    }
  })
}
const actions = []

const searchConfigs = ref<SearchConfig[]>([
  {
    key: 'group_id',
    label: 'custom.devicePage.selectGroup',
    type: 'tree-select',
    multiple: false,
    initValue: query.group_id,
    options: [{ label: $t('custom.devicePage.group'), key: '' }],
    loadOptions: getDeviceGroupOptions
  },
  {
    key: 'device_config_id',
    label: 'custom.devicePage.allDeviceTemplates',
    type: 'select',
    initValue: query.device_config_id,
    options: [],
    labelField: 'name',
    valueField: 'id',
    dropdownMinWidth: '320px',
    loadOptions: getDeviceConfigOptions
  },
  {
    key: 'is_online',
    label: 'custom.devicePage.unlimitedOnlineStatus',
    type: 'select',
    initValue: query.is_online,
    options: [
      { label: () => $t('custom.devicePage.unlimitedOnlineStatus'), value: '' },
      { label: () => $t('custom.devicePage.online'), value: 1 },
      { label: () => $t('custom.devicePage.offline'), value: 0 }
    ]
  },
  {
    key: 'warn_status',
    label: 'custom.devicePage.unlimitedAlarmStatus',
    type: 'select',
    initValue: query.warn_status,
    options: [
      { label: () => $t('custom.devicePage.unlimitedAlarmStatus'), value: '' },
      { label: () => $t('custom.devicePage.alarm'), value: 'Y' },
      { label: () => $t('custom.devicePage.noAlarm'), value: 'N' }
    ]
  },
  {
    key: 'device_type',
    label: 'custom.devicePage.unlimitedAccessType',
    initValue: query.device_type,
    type: 'select',
    options: [
      { label: $t('custom.devicePage.unlimitedAccessType'), value: '' },
      { label: $t('custom.devicePage.directConnectedDevices'), value: '1' },
      { label: $t('custom.devicePage.gateway'), value: '2' },
      { label: $t('custom.devicePage.gatewaySubEquipment'), value: '3' }
      // { label: $t('custom.devicePage.byProtocol'), value: 'A' },
      // { label: $t('custom.devicePage.byService'), value: 'B' }
    ]
  },
  {
    key: 'service_identifier',
    label: 'card.anyProtocolService',
    type: 'select',
    dropdownMinWidth: '240px',
    initValue: query.service_identifier,
    options: [{ label: $t('card.anyProtocolService'), value: '' }]
  },
  {
    key: 'search',
    initValue: query.search,
    label: 'custom.devicePage.deviceNameOrNumber',
    type: 'input'
  },
  {
    key: 'label',
    initValue: query.label,
    label: 'custom.devicePage.labelFilter',
    type: 'input'
  }
])

const deviceSearchConfigs = computed(() => searchConfigs.value.filter(item => item.key !== 'group_id'))

const dropOption = [
  {
    label: () => $t('custom.devicePage.manualAdd'),
    key: 'hands'
  },
  {
    label: () => $t('custom.devicePage.addByNumber'),
    key: 'number',
    disabled: true
  },
  {
    label: () => $t('custom.devicePage.addByServer'),
    key: 'server',
    disabled: false
  }
]

const serviceOptionsFailed = ref(false)
let serviceOptionsReady: Promise<boolean>

const selector = createListServiceSelector({
  readCatalog: async () => {
    const { data } = await deviceDictProtocolServiceFirstLevel({
      language_code: localStg.get('lang'),
      'axios-retry': { retries: 0 },
      silentError: true
    })
    return data
  },
  readPage: async (pluginId, page, pageSize) => {
    const { data } = await deviceDictProtocolServiceSecondLevel({
      params: { service_plugin_id: pluginId, page, page_size: pageSize }
    })
    return data
  },
  translate: key => $t(key)
}, () => searchConfigs.value, () => tablePageRef.value?.forceChangeParamsByKey({ service_access_id: null }))
const paramsUpdateHandle = selector.update
const fetchFirstLevelOptions = selector.load
const toNativeDeviceFilters = (params: Record<string, unknown>) => deviceFilters(params, selector.services())

const setServiceParams = () => {
  tablePageRef.value?.forceChangeParamsByKey({
    service_identifier: queryOfServiceIdentifier.value,
    service_access_id: queryOfServiceAccessId.value
  })
}

onBeforeMount(async () => {
  if (selectedGroupScope.value === 'group') void loadGroupOptions()
  serviceOptionsReady = fetchFirstLevelOptions().then(
    () => true,
    () => {
      serviceOptionsFailed.value = true
      return false
    }
  )
  if (!(await serviceOptionsReady)) return
  if (queryOfServiceIdentifier.value || queryOfServiceAccessId.value) setServiceParams()
})

const { fetchData, refreshDeviceSummaries, stopSummaryRequest, dispose } = createDeviceList({
  deviceListError,
  deviceListRefreshing,
  session: () => localStg.get('token'),
  rows: () => tablePageRef.value?.dataList,
  dense: () => tablePageRef.value?.currentViewType === 'dense',
  requestParams: params => deviceListParams(params, selectedGroupScope.value, selectedGroupId.value, setCache),
  servicesReady: () => serviceOptionsReady,
  filters: toNativeDeviceFilters,
  list: query => deviceNative.list(query as Parameters<typeof deviceNative.list>[0]),
  summaries: (ids, signal) => deviceNative.summaries(ids, signal),
  mapRow: deviceListRow,
  templateName: device => deviceTemplateName({ ...device, device_config_id: device.templateId }),
  failureMessage: '设备列表读取失败，请刷新重试。',
  showError: text => message.error(text)
})

useSummaryRefresh(tablePageRef, createObservedAttributePoller, {
  refreshDeviceSummaries, stopSummaryRequest, dispose
})
onMounted(() => {
  if (initialDeviceConfigId.value) void activate('bottom', 'hands')
})

const topActions = [
  {
    element: () => (
      <n-dropdown options={dropOption} trigger="hover" onSelect={handleSelect}>
        <n-button type="primary">{$t('custom.devicePage.addDevice')}</n-button>
      </n-dropdown>
    )
  }
]
const active = ref(false)
const placement = ref<DrawerPlacement>('right')
const current = ref<number>(1)
const currentStatus = ref<StepsProps['status']>('process')
const currentServer = ref<number>(1)
const currentServerStatus = ref<StepsProps['status']>('process')
const activate = async (place: DrawerPlacement, key: string | number) => {
  if (key === 'server') {
    router.push('/device/integration')
  } else {
    current.value = 1
    currentServer.value = 1
    registeredDevice.value = null
    active.value = true
    addKey.value = key
    placement.value = place
    if (key === 'hands') {
      await getDeviceConfigOptions()
    }
  }
}

const completeAdd = async () => {
  const { error } = await putDeviceActive({
    device_number: deviceNumber.value
  })
  if (!error) {
    active.value = true
  }
}

const completeHandAdd = () => {
  tablePageRef.value?.handleSearch()
  if (groupPanelVisible.value) void loadDeviceGroupCounts()
}

async function handleSelect(key: string | number) {
  await activate('bottom', key)
}

const messageStyle = ref({
  color: messageColor,
  marginLeft: '10px',
  marginTop: '5px'
})

watch(
  deviceNumber,
  _.debounce(async newDeviceNumber => {
    try {
      if (!newDeviceNumber) {
        showMessage.value = false
        return
      }
      const { available } = await deviceNative.checkNumber(newDeviceNumber)
      if (available) {
        buttonDisabled.value = false
        messageColor.value = 'rgb(2,153,52)'
      } else {
        buttonDisabled.value = true
        messageColor.value = 'rgb(255, 26, 26)'
      }
      showMessage.value = true
    } catch (error) {
      console.error(error)
    }
  }, 500)
)
const { handleGroupSelect, handleAllGroups, handleUngroupedDevices, handleFilterReset } = groupActions(
  selectedGroupScope,
  selectedGroupId,
  (selection, cache) => {
    localStg.set('deviceManageGroupSelection', selection)
    setCache(cache)
  },
  () => tablePageRef.value?.handleSearch()
)

const toggleGroupPanel = () => {
  groupPanelVisible.value = !groupPanelVisible.value
  if (groupPanelVisible.value) {
    if (!groupTreeLoading.value) void loadGroupOptions()
    void loadDeviceGroupCounts()
  }
}
</script>

<template>
  <div class="device-manage-page">
    <div class="device-manage-layout" :class="{ 'device-manage-layout--with-group': groupPanelVisible }">
      <DeviceGroupSidebar
        v-if="groupPanelVisible"
        :translate="translateSidebar"
        :selected-group-scope="selectedGroupScope"
        :selected-group-id="selectedGroupId"
        :group-options="groupOptions"
        :group-tree-loading="groupTreeLoading"
        :all-device-count="allDeviceCount"
        :ungrouped-device-count="ungroupedDeviceCount"
        :group-stats-error="groupStatsError"
        :group-tree-error="groupTreeError"
        @retry="loadGroupOptions"
        @select="handleGroupSelect"
        @all="handleAllGroups"
        @ungrouped="handleUngroupedDevices"
      />

      <main class="device-manage-content">
        <data-table-page
          ref="tablePageRef"
          refresh-on-activate
          page-title="设备管理"
          page-count-label="个设备"
          :fetch-data="fetchData"
          :columns-to-show="columns_to_show"
          :table-actions="actions"
          :search-configs="deviceSearchConfigs"
          :primary-search-keys="['search', 'is_online', 'warn_status', 'device_config_id']"
          :top-actions="topActions"
          :init-page="query.page"
          :init-page-size="query.page_size"
          :row-click="goDeviceDetails"
          :row-subtitle="deviceTemplateName"
          :row-image-asset="row => configOptions.find(option => option.id === row.device_config_id)?.imageAssetId"
          @params-update="paramsUpdateHandle"
          @reset="handleFilterReset"
        >
          <template #search-toolbar-before>
            <NAlert
              v-if="serviceOptionsFailed && !deviceListError"
              type="error"
              :bordered="false"
              class="device-list-state-alert"
            >
              接入方式加载失败，暂时无法按接入方式筛选，请刷新页面重试。
            </NAlert>
            <NAlert v-if="deviceListError" type="error" :bordered="false" class="device-list-state-alert">
              列表读取失败：{{ deviceListError }}。
              <span v-if="tablePageRef?.dataList?.length">下方显示的是上次成功结果，当前不可打开。</span>
              <span v-else>目前没有可显示的成功结果。</span>
            </NAlert>
            <n-button
              class="device-group-filter-toggle"
              :type="groupPanelVisible || selectedGroupId ? 'primary' : 'default'"
              size="small"
              :aria-expanded="groupPanelVisible"
              aria-controls="device-group-sidebar"
              @click="toggleGroupPanel"
            >
              <template #icon>
                <NIcon><LayersOutline /></NIcon>
              </template>
              分组
            </n-button>
          </template>
          <template #dense-view="{ filters }">
            <DeviceReadingsCompact
              :filters="toNativeDeviceFilters(filters)"
              :group-id="selectedGroupScope === 'group' ? selectedGroupId : ''"
              :group-scope="selectedGroupScope"
              :group-name="selectedGroupName"
              @open-device="goDeviceDetails"
            />
          </template>
        </data-table-page>
      </main>
    </div>
    <n-drawer
      v-model:show="active"
      :height="720"
      :placement="placement"
      :theme-overrides="{ borderRadius: '12px', color: 'var(--tp-subtle)', titleFontWeight: '600' }"
      @after-leave="completeHandAdd"
    >
      <n-drawer-content
        v-if="addKey === 'hands'"
        :title="$t('generate.manually-add-device')"
        class="device-create-drawer flex-center pt-24px"
      >
        <n-steps v-if="current === 1" :current="1" :status="currentStatus">
          <n-step :title="$t('custom.devicePage.step1Title')" :description="$t('custom.devicePage.step1Desc')" />
        </n-steps>
        <n-card class="mt-6" bordered border>
          <div v-if="current === 1">
            <AddDevicesStep1
              :set-device-callback="onNativeDeviceRegistered"
              :config-options="configOptions"
              :initial-config-id="initialDeviceConfigId"
              :next-callback="
                () => {
                  current += 1
                }
              "
            />
          </div>
          <div v-else-if="registeredDevice">
            <NativeDeviceRegistrationResult
              :device="registeredDevice"
              :credential-kind="firstCredentialKind"
              :connector="registeredConnector"
              :modbus-direct="
                registeredDevice.deviceKind === 'standalone' &&
                configOptions.some(o => o.id === registeredDevice?.templateId && o.modbusDirect)
              "
              :on-back="returnToNativeDeviceList"
              :on-details="openNativeDeviceDetails"
            />
          </div>
        </n-card>
      </n-drawer-content>
      <n-drawer-content
        v-if="addKey === 'number'"
        class="flex-left pt-24px"
        style="margin-left: 500px"
        :title="$t('custom.devicePage.addByNumber')"
      >
        <n-h4 align-text>
          <n-li>
            <NText strong>{{ $t('custom.devicePage.tips') }}</NText>
          </n-li>
        </n-h4>
        <div style="display: flex; margin-bottom: 20px">
          <n-input
            v-model:value="deviceNumber"
            :placeholder="$t('custom.devicePage.enterDeviceNumber')"
            class="max-w-240px"
          ></n-input>
          <NText v-if="showMessage" :style="messageStyle">
            {{
              buttonDisabled
                ? $t('custom.devicePage.deviceNumberNotAvailable')
                : $t('custom.devicePage.enterDeviceNumber')
            }}
          </NText>
        </div>
        <n-button type="primary" :disabled="buttonDisabled" @click="completeAdd">
          {{ $t('custom.devicePage.finish') }}
        </n-button>
      </n-drawer-content>
      <n-drawer-content
        v-if="addKey === 'server'"
        class="flex-center pt-24px"
        :title="$t('custom.devicePage.addByServer')"
      >
        <n-steps :current="currentServer" :status="currentServerStatus">
          <n-step
            :title="$t('custom.devicePage.serverStep1Title')"
            :description="$t('custom.devicePage.serverStep1Desc')"
          />
          <n-step
            :title="$t('custom.devicePage.serverStep2Title')"
            :description="$t('custom.devicePage.serverStep2Desc')"
          />
          <n-step :title="$t('custom.devicePage.step3Title')" :description="$t('custom.devicePage.step3Desc')" />
        </n-steps>
        <n-card class="mt-6" bordered border>
          <AddDevicesServer1
            :next-callback="
              () => {
                currentServer += 1
              }
            "
          />
        </n-card>
      </n-drawer-content>
    </n-drawer>
  </div>
</template>

<style scoped lang="scss">
.device-create-drawer {
  :deep(.n-form-item-label),
  :deep(.n-drawer-header__main) {
    font-weight: 600;
    color: var(--tp-title);
  }

  :deep(.n-step-description) {
    color: var(--tp-secondary);
  }

  :deep(.n-card.mt-6) {
    box-shadow: var(--tp-shadow);
  }
}

.device-manage-page {
  height: 100%;
  min-height: 0;
}

.device-manage-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  grid-template-rows: minmax(0, 1fr);
  height: 100%;
  min-height: 0;
  gap: 16px;
  overflow: hidden;
}

.device-manage-layout--with-group {
  grid-template-columns: 236px minmax(0, 1fr);
}

.device-manage-content {
  min-width: 0;
  min-height: 0;
  height: 100%;
  overflow: hidden;
}

.device-manage-page:has(.readings-layout),
.device-manage-layout:has(.readings-layout),
.device-manage-content:has(.readings-layout) {
  height: auto;
  overflow: visible;
}

.device-group-filter-toggle {
  flex-shrink: 0;
  height: 36px;
  min-width: 72px;
  border-radius: 8px;
  transition:
    color 0.18s ease,
    background-color 0.18s ease,
    border-color 0.18s ease;
}

.device-group-filter-toggle:not(.n-button--primary):hover {
  color: var(--primary-color);
  border-color: var(--primary-color);
}

@media (max-width: 900px) {
  .device-manage-layout {
    grid-template-columns: 204px minmax(0, 1fr);
    gap: 12px;
  }

  .device-manage-layout:not(.device-manage-layout--with-group) {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 768px) {
  .device-manage-page {
    height: auto;
  }

  .device-manage-layout {
    display: block;
    height: auto;
    overflow: visible;
  }

  .device-manage-content {
    height: auto;
    overflow: visible;
  }
}
</style>

<style scoped>
:deep(.device-name-cell) {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  overflow: hidden;
}
:deep(.device-name-button) {
  min-width: 0;
  max-width: 100%;
  overflow: hidden;
}
:deep(.device-name-button .n-button__content) {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
