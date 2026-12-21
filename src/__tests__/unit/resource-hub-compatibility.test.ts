import { expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import { views } from '@/router/elegant/imports'
import { getAuthVueRoutes } from '@/router/routes'
import { adapterOfFetchUserRouterList } from '@/service/api/management.adapter'

vi.mock('@/views/resource-hub/algorithms/index.vue', () => ({ default: { render: () => null } }))

vi.mock('@/router/elegant/imports', () => ({
  layouts: { base: { render: () => null } },
  views: {
    'resource-hub_device': { render: () => null },
    'resource-hub_dashboard': { render: () => null },
    apply_plugin: { render: () => null }
  }
}))

function makeRouter(plugins: boolean) {
  const group = (name: string, entries: string[][]) => ({
    element_code: name,
    parent_id: '0',
    element_type: 1,
    param1: '/' + name,
    route_path: 'layout.base',
    children: entries.map(([code, path]) => ({
      element_code: code,
      parent_id: name,
      element_type: 3,
      param1: path,
      route_path: ''
    }))
  })
  const menu = [
    group('resource-hub', [
      ['resource-hub_dashboard', '/resource-hub/dashboard-template'],
      ['resource-hub_device', '/resource-hub/device-template']
    ])
  ]
  if (plugins) menu.push(group('apply', [['plug_in', '/apply/plugin']]))
  const routes = adapterOfFetchUserRouterList(menu as unknown as Parameters<typeof adapterOfFetchUserRouterList>[0])
  return createRouter({
    history: createMemoryHistory(),
    routes: getAuthVueRoutes(routes as Parameters<typeof getAuthVueRoutes>[0])
  })
}

it.each([
  ['/resource-hub/device-template', 'resource-hub_device'],
  ['/resource-hub/dashboard-template', 'resource-hub_dashboard'],
  ['/resource-hub/dashboard-template?tab=local', 'resource-hub_dashboard']
])('preserves the template bookmark %s', async (url, name) => {
  const router = makeRouter(false)
  await router.push(url)
  expect(router.currentRoute.value.fullPath).toBe(url)
  expect(router.currentRoute.value.name).toBe(name)
})

it('does not register plugin management for a template-only menu', () => {
  const router = makeRouter(false)
  expect(router.hasRoute('apply_plugin')).toBe(false)
  expect(router.getRoutes().some(route => ['/plugin-management', '/resource-hub/plugins'].includes(route.path))).toBe(
    false
  )
})

it('keeps the plugin screen reachable through its former URL', async () => {
  const router = makeRouter(true)
  await router.push('/plugin-management')
  expect(router.currentRoute.value.matched.at(-1)?.components?.default).toBe(views.apply_plugin)
})

it('opens the authorized plugin screen at the new address after refresh', async () => {
  const router = makeRouter(true)
  const url = '/resource-hub/plugins?tab=install#details'
  await router.push(url)
  expect(router.currentRoute.value.fullPath).toBe(url)
  expect(router.currentRoute.value.name).toBe('apply_plugin')
  expect(router.currentRoute.value.matched.at(-1)?.components?.default).toBe(views.apply_plugin)
})

it('redirects the old plugin link with its destination intact', async () => {
  const router = makeRouter(true)
  await router.push('/plugin-management?tab=notification#settings')
  expect(router.currentRoute.value.fullPath).toBe('/resource-hub/plugins?tab=notification#settings')
  expect(router.currentRoute.value.meta.activeMenu).toBe('resource-hub')
})

it('keeps local device management limited to users with the original permission', async () => {
  const router = makeRouter(false)
  await router.push('/resource-hub')
  expect(router.currentRoute.value.fullPath).toBe('/resource-hub/device-template')
})

it('opens an algorithm detail from the public catalog without a separate menu migration', async () => {
  const router = makeRouter(false)
  await router.push('/resource-hub/algorithms?tab=resources&algorithm=trend')
  expect(router.currentRoute.value.name).toBe('resource-hub_algorithms')
  expect(router.currentRoute.value.query.algorithm).toBe('trend')
  expect(router.currentRoute.value.meta.activeMenu).toBe('resource-hub')
})
