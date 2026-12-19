import type { ElegantConstRoute } from '@elegant-router/vue'
import type { RouteLocationGeneric } from 'vue-router'

export function notificationRoutes(routes: ElegantConstRoute[], scope?: 'platform' | 'tenant') {
  if (!scope) return routes
  const pages = routes.flatMap(r => r.children || [])
  if (scope === 'platform') {
    for (const page of pages) {
      if (page.name === 'management_notification' && page.meta) page.meta.i18nKey = 'route.notification-service'
    }
    return routes
  }
  const policies = pages.filter(p => p.name === 'alarm_notification-group')
  const records = pages.filter(p => p.name === 'alarm_notification-record')
  if (!policies.length && !records.length) return routes
  const children: ElegantConstRoute[] = []
  function add(key: string, component: string, icon: string) {
    const name = 'notification-center_' + key
    children.push({
      name,
      path: '/notification-center/' + key,
      component: 'view.' + component,
      meta: { title: name, i18nKey: 'route.' + name, icon, order: children.length + 1 }
    })
  }
  if (policies.length) {
    add('channels', 'notification-channels', 'mdi:email-outline')
    add('people', 'notification-people', 'mdi:account-group-outline')
    add('templates', 'notification-templates', 'mdi:file-document-outline')
    add('policies', 'notification-policies', 'mdi:clipboard-list-outline')
  }
  if (records.length) add('records', 'alarm_notification-record', 'mdi:history')
  for (const page of [...policies, ...records]) {
    page.meta = { ...page.meta, title: page.name, hideInMenu: true }
    const record = records.includes(page)
    page.redirect = (to: RouteLocationGeneric) => {
      const { tab, ...query } = to.query
      const legacy = tab === 'legacy' || tab === 'history'
      const destination =
        record || legacy || tab === 'records'
          ? 'records'
          : tab === 'accounts' || tab === 'channels'
            ? 'channels'
            : 'policies'
      if (destination === 'records' && !records.length) return { path: '/403' }
      return {
        path: '/notification-center/' + destination,
        query: legacy ? { ...query, tab: 'legacy' } : query,
        hash: to.hash
      }
    }
  }
  return [
    ...routes,
    {
      name: 'notification-center',
      path: '/notification-center',
      component: 'layout.base',
      meta: {
        title: 'notification-center',
        i18nKey: 'route.notification-center',
        icon: 'mdi:bell-outline',
        order: 1150
      },
      children
    }
  ]
}
