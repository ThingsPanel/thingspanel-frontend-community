import { describe, expect, it } from 'vitest'
import { canManageMcp } from '@/service/api/mcp-access'

describe('MCP management visibility', () => {
  it('allows only the super administrator to manage installation', () => {
    expect(canManageMcp({ authority: 'SYS_ADMIN' })).toBe(true)
    expect(canManageMcp({ roles: ['SYS_ADMIN'] })).toBe(true)
    expect(canManageMcp({ authority: 'TENANT_ADMIN', roles: ['TENANT_ADMIN'] })).toBe(false)
    expect(canManageMcp({ authority: 'USER', roles: ['USER'] })).toBe(false)
    expect(canManageMcp(undefined)).toBe(false)
  })
})
