import type { RouteRecordRaw } from 'vue-router'

export const hubPages = [
  'resource-hub_device',
  'resource-hub_dashboard',
  'apply_plugin',
  'resource-hub_algorithms'
] as const

// Keep the original route tree and its role checks. Only project it differently in the sidebar.
export function hubMenus(menus: App.Global.Menu[], platformAdmin = false) {
  const hub = menus.find(m => m.key === 'resource-hub')
  const apply = menus.find(m => m.key === 'apply')
  const plugin = apply?.children?.find(m => m.key === 'apply_plugin')
  const entry = hub || plugin
  if (!entry) return menus.flatMap(menu => (menu === apply && menu.children ? menu.children : [menu]))
  const merged: App.Global.Menu = {
    ...entry,
    key: 'resource-hub',
    routeKey: 'resource-hub',
    routePath: '/resource-hub',
    i18nKey: 'route.resource-hub',
    children: undefined
  }
  return menus.flatMap(menu => {
    if (platformAdmin && plugin) {
      const forwarding = ['data-service_northbound', 'data-forwarding_northbound']
      if (forwarding.includes(menu.key)) return []
      if (menu.key === 'data-forwarding' || menu.key === 'data-service') {
        const children = menu.children?.filter(child => !forwarding.includes(child.key))
        if (children?.length) return [{ ...menu, children }]
        if (menu.key === 'data-forwarding' || menu.children?.length) return []
      }
    }
    if (menu === hub)
      return [merged, ...(menu.children || []).filter(child => !hubPages.some(key => key === child.key))]
    if (menu === apply && menu.children) {
      return [...(hub ? [] : [merged]), ...menu.children.filter(child => child !== plugin)]
    }
    return [menu]
  })
}

export function configureHub(records: RouteRecordRaw[]) {
  const all = records.flatMap(record => [record, ...(record.children || [])])
  const has = (name: string) => all.some(record => record.name === name)
  // Existing installations supply only the device template permission in the dynamic menu.
  const parent = records.find(record => record.name === 'resource-hub')
  if (parent?.children && has('resource-hub_device') && !has('resource-hub_algorithms')) {
    const algorithms: RouteRecordRaw = {
      name: 'resource-hub_algorithms',
      path: '/resource-hub/algorithms',
      component: () => import('@/views/resource-hub/algorithms/index.vue'),
      meta: { title: 'resource-hub_algorithms', i18nKey: 'route.resource-hub_algorithms' }
    }
    parent.children.push(algorithms)
    all.push(algorithms)
  }
  const pages = hubPages.filter(has)
  if (!pages.length) return records
  for (const record of all) {
    if (!pages.some(key => key === record.name)) continue
    record.meta = { title: String(record.name), ...record.meta, activeMenu: 'resource-hub', hideInMenu: true }
    if (record.name === 'apply_plugin') {
      record.path = '/resource-hub/plugins'
      records.push({ path: '/plugin-management', redirect: '/resource-hub/plugins' })
      record.meta.i18nKey = 'route.apply_plugin'
    }
  }
  const name = pages[0]
  const redirect =
    name === 'apply_plugin'
      ? '/resource-hub/plugins'
      : { name, query: name === 'resource-hub_device' && !has('device_config') ? {} : { tab: 'local' } }
  const hub = records.find(record => record.name === 'resource-hub')
  if (hub) hub.redirect = redirect
  else records.push({ name: 'resource-hub', path: '/resource-hub', redirect })
  return records
}
