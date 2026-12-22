import { describe, expect, it, vi } from 'vitest'
import { DEVICE_ROUTE_NAME_BY_PATH, DEVICE_ROUTE_PATHS } from '@/router/device-route-mapping'
vi.mock('@/router/elegant/imports', () => ({ layouts: { base: {} }, views: { 'device_config-edit': {} } }))

describe('device route historical mapping', () => {
  it('keeps Device Template and Thing Model bound to the correct pages', () => {
    expect(DEVICE_ROUTE_PATHS.device_config).toBe('/device/template')
    expect(DEVICE_ROUTE_PATHS.device_template).toBe('/device/thingsmodel')
    expect(DEVICE_ROUTE_PATHS.device_integration).toBe('/device/integration')
    expect(DEVICE_ROUTE_NAME_BY_PATH['/device/config']).toBe('device_config')
    expect(DEVICE_ROUTE_NAME_BY_PATH['/device/template']).toBe('device_config')
    expect(DEVICE_ROUTE_NAME_BY_PATH['/device/thingsmodel']).toBe('device_template')
    expect(DEVICE_ROUTE_NAME_BY_PATH['/device/service-access']).toBe('device_integration')
    expect(DEVICE_ROUTE_NAME_BY_PATH['/device/integration']).toBe('device_integration')
  })
})

it('keeps template creation and editing behind the original menu grant and redirects bookmarks', async () => {
  const { adapterOfFetchUserRouterList } = await import('@/service/api/management.adapter')
  const { createMemoryHistory, createRouter } = await import('vue-router')
  const { transformElegantRoutesToVueRoutes } = await import('@/router/elegant/transform')
  const grant = {
    element_code: 'device_config-edit',
    param1: '/device/config-edit',
    parent_id: 'device',
    element_type: 2,
    param3: '1',
    description: '设备配置编辑'
  }
  const routes = adapterOfFetchUserRouterList([grant] as never)
  const router = createRouter({
    history: createMemoryHistory(),
    routes: transformElegantRoutesToVueRoutes(routes, {}, { 'device_config-edit': {} })
  })
  await router.push('/device/config-edit')
  expect(router.currentRoute.value.path).toBe('/device/template/create')
  await router.push('/device/config-edit?id=123#info')
  expect(router.currentRoute.value.fullPath).toBe('/device/template/edit?id=123#info')
  expect(router.resolve({ name: 'device_config-edit', query: { id: '123' } }).fullPath).toBe(
    '/device/template/edit?id=123'
  )
  expect(adapterOfFetchUserRouterList([])).toEqual([])
})
