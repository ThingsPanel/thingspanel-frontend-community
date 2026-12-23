import { describe, expect, it } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import { notificationRoutes } from '@/router/notification-center'
import { transformElegantRoutesToVueRoutes } from '@/router/elegant/transform'

const group = 'alarm_notification-group'
const record = 'alarm_notification-record'
const menu = (...names: string[]) => [
  {
    name: 'alarm',
    path: '/alarm',
    component: 'layout.base',
    children: names.map(name => ({
      name,
      path: '/' + name.replace('_', '/'),
      component: 'view.' + name,
      meta: { title: name }
    }))
  }
]

describe('notification center', () => {
  it('hides the old platform page and redirects bookmarks to the notification plugins', async () => {
    const menuRoutes = notificationRoutes(menu('management_notification'), 'platform')
    expect(menuRoutes[0].children?.[0].meta?.hideInMenu).toBe(true)
    const routes = transformElegantRoutesToVueRoutes(menuRoutes, { base: {} }, { management_notification: {} })
    routes.push({ path: '/plugin-management', component: {} })
    const router = createRouter({ history: createMemoryHistory(), routes })
    await router.push('/management/notification')
    expect(router.currentRoute.value.fullPath).toBe('/plugin-management?category=notification')
  })
  it('places tenant management after the notification center', () => {
    const management = { name: 'management', path: '/management', meta: { title: 'management', order: 900 } }
    const routes = notificationRoutes([...menu(group), management], 'tenant')
    expect(management.meta.order).toBeGreaterThan(routes.at(-1)?.meta?.order ?? Infinity)
  })
  it('keeps permissions and disabled menus', () => {
    const old = menu(group, record)
    expect(notificationRoutes(old)).toEqual(old)
    expect(notificationRoutes(menu(), 'tenant')).toEqual(menu())
    expect(
      notificationRoutes(menu(record), 'tenant')
        .at(-1)
        ?.children?.map(x => x.path)
    ).toEqual(['/notification-center/records'])
    expect(
      notificationRoutes(menu(group), 'tenant')
        .at(-1)
        ?.children?.map(x => x.name)
    ).toEqual(['notification-center_channels', 'notification-center_policies'])
    expect(notificationRoutes(menu(group), 'platform')).toEqual(menu(group))
  })
  it('routes old bookmarks with filters through the real router', async () => {
    const children = notificationRoutes(menu(group, record), 'tenant').at(-1)?.children
    expect(children?.map(c => c.component)).toEqual([
      'view.notification-channels',
      'view.alarm_notification-group',
      'view.alarm_notification-record'
    ])
    const views = Object.fromEntries([group, record, 'notification-channels'].map(k => [k, {}]))
    const routes = transformElegantRoutesToVueRoutes(
      notificationRoutes(menu(group, record), 'tenant'),
      { base: {} },
      views
    )
    const router = createRouter({ history: createMemoryHistory(), routes })
    for (const [old, target] of [
      ['group?tab=accounts', 'channels'],
      ['group', 'policies'],
      ['group?tab=records', 'records'],
      ['record?tab=legacy&id=7', 'records?id=7']
    ]) {
      await router.push('/alarm/notification-' + old)
      expect(router.currentRoute.value.fullPath).toBe('/notification-center/' + target)
    }
  })
})
