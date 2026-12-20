import { notificationV2 } from '@/service/api/notification-v2'
import { defineComponent, h } from 'vue'
import type { VNodeChild } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { createHash, webcrypto } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import NotificationPlugins from '@/views/apply/plugin/NotificationPlugins.vue'

const { requestMock, directoryMock, authState } = vi.hoisted(() => ({
  requestMock: vi.fn(),
  directoryMock: vi.fn(),
  authState: {
    token: 'platform-session-token',
    userInfo: {
      id: 'sys-user',
      userId: 'sys-user',
      tenant_id: 'platform-tenant',
      authority: 'SYS_ADMIN',
      roles: ['SYS_ADMIN']
    }
  }
}))

vi.mock('axios', () => ({
  default: {
    create: vi.fn(() => ({ request: requestMock })),
    isAxiosError: (error: unknown) => Boolean((error as { isAxiosError?: boolean })?.isAxiosError)
  }
}))
vi.mock('@/store/modules/auth', () => ({ useAuthStore: () => authState }))
vi.mock('@/service/api/auth', () => ({ fetchUserList: directoryMock }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ locale: { value: 'en-us' } }) }))
vi.mock('naive-ui', async () => {
  const { defineComponent: define, h: createElement } = await import('vue')
  const Slot = defineComponent({
    setup(_, { slots }) {
      return () => createElement('div', slots.default?.())
    }
  })
  const Button = define({
    props: ['disabled', 'loading'],
    emits: ['click'],
    setup(props, { slots, emit, attrs }) {
      return () =>
        createElement(
          'button',
          { ...attrs, disabled: props.disabled, onClick: (event: Event) => emit('click', event) },
          slots.default?.()
        )
    }
  })
  return { NTable: Slot, NEmpty: Slot, NTag: Slot, NButton: Button, NSpace: Slot, NDrawer: Slot, NDrawerContent: Slot }
})

const ButtonStub = defineComponent({
  name: 'NButton',
  props: ['disabled', 'loading'],
  emits: ['click'],
  setup(props, { slots, emit, attrs }) {
    return () =>
      h(
        'button',
        { ...attrs, disabled: props.disabled, onClick: (event: Event) => emit('click', event) },
        slots.default?.()
      )
  }
})
const InputStub = defineComponent({
  name: 'NInput',
  props: ['value', 'disabled', 'type', 'placeholder'],
  emits: ['update:value'],
  setup(props, { emit }) {
    return () =>
      h('input', {
        value: props.value ?? '',
        disabled: props.disabled,
        placeholder: props.placeholder,
        onInput: (event: Event) => emit('update:value', (event.target as HTMLInputElement).value)
      })
  }
})
const ModalStub = defineComponent({
  name: 'NModal',
  props: ['show'],
  emits: ['update:show', 'after-leave'],
  setup(props, { slots }) {
    return () => (props.show ? h('div', { class: 'qa-modal' }, slots.default?.()) : null)
  }
})
const DataTableStub = defineComponent({
  name: 'NDataTable',
  props: ['columns', 'data'],
  setup(props) {
    return () =>
      h(
        'div',
        (props.data as Array<Record<string, unknown>>).map(row =>
          h(
            'div',
            (props.columns as Array<{ key: string; render?: unknown }>).map(column =>
              typeof column.render === 'function'
                ? (Reflect.apply(column.render, undefined, [row]) as VNodeChild)
                : String(row[column.key] ?? '')
            )
          )
        )
      )
  }
})
const SlotStub = defineComponent({
  inheritAttrs: true,
  setup(_, { slots }) {
    return () => h('div', slots.default?.())
  }
})
const stubs = {
  NSelect: defineComponent({
    props: ['value', 'options', 'disabled'],
    emits: ['update:value'],
    setup(props, { emit }) {
      return () =>
        h(
          'select',
          {
            value: props.value || '',
            disabled: props.disabled,
            onChange: (e: Event) => emit('update:value', (e.target as HTMLSelectElement).value)
          },
          [
            h('option', { value: '' }, 'Select tenant'),
            ...(props.options || []).map((o: any) => h('option', { value: o.value, disabled: o.disabled }, o.label))
          ]
        )
    }
  }),
  NButton: ButtonStub,
  NInput: InputStub,
  NModal: ModalStub,
  NDataTable: DataTableStub,
  NCard: SlotStub,
  NForm: SlotStub,
  NFormItem: SlotStub,
  NAlert: SlotStub,
  NSpace: SlotStub,
  NDivider: SlotStub,
  NPagination: SlotStub,
  NDrawer: SlotStub,
  NDrawerContent: SlotStub
}

const manifestBytes = new TextEncoder().encode(
  JSON.stringify({
    api_version: '1.0',
    plugin_id: 'fixture.smtp',
    name: 'Fixture SMTP',
    plugin_version: '1.0.1',
    channels: ['email'],
    content_modes: ['text'],
    config_schema: { type: 'object', properties: { host: { type: 'string' } }, required: ['host'] },
    recipient_schema: { type: 'object', properties: { email: { type: 'string', format: 'email' } } },
    secret_fields: [],
    capabilities: { delivery_receipts: false }
  })
)

function envelope(data: unknown) {
  return { code: 200, message: 'ok', requestId: 'fixture-request', data }
}

describe('notification plugin registration page', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  })

  beforeEach(() => {
    vi.spyOn(notificationV2, 'listCatalog').mockResolvedValue({ data: { items: [] } } as any)
    vi.stubEnv('VITE_NOTIFICATION_API_BASE_URL', 'https://encore.example.test')
    requestMock.mockReset()
    directoryMock.mockReset().mockResolvedValue({
      data: {
        list: [
          { tenant_id: 'tenant-a', name: 'Tenant A', email: 'a@example.test', status: 'N' },
          { tenant_id: 'tenant-b', name: 'Tenant B', email: 'b@example.test', status: 'N' }
        ],
        total: 2
      }
    })
    authState.token = 'platform-session-token'
    authState.userInfo.tenant_id = 'platform-tenant'
    vi.stubGlobal('crypto', webcrypto)
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        arrayBuffer: async () =>
          manifestBytes.buffer.slice(manifestBytes.byteOffset, manifestBytes.byteOffset + manifestBytes.byteLength)
      })
    )
    vi.stubGlobal('React', {
      createElement: (type: Parameters<typeof h>[0], props: Parameters<typeof h>[1], ...children: unknown[]) =>
        h(type, props, () => children)
    })
  })

  it('renders an unknown signed catalog entry in the Vue directory', async () => {
    vi.mocked(notificationV2.listCatalog).mockResolvedValue({
      data: {
        items: [
          {
            pluginId: 'newvendor.robot',
            pluginVersion: '3.2.1',
            name: 'Unknown Robot',
            summary: 'Signed robot',
            instructions: ['Configure'],
            channel: 'im'
          }
        ]
      }
    } as any)
    requestMock.mockResolvedValue({ status: 200, data: envelope({ items: [] }) })
    const wrapper = mount(NotificationPlugins, { props: { hubMode: 'available' }, global: { stubs } })
    await flushPromises()
    expect(wrapper.text()).toContain('Unknown Robot')
    expect(wrapper.text()).toContain('3.2.1')
    const install = wrapper.findAll('button').find(button => button.text() === 'Install')!
    expect(install).toBeDefined()
    await install.trigger('click')
    await flushPromises()
    const setup = (wrapper.vm as any).$.setupState
    await setup.manageGeneric({ pluginId: 'newvendor.robot', pluginVersion: '3.2.1' })
    expect(
      requestMock.mock.calls.some(
        ([request]) =>
          request.method === 'POST' &&
          request.url === '/api/v2/notification-plugin-installations' &&
          request.data.pluginId === 'newvendor.robot' &&
          request.data.pluginVersion === '3.2.1'
      )
    ).toBe(true)
    wrapper.unmount()
  })

  it('shows intermediate progress without treating routed as installation success', async () => {
    requestMock.mockResolvedValue({ status: 200, data: envelope({ items: [] }) })
    let finish!: () => void
    vi.spyOn(notificationV2, 'installPlugin').mockImplementation(
      () =>
        new Promise(resolve => {
          finish = () => resolve({ data: { status: 'registered' } } as any)
        })
    )
    vi.spyOn(notificationV2, 'installationProgress').mockResolvedValue({
      data: {
        pluginId: 'unknown.robot',
        pluginVersion: '1.0.0',
        stage: 'routed',
        updatedAt: Math.floor(Date.now() / 1000)
      }
    } as any)
    const wrapper = mount(NotificationPlugins, { global: { stubs } })
    await flushPromises()
    const operation = (wrapper.vm as any).$.setupState.manageGeneric({
      pluginId: 'unknown.robot',
      pluginVersion: '1.0.0'
    })
    await flushPromises()
    expect(wrapper.text()).toContain('Route ready; awaiting local registration')
    expect(wrapper.text()).not.toContain('Operation completed.')
    finish()
    await operation
    await flushPromises()
    expect(wrapper.text()).not.toContain('Route ready; awaiting local registration')
    expect(wrapper.text()).toContain('Operation completed.')
    wrapper.unmount()
  })

  it('only uninstalls DingTalk and explains active tenant grants before retrying', async () => {
    const bot = {
      id: 'ding-registration',
      pluginId: 'thingspanel.dingtalk',
      pluginVersion: '1.0.1',
      enabled: false,
      manifest: { name: 'DingTalk', channels: ['im'], capabilities: { deliveryReceipts: false } }
    }
    const smtp = { ...bot, id: 'mail-registration', pluginId: 'thingspanel.smtp' }
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    requestMock
      .mockResolvedValueOnce({ status: 200, data: envelope({ items: [bot, smtp] }) })
      .mockResolvedValueOnce({ status: 409, data: { details: { reason: 'plugin_active_grants' } } })
      .mockResolvedValueOnce({ status: 200, data: envelope({ status: 'uninstalled' }) })
      .mockResolvedValueOnce({ status: 200, data: envelope({ items: [smtp] }) })
    const wrapper = mount(NotificationPlugins, { props: { hubMode: 'local' }, global: { stubs } })
    await flushPromises()
    const buttons = () => wrapper.findAll('button').filter(b => b.text() === 'Uninstall')
    expect(buttons()).toHaveLength(1)
    await buttons()[0].trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('Revoke all tenant grants first.')
    expect(requestMock.mock.calls[1][0]).toMatchObject({
      method: 'POST',
      url: '/api/v2/notification-plugin-installations/uninstall',
      data: { pluginId: 'thingspanel.dingtalk', pluginVersion: '1.0.1' },
      headers: { 'Idempotency-Key': expect.any(String) }
    })
    await buttons()[0].trigger('click')
    await flushPromises()
    expect(confirm).toHaveBeenCalledTimes(2)
    expect(buttons()).toHaveLength(0)
    wrapper.unmount()
  })

  it.runIf(process.env.KIT_HTTP_ORIGIN)(
    'installs and grants against the isolated notification core',
    async () => {
      const origin = process.env.KIT_HTTP_ORIGIN!
      if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin)) throw new Error('Loopback fixture required')
      authState.token = process.env.KIT_ADMIN_TOKEN!
      directoryMock.mockResolvedValue({
        data: {
          list: [{ tenant_id: 'tenant-target', name: 'Tenant A', status: 'N', email: 'a@example.test' }],
          total: 1
        }
      })
      const http = await import('node:http')
      requestMock.mockImplementation(
        config =>
          new Promise((resolve, reject) => {
            const url = new URL(config.url, origin)
            if (url.origin !== origin) throw new Error('External request blocked')
            for (const [k, v] of Object.entries(config.params || {}))
              if (v !== undefined) url.searchParams.set(k, String(v))
            const req = http.request(
              url.href,
              { method: config.method, headers: { ...config.headers, 'Content-Type': 'application/json' } },
              res => {
                let raw = ''
                res.on('data', b => {
                  raw += b
                })
                res.on('end', () => resolve({ status: res.statusCode, data: JSON.parse(raw) }))
              }
            )
            req.on('error', reject)
            req.end(config.data ? JSON.stringify(config.data) : undefined)
          })
      )
      const wrapper = mount(NotificationPlugins, { props: { hubMode: 'available' }, global: { stubs } })
      const button = (text: string) => wrapper.findAll('button').find(b => b.text() === text)
      const click = async (text: string) => {
        await vi.waitFor(
          () =>
            expect(
              button(text)?.attributes('disabled') === undefined && !!button(text),
              text + ' ' + wrapper.text().slice(0, 450)
            ).toBe(true),
          { timeout: 5000 }
        )
        await button(text)!.trigger('click')
      }
      const wecom = process.env.KIT_PLUGIN === 'thingspanel.wecom'
      const voice = process.env.KIT_PLUGIN === 'thingspanel.aliyunvoice'
      if (voice || wecom) {
        await click(wecom ? 'WeCom group bot' : 'Alibaba Cloud Voice')
        await flushPromises()
        await wrapper.get('.qa-modal button').trigger('click')
      } else await click('Install')
      await vi.waitFor(() => expect(requestMock.mock.calls.length).toBeGreaterThanOrEqual(3), { timeout: 80000 })
      await wrapper.setProps({ hubMode: 'local' })
      await click('Configure')
      await wrapper.setProps({
        configId: wecom ? 'thingspanel.wecom' : voice ? 'thingspanel.aliyunvoice' : 'thingspanel.dingtalk'
      })
      await vi.waitFor(() => expect(wrapper.find('option[value="tenant-target"]').exists()).toBe(true))
      await wrapper.get('select').setValue('tenant-target')
      await click('Grant access')
      await click('Configure channels')
      expect(wrapper.emitted('configureTenant')).toEqual([['tenant-target']])
      wrapper.unmount()
    },
    100000
  )

  it('installs the catalog version locally and reloads registrations', async () => {
    requestMock
      .mockResolvedValueOnce({ status: 200, data: envelope({ items: [] }) })
      .mockResolvedValueOnce({
        status: 200,
        data: envelope({ status: 'registered', pluginId: 'thingspanel.dingtalk', pluginVersion: '1.0.1' })
      })
      .mockResolvedValueOnce({
        status: 200,
        data: envelope({
          items: [
            {
              id: 'ding-registration',
              enabled: true,
              pluginVersion: '1.0.1',
              pluginId: 'thingspanel.dingtalk',
              manifest: { name: 'DingTalk', channels: ['im'], capabilities: { deliveryReceipts: false } }
            }
          ]
        })
      })
    const wrapper = mount(NotificationPlugins, { props: { hubMode: 'available' }, global: { stubs } })
    await flushPromises()
    expect(wrapper.text().match(/Built in/g)).toHaveLength(3)
    await wrapper
      .findAll('button')
      .find(b => b.text() === 'Install')!
      .trigger('click')
    await flushPromises()
    expect(requestMock.mock.calls[1][0]).toMatchObject({
      method: 'POST',
      url: '/api/v2/notification-plugin-installations',
      timeout: 100000,
      headers: { 'Idempotency-Key': expect.any(String) },
      data: { pluginId: 'thingspanel.dingtalk', pluginVersion: '1.0.1' }
    })
    expect(requestMock).toHaveBeenCalledTimes(3)
    expect(wrapper.findAll('button').filter(b => b.text() === 'Install')).toHaveLength(3)
    let granted = false
    const grant = {
      pluginRegistrationId: 'ding-registration',
      tenantId: 'tenant-a',
      enabled: true,
      version: 1,
      createdAt: '2026-11-06T00:00:00Z',
      updatedAt: '2026-11-06T01:00:00Z'
    }
    requestMock.mockImplementation(async config => {
      if (config.method === 'PUT') {
        granted = true
        return { status: 200, data: envelope(grant) }
      }
      return {
        status: 200,
        data: envelope({
          items: granted ? [grant] : [],
          page: config.params.page,
          pageSize: config.params.pageSize,
          total: Number(granted)
        })
      }
    })
    await wrapper.setProps({ hubMode: 'local' })
    await wrapper
      .findAll('button')
      .find(b => b.text() === 'Configure')!
      .trigger('click')
    expect(wrapper.emitted('configure')).toEqual([['thingspanel.dingtalk']])
    await wrapper.setProps({ configId: 'thingspanel.dingtalk' })
    await flushPromises()
    await wrapper.get('select').setValue('tenant-a')
    await wrapper
      .findAll('button')
      .find(b => b.text() === 'Grant access')!
      .trigger('click')
    await flushPromises()
    expect(requestMock.mock.calls.find(([config]) => config.method === 'PUT')?.[0].data).toMatchObject({
      pluginRegistrationId: 'ding-registration',
      tenantId: 'tenant-a',
      enabled: true
    })
    await wrapper
      .findAll('button')
      .find(b => b.text() === 'Configure channels')!
      .trigger('click')
    expect(wrapper.emitted('configureTenant')).toEqual([['tenant-a']])
    wrapper.unmount()
  })

  it('installs Alibaba Cloud SMS 1.0.2 through the guarded platform endpoint', async () => {
    requestMock
      .mockResolvedValueOnce({ status: 200, data: envelope({ items: [] }) })
      .mockResolvedValueOnce({
        status: 200,
        data: envelope({ status: 'registered', pluginId: 'thingspanel.aliyunsms', pluginVersion: '1.0.2' })
      })
      .mockResolvedValueOnce({ status: 200, data: envelope({ items: [] }) })
    const wrapper = mount(NotificationPlugins, { props: { hubMode: 'available' }, global: { stubs } })
    await flushPromises()
    const installButtons = () => wrapper.findAll('button').filter(button => button.text() === 'Install')
    expect(installButtons()).toHaveLength(4)
    await wrapper
      .findAll('button')
      .find(b => b.text() === 'Alibaba Cloud SMS')!
      .trigger('click')
    await flushPromises()
    const details = wrapper.find('.qa-modal')
    expect(details.find('a').attributes('href')).toBe(
      'https://github.com/ThingsPanel/thingspanel-notification-aliyun-sms'
    )
    expect(details.text()).toContain('1.0.2')
    expect(details.text()).toContain('QuerySendDetails')
    await details.find('button').trigger('click')
    await flushPromises()
    expect(requestMock.mock.calls[1][0]).toMatchObject({
      method: 'POST',
      url: '/api/v2/notification-plugin-installations',
      timeout: 100000,
      headers: { 'Idempotency-Key': expect.any(String) },
      data: { pluginId: 'thingspanel.aliyunsms', pluginVersion: '1.0.2' }
    })
    wrapper.unmount()
  })

  it('installs Alibaba Cloud Voice 1.0.0 through the guarded platform endpoint', async () => {
    requestMock
      .mockResolvedValueOnce({ status: 200, data: envelope({ items: [] }) })
      .mockResolvedValueOnce({
        status: 200,
        data: envelope({ status: 'registered', pluginId: 'thingspanel.aliyunvoice', pluginVersion: '1.0.0' })
      })
      .mockResolvedValueOnce({ status: 200, data: envelope({ items: [] }) })
    const wrapper = mount(NotificationPlugins, { props: { hubMode: 'available' }, global: { stubs } })
    await flushPromises()
    const installButtons = () => wrapper.findAll('button').filter(button => button.text() === 'Install')
    expect(installButtons()).toHaveLength(4)
    await wrapper
      .findAll('button')
      .find(b => b.text() === 'Alibaba Cloud Voice')!
      .trigger('click')
    await flushPromises()
    const details = wrapper.find('.qa-modal')
    expect(details.find('a').attributes('href')).toBe(
      'https://r.thingspanel.cn/marketplace/plugins/notification/aliyunvoice'
    )
    expect(details.text()).toContain('1.0.0')
    expect(details.text()).toContain('simulate')
    await details.find('button').trigger('click')
    await flushPromises()
    expect(requestMock.mock.calls[1][0]).toMatchObject({
      method: 'POST',
      url: '/api/v2/notification-plugin-installations',
      timeout: 100000,
      headers: { 'Idempotency-Key': expect.any(String) },
      data: { pluginId: 'thingspanel.aliyunvoice', pluginVersion: '1.0.0' }
    })
    wrapper.unmount()
  })

  it('installs WeCom 1.0.0 through the guarded platform endpoint', async () => {
    requestMock
      .mockResolvedValueOnce({ status: 200, data: envelope({ items: [] }) })
      .mockResolvedValueOnce({ status: 200, data: envelope({ status: 'registered' }) })
      .mockResolvedValueOnce({ status: 200, data: envelope({ items: [] }) })
    const wrapper = mount(NotificationPlugins, { props: { hubMode: 'available' }, global: { stubs } })
    await flushPromises()
    await wrapper
      .findAll('button')
      .find(b => b.text() === 'WeCom group bot')!
      .trigger('click')
    await flushPromises()
    await wrapper.find('.qa-modal').find('button').trigger('click')
    await flushPromises()
    expect(requestMock.mock.calls[1][0]).toMatchObject({
      method: 'POST',
      url: '/api/v2/notification-plugin-installations',
      data: { pluginId: 'thingspanel.wecom', pluginVersion: '1.0.0' }
    })
    wrapper.unmount()
  })

  it('uninstalls a disabled WeCom registration through the installation API', async () => {
    const wecom = {
      id: 'wecom-registration',
      pluginId: 'thingspanel.wecom',
      pluginVersion: '1.0.0',
      enabled: false,
      manifest: { name: 'WeCom', channels: ['im'], capabilities: { deliveryReceipts: false } }
    }
    const smtp = { ...wecom, id: 'smtp-registration', pluginId: 'thingspanel.smtp' }
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    requestMock
      .mockResolvedValueOnce({ status: 200, data: envelope({ items: [wecom, smtp] }) })
      .mockResolvedValueOnce({ status: 200, data: envelope({ status: 'uninstalled' }) })
      .mockResolvedValueOnce({ status: 200, data: envelope({ items: [] }) })
    const wrapper = mount(NotificationPlugins, { props: { hubMode: 'local' }, global: { stubs } })
    await flushPromises()
    await wrapper
      .findAll('button')
      .find(b => b.text() === 'Uninstall')!
      .trigger('click')
    await flushPromises()
    expect(requestMock.mock.calls[1][0]).toMatchObject({
      method: 'POST',
      url: '/api/v2/notification-plugin-installations/uninstall',
      data: { pluginId: 'thingspanel.wecom', pluginVersion: '1.0.0' }
    })
    wrapper.unmount()
  })

  it('sends only plugin credentials to the manifest origin and registers the exact-byte digest through Encore', async () => {
    const realDigest = webcrypto.subtle.digest.bind(webcrypto.subtle)
    let finishDigest!: () => void
    const digestGate = new Promise<void>(resolve => {
      finishDigest = resolve
    })
    const digestMock = vi.spyOn(webcrypto.subtle, 'digest').mockImplementationOnce(async (algorithm, data) => {
      await digestGate
      return realDigest(algorithm, data)
    })
    requestMock
      .mockResolvedValueOnce({ status: 200, data: envelope({ items: [], page: 1, pageSize: 20, total: 0 }) })
      .mockResolvedValueOnce({ status: 201, data: envelope({ id: 'registration-1', pluginId: 'fixture.smtp' }) })
      .mockResolvedValueOnce({ status: 200, data: envelope({ items: [], page: 1, pageSize: 20, total: 0 }) })
    const wrapper = mount(NotificationPlugins, { global: { stubs } })
    await flushPromises()
    await wrapper
      .findAll('button')
      .find(button => button.text() === 'Register notification plugin')!
      .trigger('click')
    await wrapper.findAll('input')[0].setValue('https://plugin.example.test')
    await wrapper.findAll('input')[1].setValue('plugin-fixture-secret')
    await wrapper
      .findAll('button')
      .find(button => button.text() === 'Read plugin information')!
      .trigger('click')
    await flushPromises()

    const fetchMock = vi.mocked(fetch)
    expect(fetchMock).toHaveBeenCalledWith(
      'https://plugin.example.test/v1/manifest',
      expect.objectContaining({
        method: 'GET',
        headers: { Authorization: 'Bearer plugin-fixture-secret' },
        credentials: 'omit',
        redirect: 'error'
      })
    )
    expect(JSON.stringify(fetchMock.mock.calls[0])).not.toContain('platform-session-token')
    expect(digestMock).toHaveBeenCalledTimes(1)
    const confirmButton = wrapper.findAll('button').find(button => button.text() === 'Confirm registration')!
    expect(confirmButton.attributes('disabled')).toBeDefined()
    expect(wrapper.text()).not.toContain('Fixture SMTP')
    expect(requestMock).toHaveBeenCalledTimes(1)

    // Native WebCrypto may complete after flushPromises has returned.
    finishDigest()
    await vi.waitFor(() => {
      expect(wrapper.text()).toContain('Fixture SMTP')
      expect(confirmButton.attributes('disabled')).toBeUndefined()
    })

    await wrapper
      .findAll('button')
      .find(button => button.text() === 'Confirm registration')!
      .trigger('click')
    await flushPromises()

    const expectedDigest = `sha256:${createHash('sha256').update(manifestBytes).digest('hex')}`
    const registration = requestMock.mock.calls
      .map(([config]) => config)
      .find(config => config.url === '/api/v2/notification-plugins' && config.method === 'POST')
    expect(registration).toMatchObject({
      method: 'POST',
      headers: expect.objectContaining({ Authorization: 'Bearer platform-session-token' }),
      data: expect.objectContaining({
        pluginId: 'fixture.smtp',
        pluginVersion: '1.0.1',
        origin: 'https://plugin.example.test',
        authSecret: 'plugin-fixture-secret',
        manifestDigest: expectedDigest
      })
    })
    expect(wrapper.text()).toContain('Plugin added. Grant tenant access to use it.')
    wrapper.unmount()
  })

  it.each([
    ['unknown', 'No check result'],
    ['healthy', 'Healthy'],
    ['unconfigured', 'Configuration required'],
    ['unhealthy', 'Unhealthy']
  ])('renders the registered health value %s independently of enablement', async (health, label) => {
    const plugin = {
      id: 'registration-1',
      pluginId: 'fixture.smtp',
      enabled: true,
      health,
      manifest: { name: 'SMTP', channels: ['email'], capabilities: { deliveryReceipts: false } }
    }
    requestMock.mockResolvedValue({ status: 200, data: envelope({ items: [plugin] }) })
    const wrapper = mount(NotificationPlugins, { global: { stubs } })
    await flushPromises()
    expect(wrapper.text()).toContain(label)
    wrapper.unmount()
  })
  it('selects tenants by account, resolves a revoked grant beyond the current page, and opens the same tenant channels', async () => {
    const plugin = {
      id: 'registration-1',
      pluginId: 'fixture.smtp',
      pluginVersion: '1.0.1',
      enabled: true,
      version: 1,
      manifest: { name: 'Fixture SMTP', channels: ['email'], capabilities: { deliveryReceipts: false } }
    }
    const grant = (tenantId: string, enabled: boolean, version: number) => ({
      pluginRegistrationId: plugin.id,
      tenantId,
      enabled,
      version,
      createdAt: '2026-11-06T00:00:00Z',
      updatedAt: '2026-11-06T01:00:00Z'
    })
    let granted = false
    requestMock.mockImplementation(async config => {
      if (config.url === '/api/v2/notification-plugins') return { status: 200, data: envelope({ items: [plugin] }) }
      if (config.method === 'PUT') {
        granted = true
        return { status: 200, data: envelope(grant('tenant-b', true, 5)) }
      }
      const { page, pageSize } = config.params
      const items = granted
        ? [grant('tenant-b', true, 5)]
        : page === 2
          ? [grant('tenant-b', false, 4)]
          : [grant('tenant-a', true, 1)]
      return { status: 200, data: envelope({ items, page, pageSize, total: granted ? 1 : 101 }) }
    })
    const wrapper = mount(NotificationPlugins, { global: { stubs } })
    await flushPromises()
    await wrapper
      .findAll('button')
      .find(b => b.text() === 'Tenant grants')!
      .trigger('click')
    await flushPromises()
    const grantButton = () => wrapper.findAll('button').find(b => b.text() === 'Grant access')!
    expect(grantButton().attributes('disabled')).toBeDefined()
    expect(wrapper.text()).toContain('Tenant B (b@example.test)')
    await wrapper.get('select').setValue('tenant-b')
    await grantButton().trigger('click')
    await flushPromises()
    const mutation = requestMock.mock.calls.map(([c]) => c).find(c => c.method === 'PUT')
    expect(mutation.data).toEqual({
      pluginRegistrationId: plugin.id,
      tenantId: 'tenant-b',
      enabled: true,
      expectedVersion: 4
    })
    expect(authState.userInfo.tenant_id).toBe('platform-tenant')
    await wrapper
      .findAll('button')
      .find(b => b.text() === 'Configure channels')!
      .trigger('click')
    expect(wrapper.emitted('configureTenant')).toEqual([['tenant-b']])
    expect(wrapper.text()).not.toContain('2026-11-06T01:00:00Z')
    wrapper.unmount()
  })
})
