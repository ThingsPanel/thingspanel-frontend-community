<script lang="tsx" setup>
import { computed, getCurrentInstance, ref, watch } from 'vue'
// import { useRouter } from 'vue-router';
import { NButton, NCard, NFlex, NPagination, useDialog } from 'naive-ui'
import { PencilOutline as editIcon, TrashOutline as trashIcon } from '@vicons/ionicons5'
import { DocumentOnePage24Regular } from '@vicons/fluent'
import moment from 'moment'
import { useRouterPush } from '@/hooks/common/router'
import ItemCard from '@/components/dev-card-item/index.vue'
import CardGrid from '@/components/card-grid/index.vue'
import {
  sceneAutomationsDel,
  sceneAutomationsGet,
  sceneAutomationsLog,
  sceneAutomationsSwitch
} from '@/service/api/automation-native'
import { $t } from '@/locales'
import { deviceAlarmList } from '@/service/api'
import { demoAutomationLogs, demoAutomations, isDeviceDetailDemo } from '@/utils/device-detail-demo-data'
import { automationNative, type AutomationBinding, type AutomationRule } from '@/service/api/automation-native-client'
import { summarizeDefinition } from '@/utils/automation/summary'
const dialog = useDialog()
// const router = useRouter();
const { routerPushByKey } = useRouterPush()

interface Props {
  // eslint-disable-next-line vue/prop-name-casing,prettier/prettier
  device_id?: string
  // eslint-disable-next-line vue/prop-name-casing
  device_config_id?: string
  bindings?: AutomationBinding[]
  detached?: AutomationBinding[]
  catalog?: AutomationRule[]
  canManage?: boolean
  isAlarm?: boolean
  // eslint-disable-next-line vue/no-unused-properties
  backType?: string
}

const props = withDefaults(defineProps<Props>(), {
  // eslint-disable-next-line vue/require-valid-default-prop
  device_id: '',
  device_config_id: '',
  isAlarm: false,
  backType: 'automation'
})

const sceneLinkageList = ref([] as any)

// 新建场景
const linkAdd = () => {
  routerPushByKey('automation_linkage-edit', {
    query: { device_id: props.device_id, device_config_id: props.device_config_id, backType: props.backType }
  })
}

// 编辑场景
const linkEdit = (item: any) => {
  // router.push({ path: '/automation/linkage-edit', query: { id: item.id, backType: props.backType }});

  routerPushByKey('automation_linkage-edit', {
    query: {
      id: item.id,
      backType: props.backType,
      device_id: props.device_id,
      device_config_id: props.device_config_id
    }
  })
}

// 开启/关闭场景
const linkActivation = async (item: any) => {
  const res = await sceneAutomationsSwitch(item.id)
  if (!res.error) {
    await getData()
  }
}

const queryData = ref({
  name: '',
  page: 1,
  page_size: 12,
  device_id: '',
  device_config_id: ''
})
const dataTotal = ref(0)
const listError = ref('')

const emit = defineEmits<{ manage: [id: string]; detach: [binding: AutomationBinding] }>()
const direct = ref<AutomationRule[]>([])
const search = ref('')
const busy = ref(false)
let generation = 0
const merged = computed(() => {
  const byId = new Map(direct.value.map(rule => [rule.id, rule]))
  // A target in the original definition must not restore a detached template row.
  for (const binding of props.detached ?? []) {
    if (binding.detached_at) byId.delete(binding.rule_id)
  }
  const bindings = new Map(props.bindings?.map(b => [b.rule_id, b]))
  const catalog = new Map(props.catalog?.map(rule => [rule.id, rule]))
  return Array.from(new Set([...byId.keys(), ...bindings.keys()]))
    .map(id => {
      const binding = bindings.get(id)
      const rule = byId.get(id) ?? catalog.get(id)
      return { id, name: rule?.name || binding?.rule_name || id, binding, rule, direct: byId.has(id) }
    })
    .filter(row => row.name.toLowerCase().includes(search.value))
})
const rows = computed(() => merged.value.slice((queryData.value.page - 1) * 12, queryData.value.page * 12))
watch(
  () => merged.value.length,
  n => {
    queryData.value.page = Math.min(queryData.value.page, Math.max(1, Math.ceil(n / 12)))
  }
)
async function loadDirect() {
  const current = ++generation
  busy.value = true
  listError.value = ''
  const list: AutomationRule[] = []
  try {
    while (current === generation) {
      const result = await automationNative.rules({
        kind: 'automation',
        device_config_id: props.device_config_id,
        limit: 200,
        offset: list.length
      })
      if (current !== generation) return
      list.push(...result.rules)
      if (list.length >= result.total) break
      if (!result.rules.length) throw new Error('自动化列表未完整加载')
    }
    direct.value = list
  } catch (error) {
    if (current === generation) listError.value = error instanceof Error ? error.message : '加载自动化失败'
  } finally {
    if (current === generation) busy.value = false
  }
}
const getData = async () => {
  if (props.bindings) return loadDirect()
  queryData.value.device_id = props.device_id
  queryData.value.device_config_id = props.device_config_id
  let res: any = null
  if (props.isAlarm) {
    res = await deviceAlarmList(queryData.value)
  } else {
    res = await sceneAutomationsGet(queryData.value)
  }
  listError.value = res?.error?.message || (!res?.data ? '加载列表失败，请重试' : '')
  if (res?.data && !res.error) {
    const list = res.data?.list || []
    sceneLinkageList.value = list.length > 0 || !isDeviceDetailDemo(props.device_id) ? list : demoAutomations()
    dataTotal.value = res.data?.total || sceneLinkageList.value.length
  }
}
const handleQuery = async () => {
  if (props.bindings) {
    search.value = queryData.value.name.trim().toLowerCase()
    queryData.value.page = 1
    return
  }
  queryData.value.page = 1
  await getData()
}
const handleReset = async () => {
  queryData.value.name = ''
  search.value = ''
  queryData.value.page = 1
  await getData()
}
const bodyStyle = ref({
  width: '1000px'
})
const execution_result_options = ref([
  {
    label: $t('custom.device_details.whole'),
    value: ''
  },
  {
    label: $t('generate.execution-successful'),
    value: 'S'
  },
  {
    label: $t('generate.execution-failed'),
    value: 'F'
  }
])
const showLog = ref(false)
const logQuery = ref({
  page: 1,
  page_size: 10,
  scene_automation_id: '',
  execution_result: '',
  execution_start_time: '',
  execution_end_time: '',
  queryTime: ref<[number, number]>([moment().subtract(7, 'days').valueOf(), moment().valueOf()])
})
const logDataTotal = ref(0)
const logData = ref([])
const queryLog = () => {
  logQuery.value.page = 1
  getLogList()
}
const getLogList = async () => {
  if (logQuery.value.queryTime) {
    logQuery.value.execution_start_time = moment(logQuery.value.queryTime[0]).format()
    logQuery.value.execution_end_time = moment(logQuery.value.queryTime[1]).format()
  }
  const res = await sceneAutomationsLog(logQuery.value)
  const list = res.data?.list || []
  logData.value = list.length > 0 || !isDeviceDetailDemo(props.device_id) ? list : demoAutomationLogs()
  logDataTotal.value = res.data?.total || logData.value.length
}

// 查看日志
const openLog = (item: any) => {
  logQuery.value.scene_automation_id = item.id
  getLogList()
  showLog.value = true
}
// 删除场景
const deleteLink = async (item: any) => {
  dialog.warning({
    title: $t('common.deletePrompt'),
    content: $t('common.sceneLinkageInfo'),
    positiveText: $t('device_template.confirm'),
    negativeText: $t('common.cancel'),
    onPositiveClick: async () => {
      const res = await sceneAutomationsDel(item.id)
      if (!res.error) {
        await getData()
      }
    }
  })
}
const closeLog = () => {
  logQuery.value = {
    page: 1,
    page_size: 10,
    scene_automation_id: '',
    execution_result: '',
    execution_start_time: '',
    execution_end_time: '',
    queryTime: [moment().subtract(7, 'days').valueOf(), moment().valueOf()]
  }
  showLog.value = false
}

const getPlatform = computed(() => {
  const { proxy }: any = getCurrentInstance()
  return proxy.getPlatform()
})
if (props.bindings) watch(() => props.bindings, loadDirect, { immediate: true })
else getData()
</script>

<template>
  <div v-if="bindings">
    <NAlert v-if="listError" type="error">{{ listError }}</NAlert>
    <NFlex v-if="direct.length || bindings.length || search" class="mb-3">
      <NInput
        v-model:value="queryData.name"
        style="max-width: 280px"
        placeholder="搜索自动化名称"
        clearable
        @keyup.enter="handleQuery"
      />
      <NButton @click="handleQuery">搜索</NButton>
      <NButton @click="handleReset">重置</NButton>
    </NFlex>
    <NSpin :show="busy">
      <NEmpty v-if="!rows.length && !busy && !listError" :description="search ? '没有匹配的自动化' : '暂无自动化'" />
      <div v-for="row in rows" :key="row.id" class="mb-3">
        <NCard size="small">
          <NFlex justify="space-between" align="center">
            <strong>{{ row.name }}</strong>
            <NFlex align="center">
              <NSwitch
                v-if="row.direct && row.rule"
                :value="row.rule.enabled"

                @update:value="linkActivation(row)"
              />
              <span v-else-if="row.rule">{{ row.rule.enabled ? '已启用' : '已停用' }}</span>
              <NButton v-if="row.binding" size="small" @click="emit('manage', row.id)">管理规则</NButton>
              <NButton v-if="row.direct && !row.binding" size="small" @click="linkEdit(row)">编辑</NButton>
              <NButton size="small" @click="openLog(row)">日志</NButton>
              <NButton v-if="row.binding && canManage" size="small" @click="emit('detach', row.binding)">
                解除引用
              </NButton>
              <NButton
                v-if="row.direct && !row.binding"
                size="small"
                type="error"
                ghost

                @click="deleteLink(row)"
              >
                删除
              </NButton>
            </NFlex>
          </NFlex>
          <div v-if="row.rule" class="mt-2 text-secondary">{{ summarizeDefinition(row.rule.definition) }}</div>
          <div v-for="(value, key) in row.binding?.effective_params ?? row.binding?.params" :key="key">
            {{ key }}：{{ value }}
          </div>
        </NCard>
      </div>
    </NSpin>
    <NPagination v-if="merged.length > 12" v-model:page="queryData.page" :item-count="merged.length" :page-size="12" />
  </div>
  <NCard v-else class="w-full">
    <NAlert v-if="listError" type="error" class="mb-12px">{{ listError }}</NAlert>
    <div class="content-header mb-5">
      <div class="content-header__title">
        <h2>{{ isAlarm ? '告警记录' : $t('route.automation_scene-linkage') }}</h2>
        <span>{{ dataTotal }} {{ isAlarm ? '条记录' : '个场景联动' }}</span>
      </div>
      <div class="content-header__toolbar">
        <div class="content-header__leading">
          <NButton v-if="!isAlarm" type="primary" @click="linkAdd()">
            {{ $t('generate.+add-scene-linkage') }}
          </NButton>
        </div>
        <div class="content-header__actions">
          <NInput
            v-model:value="queryData.name"
            :placeholder="$t('generate.enter-scene-linkage-name')"
            class="search-field"
            type="text"
            clearable
          ></NInput>
          <div class="search-actions">
            <NButton type="primary" @click="handleQuery">{{ $t('common.search') }}</NButton>
            <NButton quaternary @click="handleReset">{{ $t('common.reset') }}</NButton>
          </div>
        </div>
      </div>
    </div>
    <n-empty
      v-if="sceneLinkageList.length === 0"
      size="huge"
      :description="$t('common.nodata')"
      class="min-h-60 justify-center"
    ></n-empty>
    <CardGrid v-else>
      <div v-for="(item, index) in sceneLinkageList" :key="index">
        <ItemCard
          :title="item.name"
          :status-active="true"
          :status-type="'success'"
          :isStatus="false"
          :hideFooterLeft="true"
          hoverable
        >
          <template #default>{{ item.description }}</template>
          <!-- 右上角开关 -->
          <template #top-right-icon>
            <n-switch
              v-model:value="item.enabled"

              checked-value="Y"
              unchecked-value="N"
              @update-value="() => linkActivation(item)"
            />
          </template>

          <!-- 底部操作按钮 -->
          <template #footer>
            <div class="flex items-center gap-2 w-full justify-between">
              <NTooltip trigger="hover">
                <template #trigger>
                  <NButton size="small" quaternary circle @click="linkEdit(item)">
                    <template #icon>
                      <n-icon color="#888">
                        <editIcon />
                      </n-icon>
                    </template>
                  </NButton>
                </template>
                {{ $t('common.edit') }}
              </NTooltip>
              <NTooltip trigger="hover">
                <template #trigger>
                  <NButton size="small" quaternary circle @click="openLog(item)">
                    <template #icon>
                      <n-icon color="#888">
                        <DocumentOnePage24Regular />
                      </n-icon>
                    </template>
                  </NButton>
                </template>
                {{ $t('page.irrigation.time.log.name') }}
              </NTooltip>
              <NTooltip trigger="hover">
                <template #trigger>
                  <NButton size="small" quaternary circle @click="deleteLink(item)">
                    <template #icon>
                      <n-icon color="#888">
                        <trashIcon />
                      </n-icon>
                    </template>
                  </NButton>
                </template>
                {{ $t('common.delete') }}
              </NTooltip>
            </div>
          </template>
        </ItemCard>
        <!-- <NCard hoverable style="height: 180px" content-style="padding: 0px;margin: 0px;">
          <NFlex justify="space-between" align="center" class="mb-4" :wrap="false">
            <div class="mr-2 flex-1 overflow-hidden text-16px font-600">
              <n-ellipsis>
                {{ item.name }}
              </n-ellipsis>
            </div>
            <n-switch

              v-model:value="item.enabled"
              checked-value="Y"
              unchecked-value="N"
              @update-value="() => linkActivation(item)"
            />
          </NFlex>
          <n-ellipsis :line-clamp="2" class="h-40px">
            {{ item.description }}
          </n-ellipsis>
          <NFlex justify="flex-end" class="mt-4" style="display: flex; position: absolute; bottom: 15px; right: 20px">
            <NTooltip trigger="hover">
              <template #trigger>
                <NButton tertiary circle type="warning" @click="linkEdit(item)">
                  <template #icon>
                    <n-icon>
                      <editIcon />
                    </n-icon>
                  </template>
                </NButton>
              </template>
              {{ $t('common.edit') }}
            </NTooltip>
            <NTooltip trigger="hover">
              <template #trigger>
                <NButton circle tertiary type="info" @click="openLog(item)">
                  <template #icon>
                    <n-icon>
                      <DocumentOnePage24Regular />
                    </n-icon>
                  </template>
                </NButton>
              </template>
              {{ $t('page.irrigation.time.log.name') }}
            </NTooltip>
            <NTooltip trigger="hover">
              <template #trigger>
                <NButton circle tertiary type="error" @click="deleteLink(item)">
                  <template #icon>
                    <n-icon>
                      <trashIcon />
                    </n-icon>
                  </template>
                </NButton>
              </template>
              {{ $t('common.delete') }}
            </NTooltip>
          </NFlex>
        </NCard> -->
      </div>
    </CardGrid>
    <NFlex justify="flex-end" class="mt-4">
      <NPagination
        v-model:page="queryData.page"
        :page-size="queryData.page_size"
        :item-count="dataTotal"
        @update:page="getData"
      />
    </NFlex>
  </NCard>
  <n-modal
    v-model:show="showLog"
    :style="bodyStyle"
    preset="card"
    :title="$t('page.irrigation.time.log.name')"
    size="huge"
    :bordered="false"
    :class="getPlatform ? 'max-w-90%' : 'w-600px'"
    @close="closeLog()"
  >
    <NFlex class="mb-6">
      <n-date-picker v-model:value="logQuery.queryTime" type="datetimerange" @update:value="queryLog" />
      <n-select
        v-model:value="logQuery.execution_result"
        :options="execution_result_options"
        class="max-w-40"
        :placeholder="$t('generate.select-execution-status')"
        @update:value="queryLog"
      ></n-select>
      <NButton type="primary" @click="queryLog()">{{ $t('common.search') }}</NButton>
    </NFlex>
    <n-empty
      v-if="logDataTotal === 0"
      size="huge"
      :description="$t('common.nodata')"
      class="min-h-60 justify-center"
    ></n-empty>
    <template v-else>
      <NTable size="small" :bordered="false" :single-line="false" class="detail-table mb-6">
        <thead>
          <tr>
            <th>{{ $t('generate.order-number') }}</th>
            <th class="min-w-180px">{{ $t('generate.execution-time') }}</th>
            <th>{{ $t('generate.execution-description') }}</th>
            <th class="min-w-120px">{{ $t('generate.execution-status') }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(sceneItem, index) in logData" :key="index">
            <td class="min-w-100px">{{ index + 1 }}</td>
            <td>{{ moment(sceneItem['executed_at']).format('yyyy-MM-DD HH:mm:ss') }}</td>
            <td>{{ sceneItem['detail'] }}</td>
            <td>
              <span v-if="sceneItem['execution_result'] === 'S'">{{ $t('generate.execution-successful') }}</span>
              <span v-if="sceneItem['execution_result'] === 'F'">{{ $t('generate.execution-failed') }}</span>
              <span v-if="sceneItem['execution_result'] !== 'S' && sceneItem['execution_result'] !== 'F'">
                {{ sceneItem['execution_label'] || sceneItem['status'] }}
              </span>
            </td>
          </tr>
        </tbody>
      </NTable>
      <NFlex justify="end">
        <NPagination
          v-model:page="logQuery.page"
          :page-size="logQuery.page_size"
          :item-count="logDataTotal"
          @update:page="getLogList"
        />
      </NFlex>
    </template>
  </n-modal>
</template>

<style scoped lang="scss">
.config-content {
  display: flex;
  flex-flow: row;
  justify-content: flex-start;
  align-items: center;
  flex-wrap: wrap;
  padding: 10px 0;

  .scene-item {
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.1);
    padding: 18px;
    flex: 0 0 26%;
    margin-right: calc(20% / 2);
    margin-bottom: 30px;

    .item-name {
      display: flex;
      flex-flow: row;
      align-items: center;
      justify-content: space-between;
    }

    .item-desc {
      margin: 15px 0;
    }

    .item-operate {
      display: flex;
      flex-flow: row;
      justify-content: space-between;
      align-items: center;
    }
  }

  .scene-item:hover {
    cursor: pointer;
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.2);
  }

  /* 去除每行尾多余的边距 */
  .scene-item:nth-child(3n) {
    margin-right: 0;
  }
}

.pagination-box {
  display: flex;
  justify-content: flex-end;
}

.content-header {
  display: block;
}

.content-header__title {
  display: flex;
  align-items: baseline;
  gap: 10px;
  min-width: 0;

  h2 {
    margin: 0;
    color: var(--text-color);
    font-size: 20px;
    font-weight: 700;
    line-height: 1.35;
    white-space: nowrap;
  }

  span {
    color: var(--text-color-3);
    font-size: 13px;
    white-space: nowrap;
  }
}

.content-header__actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  min-width: 0;
}

.content-header__toolbar {
  display: flex;
  width: 100%;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-top: 12px;
}

.content-header__leading {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
}

.search-field {
  min-width: 0;
}

.content-header :deep(.n-input),
.content-header :deep(.n-button) {
  height: 36px;
  border-radius: 8px;
}

.search-actions {
  display: flex;
  gap: 8px;
}

@media (max-width: 768px) {
  .content-header,
  .content-header__toolbar,
  .content-header__actions {
    grid-template-columns: 1fr;
    align-items: stretch;
    flex-direction: column;
  }

  .content-header__actions,
  .content-header__actions :deep(.n-input),
  .content-header__actions :deep(.n-button) {
    width: 100%;
  }

  .search-actions :deep(.n-button) {
    flex: 1;
  }
}

.log-card {
  width: 600px;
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
    font-weight: 400;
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
</style>
