import { expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import { accountMenuLinks } from '@/router/account-menu-links'
import { getAuthVueRoutes } from '@/router/routes'
import { adapterOfFetchUserRouterList } from '@/service/api/management.adapter'

vi.mock('@/router/elegant/imports', () => ({
  layouts: { base: { render: () => null } },
  views: {
    apply_plugin: { render: () => null },
    management_user: { render: () => null },
    manage_user: { render: () => null },
    device_config: { render: () => null },
    'device_plugin-install': { render: () => null }
  }
}))

function group(name: string, code: string, path: string, id?: string) {
  return {
    element_code: name,
    parent_id: '0',
    element_type: 1,
    param1: '/' + name,
    route_path: 'layout.base',
    children: [{ id, element_code: code, parent_id: name, element_type: 3, param1: path, route_path: '' }]
  }
}

const plugins = group('apply', 'plug_in', '/apply/plugin')
const users = group('management', 'management_user', '/management/user')

function makeRouter(menu: unknown, authority: string) {
  const routes = adapterOfFetchUserRouterList(menu as Parameters<typeof adapterOfFetchUserRouterList>[0])
  const records = getAuthVueRoutes(routes as Parameters<typeof getAuthVueRoutes>[0])
  return createRouter({ history: createMemoryHistory(), routes: [...records, ...accountMenuLinks(records, authority)] })
}

it('opens only the authorized resource hub and current user directory from old bookmarks', async () => {
  const router = makeRouter([plugins, users], 'SYS_ADMIN')
  await router.push('/device/plugin-install?plugin=demo&category=notification#details')
  expect(router.currentRoute.value.name).toBe('apply_plugin')
  expect(router.currentRoute.value.query).toEqual({ plugin: 'demo', tab: 'install', category: 'device' })
  expect(router.currentRoute.value.hash).toBe('#details')
  await router.push('/manage/user')
  expect(router.currentRoute.value.fullPath).toBe('/management/user')
  expect(router.currentRoute.value.name).toBe('management_user')
})

it('does not infer either permission from the other', () => {
  const paths = (menu: unknown) =>
    makeRouter(menu, 'SYS_ADMIN')
      .getRoutes()
      .map(record => record.path)
  expect(paths([users])).not.toContain('/device/plugin-install')
  expect(paths([plugins])).not.toContain('/manage/user')
})

it.each(['TENANT_ADMIN', 'TENANT_USER'])('keeps obsolete seed entries out of %s navigation', authority => {
  const menu = [
    group('device', 'device_plugin-install', '/device/plugin-install', 'b7c1f0a2-3d4e-4f56-8a90-1c2d3e4f5a6b'),
    group('manage', 'manage_user', '/manage/user', '18892c6e-ca04-f2b5-c243-f2c7230b3f33')
  ]
  const paths = makeRouter(menu, authority)
    .getRoutes()
    .map(record => record.path)
  expect(paths).not.toContain('/device/plugin-install')
  expect(paths).not.toContain('/manage/user')
  const authorized = makeRouter([plugins, users], authority)
  expect(authorized.getRoutes().some(record => menu.some(item => item.children[0].param1 === record.path))).toBe(false)
})
