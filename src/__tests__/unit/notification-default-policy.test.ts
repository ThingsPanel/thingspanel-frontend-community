import { defineComponent, h } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import PopUp from '@/views/alarm/warning-message/components/pop-up.vue'

const policy = {
  nativeGroupId: 'native-1',
  name: 'Main policy',
  groupRevision: 2,
  routeVersion: 3,
  status: 'OPEN',
  ready: true
}
const { getPolicy, addAlarm, editAlarm, authState } = vi.hoisted(() => ({
  getPolicy: vi.fn(),
  addAlarm: vi.fn(),
  editAlarm: vi.fn(),
  authState: { token: 'session-a', userInfo: { tenant_id: 'tenant-a', id: 'user-a', userId: 'user-a' } }
}))

vi.mock('@/service/api/notification', () => ({
  getNotificationDefaultPolicy: getPolicy
}))
vi.mock('@/service/api/alarm-native', () => ({ addWarningMessage: addAlarm, editInfo: editAlarm }))
vi.mock('@/store/modules/auth', async () => {
  const { reactive: makeReactive } = await import('vue')
  return { useAuthStore: () => makeReactive(authState) }
})
vi.mock('@/hooks/common/form', async () => {
  const { ref } = await import('vue')
  return {
    useNaiveForm: () => ({ formRef: ref({ validate: (callback: (...args: [null]) => void) => callback(null) }) })
  }
})
vi.mock('naive-ui', async importOriginal => ({
  ...(await importOriginal<typeof import('naive-ui')>()),
  useMessage: () => ({ success: vi.fn(), error: vi.fn() })
}))
vi.mock('@/locales', () => ({ $t: (key: string) => key }))
vi.mock('vue-i18n', async importOriginal => {
  const original = await importOriginal<typeof import('vue-i18n')>()
  return { ...original, useI18n: () => ({ locale: { value: 'en-us' } }) }
})

const SelectStub = defineComponent({
  props: ['value', 'options', 'loading', 'disabled'],
  emits: ['update:value'],
  setup(props, { emit }) {
    return () =>
      h(
        'select',
        {
          value: props.value ?? '',
          disabled: props.disabled,
          onChange: (event: Event) => emit('update:value', (event.target as HTMLSelectElement).value)
        },
        (props.options ?? []).map((option: { label: string; value: string; disabled?: boolean }) =>
          h('option', { value: option.value, disabled: option.disabled }, option.label)
        )
      )
  }
})

const ButtonStub = defineComponent({
  props: ['disabled', 'loading'],
  emits: ['click'],
  setup(props, { emit, slots }) {
    return () =>
      h('button', { disabled: props.disabled, onClick: (event: Event) => emit('click', event) }, slots.default?.())
  }
})
const PassStub = defineComponent({
  setup(_, { slots }) {
    return () => h('div', slots.default?.())
  }
})
const NFormStub = defineComponent({
  setup(_, { expose, slots }) {
    expose({ validate: (callback: (...args: [null]) => void) => callback(null) })
    return () => h('form', slots.default?.())
  }
})
const InputStub = defineComponent({
  props: ['value'],
  emits: ['update:value'],
  setup(props, { emit }) {
    return () =>
      h('input', {
        value: props.value,
        onInput: (event: Event) => emit('update:value', (event.target as HTMLInputElement).value)
      })
  }
})
const stubs = {
  NCard: PassStub,
  NAlert: PassStub,
  NSpace: PassStub,
  NFormItem: PassStub,
  NButton: ButtonStub,
  NSelect: SelectStub,
  Select: SelectStub,
  NForm: NFormStub,
  NModal: PassStub,
  NInput: InputStub
}

describe('tenant default notification policy', () => {
  beforeEach(() => {
    getPolicy.mockReset()
    addAlarm.mockReset()
    editAlarm.mockReset()
  })

  it('keeps an explicit rule policy ahead of the default and saving the rule never sends a notification', async () => {
    getPolicy.mockResolvedValue({ data: { version: 1, selected: policy, availablePolicies: [policy] }, error: null })
    addAlarm.mockResolvedValue({ data: true, error: null })
    const wrapper = mount(PopUp, {
      props: { visible: true, type: 'add', editData: null },
      global: { stubs }
    })
    await flushPromises()
    const selects = wrapper.findAll('select')
    const policySelect = selects.at(-1)!
    expect(policySelect.text()).toContain('Use tenant default policy (Main policy)')
    await policySelect.setValue('native-1')
    await wrapper.findAll('input').at(0)!.setValue('Rule')
    await wrapper
      .findAll('button')
      .find(button => button.text() === 'common.save')!
      .trigger('click')
    await flushPromises()
    expect(addAlarm).toHaveBeenCalledWith(expect.objectContaining({ notification_group_id: 'native-1' }))
    expect(addAlarm.mock.calls[0][0]).not.toHaveProperty('send')
    expect(wrapper.text()).toContain('A stopped policy never falls back')
    wrapper.findAllComponents(SelectStub).at(-1)!.vm.$emit('update:value', '')
    await flushPromises()
    await wrapper
      .findAll('button')
      .find(button => button.text() === 'common.save')!
      .trigger('click')
    await flushPromises()
    expect(addAlarm).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ notification_group_id: '', notification_use_default: true })
    )
    wrapper.unmount()
  })

  it('keeps an unavailable explicit rule reference instead of falling back to the default', async () => {
    getPolicy.mockResolvedValue({ data: { version: 1, selected: policy, availablePolicies: [] }, error: null })
    const editData = {
      id: 'rule-1',
      name: 'Rule',
      alarm_level: 'H',
      alarm_repeat_time: 1,
      alarm_keep_time: 1,
      notification_group_id: 'legacy-retired',
      enabled: 'Y',
      description: ''
    }
    const wrapper = mount(PopUp, {
      props: { visible: true, type: 'edit', editData },
      global: { stubs }
    })
    await flushPromises()
    expect(wrapper.findAll('select').at(-1)!.element).toHaveProperty('value', 'legacy-retired')
    expect(wrapper.text()).toContain('This rule’s explicit policy is unavailable')
    wrapper.unmount()
  })

  it('does not close the dialog or announce a saved rule when the API returns an error object', async () => {
    getPolicy.mockResolvedValue({ data: { version: 1, selected: policy, availablePolicies: [policy] }, error: null })
    addAlarm.mockResolvedValue({ data: null, error: new Error('rejected') })
    const wrapper = mount(PopUp, { props: { visible: true, type: 'add', editData: null }, global: { stubs } })
    await flushPromises()
    await wrapper.findAll('input').at(0)!.setValue('Rule')
    await wrapper
      .findAll('button')
      .find(button => button.text() === 'common.save')!
      .trigger('click')
    await flushPromises()
    expect(addAlarm).toHaveBeenCalledTimes(1)
    expect(wrapper.emitted('newEdit')).toBeUndefined()
    expect(wrapper.emitted('update:visible')).toBeUndefined()
    wrapper.unmount()
  })
})
