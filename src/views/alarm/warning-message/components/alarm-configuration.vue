<!--
 * @Descripttion:
 * @version:
 * @Author: zhaoqi
 * @Date: 2024-03-17 16:22:54
 * @LastEditors: zhaoqi
 * @LastEditTime: 2024-03-24 16:04:26
-->
<script setup lang="tsx">
import RequestTrace from '../../notification-record/RequestTrace.vue'
import { readTrace, explainTrace, traceSource } from '../../notification-record/trace'
import { alarmLifecycleLabel, canAcknowledgeAlarm } from '@/utils/alarm-presentation'
import { onMounted, reactive, ref } from 'vue'
import type { Ref } from 'vue'
import { NButton, NCard, NEmpty, NFlex, NInput } from 'naive-ui'
import type { DataTableColumns, PaginationProps } from 'naive-ui'
import dayjs from 'dayjs'
import moment from 'moment'
import { alarmHistory, alarmTransitions, processingOperation } from '@/service/api/alarm-api'
import { $t } from '@/locales'
import { tableThemeOverrides } from '@/utils/table-theme'
import { useAuthStore } from '@/store/modules/auth'
import { deviceAlarmHistoryPut } from '@/service/api'
import { getAutomationMode } from '@/service/api/automation-runtime'

const authStore = useAuthStore()
const nativeEnabled = ref(false)
const loading = ref(false)
const rowKey = (row: DeviceManagement.DeviceData) => row.id

interface ColumnsData {
  id: string
  time: string
  name: string
  description: string
  alarm_level: string
  notification_group_id: string
  enabled: string
  result: string
  handler: string
}

const columns: Ref<DataTableColumns<ColumnsData>> = ref([
  // {
  //   type: 'selection',
  //   disabled(row: any) {
  //     return row.name === 'Edward King 3';
  //   }
  // },
  {
    key: 'alarm_time',
    title: $t('common.alarm_time'),
    align: 'left',
    minWidth: '170px',
    render(row: { id: string; name: string; description: string; created_at: string; [key: string]: any }) {
      return dayjs(row.create_at).format('YYYY-MM-DD HH:mm:ss')
    }
  },
  {
    key: 'name',
    title: $t('generate.alarm-name'),
    align: 'left',
    minWidth: '100px',
    ellipsis: {
      tooltip: true
    }
  },
  {
    key: 'alarm_level',
    title: '告警级别',
    align: 'left',
    minWidth: '120px',
    render(row: any) {
      // eslint-disable-next-line @typescript-eslint/no-use-before-define
      return alarmLevelLabel(row)
    }
  },
  {
    key: 'state',
    title: '告警状态',
    minWidth: '140px',
    render: (row: any) => alarmStatusLabel(row)
  },
  {
    key: 'content',
    title: $t('generate.alarm-content'),
    align: 'left',
    minWidth: '100px',
    ellipsis: {
      tooltip: true
    }
  },
  {
    key: 'description',
    title: $t('generate.alarm-description'),
    align: 'left',
    minWidth: '80px',
    ellipsis: {
      tooltip: true
    }
  },
  {
    key: 'actions',
    title: $t('common.actions'),
    width: '200px',
    align: 'left',
    render: row => {
      return (
        <div class="flex gap-20px">
          <NButton type="primary" size={'small'} onClick={() => getInfo(row)}>
            {$t('custom.devicePage.details')}
          </NButton>
          {/* eslint-disable-next-line @typescript-eslint/no-use-before-define */}
          <NButton
            disabled={nativeEnabled.value && !canAcknowledgeAlarm(row as any)}
            type="warning"
            size={'small'}
            onClick={() => maintenance(row)}
          >
            {nativeEnabled.value ? '确认处理' : $t('common.maintenance')}
          </NButton>
        </div>
      )
    }
  }
]) as Ref<DataTableColumns<ColumnsData>>

const range = ref<[number, number]>([moment().subtract(1, 'months').valueOf(), moment().valueOf()])

const queryData = ref({
  alarm_status: '',
  start_time: '',
  end_time: '',
  page: 1,
  page_size: 10
})
const tableData = ref<ColumnsData[]>([])
const pagination: PaginationProps = reactive({
  page: 1,
  pageSize: 10,
  itemCount: 0,
  showSizePicker: true,
  pageSizes: [10, 15, 20, 25, 30],
  onChange: (page: number) => {
    pagination.page = page
    // eslint-disable-next-line @typescript-eslint/no-use-before-define
    getAlarmHistory()
  },
  onUpdatePageSize: (pageSize: number) => {
    pagination.pageSize = pageSize
    pagination.page = 1
    // eslint-disable-next-line @typescript-eslint/no-use-before-define
    getAlarmHistory()
  }
})
const getAlarmHistory = async () => {
  queryData.value.page = pagination.page as number
  queryData.value.page_size = pagination.pageSize as number
  const { data } = await alarmHistory(queryData.value)
  if (data) {
    nativeEnabled.value = data.list.some((row: any) => typeof row.state === 'string')
    // eslint-disable-next-line require-atomic-updates
    pagination.itemCount = data.total
    tableData.value = data.list
    loading.value = false
  }
}
const handleSearch = () => {
  if (range.value && range.value.length > 0) {
    queryData.value.start_time = moment(range.value[0]).format('YYYY-MM-DDTHH:mm:ssZ')
    queryData.value.end_time = moment(range.value[1]).format('YYYY-MM-DDTHH:mm:ssZ')
  } else {
    queryData.value.start_time = ''
    queryData.value.end_time = ''
  }
  pagination.page = 1
  getAlarmHistory()
}

const resetData = () => {
  range.value = [moment().subtract(1, 'months').valueOf(), moment().valueOf()]
  queryData.value.alarm_status = ''
  handleSearch()
}

onMounted(() => {
  handleSearch()
})

const alarmStatusOptions = ref([
  {
    label: $t('common.allAlarmLevels'),
    value: ''
  },
  {
    label: $t('common.highAlarm'),
    value: 'H'
  },
  {
    label: $t('common.intermediateAlarm'),
    value: 'M'
  },
  {
    label: $t('common.lowAlarm'),
    value: 'L'
  },
  {
    label: $t('common.normal'),
    value: 'N'
  }
])
// 新模型的告警没有旧表的等级字段，只有 active/acked/cleared 三态。
// 直接沿用等级下拉会让空值命中「所有状态」，看起来像没状态，所以这里补一层回退。
const alarmStateText: Record<string, string> = {
  active: '未恢复',
  acked: '已确认',
  cleared: '已恢复'
}
function alarmLevelLabel(row: any) {
  const level = alarmStatusOptions.value.find(data => data.value && data.value === row?.alarm_status)
  if (level) return level.label
  return alarmStateText[String(row?.state ?? '')] ?? ''
}
function alarmStatusLabel(row: any) {
  return alarmLifecycleLabel(row) || alarmLevelLabel(row)
}
const transitions = ref<{ id: string; kind: string; created_at: string; evidence?: string }[]>([])
const legacyReason: Record<string, string> = {
  no_default: '当时没有默认策略，未生成任务',
  default_policy_unavailable: '默认策略不可用，未发送',
  notification_default: '使用默认策略',
  notification_explicit: '使用指定策略',
  source_route_unavailable: '指定通知路由不可用，未发送',
  source_payload_unavailable: '消息无法生成，未发送'
}
const historyLoading = ref(false)
const historyError = ref('')
let historyRequest = 0
const transitionLabels: Record<string, string> = { qualified: '告警触发', ack: '确认处理', clear: '恢复正常' }
const showDialog = ref(false)
const infoData = ref({} as any)
async function getInfo(data: any) {
  infoData.value = data
  showDialog.value = true
  transitions.value = []
  historyError.value = ''
  const request = ++historyRequest
  historyLoading.value = false
  if (!data.state) return
  historyLoading.value = true
  try {
    const result = await alarmTransitions(data.id)
    if (request !== historyRequest) return
    if (result.error || !result.data) {
      historyError.value = '告警历史加载失败，请关闭后重试'
      return
    }
    transitions.value = result.data.transitions
  } finally {
    if (request === historyRequest) historyLoading.value = false
  }
}

const closeModal = () => {
  showDialog.value = false
}
const showModal = ref(false)
const description = ref('')
const maintenance = row => {
  // 旧动作是「写一段维护备注」。新模型里告警是一串不可改写的事实，
  // 能做的动作是确认处理，所以这里改成确认。
  infoData.value = row
  description.value = row.description
  showModal.value = true
}
const cancelCallback = () => {
  description.value = ''
  showModal.value = false
}
const submitCallback = async () => {
  // 处理人取当前登录用户；说明可以留空——确认处理是「我知道这条告警了」，
  // 不应该因为没写备注就点不动。
  const mode = await getAutomationMode()
  if ((mode === 'native') !== Boolean(infoData.value.state)) {
    window.$message?.error('自动化服务已切换，请刷新列表后重试')
    return
  }
  if (mode === 'legacy' && !description.value) {
    window.$message?.error($t('common.enterAlarmDesc'))
    return
  }
  const actor = authStore.userInfo?.userName || ''
  const res =
    mode === 'native'
      ? await processingOperation({ id: infoData.value.id, actor })
      : await deviceAlarmHistoryPut({ id: infoData.value.id, description: description.value })
  if (res.error) return
  window.$message?.success(mode === 'native' ? '已确认处理' : $t('common.editSuccess'))
  cancelCallback()
  await getAlarmHistory()
}
</script>

<template>
  <div class="h-full flex-col">
    <NForm
      ref="queryFormRef"
      class="alarm-filter-toolbar"
      inline
      :show-feedback="false"
      label-placement="left"
      :model="queryData"
    >
      <NFormItem class="alarm-filter-field alarm-filter-field--date" path="status">
        <n-date-picker v-model:value="range" type="datetimerange" :clearable="false" separator="-" />
      </NFormItem>
      <NFormItem class="alarm-filter-field alarm-filter-field--level" :label="$t('generate.alarm-level')" path="status">
        <NSelect v-model:value="queryData.alarm_status" :clearable="false" :options="alarmStatusOptions" />
      </NFormItem>
      <NFormItem class="alarm-filter-actions">
        <NButton type="primary" @click="handleSearch">{{ $t('common.search') }}</NButton>
        <NButton quaternary @click="resetData">{{ $t('common.reset') }}</NButton>
      </NFormItem>
    </NForm>
    <n-data-table
      class="thingspanel-data-table w-full"
      size="medium"
      :theme-overrides="tableThemeOverrides"
      remote
      :bordered="true"
      :bottom-bordered="true"
      :single-column="false"
      :single-line="true"
      :striped="false"
      :scroll-x="1040"
      :loading="loading"
      :columns="columns"
      :data="tableData"
      :pagination="pagination"
      :row-key="rowKey"
    >
      <template #empty>
        <NEmpty size="small" :description="$t('common.noData')" />
      </template>
    </n-data-table>
    <!--    <div class="flex gap-20px">-->
    <!--      <NButton @click="handleBatch">{{ $t('generate.batch-process') }}</NButton>-->
    <!--      <NButton @click="handleIgnore">{{ $t('generate.batch-ignore') }}</NButton>-->
    <!--    </div>-->
    <n-modal v-model:show="showDialog" :title="$t('generate.alarm-info')" class="max-w-[800px]">
      <NCard>
        <div>
          <NH3>{{ $t('generate.alarm-info') }}</NH3>
        </div>
        <n-form-item label-placement="left" :show-feedback="false" :label="$t('generate.alarmConfugName') + ':'">
          {{ infoData.name }}
        </n-form-item>
        <n-form-item label-placement="left" :show-feedback="false" :label="$t('generate.sceneLinkageName') + ':'">
          {{ infoData['alarm_config_name'] }}
        </n-form-item>
        <n-form-item label-placement="left" :show-feedback="false" :label="$t('common.alarm_time') + ':'">
          {{ moment(infoData['create_at']).format('YYYY-MM-DD HH:mm:ss') }}
        </n-form-item>
        <n-form-item label-placement="left" :show-feedback="false" :label="$t('generate.alarm-status') + ':'">
          {{ alarmStatusLabel(infoData) }}
        </n-form-item>
        <n-form-item label-placement="left" :show-feedback="false" :label="$t('generate.alarmReason') + ':'">
          {{ infoData.content }}
        </n-form-item>
        <n-form-item label-placement="left" :show-feedback="false" :label="$t('generate.alarm-description') + ':'">
          {{ infoData.description }}
        </n-form-item>
        <n-form-item label-placement="top" :show-feedback="false" :label="$t('generate.alarmDevices') + ':'">
          <NTable size="small" :bordered="false" :single-line="false" class="detail-table mb-6">
            <thead>
              <tr>
                <th>{{ $t('common.index') }}</th>
                <th class="min-w-180px">{{ $t('generate.device-code') }}</th>
                <th>{{ $t('custom.devicePage.deviceName') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(device, index) in infoData.alarm_device_list" :key="index">
                <td class="min-w-100px">{{ index + 1 }}</td>
                <td>{{ device.id }}</td>
                <td>{{ device['name'] }}</td>
              </tr>
            </tbody>
          </NTable>
        </n-form-item>
        <template v-if="infoData.state">
          <div class="mb-3 font-600">生命周期记录</div>
          <NSpin :show="historyLoading">
            <NAlert v-if="historyError" type="error">{{ historyError }}</NAlert>
            <div v-for="event in transitions" :key="event.id" class="mb-3 flex justify-between gap-4">
              <span>{{ transitionLabels[event.kind] || event.kind }}</span>
              <span>{{ dayjs(event.created_at).format('YYYY-MM-DD HH:mm:ss') }}</span>
            </div>
          </NSpin>
        </template>
        <NTabs type="line">
          <NTabPane name="notification" tab="通知追溯">
            <NSpin :show="historyLoading">
              <NAlert v-if="historyError" type="warning">告警历史不可用，通知结果未知</NAlert>
              <template v-else-if="infoData.state">
                <div v-if="!transitions.some(e => ['qualified', 'clear'].includes(e.kind)) && !historyLoading">
                  暂无触发或恢复记录，历史决策未知
                </div>
                <div
                  v-for="event in transitions.filter(e => ['qualified', 'clear'].includes(e.kind))"
                  :key="event.id"
                  class="mb-4 break-all"
                >
                  <strong>
                    {{ transitionLabels[event.kind] }} · {{ dayjs(event.created_at).format('YYYY-MM-DD HH:mm:ss') }}
                  </strong>
                  <template v-for="trace in [readTrace(event.evidence)]" :key="event.id">
                    <div>
                      {{ traceSource(trace) }}
                      · 规则 {{ trace.ruleId || '未知' }} · 设备 {{ trace.deviceId || '未知' }}
                    </div>
                    <div>
                      {{
                        trace.mode === 'default'
                          ? '默认策略'
                          : trace.mode === 'alias' || trace.mode === 'explicit'
                            ? '指定策略'
                            : '策略'
                      }}
                      {{ trace.policyId || '—' }} {{ trace.revision ? '版本 ' + trace.revision : '' }}
                    </div>
                    <RequestTrace
                      v-if="trace.requestId"
                      :id="trace.requestId"
                      :event-id="trace.eventId"
                      :action-id="trace.actionId"
                      compact
                    />
                    <template v-else>
                      {{ explainTrace(trace) }}
                      <RouterLink v-if="trace.reason && trace.reason !== 'queued'" to="/alarm/notification-group">
                        检查通知策略
                      </RouterLink>
                    </template>
                  </template>
                </div>
              </template>
              <template v-else>
                <div>{{ legacyReason[infoData.remark] || '历史决策未知' }}</div>
                <div v-for="trace in infoData.notificationTrace" :key="trace.actionId">
                  策略 {{ trace.policyId }} · 版本 {{ trace.revision }} · {{ explainTrace(trace) }}
                  <RequestTrace
                    v-if="trace.outboxState !== 'blocked'"
                    :deployment-id="trace.deploymentId"
                    :event-id="trace.eventId"
                    :action-id="trace.actionId"
                    compact
                  />
                </div>
                <RouterLink to="/alarm/notification-record?tab=legacy">查看历史发送记录</RouterLink>
              </template>
            </NSpin>
          </NTabPane>
        </NTabs>
        <NFlex justify="flex-end">
          <NButton @click="closeModal">{{ $t('custom.devicePage.close') }}</NButton>
        </NFlex>
      </NCard>
    </n-modal>
    <n-modal v-model:show="showModal" class="max-w-[600px]">
      <NCard>
        <n-form-item
          :show-feedback="false"
          :label="nativeEnabled ? '处理说明（可选）' : $t('generate.alarm-description')"
        >
          <NInput v-model:value="description" type="textarea" />
        </n-form-item>
        <NFlex justify="flex-end" class="mt-4">
          <NButton @click="cancelCallback">{{ $t('generate.cancel') }}</NButton>
          <NButton @click="submitCallback">{{ $t('common.save') }}</NButton>
        </NFlex>
      </NCard>
    </n-modal>
  </div>
</template>

<style scoped lang="scss">
.pop-up {
  display: flex;
}

.pop-up-content {
  height: 200px;
  padding: 10px;
  border: 1px solid rgb(215, 213, 213);
  border-radius: 10px;
}

.detail-table {
  width: 100%;
  overflow: hidden;
  border: 1px solid var(--border-color);
  border-radius: 10px;
  background: var(--card-color);
  box-shadow: 0 1px 2px rgb(15 23 42 / 4%);

  :deep(th),
  :deep(td) {
    padding: 12px;
    color: var(--text-color);
    font-size: 14px;
    line-height: 1.5;
    border-bottom: 1px solid rgb(226 232 240 / 85%);
  }

  :deep(th) {
    height: 44px;
    background: var(--body-color);
    font-weight: 600;
  }

  :deep(td) {
    background: var(--card-color);
  }

  :deep(tbody tr:hover > td) {
    background: rgb(239 246 255) !important;
    box-shadow:
      inset 0 1px 0 rgb(191 219 254 / 60%),
      inset 0 -1px 0 rgb(191 219 254 / 60%);
  }
}

.alarm-filter-toolbar {
  display: flex;
  flex-wrap: nowrap;
  align-items: center;
  justify-content: flex-end;
  gap: 12px;
  width: 100%;
  margin-bottom: 16px;

  :deep(.n-form-item) {
    margin-bottom: 0;
  }

  :deep(.n-date-picker),
  :deep(.n-base-selection) {
    width: 100%;
    min-height: 36px;
    border-radius: 8px;
  }

  :deep(.n-button) {
    height: 36px;
    border-radius: 8px;
  }
}

.alarm-filter-field--date {
  flex: 0 1 320px;
  width: min(320px, 100%);
  min-width: 280px;
}

.alarm-filter-field--level {
  flex: 0 0 200px;
  width: 200px;
}

.alarm-filter-actions {
  flex: 0 0 auto;
  display: flex;
  align-items: center;

  :deep(.n-form-item-blank) {
    gap: 8px;
  }
}

@media (max-width: 768px) {
  .alarm-filter-toolbar {
    align-items: stretch;
    flex-direction: column;
    flex-wrap: nowrap;
  }

  .alarm-filter-field--date,
  .alarm-filter-field--level,
  .alarm-filter-actions {
    width: 100%;
    min-width: 0;
    flex-basis: auto;
  }

  .alarm-filter-actions {
    :deep(.n-button) {
      flex: 1;
    }
  }
}
</style>
