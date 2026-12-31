import { expect, it, vi } from 'vitest'

const auth = vi.hoisted(() => ({
  token: 'test-credential',
  userInfo: { id: 'member', tenantId: 'tenant', roles: ['TENANT_ADMIN'] }
}))
vi.mock('@/store/modules/auth', () => ({ useAuthStore: () => auth }))
vi.mock('@/utils/storage', () => ({ localStg: { get: () => 'zh-CN' } }))

import { groupAccess } from '@/service/api/device-group-native'

it('keeps pending writes through token refresh but isolates grants, tenant changes and logout', () => {
  const first = groupAccess.sessionKey()
  expect(first).toBeTruthy()
  expect(first).not.toContain(auth.token)
  expect(groupAccess.permissionsFor('group')?.canAddMembers).toBe(true)
  auth.token = 'renewed'
  expect(groupAccess.sessionKey()).toBe(first)
  auth.userInfo.roles = []
  expect(groupAccess.permissionsFor('group')?.canAddMembers).toBe(false)
  const revoked = groupAccess.sessionKey()
  expect(revoked).not.toBe(first)
  auth.userInfo.tenantId = 'new-tenant'
  expect(groupAccess.sessionKey()).not.toBe(revoked)
  auth.token = ''
  expect(groupAccess.sessionKey()).toBeNull()
})
