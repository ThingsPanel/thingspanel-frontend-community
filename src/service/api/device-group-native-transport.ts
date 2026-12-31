import type { GroupTransport } from '@tp/device-foundation/group-management/client'

export type { DeviceGroup, GroupTree, GroupTreeNode } from '@tp/device-foundation/group-management/contracts'
export { createDeviceGroupOperationKey } from '@tp/device-foundation/group-management/contracts'

/** Keep the authenticated application transport. The public package owns the v2 protocol. */
export function groupRequest(base: string, token: () => string | undefined, language: () => string | undefined,
  send: typeof fetch = globalThis.fetch): GroupTransport['request'] {
  return (path, init) => {
    if (!path.startsWith('/api/v2/')) throw new Error('Invalid device group path')
    const headers = new Headers(init.headers)
    const credential = token()
    if (!credential) throw new Error('请重新登录。')
    headers.set('Authorization', `Bearer ${credential}`)
    const locale = language()
    if (locale) headers.set('Accept-Language', locale)
    return send(base + path.slice('/api/v2'.length), { ...init, headers })
  }
}
