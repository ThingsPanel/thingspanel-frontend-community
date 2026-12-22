import { cacheNotificationCatalog } from '@/service/api/notification-kit'
import { defineComponent, Fragment, h } from 'vue'
import type { VNodeChild } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NotificationClientError } from '@/service/api/notification-v2'
import { peopleApi } from '@/views/notification-live/people-api'
import NotificationGroups from '@/views/alarm/notification-group/NotificationGroups.vue'

const { api, getDefault, putDefault, getUserListMock, getPublishStatusMock, publishNativeGroupMock, authState } =
  vi.hoisted(() => ({
    api: {
      listGroups: vi.fn(),
      listInstances: vi.fn(),
      listCatalog: vi.fn(),
      listPlugins: vi.fn(),
      getGroup: vi.fn(),
      createGroup: vi.fn(),
      updateGroup: vi.fn(),
      testInstance: vi.fn(),
      createIdempotencyKey: vi.fn(() => 'fixture-idempotency-key')
    },
    getDefault: vi.fn(),
    putDefault: vi.fn(),
    getUserListMock: vi.fn(),
    getPublishStatusMock: vi.fn(),
    publishNativeGroupMock: vi.fn(),
    authState: {
      token: 'fixture-session',
      userInfo: {
        id: 'fixture-user',
        userId: 'fixture-user',
        tenant_id: 'fixture-tenant',
        authority: 'TENANT_ADMIN',
        roles: ['TENANT_ADMIN']
      }
    }
  }))

vi.mock('@/service/api/notification-v2', async importOriginal => {
  const original = await importOriginal<typeof import('@/service/api/notification-v2')>()
  return { ...original, notificationV2: api }
})
vi.mock('@/views/notification-live/people-api', () => ({ peopleApi: { groups: vi.fn() } }))
vi.mock('@/service/api/notification', () => ({
  getNotificationDefaultPolicy: getDefault,
  putNotificationDefaultPolicy: putDefault,
  getUserList: getUserListMock,
  getNativeNotificationGroupPublishStatus: getPublishStatusMock,
  publishNativeNotificationGroup: publishNativeGroupMock
}))
vi.mock('@/store/modules/auth', async () => {
  const { reactive: makeReactive } = await import('vue')
  const state = makeReactive(authState)
  return { useAuthStore: () => state }
})
vi.mock('vue-i18n', () => ({ useI18n: () => ({ locale: { value: 'en-us' } }) }))
vi.mock('naive-ui', async () => {
  const { defineComponent: define, h: createElement } = await import('vue')
  return {
    NTag: define({
      setup(_, { slots }) {
        return () => createElement('span', slots.default?.())
      }
    }),
    NSwitch: define({
      name: 'NSwitch',
      props: ['value', 'disabled'],
      emits: ['updateValue'],
      setup(props, { emit }) {
        return () =>
          createElement('button', {
            role: 'switch',
            disabled: props.disabled,
            onClick: () => emit('updateValue', !props.value)
          })
      }
    }),
    NButton: define({
      name: 'NButton',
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
      name: 'NSpace',
      setup(_, { slots }) {
        return () => createElement('div', slots.default?.())
      }
    })
  }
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

const SelectStub = defineComponent({
  name: 'NSelect',
  props: {
    value: null,
    options: null,
    disabled: null,
    loading: null,
    inputProps: null,
    filterable: { type: Boolean, default: false }
  },
  emits: ['update:value', 'search', 'focus'],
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
          onChange: (event: Event) => emit('update:value', (event.target as HTMLSelectElement).value),
          onFocus: () => emit('focus')
        },
        [
          h('option', { value: '' }, ''),
          ...((props.options || []) as Array<{ label: string; value: string; disabled?: boolean }>).map(option =>
            h('option', { value: option.value, disabled: option.disabled }, option.label)
          )
        ]
      )
  }
})

const InputStub = defineComponent({
  name: 'NInput',
  props: ['value', 'disabled', 'type', 'inputProps'],
  emits: ['update:value'],
  setup(props, { emit, attrs }) {
    return () =>
      h('input', {
        ...attrs,
        ...((props.inputProps || {}) as Record<string, unknown>),
        value: props.value ?? '',
        disabled: props.disabled,
        onInput: (event: Event) => emit('update:value', (event.target as HTMLInputElement).value)
      })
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

const FormItemStub = defineComponent({
  name: 'NFormItem',
  props: ['label'],
  setup(props, { slots }) {
    return () => h('label', [h('span', String(props.label)), ...(slots.default?.() || [])])
  }
})

const ModalStub = defineComponent({
  name: 'NModal',
  props: ['show'],
  emits: ['update:show', 'after-leave'],
  setup(props, { slots }) {
    return () => (props.show ? h('div', { class: 'qa-modal' }, [slots.default?.(), slots.footer?.()]) : null)
  }
})

const CardStub = defineComponent({
  inheritAttrs: true,
  setup(_, { attrs, slots }) {
    return () => h('div', { ...attrs, class: ['qa-card', attrs.class] }, slots.default?.())
  }
})

const SlotStub = defineComponent({
  inheritAttrs: true,
  setup(_, { slots }) {
    return () => h('div', slots.default?.())
  }
})

const stubs = {
  NButton: ButtonStub,
  NSpace: SlotStub,
  NSelect: SelectStub,
  NInput: InputStub,
  NDataTable: DataTableStub,
  NFormItem: FormItemStub,
  NModal: ModalStub,
  NCard: CardStub,
  NForm: SlotStub,
  NDivider: SlotStub,
  NAlert: SlotStub,
  NRadioGroup: SlotStub,
  NRadio: SlotStub,
  NInputNumber: SlotStub,
  NDatePicker: SlotStub,
  NPagination: SlotStub
}

function installTsxShim() {
  ;(globalThis as { React?: unknown }).React = {
    Fragment,
    createElement: (
      type: Parameters<typeof h>[0] | typeof Fragment,
      props: Parameters<typeof h>[1],
      ...children: unknown[]
    ) =>
      type === Fragment || typeof type === 'string'
        ? h(type as string, props, children.flat(Infinity) as never)
        : h(type as Parameters<typeof h>[0], props, () => children)
  }
}

describe('notification group page failure and conflict flow', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_NOTIFICATION_API_BASE_URL', 'https://encore.example.test')
    api.listGroups.mockReset().mockResolvedValue({ data: { items: [], total: 0 } })
    api.listInstances
      .mockReset()
      .mockResolvedValue({ data: { items: [{ id: 'email-1', name: 'Email', channel: 'email', enabled: true }] } })
    api.listCatalog.mockReset().mockResolvedValue({ data: { items: [] } })
    api.listPlugins.mockReset().mockResolvedValue({ data: { items: [] } })
    api.getGroup.mockReset()
    api.createGroup.mockReset()
    api.updateGroup.mockReset()
    api.createIdempotencyKey.mockReturnValue('fixture-idempotency-key')
    getUserListMock.mockReset()
    getPublishStatusMock.mockReset().mockResolvedValue({ published: false, routeVersion: 0 })
    publishNativeGroupMock.mockReset()
    getDefault.mockReset().mockResolvedValue({ data: { version: 1, selected: null, availablePolicies: [] } })
    putDefault.mockReset()
    authState.token = 'fixture-session'
    authState.userInfo.tenant_id = 'fixture-tenant'
    installTsxShim()
  })

  it('recovers from the gateway HTML 404 during restart without retrying writes', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    api.listGroups.mockRejectedValueOnce(new NotificationClientError('Request failed with status code 404', 404))
    const wrapper = mount(NotificationGroups, { global: { stubs } })
    try {
      await flushPromises()
      expect(wrapper.text()).toContain('Reconnecting')
      expect(wrapper.text()).not.toContain('status code 404')
      await vi.advanceTimersByTimeAsync(2000)
      await flushPromises()
      expect(api.listGroups).toHaveBeenCalledTimes(2)
      expect(wrapper.text()).not.toContain('Reconnecting')
      expect(api.createGroup).not.toHaveBeenCalled()
      expect(api.updateGroup).not.toHaveBeenCalled()
    } finally {
      wrapper.unmount()
      vi.useRealTimers()
    }
  })

  it('stops retrying if the policy view is closed and preserves specific domain failures', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      api.listPlugins.mockRejectedValueOnce(new NotificationClientError('Bad gateway', 502))
      const wrapper = mount(NotificationGroups, { global: { stubs } })
      await flushPromises()
      wrapper.unmount()
      await vi.advanceTimersByTimeAsync(20000)
      expect(api.listGroups).toHaveBeenCalledTimes(1)
      api.listGroups.mockRejectedValueOnce(new NotificationClientError('Group missing', 404, 'group_not_found'))
      const next = mount(NotificationGroups, { global: { stubs } })
      await flushPromises()
      expect(next.text()).toContain('Group missing')
      expect(next.text()).not.toContain('Reconnecting')
      next.unmount()
    } finally {
      vi.useRealTimers()
    }
  })

  it.each([
    ['thingspanel.smtp', 0],
    ['fixture.robot', 1]
  ] as const)('requests installation metadata only for a generic plugin (%s)', async (pluginId, count) => {
    api.listPlugins.mockResolvedValue({ data: { items: [{ pluginId, manifest: { channels: [] } }] } })
    const wrapper = mount(NotificationGroups, { global: { stubs } })
    await flushPromises()
    expect(api.listCatalog).toHaveBeenCalledTimes(count)
    wrapper.unmount()
  })

  it.each(['published', 'stopped', 'unpublished'])(
    'saves once with the observed publication state (%s)',
    async status => {
      const group = {
        id: 'publish-group',
        name: 'Alarm policy',
        enabled: true,
        revision: 2,
        version: 2,
        migrationState: 'native',
        bindings: [
          {
            bindingId: 'binding-1',
            instanceId: 'email-1',
            recipientSource: { kind: 'literal', recipient: { kind: 'email', address: 'test@example.test' } },
            contentBinding: { kind: 'text', title: 'Alarm', text: 'Device alarm' }
          }
        ]
      }
      api.listGroups.mockResolvedValue({ data: { items: [group], total: 1 } })
      api.getGroup.mockResolvedValue({ data: group })
      api.updateGroup.mockResolvedValue({ data: group })
      getPublishStatusMock.mockResolvedValue({
        status,
        published: status === 'published',
        routeVersion: 7,
        effectiveGroupRevision: 2,
        ready: true
      })
      const wrapper = mount(NotificationGroups, { global: { stubs } })
      await flushPromises()
      await wrapper
        .findAll('button')
        .find(button => button.text() === 'Edit')!
        .trigger('click')
      await flushPromises()
      await wrapper
        .findAll('button')
        .find(button => button.text() === 'Save')!
        .trigger('click')
      await flushPromises()
      expect(api.updateGroup).toHaveBeenCalledTimes(1)
      expect(api.updateGroup.mock.calls[0][1]).toMatchObject({
        expectedVersion: 2,
        expectedRouteVersion: 7,
        enabled: status !== 'stopped'
      })
      expect(publishNativeGroupMock).not.toHaveBeenCalled()
      expect(api.testInstance).not.toHaveBeenCalled()
      expect(wrapper.text()).toContain('Policy saved.')
      wrapper.unmount()
    }
  )

  it('sets, reads back and clears only a ready alarm-compatible default', async () => {
    const row = {
      id: 'alarm',
      name: 'Alarm',
      revision: 1,
      version: 1,
      enabled: true,
      migrationState: 'native',
      bindings: []
    }
    const direct = { ...row, id: 'direct', name: 'Direct' }
    const unavailable = { ...row, id: 'blocked', name: 'Warehouse' }
    api.listGroups.mockResolvedValue({ data: { items: [row, direct, unavailable], total: 3 } })
    const availablePolicies = [row, direct, unavailable].map(r => ({
      nativeGroupId: r.id,
      eventType: r.id === 'direct' ? 'direct' : 'alarm',
      ready: r !== unavailable,
      published: true,
      effectiveGroupRevision: 1,
      routeVersion: 1
    }))
    getPublishStatusMock.mockImplementation(async id => availablePolicies.find(p => p.nativeGroupId === id))
    getDefault
      .mockResolvedValueOnce({ data: { version: 3, selected: null, availablePolicies } })
      .mockResolvedValueOnce({ data: { version: 4, selected: availablePolicies[0], availablePolicies } })
      .mockResolvedValue({ data: { version: 5, selected: null, availablePolicies } })
    const wrapper = mount(NotificationGroups, { global: { stubs } })
    await flushPromises()
    const buttons = (label: string) => wrapper.findAll('button').filter(b => b.text() === label)
    expect(buttons('Set as default')).toHaveLength(1)
    expect(wrapper.text()).toContain('Unavailable')
    expect(wrapper.get('a[href="/notification-center/channels"]').text()).toBe('Check channels')
    await buttons('Set as default')[0].trigger('click')
    await flushPromises()
    expect(putDefault.mock.calls[0][0]).toEqual({ nativeGroupId: 'alarm', expectedVersion: 3 })
    expect(buttons('Clear default')).toHaveLength(1)
    await buttons('Clear default')[0].trigger('click')
    await flushPromises()
    expect(putDefault.mock.calls[1][0]).toEqual({ nativeGroupId: '', expectedVersion: 4 })
    expect(buttons('Clear default')).toHaveLength(0)
    expect(api.testInstance).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('keeps the unavailable default visible and never retries a conflicting change', async () => {
    getDefault.mockResolvedValue({
      data: { version: 4, selected: { nativeGroupId: 'gone', ready: false }, availablePolicies: [] }
    })
    putDefault.mockRejectedValue({ status: 409 })
    const wrapper = mount(NotificationGroups, { global: { stubs } })
    await flushPromises()
    expect(wrapper.text()).toContain('The default is unavailable')
    await wrapper
      .findAll('button')
      .find(b => b.text() === 'Clear default')!
      .trigger('click')
    await flushPromises()
    expect(putDefault).toHaveBeenCalledTimes(1)
    expect(getDefault).toHaveBeenCalledTimes(2)
    expect(wrapper.text()).toContain('Policy changed')
    expect(wrapper.text()).not.toContain('Retry same request')
    wrapper.unmount()
  })

  it('enables an inactive configuration with the expected configuration and publication versions', async () => {
    const row = {
      id: 'inactive',
      name: 'Mail',
      version: 4,
      revision: 4,
      migrationState: 'native',
      enabled: false,
      bindings: [
        {
          bindingId: 'a',
          instanceId: 'email-1',
          recipientSource: { kind: 'literal' },
          contentBinding: { kind: 'text' }
        }
      ]
    }
    api.listGroups.mockResolvedValue({ data: { items: [row], total: 1 } })
    getPublishStatusMock.mockResolvedValue({ published: false, status: 'stopped', routeVersion: 2 })
    const wrapper = mount(NotificationGroups, { global: { stubs } })
    await flushPromises()
    await wrapper.get('[role=switch]').trigger('click')
    await flushPromises()
    expect(api.updateGroup).toHaveBeenCalledWith(
      'inactive',
      { name: 'Mail', bindings: row.bindings, enabled: true, expectedVersion: 4, expectedRouteVersion: 2 },
      expect.any(String)
    )
    expect(publishNativeGroupMock).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('uses email only for SMTP and submits original text or a customized message with translated tokens', async () => {
    const wrapper = mount(NotificationGroups, { attachTo: document.body, global: { stubs } })
    await flushPromises()
    const click = (name: string) =>
      wrapper
        .findAll('button')
        .find(b => b.text() === name)!
        .trigger('click')
    await click('Create custom policy')
    await wrapper.get('#notification-group-name').setValue('Mail')
    await wrapper.get('select').setValue('email-1')
    expect(wrapper.text()).toContain('Recipient email')
    expect(wrapper.text()).not.toMatch(/Provider template|Recipient kind|Contact field|Locale|JSON/)
    const field = wrapper.get('[id$="-recipient-address"]')
    await field.setValue('13800000000')
    await click('Save')
    expect(api.createGroup).not.toHaveBeenCalled()
    await field.setValue('test@example.test')
    await wrapper.get('input[value="custom"]').setValue(true)
    await wrapper.get('[id$="-title"]').setValue('Alert')
    await wrapper.get('[id$="-text"]').setValue('Now: ')
    await click('Message body')
    expect(wrapper.get('.policy-preview').text()).toContain('Now: {{Message body}}')
    await wrapper.get('input[value="original"]').setValue(true)
    await wrapper.get('input[value="custom"]').setValue(true)
    await click('Save')
    await flushPromises()
    expect(api.createGroup.mock.calls[0][0].bindings[0]).toMatchObject({
      recipientSource: { kind: 'literal', recipient: { kind: 'email', address: 'test@example.test' } },
      contentBinding: { kind: 'text', title: 'Alert', text: 'Now: {{text}}' }
    })
    expect(api.testInstance).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('loads and edits a group recipient without changing the group or pinning a template version', async () => {
    const group = {
      id: 'policy',
      name: 'Team alert',
      enabled: true,
      version: 2,
      revision: 1,
      migrationState: 'native',
      bindings: [
        {
          bindingId: 'send',
          instanceId: 'email-1',
          recipientSource: { kind: 'recipientGroup', recipientGroupId: 'ops' },
          contentBinding: { kind: 'text', title: '{{subject}}', text: '{{text}}' }
        }
      ]
    }
    const ops = { id: 'ops', name: 'Operations', version: 1, reachable: { email: 1, sms: 0 }, missing: [], members: [] }
    vi.mocked(peopleApi.groups).mockResolvedValue({ items: [ops], total: 1 })
    api.listGroups.mockResolvedValue({ data: { items: [group], total: 1 } })
    api.getGroup.mockResolvedValue({ data: group })
    const wrapper = mount(NotificationGroups, { global: { stubs } })
    const click = (name: string) =>
      wrapper
        .findAll('button')
        .find(b => b.text() === name)!
        .trigger('click')
    await flushPromises()
    await click('Edit')
    await flushPromises()
    expect(wrapper.get<HTMLSelectElement>('select[id$="-recipient-group"]').element.value).toBe('ops')
    expect(wrapper.text()).toContain('Operations')
    expect(wrapper.find('[id$="-recipient-address"]').exists()).toBe(false)
    await wrapper.get('input[value="literal"]').setValue(true)
    await wrapper.get('input[value="recipientGroup"]').setValue(true)
    await click('Save')
    expect(api.updateGroup).not.toHaveBeenCalled()
    await wrapper.get('select[id$="-recipient-group"]').setValue('ops')
    await click('Save')
    await flushPromises()
    expect(api.updateGroup.mock.calls[0][1].bindings).toEqual(group.bindings)
    wrapper.unmount()
  })

  it('switches from email to SMS without retaining an address and maps a pasted template without sending its text', async () => {
    api.listInstances.mockResolvedValue({
      data: {
        items: [
          { id: 'email-1', channel: 'email', enabled: true, name: 'Email' },
          {
            id: 'sms',
            channel: 'sms',
            enabled: true,
            name: 'SMS',
            pluginRegistrationId: 'ali',
            config: { template_allowlist: ['SMS_1', 'SMS_2'] }
          }
        ]
      }
    })
    api.listPlugins.mockResolvedValue({
      data: {
        items: [{ id: 'ali', pluginId: 'thingspanel.aliyunsms', manifest: { name: 'SMS', contentModes: ['template'] } }]
      }
    })
    const wrapper = mount(NotificationGroups, { global: { stubs } })
    const click = (name: string) =>
      wrapper
        .findAll('button')
        .find(b => b.text().startsWith(name))!
        .trigger('click')
    await flushPromises()
    await click('Create custom policy')
    await wrapper.get('#notification-group-name').setValue('SMS')
    const account = wrapper.get('select')
    await account.setValue('email-1')
    await wrapper.get('[id$="-recipient-address"]').setValue('test@example.test')
    await account.setValue('sms')
    const phone = wrapper.get<HTMLInputElement>('[id$="-recipient-address"]')
    expect(phone.element.value).toBe('')
    expect(phone.attributes('aria-label')).toBe('Recipient phone')
    await phone.setValue('13900000000')
    await wrapper.get('select[id$="-template-id"]').setValue('SMS_2')
    await wrapper.get('details.sample input').setValue('Value: ${event}, again: ${event}')
    await click('Add detected variables')
    await click('Save')
    expect(api.createGroup).not.toHaveBeenCalled()
    await wrapper.get('select[aria-label="Source 1"]').setValue('text')
    expect(wrapper.get('.sample-output').text()).toContain('Water reached 31')
    await click('Add variable')
    await wrapper.get('input[aria-label="Variable name 2"]').setValue('event')
    await wrapper.get('select[aria-label="Source 2"]').setValue('subject')
    await click('Save')
    expect(api.createGroup).not.toHaveBeenCalled()
    await wrapper.get('input[aria-label="Variable name 2"]').setValue('title')
    await click('Save')
    await flushPromises()
    const payload = api.createGroup.mock.calls[0][0]
    expect(payload.bindings[0]).toMatchObject({
      recipientSource: { kind: 'literal', recipient: { kind: 'phone', address: '13900000000' } },
      contentBinding: {
        kind: 'template',
        templateId: 'SMS_2',
        locale: '',
        paramsMapping: { event: 'text', title: 'subject' }
      }
    })
    expect(JSON.stringify(payload)).not.toContain('again')
    expect(api.testInstance).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('groups members for editing and preserves each binding identity when saved', async () => {
    const group = {
      id: 'multi',
      name: 'Team alerts',
      enabled: true,
      revision: 1,
      version: 1,
      migrationState: 'native',
      bindings: ['one', 'two'].map(id => ({
        bindingId: `binding-${id}`,
        instanceId: 'email-1',
        recipientSource: { kind: 'member', userId: id, contactField: 'email' },
        contentBinding: { kind: 'text', title: 'Alarm', text: 'Device alarm' }
      }))
    }
    api.listGroups.mockResolvedValue({ data: { items: [group], total: 1 } })
    api.getGroup.mockResolvedValue({ data: group })
    api.updateGroup.mockResolvedValue({ data: group })
    getUserListMock.mockResolvedValue({ data: { list: [] } })
    const wrapper = mount(NotificationGroups, { global: { stubs } })
    await flushPromises()
    await wrapper
      .findAll('button')
      .find(button => button.text() === 'Edit')!
      .trigger('click')
    await flushPromises()
    const member = wrapper.findAllComponents(SelectStub).find(select => select.attributes('aria-label') === 'Member')!
    expect(member.props('value')).toEqual(['one', 'two'])
    await wrapper
      .findAll('button')
      .find(button => button.text() === 'Save')!
      .trigger('click')
    await flushPromises()
    expect(api.updateGroup.mock.calls[0][1].bindings).toEqual(group.bindings)
    wrapper.unmount()
  })

  it('edits legacy Alibaba SMS with an empty locale and only saves approved templates', async () => {
    const group = {
      id: 'sms',
      name: 'SMS',
      enabled: true,
      revision: 1,
      version: 1,
      migrationState: 'native',
      bindings: [
        {
          bindingId: 'sms-item',
          instanceId: 'sms-1',
          recipientSource: { kind: 'literal', recipient: { kind: 'phone', address: '13800000000' } },
          contentBinding: {
            kind: 'template',
            templateId: 'SMS_1234',
            locale: 'zh-CN',
            paramsMapping: { event: 'subject' }
          }
        }
      ]
    }
    api.listGroups.mockResolvedValue({ data: { items: [group], total: 1 } })
    api.getGroup.mockResolvedValue({ data: group })
    api.updateGroup.mockResolvedValue({ data: group })
    api.listInstances.mockResolvedValue({
      data: {
        items: [
          {
            id: 'sms-1',
            name: 'SMS',
            channel: 'sms',
            enabled: true,
            pluginRegistrationId: 'ali',
            config: { template_allowlist: ['SMS_1234'] }
          }
        ]
      }
    })
    api.listPlugins.mockResolvedValue({
      data: {
        items: [
          {
            id: 'ali',
            pluginId: 'thingspanel.aliyunsms',
            manifest: { name: 'Alibaba SMS', contentModes: ['template'] }
          }
        ]
      }
    })
    const wrapper = mount(NotificationGroups, { global: { stubs } })
    await flushPromises()
    const clickButton = (name: string) =>
      wrapper
        .findAll('button')
        .find(b => b.text() === name)!
        .trigger('click')
    await clickButton('Edit')
    await flushPromises()
    expect(wrapper.text()).not.toContain('Locale')
    expect(wrapper.text()).not.toContain('Parameter mapping JSON')
    const code = wrapper.get('#notification-group-sms-item-template-id')
    expect(code.element.tagName).toBe('SELECT')
    expect(code.text()).toContain('SMS_1234')
    expect(code.text()).not.toContain('SMS_REJECT')
    const selector = wrapper.findAllComponents(SelectStub).find(s => s.element === code.element)!
    await selector.vm.$emit('update:value', 'SMS_REJECT')
    await clickButton('Save')
    await flushPromises()
    expect(api.updateGroup).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Choose an approved template code')
    await code.setValue('SMS_1234')
    await flushPromises()
    expect(wrapper.text()).not.toContain('Choose an approved template code')
    expect(wrapper.text()).not.toContain('Fix the policy configuration errors.')
    await clickButton('Add variable')
    await wrapper.get('input[aria-label="Variable name 1"]').setValue('event')
    await wrapper.get('select[aria-label="Source 1"]').setValue('subject')
    await clickButton('Save')
    await flushPromises()
    expect(api.updateGroup.mock.calls[0][1].bindings[0].contentBinding).toEqual({
      ...group.bindings[0].contentBinding,
      locale: ''
    })
    wrapper.unmount()
  })

  it('uses unknown fixed-group template metadata and only saves approved templates', async () => {
    cacheNotificationCatalog([
      {
        pluginId: 'unknown.robot',
        pluginVersion: '1.0.0',
        name: 'Robot',
        summary: '',
        instructions: [],
        channel: 'im',
        ui: { recipient: { fixed: { kind: 'chat_id', address: 'bound-room' } }, templates: { configField: 'approved' } }
      }
    ])
    const group = {
      id: 'sms',
      name: 'SMS',
      enabled: true,
      revision: 1,
      version: 1,
      migrationState: 'native',
      bindings: [
        {
          bindingId: 'sms-item',
          instanceId: 'sms-1',
          recipientSource: { kind: 'literal', recipient: { kind: 'chat_id', address: 'bound-room' } },
          contentBinding: {
            kind: 'template',
            templateId: 'SMS_1234',
            locale: 'zh-CN',
            paramsMapping: { event: 'subject' }
          }
        }
      ]
    }
    api.listGroups.mockResolvedValue({ data: { items: [group], total: 1 } })
    api.getGroup.mockResolvedValue({ data: group })
    api.updateGroup.mockResolvedValue({ data: group })
    api.listInstances.mockResolvedValue({
      data: {
        items: [
          {
            id: 'sms-1',
            name: 'SMS',
            channel: 'im',
            enabled: true,
            pluginRegistrationId: 'ali',
            config: { approved: ['SMS_1234'] }
          }
        ]
      }
    })
    api.listPlugins.mockResolvedValue({
      data: {
        items: [
          {
            id: 'ali',
            pluginId: 'unknown.robot',
            pluginVersion: '1.0.0',
            manifest: { name: 'Robot', contentModes: ['template'], recipientSchema: {} }
          }
        ]
      }
    })
    const wrapper = mount(NotificationGroups, { global: { stubs } })
    await flushPromises()
    const clickButton = (name: string) =>
      wrapper
        .findAll('button')
        .find(b => b.text() === name)!
        .trigger('click')
    await clickButton('Edit')
    await flushPromises()
    expect(wrapper.text()).not.toContain('Locale')
    const code = wrapper.get('#notification-group-sms-item-template-id')
    expect(code.text()).toContain('SMS_1234')
    expect(wrapper.get<HTMLInputElement>('input[aria-label="Variable name 1"]').element.value).toBe('event')
    expect(wrapper.get<HTMLSelectElement>('select[aria-label="Source 1"]').element.value).toBe('subject')
    await clickButton('Save')
    await flushPromises()
    expect(api.updateGroup.mock.calls[0][1].bindings[0].contentBinding).toEqual({
      ...group.bindings[0].contentBinding,
      locale: 'zh-CN'
    })
    expect(api.updateGroup.mock.calls[0][1].bindings[0].recipientSource).toEqual({
      kind: 'literal',
      recipient: { kind: 'chat_id', address: 'bound-room' }
    })
    wrapper.unmount()
    cacheNotificationCatalog([])
  })

  it.each(['email', 'dingtalk'])(
    'switches an App alarm binding to %s without keeping the App template',
    async target => {
      const group = {
        id: 'switch-group',
        name: 'Notifications',
        enabled: true,
        revision: 1,
        version: 1,
        migrationState: 'native',
        bindings: [
          {
            bindingId: 'binding-app',
            instanceId: 'app-instance',
            recipientSource: { kind: 'member', userId: 'member-1', contactField: 'appDevice' },
            contentBinding: {
              kind: 'template',
              templateId: 'device_alarm',
              locale: 'zh-CN',
              paramsMapping: { title: 'subject', text: 'text', alarmId: 'alarmId', alarmKind: 'alarmKind' }
            }
          }
        ]
      }
      api.listGroups.mockResolvedValue({ data: { items: [group], total: 1 } })
      api.getGroup.mockResolvedValue({ data: group })
      api.updateGroup.mockResolvedValue({ data: group })
      api.listInstances.mockResolvedValue({
        data: {
          items: [
            { id: 'app-instance', name: 'App', channel: 'im', enabled: true, pluginRegistrationId: 'plugin-app' },
            { id: 'email-1', name: 'Email', channel: 'email', enabled: true, pluginRegistrationId: 'plugin-email' },
            { id: 'dingtalk-1', name: 'Team', channel: 'im', enabled: true, pluginRegistrationId: 'plugin-ding' }
          ]
        }
      })
      api.listPlugins.mockResolvedValue({
        data: {
          items: [
            { id: 'plugin-app', pluginId: 'thingspanel.unipush', pluginVersion: '2.0.0', manifest: { name: 'App' } },
            {
              id: 'plugin-ding',
              pluginId: 'thingspanel.dingtalk',
              manifest: {
                name: 'DingTalk',
                contentModes: ['text'],
                recipientSchema: { properties: { kind: { const: 'chat_id' }, address: { const: 'default' } } }
              }
            },
            { id: 'plugin-email', pluginId: 'thingspanel.smtp', manifest: { name: 'Email', contentModes: ['text'] } }
          ]
        }
      })
      getUserListMock.mockResolvedValue({
        data: { list: [{ id: 'member-1', name: 'Member', email: 'test@example.test' }], total: 1 }
      })
      const wrapper = mount(NotificationGroups, { global: { stubs } })
      await flushPromises()
      await wrapper
        .findAll('button')
        .find(button => button.text() === 'Edit')!
        .trigger('click')
      await flushPromises()
      await wrapper.findAll('select')[0].setValue(target + '-1')
      await flushPromises()
      expect(wrapper.text()).not.toContain('appDevice')
      await wrapper
        .findAll('button')
        .find(button => button.text() === 'Save')!
        .trigger('click')
      await flushPromises()
      expect(api.updateGroup).toHaveBeenCalledTimes(1)
      const saved = api.updateGroup.mock.calls[0][1].bindings[0]
      expect(saved.recipientSource).toEqual(
        target === 'email'
          ? { kind: 'member', userId: 'member-1', contactField: 'email' }
          : { kind: 'literal', recipient: { kind: 'chat_id', address: 'default' } }
      )
      expect(saved.contentBinding).toEqual({ kind: 'text', title: '{{subject}}', text: '{{text}}' })
      expect(api.testInstance).not.toHaveBeenCalled()
      wrapper.unmount()
    }
  )

  it('saves an App member alarm policy without a literal CID', async () => {
    const group = {
      id: 'app-group',
      name: 'App alarms',
      enabled: true,
      revision: 1,
      version: 1,
      migrationState: 'native',
      bindings: [
        {
          bindingId: 'binding-app',
          instanceId: 'app-instance',
          recipientSource: { kind: 'member', userId: 'member-1', contactField: 'appDevice' },
          contentBinding: { kind: 'text', title: 'Alarm', text: 'alarm' }
        }
      ]
    }
    api.listGroups.mockResolvedValue({ data: { items: [group], total: 1 } })
    api.getGroup.mockResolvedValue({ data: group })
    api.listInstances.mockResolvedValue({
      data: {
        items: [{ id: 'app-instance', name: 'App', channel: 'im', enabled: true, pluginRegistrationId: 'plugin-app' }]
      }
    })
    api.listPlugins.mockResolvedValue({
      data: {
        items: [
          { id: 'plugin-app', pluginId: 'thingspanel.unipush', pluginVersion: '2.0.0', manifest: { name: 'App' } }
        ]
      }
    })
    api.updateGroup.mockResolvedValue({ data: group })
    const wrapper = mount(NotificationGroups, { global: { stubs } })
    await flushPromises()
    await wrapper
      .findAll('button')
      .find(button => button.text() === 'Edit')!
      .trigger('click')
    await flushPromises()
    await wrapper
      .findAll('button')
      .find(button => button.text() === 'Use App alert template')!
      .trigger('click')
    await wrapper
      .findAll('button')
      .find(button => button.text() === 'Save')!
      .trigger('click')
    await flushPromises()
    expect(api.updateGroup).toHaveBeenCalled()
    const saved = api.updateGroup.mock.calls[0][1].bindings[0]
    expect(saved.recipientSource).toEqual({ kind: 'member', userId: 'member-1', contactField: 'appDevice' })
    expect(saved.contentBinding).toEqual({
      kind: 'template',
      templateId: 'device_alarm',
      locale: 'zh-CN',
      paramsMapping: { title: 'subject', text: 'text', alarmId: 'alarmId', alarmKind: 'alarmKind' }
    })
    expect(api.testInstance).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('distinguishes a failed member-directory lookup from an empty list and retries it', async () => {
    getUserListMock.mockRejectedValueOnce(new Error('directory unavailable')).mockResolvedValueOnce({
      data: { list: [{ user_id: 'member-1', name: 'Fixture member' }] }
    })
    const wrapper = mount(NotificationGroups, { global: { stubs } })
    await flushPromises()
    await wrapper
      .findAll('button')
      .find(button => button.text() === 'Create custom policy')!
      .trigger('click')
    await wrapper
      .findAll('button')
      .find(button => button.text() === 'Add binding')!
      .trigger('click')
    const selects = wrapper.findAll('select')
    const selectComponents = wrapper.findAllComponents(SelectStub)
    expect(selectComponents.length).toBeGreaterThan(1)
    for (const select of selectComponents) {
      expect(select.props('filterable')).toBe(true)
      expect((select.props('inputProps') as Record<string, unknown>).id).toContain('notification-group-')
      expect((select.props('inputProps') as Record<string, unknown>)['aria-label']).toBeTruthy()
    }
    await selects[0].setValue('email-1')
    await wrapper.get('input[value="member"]').setValue(true)
    await flushPromises()

    const memberSelect = wrapper
      .findAllComponents(SelectStub)
      .find(select => select.element.closest('label')?.textContent?.includes('Member'))!
    await memberSelect.trigger('focus')
    await flushPromises()
    expect(wrapper.text()).toContain('Could not load members. Try again.')
    expect(wrapper.findAll('button').some(button => button.text() === 'Retry member lookup')).toBe(true)

    await wrapper
      .findAll('button')
      .find(button => button.text() === 'Retry member lookup')!
      .trigger('click')
    await flushPromises()
    expect(wrapper.text()).not.toContain('Could not load members. Try again.')
    expect((memberSelect.props('options') as Array<{ value: string }>).map(option => option.value)).toContain(
      'member-1'
    )
    expect(getUserListMock).toHaveBeenCalledTimes(2)
    expect(api.createGroup).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('ignores an older member-search failure after a newer query succeeds', async () => {
    getUserListMock.mockRejectedValueOnce(new Error('old query failed')).mockResolvedValueOnce({
      data: { list: [{ user_id: 'new-member', name: 'New result' }] }
    })
    const wrapper = mount(NotificationGroups, { global: { stubs } })
    await flushPromises()
    await wrapper
      .findAll('button')
      .find(button => button.text() === 'Create custom policy')!
      .trigger('click')
    await wrapper
      .findAll('button')
      .find(button => button.text() === 'Add binding')!
      .trigger('click')
    await wrapper.findAll('select')[0].setValue('email-1')
    await wrapper.get('input[value="member"]').setValue(true)
    await flushPromises()
    const memberSelect = wrapper
      .findAllComponents(SelectStub)
      .find(select => select.element.closest('label')?.textContent?.includes('Member'))!
    await memberSelect.vm.$emit('search', 'old')
    await memberSelect.vm.$emit('search', 'new')
    await flushPromises()

    expect((memberSelect.props('options') as Array<{ value: string }>).map(option => option.value)).toEqual([
      'new-member'
    ])
    expect(wrapper.text()).toContain('New result')
    expect(wrapper.text()).not.toContain('Old result')
    expect(wrapper.text()).not.toContain('Could not load members. Try again.')
    expect(api.createGroup).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('keeps applicationUserId member bindings out of submit', async () => {
    const group = {
      id: 'group-1',
      name: 'Native group',
      enabled: false,
      bindings: [
        {
          bindingId: 'binding-1',
          instanceId: 'email-1',
          recipientSource: { kind: 'member', userId: 'member-1', contactField: 'applicationUserId' },
          contentBinding: { kind: 'text', title: '', text: 'Fixture content' }
        }
      ],
      revision: 1,
      version: 4,
      migrationState: 'native' as const
    }
    api.listGroups.mockResolvedValue({ data: { items: [group], total: 1 } })
    api.getGroup.mockResolvedValue({ data: group })
    api.updateGroup.mockRejectedValue(new NotificationClientError('group version changed', 409))
    const wrapper = mount(NotificationGroups, { global: { stubs } })
    await flushPromises()
    await wrapper
      .findAll('button')
      .find(button => button.text() === 'Edit')!
      .trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('This member contact is unsupported.')
    await wrapper
      .findAll('button')
      .find(button => button.text() === 'Save')!
      .trigger('click')
    await flushPromises()
    expect(api.updateGroup).not.toHaveBeenCalled()
    expect(api.createGroup).not.toHaveBeenCalled()
    expect(api.testInstance).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it.each([true, false])('only releases the last binding in an inactive draft (published=%s)', async published => {
    const group = {
      id: 'group-1',
      name: 'Native group',
      enabled: true,
      bindings: [
        {
          bindingId: 'binding-1',
          instanceId: 'retiring-channel',
          recipientSource: { kind: 'literal', recipient: { kind: 'chat_id', address: 'default' } },
          contentBinding: { kind: 'text', title: '', text: 'Notification' }
        }
      ],
      revision: 1,
      version: 4,
      migrationState: 'native' as const
    }
    api.listGroups.mockResolvedValue({ data: { items: [group], total: 1 } })
    api.getGroup.mockResolvedValue({ data: group })
    getPublishStatusMock.mockResolvedValue({ published, effectiveGroupRevision: published ? 1 : 0, routeVersion: 2 })
    const wrapper = mount(NotificationGroups, { global: { stubs } })
    await flushPromises()
    for (const label of ['Edit', 'Remove', 'Save']) {
      await wrapper
        .findAll('button')
        .find(button => button.text() === label)!
        .trigger('click')
      await flushPromises()
    }
    expect(publishNativeGroupMock).not.toHaveBeenCalled()
    if (published) expect(api.updateGroup).not.toHaveBeenCalled()
    else
      expect(api.updateGroup).toHaveBeenCalledWith(
        group.id,
        { name: group.name, enabled: false, bindings: [], expectedVersion: 4, expectedRouteVersion: 2 },
        expect.any(String)
      )
  })

  it('keeps a group version 409 as an explicit refresh conflict without sending any binding', async () => {
    const group = {
      id: 'group-1',
      name: 'Native group',
      enabled: false,
      bindings: [
        {
          bindingId: 'binding-1',
          instanceId: 'email-1',
          recipientSource: { kind: 'literal', recipient: { kind: 'email', address: 'fixture@example.test' } },
          contentBinding: { kind: 'text', title: '', text: 'Fixture content' }
        }
      ],
      revision: 1,
      version: 4,
      migrationState: 'native' as const
    }
    api.listGroups.mockResolvedValue({ data: { items: [group], total: 1 } })
    api.getGroup.mockResolvedValue({ data: group })
    api.updateGroup.mockRejectedValue(new NotificationClientError('group version changed', 409))
    const wrapper = mount(NotificationGroups, { global: { stubs } })
    await flushPromises()
    await wrapper
      .findAll('button')
      .find(button => button.text() === 'Edit')!
      .trigger('click')
    await flushPromises()
    await wrapper.find('input').setValue('Renamed group')
    await wrapper
      .findAll('button')
      .find(button => button.text() === 'Save')!
      .trigger('click')
    await flushPromises()

    expect(api.updateGroup).toHaveBeenCalledTimes(1)
    expect(wrapper.text()).toContain('Policy changed or unavailable. Refresh and review before saving again.')
    expect(wrapper.findAll('button').some(button => button.text() === 'Refresh this group and review again')).toBe(true)
    expect(api.testInstance).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('retries an unconfirmed community alert publish with the same body and key', async () => {
    const group = {
      id: 'group-native-1',
      name: 'Enabled native group',
      enabled: true,
      bindings: [
        {
          bindingId: 'a',
          instanceId: 'email-1',
          recipientSource: { kind: 'literal' },
          contentBinding: { kind: 'text' }
        }
      ],
      revision: 3,
      version: 5,
      migrationState: 'native' as const
    }
    api.listGroups.mockResolvedValue({ data: { items: [group], total: 1 } })
    publishNativeGroupMock.mockRejectedValueOnce(new Error('connection closed before response')).mockResolvedValueOnce({
      published: true,
      nativeGroupId: group.id,
      legacyGroupId: 'legacy-alias-1',
      groupRevision: group.revision,
      routeVersion: 1,
      name: group.name
    })
    getPublishStatusMock.mockResolvedValueOnce({ published: false, routeVersion: 0 }).mockResolvedValue({
      published: true,
      nativeGroupId: group.id,
      legacyGroupId: 'legacy-alias-1',
      groupRevision: group.revision,
      effectiveGroupRevision: group.revision,
      routeVersion: 1,
      name: group.name
    })
    const wrapper = mount(NotificationGroups, { global: { stubs } })
    await flushPromises()

    const publishButton = () => wrapper.findAll('button').find(button => /publish|same request/i.test(button.text()))!
    await publishButton().trigger('click')
    await flushPromises()

    expect(publishNativeGroupMock).toHaveBeenCalledTimes(1)
    expect(publishButton().text()).toContain('Retry same request')
    const firstCall = publishNativeGroupMock.mock.calls[0]

    await publishButton().trigger('click')
    await flushPromises()

    expect(publishNativeGroupMock).toHaveBeenCalledTimes(2)
    expect(publishNativeGroupMock.mock.calls[1]).toEqual(firstCall)
    expect(firstCall).toEqual([
      {
        operation: 'publish',
        nativeGroupId: group.id,
        groupRevision: group.revision,
        expectedRouteVersion: 0
      },
      'fixture-idempotency-key'
    ])
    expect(wrapper.text()).toContain('Enabled')
    wrapper.unmount()
  })

  it('shows pending changes without internal revision numbers', async () => {
    const group = {
      id: 'draft',
      name: 'Draft policy',
      enabled: true,
      bindings: [],
      revision: 3,
      migrationState: 'native'
    }
    api.listGroups.mockResolvedValue({ data: { items: [group], total: 1 } })
    getPublishStatusMock.mockResolvedValue({ published: true, effectiveGroupRevision: 2, routeVersion: 1 })
    const wrapper = mount(NotificationGroups, { global: { stubs } })
    await flushPromises()
    expect(wrapper.text()).toContain('Changes pending')
    expect(wrapper.text()).not.toMatch(/v[23]/)
    expect(publishNativeGroupMock).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('stops an alert route with a stable retry body and key', async () => {
    const group = {
      id: 'group-native-2',
      name: 'Published group',
      enabled: true,
      bindings: [],
      revision: 6,
      version: 9,
      migrationState: 'native' as const
    }
    const publishedStatus = {
      published: true,
      status: 'published',
      nativeGroupId: group.id,
      legacyGroupId: 'legacy-alias-2',
      groupRevision: 6,
      effectiveGroupRevision: 6,
      routeVersion: 3,
      engine: 'encore',
      enabled: true,
      name: group.name
    }
    const stoppedStatus = {
      published: false,
      status: 'stopped',
      nativeGroupId: group.id,
      legacyGroupId: 'legacy-alias-2',
      groupRevision: 6,
      effectiveGroupRevision: 0,
      routeVersion: 4,
      engine: 'legacy',
      enabled: false,
      name: group.name
    }
    api.listGroups.mockResolvedValue({ data: { items: [group], total: 1 } })
    getPublishStatusMock.mockResolvedValueOnce(publishedStatus).mockResolvedValue(stoppedStatus)
    publishNativeGroupMock
      .mockRejectedValueOnce(new Error('connection closed before response'))
      .mockResolvedValueOnce(stoppedStatus)
    const wrapper = mount(NotificationGroups, { global: { stubs } })
    await flushPromises()
    const stopButton = () => wrapper.get('[role=switch]')
    await stopButton().trigger('click')
    await flushPromises()

    expect(publishNativeGroupMock).toHaveBeenCalledTimes(1)
    const firstCall = publishNativeGroupMock.mock.calls[0]
    expect(firstCall).toEqual([
      { operation: 'unpublish', nativeGroupId: group.id, expectedRouteVersion: 3 },
      'fixture-idempotency-key'
    ])
    expect(wrapper.text()).toContain('Retry same request')

    expect(wrapper.text()).not.toContain('Draft v')
    const retryButton = wrapper.findAll('button').find(button => button.text() === 'Retry same request')!
    await retryButton.trigger('click')
    await flushPromises()
    expect(publishNativeGroupMock).toHaveBeenCalledTimes(2)
    expect(publishNativeGroupMock.mock.calls[1]).toEqual(firstCall)
    expect(wrapper.text()).toContain('Disabled')
    wrapper.unmount()
  })

  it('places validation errors on each matching binding in a multi-binding group', async () => {
    const group = {
      id: 'group-1',
      name: 'Native group',
      enabled: false,
      bindings: ['binding-1', 'binding-2'].map((bindingId, index) => ({
        bindingId,
        instanceId: 'email-1',
        recipientSource: {
          kind: 'literal' as const,
          recipient: { kind: 'email' as const, address: `member-${index + 1}@example.test` }
        },
        contentBinding: { kind: 'text' as const, title: '', text: `Fixture content ${index + 1}` }
      })),
      revision: 3,
      version: 7,
      migrationState: 'native' as const
    }
    api.listGroups.mockResolvedValue({ data: { items: [group], total: 1 } })
    api.getGroup.mockResolvedValue({ data: group })
    api.updateGroup.mockRejectedValue(
      new NotificationClientError('group validation failed', 422, undefined, undefined, {
        fields: [
          { field: 'bindings[binding-1].recipientSource.recipient.address', reason: 'first binding rejected' },
          { field: 'bindings[binding-2].contentBinding.text', reason: 'second binding rejected' }
        ]
      } as never)
    )
    const wrapper = mount(NotificationGroups, { attachTo: document.body, global: { stubs } })
    await flushPromises()
    await wrapper
      .findAll('button')
      .find(button => button.text() === 'Edit')!
      .trigger('click')
    await flushPromises()
    expect(wrapper.find('input').attributes('aria-label')).toBe('Policy name')
    await wrapper.find('input').setValue('Updated group')
    await wrapper
      .findAll('button')
      .find(button => button.text() === 'Save')!
      .trigger('click')
    await flushPromises()

    expect(api.updateGroup).toHaveBeenCalledTimes(1)
    const recipientInput = wrapper.get('#notification-group-binding-1-recipient-address')
    expect(recipientInput.attributes('aria-invalid')).toBe('true')
    expect(recipientInput.attributes('aria-describedby')).toBe('notification-group-binding-1-recipient-address-error')
    expect(wrapper.get('#notification-group-binding-1-recipient-address-error').text()).toContain(
      'first binding rejected'
    )
    expect(document.activeElement).toBe(recipientInput.element)
    expect(api.testInstance).not.toHaveBeenCalled()
    wrapper.unmount()
  })
})
