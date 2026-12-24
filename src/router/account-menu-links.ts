import type { RouteRecordRaw } from 'vue-router'

/** Resolve old bookmarks only against pages already granted by the dynamic menu. */
export function accountMenuLinks(records: RouteRecordRaw[], authority?: string): RouteRecordRaw[] {
  if (authority !== 'SYS_ADMIN') return []

  const pages = records.flatMap(record => [record, ...(record.children || [])])
  const granted = (name: string, path: string) =>
    pages.some(page => page.name === name && page.path === path && page.component)
  const links: RouteRecordRaw[] = []
  if (granted('apply_plugin', '/resource-hub/plugins') && !pages.some(page => page.path === '/device/plugin-install')) {
    links.push({
      path: '/device/plugin-install',
      redirect: to => ({
        name: 'apply_plugin',
        query: { ...to.query, tab: 'install', category: 'device' },
        hash: to.hash
      })
    })
  }
  if (granted('management_user', '/management/user') && !pages.some(page => page.path === '/manage/user')) {
    links.push({ path: '/manage/user', redirect: { name: 'management_user' } })
  }
  return links
}
