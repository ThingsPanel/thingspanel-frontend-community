export * from '@tp/device-foundation/group-management/editor-state'

// Visibility of the native tenant administration controls. The API authorizes each request.
export function canManageDeviceGroups(roles?: string[]) {
  return roles?.includes('TENANT_ADMIN') ?? false
}
