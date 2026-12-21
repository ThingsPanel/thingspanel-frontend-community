import { expect, it, vi } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import {
  newDraft,
  restoreRule,
  ruleBindings,
  type Account,
  useRuleNotifications
} from '@/views/notification-live/rule-notification'
import RuleNotification from '@/views/notification-live/RuleNotification.vue'
const accounts: Account[] = [
  { id: 'mail', label: '邮箱', field: 'email' },
  { id: 'robot', label: '钉钉群', fixed: { kind: 'chat_id', address: 'default' } },
  { id: 'sms', label: '短信', field: 'phone', templates: ['approved'] }
]
it('round trips member, group and address without creating catalog objects or multiplying webhook deliveries', () => {
  const draft = {
    ...newDraft(),
    accounts: ['mail', 'robot'],
    targets: ['member:1', 'group:night', 'a@example.test', 'member:1']
  }
  const bindings = ruleBindings(draft, accounts)
  expect(bindings.map(b => b.recipientSource)).toEqual([
    { kind: 'literal', recipient: { kind: 'email', address: 'a@example.test' } },
    { kind: 'recipientGroup', recipientGroupId: 'night' },
    { kind: 'member', userId: '1', contactField: 'email' },
    { kind: 'literal', recipient: { kind: 'chat_id', address: 'default' } }
  ])
  expect(ruleBindings(restoreRule(bindings, accounts), accounts)).toEqual(bindings)
  expect(() => restoreRule(bindings, accounts.slice(1))).toThrow()
})
it('requires matching addresses and an allowed SMS template', () => {
  const draft = { ...newDraft(), accounts: ['sms'], targets: ['13300000000'] }
  expect(() => ruleBindings(draft, accounts)).toThrow()
  draft.sms.sms = { code: 'approved', param: 'message' }
  const bindings = ruleBindings(draft, accounts)
  expect(bindings[0].contentBinding).toMatchObject({ templateId: 'approved', paramsMapping: { message: 'text' } })
  expect(ruleBindings(restoreRule(bindings, accounts), accounts)).toEqual(bindings)
  draft.accounts = ['mail']
  expect(() => ruleBindings(draft, accounts)).toThrow()
})
const { request } = vi.hoisted(() => ({ request: vi.fn() }))
vi.mock('@/service/api/notification', () => ({
  getNotificationDefaultPolicy: async () => ({ data: { availablePolicies: [], selected: null } })
}))
vi.mock('@/service/api/notification-v2', () => ({
  notificationRequest: request,
  registerNotificationSessionCleanup: () => () => {},
  getNotificationUiCapabilities: () => ({ canManage: true }),
  notificationV2: {
    createIdempotencyKey: () => crypto.randomUUID(),
    listInstances: async () => ({
      data: {
        items: [{ id: 'mail', enabled: true, channel: 'email', pluginRegistrationId: 'p', name: 'SMTP' }],
        total: 1
      }
    }),
    listPlugins: async () => ({
      data: { items: [{ id: 'p', pluginId: 'thingspanel.smtp', enabled: true, manifest: { contentModes: ['text'] } }] }
    })
  }
}))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ locale: ref('zh-cn') }) }))
it.each(['alarm', 'direct'])('activates %s only on save, retries safely and never sends implicitly', async source => {
  request
    .mockReset()
    .mockImplementation(async (path: string) =>
      path.endsWith('/activate') ? { id: 'rule-new', enabled: true } : { items: [] }
    )
  const initial = source === 'direct' ? '' : 'record-only'
  const policy = ref(initial)
  let save!: ReturnType<typeof useRuleNotifications>
  const Host = defineComponent({
    setup() {
      save = useRuleNotifications()
      return () =>
        h(RuleNotification, {
          direct: source === 'direct',
          policy: policy.value,
          'onUpdate:policy': (v: string | null | undefined) => {
            policy.value = v || ''
          }
        })
    }
  })
  const wrapper = mount(Host, {
    global: {
      stubs: { Select: true, NCheckboxGroup: true, NCheckbox: true, NInput: true, NButton: true, NSpace: true }
    }
  })
  const select = () => wrapper.findAllComponents({ name: 'Select' })
  if (source === 'direct') {
    await expect(save('高温')).rejects.toThrow()
    expect(select()[0].props('options')).not.toContainEqual(expect.objectContaining({ value: '' }))
  }
  select()[0].vm.$emit('update:value', 'custom')
  await flushPromises()
  select()[1].vm.$emit('update:value', ['a@example.test'])
  await flushPromises()
  expect(request.mock.calls.every(([, options]) => !options.method)).toBe(true)
  request.mockRejectedValueOnce(Error('timeout'))
  await expect(save('高温')).rejects.toThrow()
  expect(policy.value).toBe(initial)
  await save('高温')
  expect(policy.value).toBe('rule-new')
  const writes = request.mock.calls.filter(([, options]) => options.method)
  expect(writes).toHaveLength(2)
  expect(writes[0]).toEqual(writes[1])
  expect(writes[0][0]).toBe('/api/v2/notification-groups/activate')
  expect(writes[0][1].body).toMatchObject({
    shared: false,
    name: '高温通知',
    preview: { event: { sourceType: source } }
  })
  if (source === 'alarm') {
    select()[0].vm.$emit('update:value', 'record-only')
    await save('高温')
    expect(policy.value).toBe('record-only')
    expect(request.mock.calls.filter(([, options]) => options.method)).toHaveLength(2)
  }
  wrapper.unmount()
})
