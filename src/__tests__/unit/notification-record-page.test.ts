import { mount } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import { createI18n } from 'vue-i18n'
import NotificationRecord from '@/views/alarm/notification-record/index.vue'

vi.mock('@/views/alarm/notification-record/NotificationDeliveries.vue', () => ({
  default: { template: '<div>Deliveries</div>' }
}))
vi.mock('@/views/alarm/notification-record/RequestTrace.vue', () => ({
  default: { props: ['id'], template: '<div>{{ id }}</div>' }
}))

it('shows native deliveries for bookmarks and opens the exact request when present', async () => {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/notification-center/records', component: NotificationRecord }]
  })
  await router.push('/notification-center/records?tab=legacy')
  const wrapper = mount(NotificationRecord, {
    global: {
      plugins: [router, createI18n({ legacy: false, locale: 'zh-CN' })],
      stubs: { NCard: { template: '<div><slot /></div>' }, NButton: true, RouterLink: true }
    }
  })
  expect(wrapper.text()).toBe('Deliveries')
  await router.push('/notification-center/records?requestId=request-123')
  await wrapper.vm.$nextTick()
  expect(wrapper.text()).toContain('request-123')
  expect(wrapper.text()).not.toContain('Deliveries')
})
