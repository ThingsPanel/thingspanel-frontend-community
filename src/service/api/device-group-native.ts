import { createGroupClient } from '@tp/device-foundation/group-management/client'
import type { GroupAccess } from '@tp/device-foundation/group-management/access'
import { useAuthStore } from '@/store/modules/auth'
import { localStg } from '@/utils/storage'
import { groupRequest } from './device-group-native-transport'

export { createDeviceGroupOperationKey } from '@tp/device-foundation/group-management/contracts'
export type { DeviceGroup, GroupTree, GroupTreeNode, GroupMember } from '@tp/device-foundation/group-management/contracts'
export { DeviceGroupNativeError } from '@tp/device-foundation/group-management/client'

let generation = 0
let lastIdentity = ''

// Never pass a credential to the shared component as its session key.
function sessionKey() {
  const { token, userInfo } = useAuthStore()
  const subject = userInfo.id || userInfo.userId
  const tenant = userInfo.tenantId || userInfo.tenant_id
  const identity = token && subject && tenant ? JSON.stringify([subject, tenant, userInfo.roles, userInfo.authority]) : ''
  if (identity !== lastIdentity) {
    lastIdentity = identity
    generation++
  }
  return identity ? `device-groups-${generation}` : null
}

export const groupAccess: GroupAccess = {
  sessionKey,
  permissionsFor() {
    const { userInfo } = useAuthStore()
    const admin = userInfo.roles?.includes('TENANT_ADMIN') === true
    return {
      canRead: admin, canReadMembers: admin, canCreate: admin, canEdit: admin,
      canMove: admin, canMoveHere: admin, canDelete: admin, canAssignOnCreate: admin,
      canAddMembers: admin, canRemoveMembers: admin,
      canReadCalculations: admin, canSaveCalculations: admin
    }
  }
}

export const requestGroup = groupRequest('/api/v2', () => useAuthStore().token, () => localStg.get('lang') || undefined)
export const deviceGroupNative = createGroupClient({ request: requestGroup, sessionKey })
