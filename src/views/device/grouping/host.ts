import { tableThemeOverrides } from '@/utils/table-theme'
import { useDelayedListLoading } from '@/hooks/common/delayed-list-loading'
import useLoadingEmpty from '@/hooks/common/use-loading-empty'
import { useRouterPush } from '@/hooks/common/router'
import { formatDateTime } from '@/utils/common/datetime'
import { $t } from '@/locales'
import { requestGroup, groupAccess, createDeviceGroupOperationKey } from '@/service/api/device-group-native'
import type { GroupManagementHost } from '@tp/device-foundation/group-management/context'

export const groupManagementHost: GroupManagementHost = {
  tableThemeOverrides, useDelayedListLoading, useLoadingEmpty, useRouterPush, formatDateTime: value => formatDateTime(value) ?? '', $t,
  request: requestGroup, access: groupAccess, createDeviceGroupOperationKey,
  get platformMessage() { return window.$message },
  platformDialog: {
    warning(options) {
      if (!window.$dialog) throw new Error('分组操作确认弹窗尚未初始化')
      return window.$dialog.warning(options)
    }
  }
}
