import { expect, it } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import { configureHub, hubMenus } from '@/router/resource-hub'

function menu(key: string, children?: App.Global.Menu[]) {
  return { key, children } as App.Global.Menu
}

it('shows a single leaf while retaining other application features', () => {
  const menus = hubMenus([
    menu('resource-hub', [menu('resource-hub_device'), menu('resource-hub_dashboard')]),
    menu('apply', [menu('apply_plugin'), menu('apply_service')])
  ])
  expect(menus.map(m => m.key)).toEqual(['resource-hub', 'apply_service'])
  expect(menus[0].children).toBeUndefined()
})

it('provides a plugin-only user with a working resource hub entry', async () => {
  const menus = hubMenus([menu('apply', [menu('apply_plugin')])])
  expect(menus.map(m => m.key)).toEqual(['resource-hub'])
  const router = createRouter({
    history: createMemoryHistory(),
    routes: configureHub([{ name: 'apply_plugin', path: '/plugin-management', component: { render: () => null } }])
  })
  await router.push('/resource-hub')
  expect(router.currentRoute.value.fullPath).toBe('/resource-hub/plugins')
  expect(router.hasRoute('resource-hub_device')).toBe(false)
  expect(router.hasRoute('resource-hub_algorithms')).toBe(false)
})

it('prefers the authorized local device page regardless of menu order', async () => {
  const component = { render: () => null }
  const router = createRouter({
    history: createMemoryHistory(),
    routes: configureHub([
      { name: 'device_config', path: '/device/template', component },
      {
        name: 'resource-hub',
        path: '/resource-hub',
        children: [
          { name: 'resource-hub_dashboard', path: 'dashboard-template', component },
          { name: 'resource-hub_device', path: 'device-template', component }
        ]
      }
    ])
  })
  await router.push('/resource-hub')
  expect(router.currentRoute.value.fullPath).toBe('/resource-hub/device-template?tab=local')
})

it('removes only the redundant forwarding entry for platform admins with plugin access', () => {
  const forwarding = menu('data-forwarding', [menu('data-service_northbound')])
  const menus = [
    menu('apply', [menu('apply_plugin')]),
    forwarding,
    menu('data-service', [menu('data-service_rule-engine')])
  ]
  expect(hubMenus(menus, true).map(m => m.key)).toEqual(['resource-hub', 'data-service'])
  expect(hubMenus(menus, false)).toContain(forwarding)
  expect(hubMenus([forwarding], true)).toContain(forwarding)
})
