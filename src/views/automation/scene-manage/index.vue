<script setup lang="tsx">
import { ref, watch } from 'vue'
import SceneScheduleDialog from '@tp/scene-automation/SceneScheduleDialog.vue'
import SceneHistory from '@tp/scene-automation/SceneHistory.vue'
import { nativeSceneHost } from '@tp/scene-automation/runs'
import { useAuthStore } from '@/store/modules/auth'
import { automationApiBase } from '@/service/api/automation-base-url'
import { canManageAutomationRules } from '@/service/api/automation-rule-permissions'
import type { Ref } from 'vue'
import { NButton, NCard, NEmpty, NFlex, NPagination, NSpace, useDialog, useMessage } from 'naive-ui'
import type { DataTableColumns } from 'naive-ui'
import { IosSearch } from '@vicons/ionicons4'
import moment from 'moment'
import { sceneActive, sceneDel, sceneGet } from '@/service/api/automation-native'
import { useRouterPush } from '@/hooks/common/router'
import { $t } from '@/locales'
import { formatDateTime } from '@/utils/common/datetime'
import { tableThemeOverrides } from '@/utils/table-theme'

const dialog = useDialog()
const message = useMessage()
const { routerPushByKey } = useRouterPush()
const scheduledScene = ref<{ id: string; name: string } | null>(null)
const sceneHistory = ref<InstanceType<typeof SceneHistory> | null>(null)
const initialRange = (): [number, number] => [moment().subtract(7, 'days').valueOf(), moment().valueOf()]
const formatRunTime = (date: string) => moment(date).format('YYYY-MM-DD HH:mm:ss')
// 新建场景
const sceneAdd = () => {
  routerPushByKey('automation_scene-edit')
}

// 编辑场景
const sceneEdit = (item: any) => {
  routerPushByKey('automation_scene-edit', { query: { id: item.id } })
}

// 激活场景
const sceneActivation = async (item: any) => {
  // dialog.warning({
  //   title: $t('common.activationPrompt'),
  //   content: $t('common.activateSceneInfo'),
  //   positiveText: $t('device_template.confirm'),
  //   negativeText: $t('common.cancel'),
  //   onPositiveClick: async () => {
  //     const res = await sceneActive(item.id);
  //     if (!res.error) {
  //       // eslint-disable-next-line @typescript-eslint/no-use-before-define
  //       await getData();
  //       // message.success($t('custom.grouping_details.operationSuccess'));
  //      return false;
  //     }
  //     return false;
  //   }
  // });
  const res = await sceneActive(item.id)
  if (!res.error) {
    // eslint-disable-next-line @typescript-eslint/no-use-before-define
    await getData()
  }
}
const tableData = ref<any[]>([])
const auth = useAuthStore()
const apiBase = automationApiBase(import.meta.env.VITE_AUTOMATION_API_BASE_URL)
const sessionKey = () => auth.token && auth.userInfo.tenant_id
  ? JSON.stringify([auth.token, auth.userInfo.tenant_id, auth.userInfo.id, auth.userInfo.userId, auth.userInfo.roles, auth.userInfo.authority])
  : null
const canManage = () => Boolean(sessionKey() && canManageAutomationRules(auth.userInfo.roles))
const sceneHost = nativeSceneHost({
  sessionKey,
  tenantID: () => auth.userInfo.tenant_id || null,
  permissionsFor(id) {
    const granted = canManage() && tableData.value.some(row => row.id === id)
    return { canRead: granted, canEdit: granted }
  },
  request(path, init) {
    if (!canManage()) throw new Error('无权访问场景')
    const headers = new Headers(init.headers)
    headers.set('Authorization', 'Bearer ' + auth.token)
    return fetch(apiBase + path, { ...init, headers, redirect: 'error', cache: 'no-store' })
  }
})
const queryData = ref({
  name: '',
  page: 1,
  page_size: 10
})
const dataTotal = ref(0)
const rowKey = (row: { id: string }) => row.id

const listError = ref('')
let pageRequest = 0
const getData = async () => {
  const current = ++pageRequest
  const session = sessionKey()
  const { data, error } = await sceneGet(queryData.value)
  if (!session || session !== sessionKey() || current !== pageRequest) return
  listError.value = error?.message || (!data ? '加载场景失败，请重试' : '')
  if (!data || error) return
  tableData.value = data.list
  dataTotal.value = data.total
}
const handleQuery = async () => {
  queryData.value.page = 1
  await getData()
}
const handleReset = async () => {
  queryData.value.name = ''
  queryData.value.page = 1
  await getData()
}
const openLog = (item: { id: string }) => sceneHistory.value?.open(item.id)

const deleteScene = async (item: any) => {
  dialog.warning({
    title: $t('common.deletePrompt'),
    content: $t('common.deleteSceneInfo'),
    positiveText: $t('device_template.confirm'),
    negativeText: $t('common.cancel'),
    onPositiveClick: async () => {
      const res = await sceneDel(item.id)
      if (!res.error) {
        await getData()
        message.success($t('custom.grouping_details.operationSuccess'))
      }
    }
  })
}
const columns: Ref<any> = ref([
  {
    key: 'name',
    title: $t('generate.scene-name'),
    minWidth: '100px',
    align: 'left'
  },
  {
    key: 'description',
    title: $t('generate.scene-description'),
    minWidth: '100px',
    align: 'left'
  },
  {
    key: 'created_at',
    title: $t('common.creationTime'),
    align: 'left',
    minWidth: '100px',
    render: (row: any) => {
      return formatDateTime(row.created_at)
    }
  },
  {
    key: 'updated_at',
    title: $t('generate.modification-time'),
    align: 'left',
    minWidth: '100px',
    render: (row: any) => {
      return formatDateTime(row.updated_at)
    }
  },
  {
    key: 'actions',
    title: $t('common.actions'),
    align: 'left',
    width: '370px',
    render: row => {
      return (
        <NSpace justify={'start'}>
          <NButton size="small" secondary type="primary" onClick={() => sceneActivation(row)}>
            {$t('generate.activate')}
          </NButton>
          <NButton size="small" quaternary disabled={!sceneHost.permissionsFor(String(row.id))?.canRead}
            onClick={() => { scheduledScene.value = { id: String(row.id), name: String(row.name) } }}>
            定时任务
          </NButton>
          <NButton size="small" quaternary onClick={() => sceneEdit(row)}>
            {$t('common.edit')}
          </NButton>
          <NButton size="small" quaternary disabled={!sceneHost.permissionsFor(String(row.id))?.canRead} onClick={() => openLog(row)}>
            {$t('page.irrigation.time.log.name')}
          </NButton>
          <NButton type="error" quaternary size="small" onClick={() => deleteScene(row)}>
            {$t('common.delete')}
          </NButton>
        </NSpace>
      )
    }
  }
]) as Ref<DataTableColumns<DataService.Data>>

watch(sessionKey, current => {
  scheduledScene.value = null
  tableData.value = []
  dataTotal.value = 0
  queryData.value = { name: '', page: 1, page_size: 10 }
  if (current) void getData()
}, { immediate: true, flush: 'sync' })
</script>

<template>
  <div class="h-full w-full">
    <NAlert v-if="listError" type="error" class="mb-12px">{{ listError }}</NAlert>
    <NCard>
      <div class="content-header mb-5">
        <div class="content-header__title">
          <h2>{{ $t('route.automation_scene-manage') }}</h2>
          <span>{{ dataTotal }} 个场景</span>
        </div>
        <div class="content-header__toolbar">
          <div class="content-header__leading">
            <NButton type="primary" @click="sceneAdd()">{{ $t('generate.+add-scene') }}</NButton>
          </div>
          <div class="content-header__actions">
            <NInput
              v-model:value="queryData.name"
              :placeholder="$t('generate.enterSceneName')"
              class="search-field"
              type="text"
              clearable
            >
              <template #prefix>
                <NIcon>
                  <IosSearch />
                </NIcon>
              </template>
            </NInput>
            <div class="search-actions">
              <NButton type="primary" @click="handleQuery">{{ $t('common.search') }}</NButton>
              <NButton quaternary @click="handleReset">{{ $t('common.reset') }}</NButton>
            </div>
          </div>
        </div>
      </div>
      <n-data-table
        class="thingspanel-data-table mt-4"
        size="medium"
        :theme-overrides="tableThemeOverrides"
        :bordered="true"
        :bottom-bordered="true"
        :single-column="false"
        :single-line="true"
        :striped="false"
        :scroll-x="1120"
        :row-key="rowKey"
        :columns="columns"
        :data="tableData"
      >
        <template #empty>
          <NEmpty size="small" :description="$t('common.noData')" />
        </template>
      </n-data-table>
      <NFlex justify="flex-end" class="mt-4">
        <NPagination
          v-model:page="queryData.page"
          :page-size="queryData.page_size"
          :item-count="dataTotal"
          @update:page="getData"
        />
      </NFlex>
    </NCard>
    <SceneScheduleDialog
      v-if="scheduledScene"
      :key="scheduledScene.id"
      :scene="scheduledScene"
      :host="sceneHost"
      @close="scheduledScene = null"
    />
    <SceneHistory
      ref="sceneHistory"
      :scene-host="sceneHost"
      :initial-range="initialRange"
      :format-time="formatRunTime"
      :translate="$t"
      retry-label="重试"
    />
  </div>
</template>

<style scoped>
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
    color: var(--tp-body);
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
</style>
