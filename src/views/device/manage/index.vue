<script setup lang="tsx">
import { computed, h, onBeforeMount, onMounted, onUnmounted, ref, watch } from 'vue'
import type { Ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import type { DrawerPlacement, StepsProps } from 'naive-ui'
import { NAlert, NIcon, NTag, NButton, NEllipsis, useMessage } from 'naive-ui'
import _ from 'lodash'
import type { TreeSelectOption } from 'naive-ui/es/tree-select/src/interface'
import { AppsOutline, FolderOpenOutline, FolderOutline, LayersOutline } from '@vicons/ionicons5'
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
import ServiceDeviceList from './modules/service-device-list.vue'
import DeviceReadingsCompact from '@/views/device/manage/modules/device-readings-compact.vue'
import { useRouterPush } from '@/hooks/common/router'
import { $t } from '@/locales'
import { usePageCache } from '../../../utils/usePageCache'

interface ServiceIds {
  service_identifier: string
  service_plugin_id: string
}

const addKey = ref()
const deviceNumber = ref()
const configOptions = ref<any[]>([])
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

const secondLevelOptions = ref<DeviceManagement.ServiceData[]>([])
const selectedFirstLevel = ref<string | null>(null)
const serviceIds = ref<ServiceIds[]>([])
const serviceAccessId = computed(() =>
  typeof route.query.service_access_id === 'string' ? route.query.service_access_id : ''
)
const serviceView = computed(() => route.query.source === 'service' || Boolean(serviceAccessId.value))
const serviceAccessName = computed(() => (typeof route.query.accessName === 'string' ? route.query.accessName : ''))
const queryOfServiceIdentifier = ref(serviceView.value ? undefined : route.query.service_identifier)
const { cache: query, setCache } = usePageCache()
type DeviceGroupTreeOption = TreeSelectOption & {
  deviceCount?: number
  children?: DeviceGroupTreeOption[]
}

const groupOptions = ref<DeviceGroupTreeOption[]>([])
const groupTreeError = ref('')
const selectedGroupName = computed(() => {
  if (selectedGroupScope.value === 'ungrouped') return $t('custom.devicePage.ungroupedDevices')
  if (selectedGroupScope.value !== 'group') return $t('custom.devicePage.allDevices')

  const findGroupName = (groups: DeviceGroupTreeOption[]): string | undefined => {
    for (const group of groups) {
      if (String(group.key) === selectedGroupId.value) return String(group.label)
      const nestedName = group.children ? findGroupName(group.children) : undefined
      if (nestedName) return nestedName
    }
    return undefined
  }

  return findGroupName(groupOptions.value) || $t('custom.devicePage.group')
})
const groupTreeLoading = ref(false)
type GroupScope = 'all' | 'ungrouped' | 'group'
type DeviceGroupSelection = {
  scope: GroupScope
  groupId: string
}
const savedGroupSelection = localStg.get('deviceManageGroupSelection') as DeviceGroupSelection | null
const hasCachedGroupSelection = Boolean(query.group_id || query.group_scope)
const initialGroupSelection: DeviceGroupSelection = hasCachedGroupSelection
  ? {
      scope: query.group_id ? 'group' : query.group_scope === 'ungrouped' ? 'ungrouped' : 'all',
      groupId: query.group_id ? String(query.group_id) : ''
    }
  : savedGroupSelection?.scope === 'group' && savedGroupSelection.groupId
    ? { scope: 'group', groupId: String(savedGroupSelection.groupId) }
    : savedGroupSelection?.scope === 'ungrouped'
      ? { scope: 'ungrouped', groupId: '' }
      : { scope: 'all', groupId: '' }
const selectedGroupId = ref(initialGroupSelection.groupId)
const selectedGroupScope = ref<GroupScope>(initialGroupSelection.scope)
const allDeviceCount = ref<number | null>(null)
const ungroupedDeviceCount = ref<number | null>(null)
const groupStatsError = ref('')
const deviceListError = ref('')
const deviceListRefreshing = ref(false)
const groupPanelVisible = ref(false)
let deviceListRequestGeneration = 0
let separateSummaries = false
let summarySession: string | null | undefined
let summaryRequest: AbortController | undefined
type DeviceListRow = ReturnType<typeof deviceListRow> & { summary_pending: boolean }

const renderGroupPrefix = ({ option }: { option: DeviceGroupTreeOption }) =>
  h(
    NIcon,
    {
      size: 16,
      depth: option.children?.length ? 2 : 3
    },
    {
      default: () => h(option.children?.length ? FolderOpenOutline : FolderOutline)
    }
  )

const renderGroupLabel = ({ option }: { option: DeviceGroupTreeOption }) =>
  h('span', { class: 'device-group-tree__label' }, [
    h('span', { class: 'device-group-tree__label-text' }, option.label),
    typeof option.deviceCount === 'number' ? h('span', { class: 'device-group-tree__count' }, option.deviceCount) : null
  ])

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
const getDeviceGroupOptions = async () => {
  // 将原始数据转换为树形结构
  function convertTreeNodeToTarget(
    treeNode: Awaited<ReturnType<typeof deviceGroupNative.tree>>['nodes'][number]
  ): DeviceGroupTreeOption {
    const { group, children } = treeNode
    const targetNode: DeviceGroupTreeOption = {
      label: group.name,
      key: String(group.id),
      deviceCount: group.subtreeDeviceCount
    }

    if (children && children.length > 0) {
      targetNode.children = children.map(convertTreeNodeToTarget)
    }

    return targetNode
  }

  // 将 TreeNode 数组转换为目标数据结构的数组
  function convertTreeNodesToTarget(
    treeNodes: Awaited<ReturnType<typeof deviceGroupNative.tree>>['nodes']
  ): DeviceGroupTreeOption[] {
    return treeNodes.map(convertTreeNodeToTarget)
  }

  const tree = await deviceGroupNative.tree(32)
  if (tree.truncated) throw new Error('设备分组树超过可读取深度，暂不能完整显示')
  return convertTreeNodesToTarget(tree.nodes)
}

const getDeviceConfigOptions = async () => {
  const options: Array<{
    id: string
    name: string
    deviceKind: string
    accessMode: string
    protocol: string
    modbusDirect: boolean
    imageAssetId?: string | null
  }> = []
  let page = 1
  let total = Number.POSITIVE_INFINITY
  while (options.length < total) {
    const res = await templateNative.list({ page, pageSize: 100 })
    options.push(
      ...res.items.map(template => ({
        id: template.id,
        name: template.name,
        imageAssetId: template.imageAssetId,
        deviceKind: template.configuration?.deviceKind ?? '',
        accessMode: template.configuration?.access?.mode ?? '',
        modbusDirect: Array.isArray(template.configuration?.access?.parameters?.CommandRawList),
        protocol: template.configuration?.access?.protocol ?? ''
      }))
    )
    total = res.total
    if (res.items.length === 0) break
    page += 1
  }
  configOptions.value = [{ name: $t('custom.devicePage.allDeviceTemplates'), id: '' }, ...options]

  return configOptions.value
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
const selectedGroupKeys = computed(() =>
  selectedGroupScope.value === 'group' && selectedGroupId.value ? [selectedGroupId.value] : []
)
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

const fetchFirstLevelOptions = async () => {
  const { data } = await deviceDictProtocolServiceFirstLevel({
    language_code: localStg.get('lang'),
    'axios-retry': { retries: 0 },
    silentError: true
  })

  const protocolOptions = data.protocol.map(item => ({
    label: item.name,
    value: item.service_identifier,
    type: 'protocol'
  }))

  const serviceOptions = data.service
    ? data.service.map(item => {
        serviceIds.value.push({
          service_identifier: item.service_identifier,
          service_plugin_id: item.service_plugin_id
        })

        return {
          label: item.name,
          value: item.service_identifier,
          type: 'service'
        }
      })
    : []

  searchConfigs.value.map((item: any) => {
    if (item.key === 'service_identifier') {
      item.options = [
        { label: $t('card.anyProtocolService'), value: '' },
        {
          type: 'group',
          label: $t('common.protocol'),
          key: 'protocol',
          children: [...protocolOptions]
        },
        {
          type: 'group',
          label: $t('common.service'),
          key: 'service',
          children: [...serviceOptions]
        }
      ]
    }
    return item
  })
}

const loadGroupOptions = async () => {
  groupTreeLoading.value = true
  groupTreeError.value = ''
  try {
    groupOptions.value = await getDeviceGroupOptions()
  } catch (error) {
    console.error('加载设备分组失败:', error)
    groupOptions.value = []
    groupTreeError.value = error instanceof Error ? error.message : '设备分组读取失败'
  } finally {
    groupTreeLoading.value = false
  }
}

const loadDeviceGroupCounts = async () => {
  try {
    const statistics = await deviceNative.statistics({}).catch(async error => {
      if (!(error instanceof DeviceNativeError) || error.status !== 404) throw error

      // Older backends expose totals through the paginated list only.
      const [all, ungrouped] = await Promise.all([
        deviceNative.list({ page: 1, pageSize: 1 }),
        deviceNative.list({ page: 1, pageSize: 1, groupScope: 'ungrouped' })
      ])
      return { total: all.total, ungrouped: ungrouped.total }
    })
    allDeviceCount.value = statistics.total
    ungroupedDeviceCount.value = statistics.ungrouped
    groupStatsError.value = ''
  } catch (error) {
    console.error('加载设备分组统计失败:', error)
    allDeviceCount.value = null
    ungroupedDeviceCount.value = null
    groupStatsError.value = error instanceof Error ? error.message : '设备统计读取失败'
  }
}

function toNativeDeviceFilters(params: Record<string, any>) {
  const query: Record<string, unknown> = {}
  if (typeof params.search === 'string' && params.search) query.search = params.search
  if (typeof params.device_config_id === 'string' && params.device_config_id) query.templateId = params.device_config_id
  if (typeof params.group_id === 'string' && params.group_id) {
    query.groupId = params.group_id
    query.includeDescendants = true
  }
  if (params.group_scope === 'ungrouped') query.groupScope = 'ungrouped'
  if (typeof params.label === 'string' && params.label) query.label = params.label
  if (params.is_online === 1 || params.is_online === '1') query.connectivity = 'online'
  if (params.is_online === 0 || params.is_online === '0') query.connectivity = 'offline'
  if (params.warn_status === 'Y') query.alarmState = 'active'
  if (params.warn_status === 'N') query.alarmState = 'none'
  if (params.device_type) {
    const kind = String(params.device_type)
    if (kind === '1') query.deviceKind = 'standalone'
    if (kind === '2') query.deviceKind = 'gateway'
    if (kind === '3') query.deviceKind = 'subdevice'
  }
  const identifier = typeof params.service_identifier === 'string' ? params.service_identifier : ''
  if (identifier) {
    const service = serviceIds.value.find(item => item.service_identifier === identifier)
    if (service) {
      query.accessWay = 'service'
      query.providerId = service.service_plugin_id
      if (typeof params.service_access_id === 'string' && params.service_access_id) {
        query.serviceInstanceId = params.service_access_id
      }
    } else {
      query.accessWay = 'protocol'
      query.protocol = identifier.toLowerCase()
    }
  }
  return query
}

const fetchSecondLevelOptions = async (firstLevelValue, page = 1) => {
  if (!firstLevelValue) return
  if (page === 1) {
    // 清空二级选项
    secondLevelOptions.value = []
    searchConfigs.value.map((item: any) => {
      if (item.key === 'service_access_id') {
        item.options = []
      }
      return item
    })
  }

  const pluginId = serviceIds.value.filter(item => item.service_identifier === firstLevelValue)[0]?.service_plugin_id
  const { data } = await deviceDictProtocolServiceSecondLevel({
    params: {
      service_plugin_id: pluginId,
      page,
      page_size: 100
    }
  })

  const { list, total } = data
  if (page === 1) {
    secondLevelOptions.value = list
  } else {
    secondLevelOptions.value = [...secondLevelOptions.value, ...list]
  }
  if (total > secondLevelOptions.value.length) {
    await fetchSecondLevelOptions(firstLevelValue, page + 1)
  } else {
    searchConfigs.value.map((item: any) => {
      if (item.key === 'service_access_id') {
        item.options = secondLevelOptions.value.map(item2 => ({
          label: item2.name,
          value: item2.id
        }))
      }
      return item
    })
  }
}

const paramsUpdateHandle = async params => {
  const firstSelected = params.service_identifier
  if (firstSelected && selectedFirstLevel.value !== firstSelected) {
    selectedFirstLevel.value = firstSelected
    const identifierIndex = searchConfigs.value.findIndex(item => item.key === 'service_identifier')
    const accessIndex = searchConfigs.value.findIndex(item => item.key === 'service_access_id')
    // 重置二级选项
    const isService = serviceIds.value.map(item => item.service_identifier).includes(firstSelected)
    if (isService) {
      if (accessIndex === -1) {
        searchConfigs.value.splice(identifierIndex + 1, 0, {
          key: 'service_access_id',
          label: '选择二级服务',
          type: 'select',
          options: []
        })
      } else if (accessIndex > -1) {
        tablePageRef.value?.forceChangeParamsByKey({
          service_access_id: null
        })
      }
      await fetchSecondLevelOptions(firstSelected)
    } else if (accessIndex > -1) {
      searchConfigs.value.splice(accessIndex, 1)
      tablePageRef.value?.forceChangeParamsByKey({
        service_access_id: null
      })
    }
  }
}

const setServiceParams = () => {
  tablePageRef.value?.forceChangeParamsByKey({
    service_identifier: queryOfServiceIdentifier.value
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
  if (queryOfServiceIdentifier.value) setServiceParams()
})

function stopSummaryRequest() {
  summaryRequest?.abort()
  summaryRequest = undefined
}

async function refreshDeviceSummaries() {
  const rows: DeviceListRow[] | undefined = tablePageRef.value?.dataList
  if (
    !separateSummaries ||
    !rows?.length ||
    deviceListRefreshing.value ||
    deviceListError.value ||
    tablePageRef.value?.currentViewType === 'dense' ||
    summaryRequest ||
    summarySession !== localStg.get('token')
  ) {
    return
  }

  const generation = deviceListRequestGeneration
  const request = new AbortController()
  summaryRequest = request
  const isCurrent = () =>
    !request.signal.aborted &&
    generation === deviceListRequestGeneration &&
    tablePageRef.value?.dataList === rows &&
    summarySession === localStg.get('token')
  const apply = (
    row: DeviceListRow,
    runtimeSummary?: DeviceListRow['runtimeSummary'],
    alarmSummary?: DeviceListRow['alarmSummary']
  ) => {
    Object.assign(row, deviceListRow({ ...row, runtimeSummary, alarmSummary }), { summary_pending: false })
  }

  try {
    const items = await deviceNative.summaries(
      rows.map(row => row.id),
      request.signal
    )
    const byId = new Map(items.map(item => [item.id, item]))
    if (items.length !== rows.length || byId.size !== rows.length || rows.some(row => !byId.has(row.id))) {
      throw new Error('设备状态响应与当前列表不匹配')
    }
    if (!isCurrent()) return
    for (const row of rows) {
      const item = byId.get(row.id)
      apply(row, item?.runtimeSummary ?? undefined, item?.alarmSummary ?? undefined)
    }
  } catch {
    if (isCurrent()) rows.forEach(row => apply(row))
  } finally {
    if (summaryRequest === request) summaryRequest = undefined
  }
}

watch(
  () => [tablePageRef.value?.dataList, tablePageRef.value?.currentViewType] as const,
  ([, viewType]) => {
    if (viewType === 'dense') stopSummaryRequest()
    else void refreshDeviceSummaries()
  }
)

const summaryRefresh = createObservedAttributePoller({
  intervalMs: 15000,
  isVisible: () => !document.hidden && Boolean(tablePageRef.value?.$el?.getClientRects().length),
  read: async () => {
    await refreshDeviceSummaries()
    return {}
  },
  push: () => {},
  onError: error => console.error('Device summary refresh failed', error)
})
onMounted(() => {
  summaryRefresh.start()
  if (initialDeviceConfigId.value) {
    void activate('bottom', 'hands')
  }
})

onUnmounted(() => {
  summaryRefresh.stop()
  stopSummaryRequest()
  deviceListRequestGeneration++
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
const fetchData = async (params: Record<string, any>) => {
  const generation = ++deviceListRequestGeneration
  const session = localStg.get('token')
  stopSummaryRequest()
  deviceListRefreshing.value = true
  deviceListError.value = ''
  const requestParams = Object.fromEntries(
    Object.entries(params).filter(([key]) => key !== 'group_id' && key !== 'group_scope')
  )
  if (selectedGroupScope.value === 'group' && selectedGroupId.value) {
    requestParams.group_id = selectedGroupId.value
  } else if (selectedGroupScope.value === 'ungrouped') {
    requestParams.group_scope = 'ungrouped'
  }
  setCache({
    ...requestParams,
    group_id: selectedGroupScope.value === 'group' ? selectedGroupId.value : '',
    group_scope: selectedGroupScope.value
  })
  // A service identifier cannot be classified as a protocol until the provider list is known.
  if (requestParams.service_identifier) {
    const ready = await serviceOptionsReady
    if (generation !== deviceListRequestGeneration || !ready) {
      const error = new Error('接入方式加载失败，无法应用筛选，请刷新页面重试。')
      if (generation === deviceListRequestGeneration) {
        deviceListRefreshing.value = false
        deviceListError.value = error.message
      }
      return { error }
    }
  }
  const filters = toNativeDeviceFilters(requestParams)
  const summariesFilter = Boolean(filters.connectivity || filters.alarmState)
  const nativeQuery = {
    ...filters,
    includeSummaries: summariesFilter ? undefined : false,
    page: Number(requestParams.page) || 1,
    pageSize: Number(requestParams.page_size) || 10
  }
  let nativePage: Awaited<ReturnType<typeof deviceNative.list>>
  try {
    nativePage = await deviceNative.list(nativeQuery as Parameters<typeof deviceNative.list>[0])
  } catch (error) {
    if (generation !== deviceListRequestGeneration) return { error, data: { list: [], total: 0 } }
    deviceListRefreshing.value = false
    deviceListError.value = error instanceof Error ? error.message : '设备列表读取失败，请刷新重试。'
    message.error(error instanceof Error ? error.message : '设备列表读取失败，请刷新重试。')
    return { error, data: { list: [], total: 0 } }
  }
  if (generation !== deviceListRequestGeneration) {
    return { error: new Error('已忽略过期的设备列表响应'), data: { list: [], total: 0 } }
  }
  deviceListRefreshing.value = false
  deviceListError.value = ''
  separateSummaries = !summariesFilter
  summarySession = session
  return {
    data: {
      list: nativePage.items.map(device => ({
        ...deviceListRow(device),
        summary_pending: separateSummaries,
        device_config_name: deviceTemplateName({ device_config_id: device.templateId })
      })),
      total: nativePage.total
    }
  }
}

const persistGroupSelection = () => {
  const selection: DeviceGroupSelection = {
    scope: selectedGroupScope.value,
    groupId: selectedGroupScope.value === 'group' ? selectedGroupId.value : ''
  }
  localStg.set('deviceManageGroupSelection', selection)
  setCache({
    group_id: selection.groupId,
    group_scope: selection.scope
  })
}

const handleGroupSelect = (keys: Array<string | number>) => {
  selectedGroupScope.value = keys.length ? 'group' : 'all'
  selectedGroupId.value = keys.length ? String(keys[0]) : ''
  persistGroupSelection()
  tablePageRef.value?.handleSearch()
}

const handleAllGroups = () => {
  selectedGroupScope.value = 'all'
  selectedGroupId.value = ''
  persistGroupSelection()
  tablePageRef.value?.handleSearch()
}

const handleUngroupedDevices = () => {
  selectedGroupScope.value = 'ungrouped'
  selectedGroupId.value = ''
  persistGroupSelection()
  tablePageRef.value?.handleSearch()
}

const handleFilterReset = () => {
  selectedGroupScope.value = 'all'
  selectedGroupId.value = ''
  persistGroupSelection()
}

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
    <ServiceDeviceList v-if="serviceView" :access-id="serviceAccessId" :access-name="serviceAccessName" />
    <div v-else class="device-manage-layout" :class="{ 'device-manage-layout--with-group': groupPanelVisible }">
      <aside v-if="groupPanelVisible" id="device-group-sidebar" class="device-group-sidebar">
        <div class="device-group-system">
          <button
            type="button"
            class="device-group-system-item device-group-system-item--root"
            :class="{ 'device-group-system-item--active': selectedGroupScope === 'all' }"
            :aria-current="selectedGroupScope === 'all' ? 'page' : undefined"
            @click="handleAllGroups"
          >
            <span class="device-group-system-item__icon" aria-hidden="true">
              <NIcon size="16"><AppsOutline /></NIcon>
            </span>
            <span class="device-group-system-item__label">{{ $t('custom.devicePage.allDevices') }}</span>
            <span v-if="allDeviceCount !== null" class="device-group-system-item__count">{{ allDeviceCount }}</span>
          </button>
          <div class="device-group-system__child">
            <button
              type="button"
              class="device-group-system-item device-group-system-item--child"
              :class="{ 'device-group-system-item--active': selectedGroupScope === 'ungrouped' }"
              :aria-current="selectedGroupScope === 'ungrouped' ? 'page' : undefined"
              @click="handleUngroupedDevices"
            >
              <span class="device-group-system-item__icon" aria-hidden="true">
                <NIcon size="15"><FolderOutline /></NIcon>
              </span>
              <span class="device-group-system-item__label">{{ $t('custom.devicePage.ungroupedDevices') }}</span>
              <span v-if="ungroupedDeviceCount !== null" class="device-group-system-item__count">
                {{ ungroupedDeviceCount }}
              </span>
            </button>
          </div>
        </div>
        <NAlert v-if="groupStatsError" type="error" :bordered="false" class="device-group-stats-error">
          设备统计暂时无法读取：{{ groupStatsError }}
        </NAlert>
        <div class="device-group-divider" aria-hidden="true" />
        <div class="device-group-tree">
          <NAlert v-if="groupTreeError" type="error" :bordered="false">
            {{ groupTreeError }}
            <NButton text size="small" @click="loadGroupOptions">重试</NButton>
          </NAlert>
          <n-spin :show="groupTreeLoading">
            <n-tree
              v-if="groupOptions.length && !groupTreeError"
              block-line
              selectable
              :data="groupOptions"
              :selected-keys="selectedGroupKeys"
              :default-expand-all="true"
              :indent="18"
              show-line
              key-field="key"
              label-field="label"
              children-field="children"
              :render-prefix="renderGroupPrefix"
              :render-label="renderGroupLabel"
              @update:selected-keys="handleGroupSelect"
            />
            <n-empty v-else-if="!groupTreeError" size="small" :description="$t('custom.devicePage.noDeviceGroups')" />
          </n-spin>
        </div>
      </aside>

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
          <template #header-left-before>
            <NButton
              data-testid="service-devices"
              @click="router.push({ path: '/device/manage', query: { source: 'service' } })"
            >
              三方接入设备
            </NButton>
          </template>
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

.device-group-sidebar {
  position: relative;
  min-width: 0;
  height: 100%;
  box-sizing: border-box;
  padding: 8px 10px 14px;
  overflow: auto;
  background: rgb(var(--primary-color) / 2%);
  border: 1px solid rgb(var(--primary-color) / 8%);
  border-radius: 12px;
}

.device-group-system {
  position: relative;
}

.device-group-system-item {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  height: 36px;
  padding: 0 10px;
  color: var(--text-color-2);
  font-size: 13px;
  text-align: left;
  cursor: pointer;
  background: transparent;
  border: 0;
  border-radius: 8px;
  transition:
    color 0.18s ease,
    background-color 0.18s ease,
    transform 0.18s ease;
}

.device-group-system-item--root {
  height: 40px;
  font-weight: 550;
}

.device-group-system__child {
  position: relative;
  margin: 2px 0 0 14px;
  padding-left: 12px;
}

.device-group-system__child::before {
  position: absolute;
  top: 0;
  bottom: 17px;
  left: 2px;
  width: 1px;
  content: '';
  background: rgb(var(--primary-color) / 12%);
}

.device-group-system-item--child {
  height: 34px;
  padding: 0 8px;
  color: var(--text-color-3);
  font-size: 12px;
}

.device-group-system-item:hover {
  color: var(--primary-color);
  background: rgb(var(--primary-color) / 7%);
}

.device-group-system-item--active {
  color: var(--primary-color);
  background: rgb(var(--primary-color) / 10%);
}

.device-group-system-item--child.device-group-system-item--active {
  background: rgb(var(--primary-color) / 8%);
}

.device-group-system-item:active {
  transform: translateY(1px);
}

.device-group-system-item__icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 20px;
  width: 20px;
  height: 20px;
  color: var(--text-color-3);
}

.device-group-system-item--root .device-group-system-item__icon {
  flex-basis: 24px;
  width: 24px;
  height: 24px;
  color: var(--primary-color);
  background: rgb(var(--primary-color) / 8%);
  border-radius: 6px;
}

.device-group-system-item__label {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.device-group-system-item__count {
  min-width: 20px;
  margin-left: auto;
  color: var(--text-color-3);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  text-align: right;
}

.device-group-system-item--active .device-group-system-item__count {
  color: var(--primary-color);
}

.device-group-divider {
  height: 1px;
  margin: 12px 8px 10px;
  background: rgb(var(--primary-color) / 8%);
}

.device-group-tree {
  padding: 0;
}

.device-group-tree :deep(.n-tree) {
  --n-node-border-radius: 8px;
}

.device-group-tree :deep(.n-tree-node-wrapper) {
  padding: 1px 0;
}

.device-group-tree :deep(.n-tree-node-content) {
  min-height: 36px;
  padding: 0 8px 0 4px;
  color: var(--text-color-2);
  border-radius: 8px;
}

.device-group-tree :deep(.n-tree-node-content__prefix) {
  width: 20px;
  margin-right: 6px;
  color: rgb(var(--primary-color) / 68%);
}

.device-group-tree :deep(.n-tree-node-content__text) {
  min-width: 0;
  flex: 1;
  overflow: hidden;
  font-size: 13px;
  font-weight: 450;
}

.device-group-tree :deep(.device-group-tree__label) {
  display: flex;
  min-width: 0;
  align-items: center;
  width: 100%;
  line-height: 20px;
}

.device-group-tree :deep(.device-group-tree__label-text) {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.device-group-tree :deep(.device-group-tree__count) {
  flex: 0 0 auto;
  min-width: 20px;
  margin-left: auto;
  padding-left: 8px;
  color: var(--text-color-3);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  text-align: right;
}

.device-group-tree :deep(.n-tree-node-switcher) {
  color: var(--text-color-3);
}

.device-group-tree :deep(.n-tree-node-indent::before),
.device-group-tree :deep(.n-tree-node-indent::after) {
  border-color: rgb(var(--primary-color) / 12%);
}

.device-group-tree :deep(.n-tree-node-content:hover) {
  color: var(--text-color);
  background: rgb(var(--primary-color) / 7%);
}

.device-group-tree :deep(.n-tree-node--selected) {
  color: var(--primary-color);
  background: rgb(var(--primary-color) / 10%);
}

.device-group-tree :deep(.n-tree-node--selected .n-tree-node-content) {
  color: var(--primary-color);
}

.device-group-tree :deep(.n-tree-node--selected .n-tree-node-content__text) {
  font-weight: 600;
}

.device-group-tree :deep(.n-tree-node--selected .n-tree-node-content__prefix),
.device-group-tree :deep(.n-tree-node--selected .n-tree-node-switcher) {
  color: var(--primary-color);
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

  .device-group-sidebar {
    height: auto;
    max-height: 240px;
    margin-bottom: 12px;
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
