import { tableThemeOverrides } from '@/utils/table-theme'
import { useDelayedListLoading } from '@/hooks/common/delayed-list-loading'
import useLoadingEmpty from '@/hooks/common/use-loading-empty'
import { useRouterPush } from '@/hooks/common/router'
import { formatDateTime } from '@/utils/common/datetime'
import { $t } from '@/locales'
import { useAuthStore } from '@/store/modules/auth'
import { group_columns } from '@/views/device/modules/all-columns'
import { deviceNative } from '@/service/api/device-native'
import { deviceGroupNative, DeviceGroupNativeError, createDeviceGroupOperationKey } from '@/service/api/device-group-native'
import type { GroupManagementHost } from '@tp/device-foundation/group-management/context'
export const groupManagementHost: GroupManagementHost = {
 tableThemeOverrides, useDelayedListLoading, useLoadingEmpty, useRouterPush, formatDateTime: value => formatDateTime(value) ?? '', $t,
 useAuthStore,
 group_columns: (view, remove) => group_columns(view, remove) as ReturnType<GroupManagementHost['group_columns']>,
 deviceNative, deviceGroupNative, DeviceGroupNativeError, createDeviceGroupOperationKey,
 get platformMessage() { return window.$message },
 get platformDialog() { return window.$dialog },
 enterprise: false
}
