export function canManageMcp(user: { authority?: string; roles?: string[] } | null | undefined) {
  return user?.authority === 'SYS_ADMIN' || user?.roles?.includes('SYS_ADMIN') === true
}
