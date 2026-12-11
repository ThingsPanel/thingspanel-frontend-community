import { expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import { layouts, views } from '@/router/elegant/imports'
import { transformElegantRoutesToVueRoutes } from '@/router/elegant/transform'
import { adapterOfFetchUserRouterList } from '@/service/api/management.adapter'

vi.mock('@/router/elegant/imports', () => ({
  layouts: { base: { render: () => null } },
  views: { apply_plugin: { render: () => null } }
}))

it('opens plugin management from the legacy application management menu', async () => {
  const menu = [
    {
      element_code: 'apply',
      parent_id: '0',
      element_type: 1,
      param1: '/apply',
      route_path: 'layout.base',
      children: [
        {
          element_code: 'plug_in',
          parent_id: 'application-management-id',
          element_type: 3,
          param1: '/apply/plugin',
          route_path: ''
        }
      ]
    }
  ]
  const routes = adapterOfFetchUserRouterList(menu as unknown as Parameters<typeof adapterOfFetchUserRouterList>[0])
  const router = createRouter({
    history: createMemoryHistory(),
    routes: transformElegantRoutesToVueRoutes(routes, layouts, views)
  })

  await router.push({ name: 'apply' })

  expect(router.currentRoute.value.name).toBe('apply_plugin')
  expect(router.currentRoute.value.path).toBe('/plugin-management')
  expect(router.currentRoute.value.matched.at(-1)?.components?.default).toBe(views.apply_plugin)
})
