import { inject, provide, type InjectionKey, type Ref } from 'vue'
import type { DataTableColumns, DataTableProps, MessageApi, DialogApi } from 'naive-ui'
import type { DeviceGroup, DevicePage, GroupClient } from './contracts'

/** Host integrations remain outside the public UI. APIs use the same v2 contract. */
export interface GroupManagementHost {
 deviceGroupNative: GroupClient
 deviceNative: { list(query: {page: number; pageSize: number; search?: string}): Promise<DevicePage> }
 DeviceGroupNativeError: new (...args: any[]) => Error & {status: number}
 createDeviceGroupOperationKey: () => string
 useAuthStore: () => { token: unknown; userInfo: {roles?: string[]; id?: unknown; userId?: unknown; tenantId?: unknown; tenant_id?: unknown} }
 $t: (key: any, ...args: any[]) => string
 tableThemeOverrides: DataTableProps['themeOverrides']
 group_columns: (view: (id: string) => void, remove: (id: string) => void) => DataTableColumns<DeviceGroup & {created_at: DeviceGroup['createdAt']}>
 useDelayedListLoading: (loading: Ref<boolean>) => Ref<boolean>
 useLoadingEmpty: (loading?: boolean) => {loading: Ref<boolean>; startLoading: () => void; endLoading: () => void}
 formatDateTime: (...args: any[]) => string
 useRouterPush: () => {routerPush: (...args: any[]) => unknown}
 platformMessage?: MessageApi
 platformDialog?: DialogApi
 enterprise?: boolean
}
const key: InjectionKey<GroupManagementHost> = Symbol('device-group-management-host')
export function provideGroupManagement(host: GroupManagementHost) { provide(key, host) }
export function useGroupManagement() {
 const host = inject(key)
 if (!host) throw new Error('Group management host was not provided')
 return host
}
