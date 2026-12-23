import { defineComponent, h } from 'vue'
import type { VNodeChild } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NotificationClientError, registerNotificationSessionCleanup } from '@/service/api/notification-v2'
import NotificationInstances from '@/views/management/notification/NotificationInstances.vue'
import weComManifest from '../fixtures/wecom-manifest-1.0.0.json'

const testLocale = vi.hoisted(() => ({ value: 'en-us' }))

const { api, authState } = vi.hoisted(() => ({
  api: {
    listCatalog: vi.fn(),
    listPlugins: vi.fn(),
    listInstances: vi.fn(),
    validateInstance: vi.fn(),
    createInstance: vi.fn(),
    updateInstance: vi.fn(),
    getInstance: vi.fn(),
    testInstance: vi.fn(),
    getNotification: vi.fn(),
    createIdempotencyKey: vi.fn(() => 'fixture-idempotency-key')
  },
  authState: {
    token: 'fixture-session',
    userInfo: {
      id: 'fixture-user',
      userId: 'fixture-user',
      tenant_id: 'fixture-tenant',
      authority: 'SYS_ADMIN',
      roles: ['SYS_ADMIN']
    }
  }
}))

vi.mock('@/service/api/notification-v2', async importOriginal => {
  const original = await importOriginal<typeof import('@/service/api/notification-v2')>()
  return { ...original, notificationV2: { ...api, listTenantPluginsForPlatform: () => api.listPlugins() } }
})
vi.mock('@/store/modules/auth', async () => {
  const { reactive } = await import('vue')
  const state = reactive(authState)
  return { useAuthStore: () => state }
})
vi.mock('vue-i18n', () => ({ useI18n: () => ({ locale: testLocale }) }))
vi.mock('naive-ui', async () => {
  const { defineComponent: define, h: createElement } = await import('vue')
  return {
    NTag: define({
      setup(_, { slots }) {
        return () => createElement('span', slots.default?.())
      }
    }),
    NPopconfirm: define({
      setup(_, { slots }) {
        return () => createElement('span', slots.trigger?.())
      }
    }),
    NButton: define({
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
    }),
    NSpace: define({
      setup(_, { slots }) {
        return () => createElement('div', slots.default?.())
      }
    })
  }
})

const plugin = {
  id: 'registration-1',
  pluginId: 'fixture.smtp',
  pluginVersion: '1.0.1',
  enabled: true,
  version: 1,
  manifest: {
    name: 'Fixture SMTP',
    channels: ['email'],
    contentModes: ['text'],
    configSchema: { type: 'object', properties: { host: { type: 'string' } }, required: ['host'] },
    recipientSchema: { type: 'object', properties: { email: { type: 'string', format: 'email' } } },
    secretFields: [],
    capabilities: { deliveryReceipts: false }
  }
}

const actualWeComPlugin = {
  ...plugin,
  pluginId: weComManifest.plugin_id,
  pluginVersion: weComManifest.plugin_version,
  manifest: {
    name: weComManifest.name,
    channels: weComManifest.channels,
    contentModes: weComManifest.content_modes,
    configSchema: weComManifest.config_schema,
    recipientSchema: weComManifest.recipient_schema,
    identityFields: weComManifest.identity_fields,
    secretFields: weComManifest.secret_fields,
    capabilities: { deliveryReceipts: weComManifest.capabilities.delivery_receipts }
  }
}

const instance = {
  id: 'instance-1',
  pluginRegistrationId: 'registration-1',
  name: 'Fixture SMTP account',
  channel: 'email',
  config: { host: 'smtp.example.test' },
  providerIdentity: {},
  secretState: {},
  enabled: true,
  configVersion: 1,
  version: 1
}

const ButtonStub = defineComponent({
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
  props: ['value', 'disabled', 'type', 'placeholder', 'inputProps'],
  emits: ['update:value'],
  setup(props, { emit, attrs }) {
    return () =>
      h('input', {
        ...attrs,
        ...((props.inputProps || {}) as Record<string, unknown>),
        value: props.value ?? '',
        disabled: props.disabled,
        type: props.type,
        placeholder: props.placeholder,
        onInput: (event: Event) => emit('update:value', (event.target as HTMLInputElement).value)
      })
  }
})
const SelectStub = defineComponent({
  props: {
    value: null,
    options: null,
    disabled: null,
    inputProps: null,
    filterable: { type: Boolean, default: false }
  },
  emits: ['update:value'],
  setup(props, { emit, attrs }) {
    return () =>
      h(
        'select',
        {
          ...attrs,
          ...((props.inputProps || {}) as Record<string, unknown>),
          'data-filterable': props.filterable ? 'true' : undefined,
          value: props.value ?? '',
          disabled: props.disabled,
          onChange: (event: Event) => emit('update:value', (event.target as HTMLSelectElement).value)
        },
        [
          h('option', { value: '' }, ''),
          ...((props.options || []) as Array<{ label: string; value: string }>).map(option =>
            h('option', { value: option.value }, option.label)
          )
        ]
      )
  }
})
const SwitchStub = defineComponent({
  props: ['value', 'disabled'],
  emits: ['update:value'],
  setup(props, { emit, attrs }) {
    return () =>
      h('button', {
        ...attrs,
        type: 'button',
        role: 'switch',
        'aria-checked': String(Boolean(props.value)),
        disabled: props.disabled,
        onClick: () => emit('update:value', !props.value)
      })
  }
})
const DataTableStub = defineComponent({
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
const ModalStub = defineComponent({
  props: ['show'],
  emits: ['update:show', 'after-leave'],
  setup(props, { slots }) {
    return () => (props.show ? h('div', { class: 'qa-modal' }, slots.default?.()) : null)
  }
})
const SlotStub = defineComponent({
  setup(_, { slots }) {
    return () => h('div', slots.default?.())
  }
})
const stubs = {
  NButton: ButtonStub,
  NInput: InputStub,
  NSelect: SelectStub,
  NDataTable: DataTableStub,
  NModal: ModalStub,
  NCard: SlotStub,
  NForm: SlotStub,
  NFormItem: SlotStub,
  NAlert: SlotStub,
  NSpace: SlotStub,
  NDivider: SlotStub,
  NSwitch: SwitchStub,
  NInputNumber: SlotStub,
  NRadioGroup: SlotStub,
  NRadio: SlotStub,
  NCheckboxGroup: SlotStub,
  NCheckbox: SlotStub
}

describe('notification instance page submit boundaries', () => {
  afterEach(() => vi.restoreAllMocks())

  beforeEach(() => {
    testLocale.value = 'en-us'
    vi.stubEnv('VITE_NOTIFICATION_API_BASE_URL', 'https://encore.example.test')
    api.listCatalog.mockReset().mockResolvedValue({ data: { items: [] } })
    api.listPlugins.mockReset().mockResolvedValue({ data: { items: [plugin] } })
    api.listInstances.mockReset().mockResolvedValue({ data: { items: [instance], total: 1 } })
    api.validateInstance.mockReset().mockResolvedValue({ data: { valid: true, errors: [] } })
    api.createInstance.mockReset().mockResolvedValue({ data: instance })
    api.updateInstance.mockReset().mockResolvedValue({ data: instance })
    api.getInstance.mockReset().mockResolvedValue({ data: instance })
    api.testInstance.mockReset()
    api.getNotification.mockReset().mockResolvedValue({ data: { deliveries: [] } })
    api.createIdempotencyKey.mockReturnValue('fixture-idempotency-key')
    authState.token = 'fixture-session'
    authState.userInfo.tenant_id = ''
    authState.userInfo.authority = 'SYS_ADMIN'
    authState.userInfo.roles = ['SYS_ADMIN']
    ;(globalThis as { React?: unknown }).React = {
      createElement: (type: Parameters<typeof h>[0], props: Parameters<typeof h>[1], ...children: unknown[]) =>
        h(type, props, () => children)
    }
  })

  it.each([
    ['thingspanel.dingtalk', 0],
    ['fixture.robot', 1]
  ] as const)('loads the catalog only for channels using generic plugins (%s)', async (pluginId, count) => {
    api.listPlugins.mockResolvedValue({ data: { items: [{ ...plugin, pluginId }] } })
    const wrapper = mount(NotificationInstances, { props: { targetTenantId: 'fixture-tenant' }, global: { stubs } })
    await flushPromises()
    expect(api.listCatalog).toHaveBeenCalledTimes(count)
    wrapper.unmount()
  })

  it('labels DingTalk credentials in Chinese and sends an empty identity', async () => {
    testLocale.value = 'zh-cn'
    api.listPlugins.mockResolvedValue({
      data: {
        items: [
          {
            ...plugin,
            pluginId: 'thingspanel.dingtalk',
            manifest: {
              ...plugin.manifest,
              channels: ['im'],
              configSchema: { type: 'object', properties: { secret: { type: 'string' }, webhook: { type: 'string' } } },
              secretFields: ['secret', 'webhook']
            }
          }
        ]
      }
    })
    api.listInstances.mockResolvedValue({ data: { items: [], total: 0 } })
    const wrapper = mount(NotificationInstances, { props: { targetTenantId: 'fixture-tenant' }, global: { stubs } })
    await flushPromises()
    await wrapper
      .findAll('button')
      .find(button => button.text() === '配置钉钉群机器人')!
      .trigger('click')
    await flushPromises()
    expect(wrapper.find('[aria-label="服务账号标识（JSON）"]').exists()).toBe(false)
    await wrapper.get('input[aria-label="加签密钥"]').setValue('test-key')
    await wrapper.get('input[aria-label="群机器人 Webhook 地址"]').setValue('https://example.test/bot')
    await wrapper
      .findAll('button')
      .find(button => button.text() === '保存')!
      .trigger('click')
    await flushPromises()
    expect(api.createInstance.mock.calls[0][0]).toMatchObject({ name: '钉钉群机器人', providerIdentity: {} })
    wrapper.unmount()
  })

  it.each([true, false])('creates WeCom with an isolated config for simulation=%s', async simulate => {
    testLocale.value = 'zh-cn'
    api.listPlugins.mockResolvedValue({ data: { items: [actualWeComPlugin] } })
    api.listInstances.mockResolvedValue({ data: { items: [], total: 0 } })
    const wrapper = mount(NotificationInstances, { props: { targetTenantId: 'fixture-tenant' }, global: { stubs } })
    await flushPromises()
    await wrapper
      .findAll('button')
      .find(button => button.text() === '配置企业微信群机器人')!
      .trigger('click')
    await flushPromises()
    expect(wrapper.find('[aria-label="服务账号标识（JSON）"]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('无法安全编辑')
    expect((wrapper.get('input[aria-label="Webhook 地址（保密）"]').element as HTMLInputElement).value).toBe('')
    const mode = wrapper.get('[role="switch"][aria-label^="模拟模式"]')
    expect(mode.attributes('aria-checked')).toBe('true')
    if (!simulate) {
      await mode.trigger('click')
      await wrapper
        .get('input[aria-label="Webhook 地址（保密）"]')
        .setValue('https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=fixture')
    }
    const expectedConfig = simulate
      ? { mock_mode: true }
      : { webhook: 'https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=fixture' }
    await wrapper
      .findAll('button')
      .find(button => button.text() === '校验配置')!
      .trigger('click')
    await flushPromises()
    expect(api.validateInstance).toHaveBeenCalledWith(
      {
        draft: { pluginRegistrationId: actualWeComPlugin.id, channel: 'im', config: expectedConfig }
      },
      'fixture-tenant'
    )
    expect(wrapper.text()).toContain('配置校验通过。')
    await wrapper
      .findAll('button')
      .find(button => button.text() === '保存')!
      .trigger('click')
    await flushPromises()
    expect(api.createInstance.mock.calls[0][0]).toMatchObject({
      channel: 'im',
      providerIdentity: {},
      config: simulate
        ? { mock_mode: true }
        : { webhook: 'https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=fixture' }
    })
    expect(Object.keys(api.createInstance.mock.calls[0][0].config)).toHaveLength(1)
    wrapper.unmount()
  })

  it('blocks an unreviewed WeCom oneOf without calling validation or saving APIs', async () => {
    testLocale.value = 'zh-cn'
    const unreviewed = structuredClone(actualWeComPlugin)
    unreviewed.manifest.configSchema.oneOf[0].required.push('mock_mode')
    api.listPlugins.mockResolvedValue({ data: { items: [unreviewed] } })
    api.listInstances.mockResolvedValue({ data: { items: [], total: 0 } })
    const wrapper = mount(NotificationInstances, { props: { targetTenantId: 'fixture-tenant' }, global: { stubs } })
    await flushPromises()
    await wrapper
      .findAll('button')
      .find(button => button.text() === '配置企业微信群机器人')!
      .trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('无法安全编辑这些配置字段：oneOf')
    await wrapper
      .findAll('button')
      .find(button => button.text() === '校验配置')!
      .trigger('click')
    await wrapper
      .findAll('button')
      .find(button => button.text() === '保存')!
      .trigger('click')
    await flushPromises()
    expect(api.validateInstance).not.toHaveBeenCalled()
    expect(api.createInstance).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('keeps ordinary users read-only', async () => {
    authState.userInfo.authority = 'TENANT_USER'
    authState.userInfo.roles = ['TENANT_USER']
    authState.userInfo.tenant_id = 'fixture-tenant'
    const wrapper = mount(NotificationInstances, { global: { stubs } })
    await flushPromises()
    const buttons = wrapper.findAll('button').map(b => b.text())
    for (const action of ['Create instance', 'Configure', 'Enable', 'Disable account', 'Send test', 'Remove'])
      expect(buttons).not.toContain(action)
    wrapper.unmount()
  })
  it('lets the platform disable an account after its plugin grant disappears', async () => {
    api.listPlugins.mockResolvedValue({ data: { items: [] } })
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const wrapper = mount(NotificationInstances, { props: { targetTenantId: 'fixture-tenant' }, global: { stubs } })
    await flushPromises()
    await wrapper
      .findAll('button')
      .find(button => button.text() === 'Disable account')!
      .trigger('click')
    await flushPromises()
    expect(api.updateInstance).toHaveBeenCalledWith(
      instance.id,
      { expectedVersion: 1, enabled: false },
      'fixture-idempotency-key',
      'fixture-tenant'
    )
    wrapper.unmount()
  })

  it('saves two successive channel edits without reloading the page', async () => {
    const wrapper = mount(NotificationInstances, { props: { targetTenantId: 'fixture-tenant' }, global: { stubs } })
    await flushPromises()
    for (const name of ['First change', 'Second change']) {
      await wrapper
        .findAll('button')
        .find(button => button.text() === 'Configure')!
        .trigger('click')
      await flushPromises()
      await wrapper.get('input[aria-label="Channel name"]').setValue(name)
      await wrapper
        .findAll('button')
        .find(button => button.text() === 'Save')!
        .trigger('click')
      await flushPromises()
      expect(api.updateInstance.mock.calls.at(-1)?.[1]).toMatchObject({ name })
    }
    expect(api.updateInstance).toHaveBeenCalledTimes(2)
    wrapper.unmount()
  })

  it('prepares the authorized App channel without asking for a provider identity', async () => {
    api.listPlugins.mockResolvedValue({
      data: {
        items: [
          {
            ...plugin,
            pluginId: 'thingspanel.unipush',
            manifest: {
              ...plugin.manifest,
              channels: ['im'],
              configSchema: { type: 'object', properties: {} },
              secretFields: []
            }
          }
        ]
      }
    })
    api.listInstances.mockResolvedValue({ data: { items: [], total: 0 } })
    const wrapper = mount(NotificationInstances, { props: { targetTenantId: 'fixture-tenant' }, global: { stubs } })
    await flushPromises()
    await wrapper
      .findAll('button')
      .find(button => button.text() === 'Set up App push')!
      .trigger('click')
    await flushPromises()
    expect((wrapper.get('input[aria-label="Channel name"]').element as HTMLInputElement).value).toBe('App push')
    expect(wrapper.find('[aria-label="Provider account identity (JSON)"]').exists()).toBe(false)
    await wrapper
      .findAll('button')
      .find(button => button.text() === 'Save')!
      .trigger('click')
    await flushPromises()
    expect(api.createInstance).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'App push', channel: 'im', config: {} }),
      'fixture-idempotency-key',
      'fixture-tenant'
    )
    wrapper.unmount()
  })
  it('validates configuration on the real form without saving or sending', async () => {
    const wrapper = mount(NotificationInstances, {
      props: { targetTenantId: 'fixture-tenant' },
      attachTo: document.body,
      global: { stubs }
    })
    await flushPromises()
    await wrapper
      .findAll('button')
      .find(button => button.text() === 'Create instance')!
      .trigger('click')
    await wrapper.findAll('input')[0].setValue('Fixture account')
    await wrapper.find('select').setValue('registration-1')
    await flushPromises()
    expect(wrapper.findAll('input')[0].attributes('aria-label')).toBe('Channel name')
    expect(wrapper.findAll('select')[0].attributes('aria-label')).toBe('Notification plugin')
    const pluginSelect = wrapper.findComponent(SelectStub)
    expect(pluginSelect.props('filterable')).toBe(true)
    expect(pluginSelect.props('inputProps')).toMatchObject({
      id: 'notification-instance-field-pluginRegistrationId',
      'aria-label': 'Notification plugin'
    })
    expect(wrapper.findAll('input')[1].attributes('aria-label')).toBe('host')
    await wrapper.findAll('input')[1].setValue('smtp.example.test')
    await wrapper
      .findAll('button')
      .find(button => button.text() === 'Validate configuration')!
      .trigger('click')
    await flushPromises()

    expect(api.validateInstance).toHaveBeenCalledWith(
      {
        draft: { pluginRegistrationId: 'registration-1', channel: 'email', config: { host: 'smtp.example.test' } }
      },
      'fixture-tenant'
    )
    expect(wrapper.text()).toContain('Configuration is valid.')
    expect(api.createInstance).not.toHaveBeenCalled()
    expect(api.testInstance).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('requires an explicit tenant selection and does not request tenant data for a platform session', async () => {
    authState.userInfo.tenant_id = ''
    authState.userInfo.authority = 'SYS_ADMIN'
    authState.userInfo.roles = ['SYS_ADMIN']
    const wrapper = mount(NotificationInstances, { global: { stubs } })
    await flushPromises()

    expect(wrapper.text()).toContain('Select a tenant first.')
    expect(wrapper.get('a[href="/management/user"]').text()).toBe('Open Tenant management')
    expect(wrapper.findAll('button').map(button => button.text())).not.toContain('Create instance')
    expect(api.listPlugins).not.toHaveBeenCalled()
    expect(api.listInstances).not.toHaveBeenCalled()
    expect(api.createInstance).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('associates the required config error with its control and focuses it', async () => {
    const wrapper = mount(NotificationInstances, {
      props: { targetTenantId: 'fixture-tenant' },
      attachTo: document.body,
      global: { stubs }
    })
    await flushPromises()
    await wrapper
      .findAll('button')
      .find(button => button.text() === 'Create instance')!
      .trigger('click')
    await wrapper.findAll('input')[0].setValue('Fixture account')
    await wrapper.find('select').setValue('registration-1')
    await flushPromises()
    const hostInput = wrapper.findAll('input')[1]
    await wrapper
      .findAll('button')
      .find(button => button.text() === 'Validate configuration')!
      .trigger('click')
    await flushPromises()

    expect(hostInput.attributes('aria-invalid')).toBe('true')
    const errorId = hostInput.attributes('aria-describedby')
    expect(errorId).toBe('notification-instance-field-host-error')
    expect(wrapper.get(`#${errorId}`).text()).toContain('This field is required.')
    expect(document.activeElement).toBe(document.getElementById('notification-instance-field-host'))
    expect(api.validateInstance).not.toHaveBeenCalled()
    expect(api.createInstance).not.toHaveBeenCalled()
    expect(api.testInstance).not.toHaveBeenCalled()
    await hostInput.setValue('smtp.example.test')
    await wrapper
      .findAll('button')
      .find(button => button.text() === 'Validate configuration')!
      .trigger('click')
    await flushPromises()
    expect(api.validateInstance).toHaveBeenCalledTimes(1)
    expect(hostInput.attributes('aria-invalid')).toBeUndefined()
    expect(wrapper.text()).toContain('Configuration is valid.')
    wrapper.unmount()
  })

  it('links a server validation reason to the matching config input and focuses it', async () => {
    api.validateInstance.mockResolvedValueOnce({
      data: { valid: false, errors: [{ field: 'config.host', reason: 'Host is not accepted.' }] }
    })
    const wrapper = mount(NotificationInstances, {
      props: { targetTenantId: 'fixture-tenant' },
      attachTo: document.body,
      global: { stubs }
    })
    await flushPromises()
    await wrapper
      .findAll('button')
      .find(button => button.text() === 'Create instance')!
      .trigger('click')
    await wrapper.findAll('input')[0].setValue('Fixture account')
    await wrapper.find('select').setValue('registration-1')
    await flushPromises()
    const hostInput = wrapper.findAll('input')[1]
    await hostInput.setValue('smtp.example.test')
    await wrapper
      .findAll('button')
      .find(button => button.text() === 'Validate configuration')!
      .trigger('click')
    await flushPromises()

    expect(hostInput.attributes('aria-invalid')).toBe('true')
    const errorId = hostInput.attributes('aria-describedby')
    expect(errorId).toBeDefined()
    expect(document.getElementById(errorId!)?.textContent).toContain('Host is not accepted.')
    expect(document.activeElement).toBe(document.getElementById('notification-instance-field-host'))
    expect(api.createInstance).not.toHaveBeenCalled()
    expect(api.testInstance).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('exposes boolean identity controls as disabled and ignores attempted updates', async () => {
    const identityPlugin = {
      ...plugin,
      manifest: {
        ...plugin.manifest,
        identityFields: ['host', 'ssl'],
        configSchema: {
          type: 'object',
          properties: {
            host: { type: 'string' },
            ssl: { type: 'boolean', title: 'SSL' }
          },
          required: ['host']
        }
      }
    }
    api.listPlugins.mockResolvedValue({ data: { items: [identityPlugin] } })
    api.getInstance.mockResolvedValue({
      data: {
        ...instance,
        config: { host: 'smtp.example.test', ssl: true }
      }
    })
    const wrapper = mount(NotificationInstances, {
      props: { targetTenantId: 'fixture-tenant' },
      attachTo: document.body,
      global: { stubs }
    })
    await flushPromises()
    await wrapper
      .findAll('button')
      .find(button => button.text() === 'Configure')!
      .trigger('click')
    await flushPromises()

    const sslSwitch = wrapper.get('[role="switch"]')
    expect(sslSwitch.attributes('disabled')).toBeDefined()
    expect(sslSwitch.attributes('aria-disabled')).toBe('true')
    await wrapper.findComponent(SwitchStub).vm.$emit('update:value', false)
    await flushPromises()
    expect(wrapper.get('[role="switch"]').attributes('aria-checked')).toBe('true')
    expect(api.updateInstance).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('clears the first plugin config and secret draft when a create form switches plugins', async () => {
    const consoleOutput: string[] = []
    ;(['debug', 'info', 'log', 'warn', 'error'] as const).forEach(method => {
      vi.spyOn(console, method).mockImplementation((...args) => {
        consoleOutput.push(args.map(String).join(' '))
      })
    })
    const firstPlugin = {
      ...plugin,
      manifest: {
        ...plugin.manifest,
        name: 'Fixture SMTP with secret',
        configSchema: {
          type: 'object',
          properties: { host: { type: 'string' }, password: { type: 'string' } },
          required: ['host', 'password']
        },
        secretFields: ['password']
      }
    }
    const secondPlugin = {
      ...plugin,
      id: 'registration-2',
      pluginId: 'fixture.chat',
      manifest: {
        ...plugin.manifest,
        name: 'Fixture chat',
        channels: ['im'],
        configSchema: {
          type: 'object',
          properties: { account: { type: 'string' }, token: { type: 'string' } },
          required: ['account', 'token']
        },
        secretFields: ['token']
      }
    }
    api.listPlugins.mockResolvedValue({ data: { items: [firstPlugin, secondPlugin] } })
    const wrapper = mount(NotificationInstances, { props: { targetTenantId: 'fixture-tenant' }, global: { stubs } })
    await flushPromises()
    await wrapper
      .findAll('button')
      .find(button => button.text() === 'Create instance')!
      .trigger('click')
    await wrapper.findAll('input')[0].setValue('Fixture account')

    const pluginSelect = wrapper.findAll('select')[0]
    await pluginSelect.setValue('registration-1')
    await flushPromises()
    await wrapper.findAll('input')[1].setValue('smtp.private.example.test')
    await wrapper.findAll('input')[2].setValue('sentinel-first-plugin-secret')
    expect(wrapper.findAll('input').map(input => (input.element as HTMLInputElement).value)).toContain(
      'sentinel-first-plugin-secret'
    )

    await pluginSelect.setValue('registration-2')
    await flushPromises()
    const switchedInputs = wrapper.findAll('input').map(input => (input.element as HTMLInputElement).value)
    expect(switchedInputs).not.toContain('smtp.private.example.test')
    expect(switchedInputs).not.toContain('sentinel-first-plugin-secret')
    expect(wrapper.text()).not.toContain('sentinel-first-plugin-secret')
    await wrapper.findAll('input')[1].setValue('fixture-chat-account')
    await wrapper.findAll('input')[2].setValue('sentinel-second-plugin-secret')
    await wrapper
      .findAll('button')
      .find(button => button.text() === 'Save')!
      .trigger('click')
    await flushPromises()

    expect(api.createInstance).toHaveBeenCalledTimes(1)
    const body = api.createInstance.mock.calls[0][0]
    expect(body).toMatchObject({
      pluginRegistrationId: 'registration-2',
      config: { account: 'fixture-chat-account', token: 'sentinel-second-plugin-secret' }
    })
    expect(body.config).not.toHaveProperty('host')
    expect(body.config).not.toHaveProperty('password')
    expect(api.testInstance).not.toHaveBeenCalled()
    expect(consoleOutput.join('\n')).not.toContain('sentinel-first-plugin-secret')
    expect(consoleOutput.join('\n')).not.toContain('sentinel-second-plugin-secret')
    wrapper.unmount()
  })

  it('keeps one stable test body and key across rapid confirmation clicks', async () => {
    authState.userInfo.authority = 'TENANT_ADMIN'
    authState.userInfo.roles = ['TENANT_ADMIN']
    authState.userInfo.tenant_id = 'fixture-tenant'
    let release!: () => void
    let logicalSendCount = 0
    const seen = new Map<string, string>()
    api.testInstance.mockImplementation((_id, body, key) => {
      const serialized = JSON.stringify(body)
      if (!seen.has(key)) {
        seen.set(key, serialized)
        logicalSendCount += 1
      } else {
        expect(seen.get(key)).toBe(serialized)
      }
      return new Promise(resolve => {
        release = () => resolve({ data: { notificationId: 'notification-accepted-1' } })
      })
    })
    const wrapper = mount(NotificationInstances, { props: { targetTenantId: 'fixture-tenant' }, global: { stubs } })
    await flushPromises()
    await wrapper
      .findAll('button')
      .find(button => button.text() === 'Send test')!
      .trigger('click')
    await wrapper.findAll('input')[0].setValue('ops@example.test')
    await wrapper.findAll('input')[2].setValue('fixture notification')
    const confirm = wrapper.findAll('button').find(button => button.text() === 'Confirm and submit once')!
    await confirm.trigger('click')
    await confirm.trigger('click')

    expect(api.testInstance).toHaveBeenCalledTimes(2)
    expect(api.testInstance.mock.calls[0]).toEqual(api.testInstance.mock.calls[1])
    expect(api.testInstance.mock.calls[0][2]).toBe('fixture-idempotency-key')
    expect(logicalSendCount).toBe(1)
    release()
    await flushPromises()
    expect(wrapper.text()).toContain('Accepted and processing.')
    expect(api.getNotification).toHaveBeenCalledWith('notification-accepted-1')
    wrapper.unmount()
  })

  it('filters tenant accounts and distinguishes authorization, empty, disabled and available states', async () => {
    authState.userInfo.authority = 'TENANT_ADMIN'
    authState.userInfo.roles = ['TENANT_ADMIN']
    authState.userInfo.tenant_id = 'fixture-tenant'
    api.listInstances.mockResolvedValueOnce({
      data: { items: [{ ...instance, config: { password: 'SECRET_FIXTURE' } }], total: 1 }
    })
    const wrapper = mount(NotificationInstances, { global: { stubs } })
    await flushPromises()
    expect(wrapper.text()).toContain('Enabled')
    expect(wrapper.html()).not.toContain('SECRET_FIXTURE')
    async function select(label: string) {
      await wrapper
        .findAll('button')
        .find(button => button.text() === label)!
        .trigger('click')
      await flushPromises()
    }
    api.listInstances.mockResolvedValue({ data: { items: [], total: 0 } })
    await select('SMS')
    expect(api.listInstances).toHaveBeenLastCalledWith(expect.objectContaining({ channel: 'sms', page: 1 }), undefined)
    expect(wrapper.text()).toContain('No available plugins')
    await select('Email')
    expect(wrapper.text()).toContain('No channels yet')
    api.listInstances.mockResolvedValueOnce({ data: { items: [{ ...instance, enabled: false }], total: 1 } })
    await select('Refresh')
    expect(wrapper.text()).toContain('Disabled')
    expect(wrapper.findAll('button').find(button => button.text() === 'Send test')!.element.disabled).toBe(true)
    api.listInstances.mockRejectedValueOnce(new Error('offline'))
    await select('Refresh')
    expect(wrapper.text()).toContain('offline')
    expect(wrapper.text()).not.toContain('No available plugins')
    expect(wrapper.text()).not.toContain('No channels yet')
    wrapper.unmount()
  })

  it('allows tenant admins to manage only their own channels even with a forged target prop', async () => {
    authState.userInfo.authority = 'TENANT_ADMIN'
    authState.userInfo.roles = ['TENANT_ADMIN']
    authState.userInfo.tenant_id = 'fixture-tenant'
    const wrapper = mount(NotificationInstances, { props: { targetTenantId: 'another-tenant' }, global: { stubs } })
    await flushPromises()
    expect(api.listInstances).toHaveBeenCalledWith(expect.objectContaining({ page: 1 }), undefined)
    const buttons = wrapper.findAll('button').map(button => button.text())
    expect(buttons).toContain('Send test')
    expect(buttons).toContain('Create instance')
    expect(buttons).toContain('Configure')
    expect(api.getInstance).not.toHaveBeenCalled()
    expect(api.createInstance).not.toHaveBeenCalled()
    expect(api.updateInstance).not.toHaveBeenCalled()
    expect(api.validateInstance).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('discards an old tenant account response when the administrator switches tenants', async () => {
    const unrelatedSessionCleanup = vi.fn()
    const unregister = registerNotificationSessionCleanup(unrelatedSessionCleanup)
    // eslint-disable-next-line no-unused-vars
    let resolveOld!: (value: unknown) => void
    api.getInstance.mockReturnValueOnce(
      new Promise(resolve => {
        resolveOld = resolve
      })
    )
    const wrapper = mount(NotificationInstances, { props: { targetTenantId: 'fixture-tenant' }, global: { stubs } })
    await flushPromises()
    await wrapper
      .findAll('button')
      .find(button => button.text() === 'Configure')!
      .trigger('click')
    await wrapper.setProps({ targetTenantId: 'second-tenant' })
    await flushPromises()
    resolveOld({ data: { ...instance, name: 'old-tenant-account' } })
    await flushPromises()
    expect(wrapper.find('.qa-modal').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('old-tenant-account')
    expect(api.listInstances.mock.calls.at(-1)?.[1]).toBe('second-tenant')
    expect(authState.userInfo.tenant_id).toBe('')
    expect(api.updateInstance).not.toHaveBeenCalled()
    expect(api.testInstance).not.toHaveBeenCalled()
    expect(unrelatedSessionCleanup).not.toHaveBeenCalled()
    unregister()
    wrapper.unmount()
  })

  it('clears a tenant immediately and ignores a late list when switching or deselecting the target', async () => {
    let finishA!: (value: unknown) => void
    api.listInstances.mockReturnValueOnce(
      new Promise(resolve => {
        finishA = resolve
      })
    )
    api.listInstances.mockResolvedValueOnce({ data: { items: [{ ...instance, name: 'Tenant B channel' }], total: 1 } })
    const wrapper = mount(NotificationInstances, { props: { targetTenantId: 'tenant-a' }, global: { stubs } })
    await wrapper.setProps({ targetTenantId: 'tenant-b' })
    await flushPromises()
    expect(wrapper.text()).toContain('Tenant B channel')
    finishA({ data: { items: [{ ...instance, name: 'Tenant A channel' }], total: 1 } })
    await flushPromises()
    expect(wrapper.text()).not.toContain('Tenant A channel')
    await wrapper.setProps({ targetTenantId: undefined })
    expect(wrapper.text()).not.toContain('Tenant B channel')
    expect(wrapper.find('.qa-modal').exists()).toBe(false)
    expect(api.listInstances.mock.calls.map(call => call[1])).toEqual(['tenant-a', 'tenant-b'])
    wrapper.unmount()
  })

  it('renders an unknown account enum mode and secret token without vendor branches', async () => {
    const generic = {
      ...plugin,
      pluginId: 'unknown.robot',
      manifest: {
        ...plugin.manifest,
        name: 'Unknown Robot',
        configSchema: {
          type: 'object',
          properties: {
            mode: { type: 'string', enum: ['simulate', 'real'], default: 'simulate' },
            token: { type: 'string' }
          },
          required: ['mode', 'token']
        },
        secretFields: ['token'],
        identityFields: []
      }
    }
    api.listPlugins.mockResolvedValue({ data: { items: [generic] } })
    api.listInstances.mockResolvedValue({ data: { items: [], total: 0 } })
    const wrapper = mount(NotificationInstances, { props: { targetTenantId: 'fixture-tenant' }, global: { stubs } })
    await flushPromises()
    await wrapper
      .findAll('button')
      .find(button => button.text() === 'Set up Unknown Robot')!
      .trigger('click')
    await flushPromises()
    expect(wrapper.text()).not.toContain('cannot be edited safely')
    expect(
      wrapper.findAllComponents(SelectStub).some(select => JSON.stringify(select.props('options')).includes('simulate'))
    ).toBe(true)
    await wrapper.get('input[aria-label="token"]').setValue('test-secret')
    expect((wrapper.get('input[aria-label="token"]').element as HTMLInputElement).value).toBe('test-secret')
    wrapper.unmount()
  })

  it('offers a registered third-party plugin by name and opens its channel form', async () => {
    api.listInstances.mockResolvedValue({ data: { items: [], total: 0 } })
    const wrapper = mount(NotificationInstances, { props: { targetTenantId: 'fixture-tenant' }, global: { stubs } })
    await flushPromises()
    await wrapper
      .findAll('button')
      .find(button => button.text() === 'Set up Fixture SMTP')!
      .trigger('click')
    await flushPromises()
    expect((wrapper.get('input[aria-label="Channel name"]').element as HTMLInputElement).value).toBe('Fixture SMTP')
    wrapper.unmount()
  })

  it('distinguishes a failed list request from an empty tenant and recovers on refresh', async () => {
    api.listInstances.mockRejectedValueOnce(new Error('notification request failed'))
    const wrapper = mount(NotificationInstances, { props: { targetTenantId: 'fixture-tenant' }, global: { stubs } })
    await flushPromises()
    expect(wrapper.text()).toContain('Could not load notification channels. Refresh to retry.')
    expect(wrapper.text()).not.toContain('notification request failed')
    await wrapper
      .findAll('button')
      .find(button => button.text() === 'Refresh')!
      .trigger('click')
    await flushPromises()
    expect(wrapper.text()).not.toContain('Could not load notification channels.')
    wrapper.unmount()
  })

  it('shows a configuration failure in the page without issuing notification mutations', async () => {
    api.listPlugins.mockRejectedValueOnce(new NotificationClientError('Notification API is not configured.', null))
    const wrapper = mount(NotificationInstances, { props: { targetTenantId: 'fixture-tenant' }, global: { stubs } })
    await flushPromises()
    expect(wrapper.text()).toContain('Notification API is not configured.')
    expect(api.validateInstance).not.toHaveBeenCalled()
    expect(api.createInstance).not.toHaveBeenCalled()
    expect(api.testInstance).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it.each([
    [401, 'Session expired. Sign in again.'],
    [403, 'You do not have permission to manage notification instances.']
  ])('shows the server authorization message for HTTP %s without a mutation', async (_status, message) => {
    api.listPlugins.mockRejectedValueOnce(Object.assign(new Error(message), { httpStatus: _status }))
    const wrapper = mount(NotificationInstances, { props: { targetTenantId: 'fixture-tenant' }, global: { stubs } })
    await flushPromises()
    expect(wrapper.text()).toContain(message)
    expect(api.createInstance).not.toHaveBeenCalled()
    expect(api.updateInstance).not.toHaveBeenCalled()
    expect(api.testInstance).not.toHaveBeenCalled()
    wrapper.unmount()
  })
})
