<script setup lang="tsx">
import { tableThemeOverrides } from '@/utils/table-theme'
import { ref } from 'vue'
import { NButton, NEmpty, NPopconfirm, NTag } from 'naive-ui'
import { useBoolean } from '@sa/hooks'
import { fetchGetMenuList } from '@/service/api'
import { useAppStore } from '@/store/modules/app'
import { useTable } from '@/hooks/common/table'
import { $t } from '@/locales'
import { yesOrNoRecord } from '@/constants/common'
import { enableStatusRecord, menuTypeRecord } from '@/constants/business'
import SvgIcon from '@/components/custom/svg-icon.vue'
import { resolveRouteLabel } from '@/utils/router/resolve-route-label'
import MenuOperateDrawer, { type OperateType } from './modules/menu-operate-drawer.vue'

const appStore = useAppStore()
const { bool: drawerVisible, setTrue: openDrawer } = useBoolean()

const wrapperRef = ref<HTMLElement | null>(null)

const { columns, filteredColumns, data, loading, pagination, getData } = useTable<
  Api.SystemManage.Menu,
  typeof fetchGetMenuList,
  'index' | 'operate'
>({
  apiFn: fetchGetMenuList,
  transformer: res => {
    const menus = res.data || []

    return {
      data: menus,
      pageNum: 1,
      pageSize: 10,
      total: menus.length
    }
  },
  columns: () => [
    {
      type: 'selection',
      align: 'center',
      minWidth: '140px'
    },
    {
      key: 'id',
      minWidth: '140px',
      title: $t('page.manage.menu.id'),
      align: 'center'
    },
    {
      key: 'menuType',
      title: $t('page.manage.menu.menuType'),
      align: 'center',
      minWidth: '140px',
      render: row => {
        const tagMap: Record<Api.Common.EnableStatus, NaiveUI.ThemeColor> = {
          1: 'default',
          2: 'primary'
        }

        const label = $t(menuTypeRecord[row.menuType])

        return <NTag type={tagMap[row.menuType]}>{label}</NTag>
      }
    },
    {
      key: 'menuName',
      title: $t('page.manage.menu.menuName'),
      align: 'center',
      minWidth: '140px',
      render: row => {
        const { i18nKey, menuName } = row

        const label = resolveRouteLabel(i18nKey, menuName)

        return <span>{label}</span>
      }
    },
    {
      key: 'icon',
      title: $t('page.manage.menu.icon'),
      align: 'center',
      minWidth: '140px',
      render: row => {
        const icon = row.iconType === '1' ? row.icon : undefined

        const localIcon = row.iconType === '2' ? row.icon : undefined

        return (
          <div class="flex-center">
            <SvgIcon icon={icon} localIcon={localIcon} class="text-icon" />
          </div>
        )
      }
    },
    {
      key: 'routeName',
      title: $t('page.manage.menu.routeName'),
      align: 'center',
      minWidth: '140px'
    },
    {
      key: 'routePath',
      title: $t('page.manage.menu.routePath'),
      align: 'center',
      minWidth: 120
    },
    {
      key: 'status',
      title: $t('page.manage.menu.menuStatus'),
      align: 'center',
      minWidth: '140px',
      render: row => {
        if (row.status === null) {
          return null
        }

        const tagMap: Record<Api.Common.EnableStatus, NaiveUI.ThemeColor> = {
          1: 'success',
          2: 'warning'
        }

        const label = $t(enableStatusRecord[row.status])

        return <NTag type={tagMap[row.status]}>{label}</NTag>
      }
    },
    {
      key: 'hideInMenu',
      title: $t('page.manage.menu.hideInMenu'),
      align: 'center',
      minWidth: '140px',
      render: row => {
        const hide: CommonType.YesOrNo = row.hideInMenu ? 'Y' : 'N'

        const tagMap: Record<CommonType.YesOrNo, NaiveUI.ThemeColor> = {
          Y: 'error',
          N: 'default'
        }

        const label = $t(yesOrNoRecord[hide])

        return <NTag type={tagMap[hide]}>{label}</NTag>
      }
    },
    {
      key: 'parentId',
      title: $t('page.manage.menu.parentId'),
      minWidth: '140px',
      align: 'center'
    },
    {
      key: 'order',
      title: $t('page.manage.menu.order'),
      align: 'center',
      minWidth: '140px'
    },
    {
      key: 'operate',
      title: $t('common.actions'),
      align: 'center',
      minWidth: '140px',
      render: row => (
        <div class="flex-center justify-end gap-8px">
          {row.menuType === '1' && (
            <NButton type="primary" ghost size="small" onClick={() => handleAddChildMenu(row.id)}>
              {$t('page.manage.menu.addChildMenu')}
            </NButton>
          )}
          <NButton type="primary" ghost size="small" onClick={() => handleEdit(row.id)}>
            {$t('common.edit')}
          </NButton>
          <NPopconfirm onPositiveClick={() => handleDelete(row.id)}>
            {{
              default: () => $t('common.confirmDelete'),
              trigger: () => (
                <NButton type="error" ghost size="small">
                  {$t('common.delete')}
                </NButton>
              )
            }}
          </NPopconfirm>
        </div>
      )
    }
  ]
})

const operateType = ref<OperateType>('add')

function handleAdd() {
  operateType.value = 'add'
  openDrawer()
}

const checkedRowKeys = ref<string[]>([])

async function handleBatchDelete() {
  // requestTs
  // window.$message?.success($t('common.deleteSuccess'));

  checkedRowKeys.value = []

  getData()
}
// eslint-disable-next-line
function handleAddChildMenu(id: number) {
  operateType.value = 'add'
  openDrawer()
}

/** the editing row data */
const editingData = ref<Api.SystemManage.Menu | null>(null)

function handleEdit(id: number) {
  operateType.value = 'edit'
  editingData.value = data.value.find(item => item.id === id) || null
  openDrawer()
}
// eslint-disable-next-line
async function handleDelete(id: number) {
  // requestTs
  // window.$message?.success($t('common.deleteSuccess'));

  getData()
}
</script>

<template>
  <div ref="wrapperRef" class="flex-vertical-stretch gap-16px overflow-hidden <sm:overflow-auto">
    <NCard :title="$t('page.manage.menu.title')" :bordered="false" size="small" class="sm:flex-1-hidden card-wrapper">
      <template #header-extra>
        <TableHeaderOperation
          v-model:columns="filteredColumns"
          :disabled-delete="checkedRowKeys.length === 0"
          :loading="loading"
          @add="handleAdd"
          @delete="handleBatchDelete"
          @refresh="getData"
        />
      </template>
      <NDataTable
        v-model:checked-row-keys="checkedRowKeys"
        class="device-data-table flex-1-hidden"
        :columns="columns"
        :data="data"
        size="medium"
        :theme-overrides="tableThemeOverrides"
        :bordered="true"
        :bottom-bordered="true"
        :single-column="false"
        :single-line="true"
        :striped="false"
        :flex-height="!appStore.isMobile"
        :scroll-x="1088"
        :loading="loading"
        :pagination="pagination"
        :row-key="item => item.id"
      >
        <template #empty>
          <NEmpty size="small" :description="$t('common.noData')" />
        </template>
      </NDataTable>
      <MenuOperateDrawer
        v-model:visible="drawerVisible"
        :operate-type="operateType"
        :row-data="editingData"
        @submitted="getData"
      />
    </NCard>
  </div>
</template>

<style scoped lang="scss">
.device-data-table {
  min-width: 100%;
  overflow: hidden;
  border: 1px solid var(--tp-edge);
  border-radius: var(--tp-panel-radius);
  background: var(--tp-surface);
  box-shadow: var(--tp-shadow);

  :deep(.n-data-table-th) {
    height: 44px;
    color: var(--tp-heading);
    background: var(--tp-header) !important;
    font-size: 14px;
    font-weight: 500;
    line-height: 1.5;
    border-bottom: 1px solid var(--tp-divider) !important;
  }

  :deep(.n-data-table-th),
  :deep(.n-data-table-td) {
    padding-left: 12px;
    padding-right: 12px;
  }

  :deep(.n-data-table-td) {
    color: var(--tp-body);
    background: var(--tp-surface) !important;
    font-size: 14px;
    font-weight: 400;
    line-height: 1.5;
    border-bottom: 1px solid var(--tp-divider) !important;
    transition:
      background-color 180ms ease,
      box-shadow 180ms ease;
  }

  :deep(.n-data-table-tr:not(.n-data-table-tr--summary):hover > .n-data-table-td) {
    background: var(--tp-tint) !important;
    box-shadow:
      inset 0 1px 0 var(--tp-edge),
      inset 0 -1px 0 var(--tp-edge) !important;
  }
}
</style>
