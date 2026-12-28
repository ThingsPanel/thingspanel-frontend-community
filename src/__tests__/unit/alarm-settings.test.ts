import { flushPromises, mount } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import { NButton, NForm, NFormItem, NInput, NSelect, NSpace } from 'naive-ui'
import AlarmDialog from '@/views/alarm/warning-message/components/pop-up.vue'

const api = vi.hoisted(() => ({
  addWarningMessage: vi.fn(async () => ({ data: { id: 'new-id' } })),
  editInfo: vi.fn(async () => ({ data: { id: 'old-id' } }))
}))
vi.mock('@/service/api/alarm-native', () => api)
vi.mock('@/locales', () => ({ $t: (key: string) => key }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ locale: { value: 'zh-cn' } }) }))
vi.mock('@/hooks/common/form', async () => {
  const { ref } = await import('vue')
  return { useNaiveForm: () => ({ formRef: ref() }) }
})
vi.mock('naive-ui', async importOriginal => ({
  ...(await importOriginal<typeof import('naive-ui')>()),
  useMessage: () => ({ success: vi.fn(), error: vi.fn() })
}))
vi.mock('@/views/notification-live/RuleNotification.vue', () => ({
  default: { props: ['policy'], template: '<span data-policy>{{ policy }}</span>' }
}))

it('uses the same four-field dialog to edit an inactive alarm and then create an unbound one', async () => {
  const dialog = mount(AlarmDialog, {
    props: {
      visible: true,
      type: 'edit',
      editData: {
        id: 'old-id',
        name: '旧告警',
        description: '旧描述',
        alarm_level: 'H',
        enabled: 'N',
        notification_group_id: 'existing-policy',
        version: 7,
        has_detector: true
      }
    },
    global: {
      components: { NForm, NFormItem, NInput, NSelect, NButton, NSpace },
      stubs: { NModal: { template: '<div><slot /></div>' }, NAlert: { template: '<div><slot /></div>' } },
      mocks: { $t: (key: string) => key }
    }
  })
  const save = async () => {
    await dialog.findAllComponents(NButton).at(-1)!.trigger('click')
    await flushPromises()
  }
  expect(dialog.findAllComponents(NFormItem).map(field => field.props('label'))).toEqual([
    'generate.alarm-name',
    'generate.alarm-description',
    'generate.alarm-level',
    '通知'
  ])
  expect(dialog.get('[data-policy]').text()).toBe('existing-policy')
  await save()
  expect(api.editInfo).toHaveBeenCalledWith({
    id: 'old-id',
    name: '旧告警',
    description: '旧描述',
    alarm_level: 'H',
    enabled: 'N',
    notification_group_id: 'existing-policy',
    notification_use_default: false,
    version: 7
  })
  await dialog.setProps({ visible: false })
  await dialog.setProps({ visible: true, type: 'add', editData: null })
  expect(dialog.get('[data-policy]').text()).toBe('record-only')
  dialog.findAllComponents(NInput)[0].vm.$emit('update:value', '水位过高')
  dialog.getComponent(NSelect).vm.$emit('update:value', 'M')
  await save()
  expect(api.addWarningMessage).toHaveBeenCalledWith({
    name: '水位过高',
    description: '',
    alarm_level: 'M',
    enabled: 'Y',
    notification_group_id: '',
    notification_use_default: false
  })
  expect(dialog.emitted('created')).toEqual([['new-id']])
  dialog.unmount()
})
