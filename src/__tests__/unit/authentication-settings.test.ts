import { flushPromises, mount } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import naive from 'naive-ui'
import Page from '@/views/management/setting/components/authentication-setting.vue'
vi.mock('vue-router', () => ({ useRouter: () => ({}), useRoute: () => ({ query: {} }) }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ locale: { value: 'zh-CN' } }) }))
vi.mock('@/components/auth/password-proof', () => ({ passwordProof: vi.fn() }))
vi.mock('@/service/api/external-auth', () => ({ externalAuth: async () => ({ providers: [], editable: true }) }))
const fetchFlags = vi.hoisted(() => vi.fn(async () => ({ data: [] })))
vi.mock('@/service/api/setting', () => ({ getFunction: fetchFlags, editFunction: vi.fn() }))
it('retains providers even if no account flags exist and refreshes both', async () => {
  const page = mount(Page, { global: { plugins: [naive] } })
  await flushPromises()
  expect(page.text()).toContain('添加登录方式')
  expect(page.text()).toContain('登录方式')
  expect(page.text()).toContain('账号密码')
  expect(page.text()).toContain('默认启用')
  expect(page.text()).toContain('暂无其他登录方式。')
  await page.find('button').trigger('click')
  await flushPromises()
  expect(fetchFlags).toHaveBeenCalledTimes(2)
  page.unmount()
})
