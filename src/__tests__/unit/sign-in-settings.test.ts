import { flushPromises, mount } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import { NSwitch, NAlert } from 'naive-ui'
import Settings from '@/views/management/setting/components/function-setting.vue'

const api = vi.hoisted(() => ({ getFunction: vi.fn(), editFunction: vi.fn() }))
vi.mock('@/service/api/setting', () => api)
vi.mock('vue-i18n', () => ({ useI18n: () => ({ locale: { value: 'zh-CN' } }) }))
const data = ['signage:device:operate', 'use_captcha', 'frontend_res', 'shared_account', 'enable_reg', 'unknown'].map(
  name => ({ name, id: 'id-' + name, enable_flag: 'enable' })
)

async function renderSettings() {
  api.getFunction.mockResolvedValue({ data })
  const wrapper = mount(Settings, { global: { components: { NSwitch, NAlert } }, slots: { default: '第三方登录' } })
  await flushPromises()
  return wrapper
}

it('shows only supported account controls and reads back the toggled value', async () => {
  const page = await renderSettings()
  const switches = page.findAllComponents(NSwitch)
  expect(page.findAll('strong').map(el => el.text())).toEqual([
    '允许用户自助注册租户',
    '允许同一账号多端同时登录',
    '密码传输加密（RSA）'
  ])
  expect(switches).toHaveLength(3)
  expect(page.text()).toContain('第三方登录')
  api.editFunction.mockResolvedValue({})
  api.getFunction.mockResolvedValueOnce({
    data: data.map(f => (f.name === 'enable_reg' ? { ...f, enable_flag: 'disable' } : f))
  })
  switches[0].vm.$emit('update:value', false)
  switches[0].vm.$emit('update:value', false)
  await flushPromises()
  expect(api.editFunction).toHaveBeenCalledTimes(1)
  expect(api.editFunction).toHaveBeenCalledWith({ function_id: 'id-enable_reg' })
  expect(switches[0].props('value')).toBe(false)
  page.unmount()
})

it('recovers from an uncertain write without repeating it', async () => {
  const page = await renderSettings()
  api.editFunction.mockRejectedValueOnce(new Error('timeout'))
  const control = page.findComponent(NSwitch)
  control.vm.$emit('update:value', false)
  await flushPromises()
  expect(api.editFunction).toHaveBeenCalledTimes(1)
  expect(api.getFunction).toHaveBeenCalledTimes(2)
  expect(control.props('value')).toBe(true)
  expect(page.text()).toContain('未能确认保存结果')
  page.unmount()
})
