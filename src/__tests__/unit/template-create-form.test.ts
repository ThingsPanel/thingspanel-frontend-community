import { flushPromises, mount } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import naive, { NSelect, NInputNumber } from 'naive-ui'
import Editor from '@/views/device/config-edit/native-template-editor.vue'

const { listConnectionProviders, create, get, update, replace, query } = vi.hoisted(() => ({
  listConnectionProviders: vi.fn().mockResolvedValue({ items: [], total: 0 }),
  create: vi.fn(),
  get: vi.fn(),
  update: vi.fn(),
  replace: vi.fn(),
  query: {} as { id?: string }
}))
vi.mock('vue-router', () => ({ useRouter: () => ({ replace }), useRoute: () => ({ query }) }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
vi.mock('@/store/modules/auth', () => ({ useAuthStore: () => ({ userInfo: { roles: ['TENANT_ADMIN'] } }) }))
vi.mock('@/service/api/template-native', () => ({ templateNative: { create, get, update, listConnectionProviders } }))
vi.mock('@/service/api/thingmodel-native', () => ({ createOperationKey: () => 'test', thingModelNative: {} }))
vi.mock('naive-ui', async original => ({
  ...(await original<typeof import('naive-ui')>()),
  useMessage: () => ({ success: vi.fn(), error: vi.fn() })
}))

it('keeps the device type visible and expands optional settings on demand', async () => {
  const page = mount(Editor, { global: { plugins: [naive] } })
  expect(page.text()).toContain('模板名称')
  expect(page.text()).toContain('网关子设备')
  expect(page.text()).not.toContain('接入配置')
  await page.get('.n-collapse-item__header-main').trigger('click')
  expect(page.text()).toContain('物模型版本')
  expect(page.text()).toContain('MQTT')
  expect(page.text()).not.toContain('在线策略')
  expect(page.text()).not.toContain('连接方向')
  expect(page.text()).not.toContain('连接提供商')
  expect(page.text().indexOf('产品名称')).toBeLessThan(page.text().indexOf('品牌'))
  expect(page.text().indexOf('型号')).toBeLessThan(page.text().indexOf('描述'))
  expect(page.text()).toContain('品牌')
  page.unmount()
})

it('creates with MQTT defaults and preserves an existing access policy when renaming', async () => {
  const render = () => mount(Editor, { global: { plugins: [naive] } })
  create.mockResolvedValue({ template: { id: 'template-1' } })
  const page = render()
  await page.get('input').setValue('测试模板')
  await page.get('button.n-button--primary-type').trigger('click')
  await flushPromises()
  expect(create).toHaveBeenCalledOnce()
  const body = create.mock.calls[0][0]
  expect(body.configuration.access).toMatchObject({
    protocol: 'mqtt',
    connectionDirection: 'device_to_platform',
    onlinePolicy: { mode: 'transport', timeoutSeconds: 60 }
  })
  expect(replace).toHaveBeenCalledWith({ path: '/device/template/edit', query: { id: 'template-1' } })
  page.unmount()
  query.id = 'template-1'
  body.configuration.access.onlinePolicy = { mode: 'heartbeat', timeoutSeconds: 180 }
  body.configuration.access.connectionDirection = 'platform_to_device'
  get.mockResolvedValue({ template: { ...body, id: query.id }, etag: 'v1' })
  const edit = render()
  await flushPromises()
  await edit.get('input').setValue('修改名称')
  await edit.get('button.n-button--primary-type').trigger('click')
  await flushPromises()
  expect(update).toHaveBeenCalledWith(query.id, { name: '修改名称' }, 'v1', 'test')
  edit.unmount()
  delete query.id
})

it('pins the selected plugin, keeps MQTT available and clears incompatible options on device type changes', async () => {
  const provider = {
    id: 'test-provider',
    name: 'Modbus',
    version: '1.0.0',
    schemaDigest: 'a'.repeat(64),
    deviceKinds: ['standalone'],
    protocols: ['modbus-tcp'],
    configurationSchema: {
      type: 'object',
      'x-access-mode': 'protocol_connector',
      'x-connection-direction': 'platform_to_device',
      properties: { address: { type: 'integer', title: '起始地址', default: 0, minimum: 0, maximum: 65535 } },
      required: ['address']
    }
  }
  listConnectionProviders.mockResolvedValueOnce({ items: [provider], total: 1 })
  const page = mount(Editor, { global: { plugins: [naive] } })
  await flushPromises()
  const select = page.getComponent(NSelect)
  const choice = select.props('options')![1]
  expect(choice.label).toBe('Modbus TCP')
  select.vm.$emit('update:value', choice.value)
  await flushPromises()
  expect(page.text()).toContain('起始地址')
  page.getComponent(NInputNumber).vm.$emit('update:value', 23)
  await page.get('input').setValue('Modbus 测试')
  await page.get('button.n-button--primary-type').trigger('click')
  await flushPromises()
  expect(create.mock.calls.at(-1)?.[0].configuration.access).toMatchObject({
    mode: 'protocol_connector',
    protocol: 'modbus-tcp',
    providerId: provider.id,
    providerVersion: provider.version,
    schemaDigest: provider.schemaDigest,
    connectionDirection: 'platform_to_device',
    parameters: { address: 23 }
  })
  await page.findAll('input[type=radio]')[1].setValue()
  expect(page.text()).not.toContain('起始地址')
  expect(page.text()).toContain('MQTT')
  page.unmount()
})
