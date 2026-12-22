import { defineComponent, h, nextTick } from 'vue'
import type { VNodeChild } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type * as NotificationV2 from '@/service/api/notification-v2.types'
import { requestOutcome } from '@/views/alarm/notification-record/record'
import NotificationDeliveries from '@/views/alarm/notification-record/NotificationDeliveries.vue'

const { api, cleanups, authState, authStateProxy } = vi.hoisted(() => ({
  api: {
    failures: vi.fn(),
    listInstances: vi.fn(),
    listGroups: vi.fn(),
    listNotifications: vi.fn(),
    listDeliveries: vi.fn(),
    getDelivery: vi.fn(),
    getNotification: vi.fn()
  },
  cleanups: [] as Array<() => void>,
  authStateProxy: { current: null as unknown },
  authState: {
    token: 'fixture-session',
    userInfo: { id: 'fixture-user', userId: 'fixture-user', tenant_id: 'fixture-tenant' }
  }
}))

vi.mock('@/service/api/automation-rules', () => ({ listNotificationFailures: api.failures }))
vi.mock('@/service/api/notification-v2', () => ({
  notificationV2: api,
  NotificationSessionChangedError: class NotificationSessionChangedError extends Error {},
  NotificationServiceUnavailableError: class NotificationServiceUnavailableError extends Error {},
  registerNotificationSessionCleanup: (cleanup: () => void) => {
    cleanups.push(cleanup)
    return () => {
      const index = cleanups.indexOf(cleanup)
      if (index >= 0) cleanups.splice(index, 1)
    }
  },
  invalidateNotificationSession: () => cleanups.forEach(cleanup => cleanup())
}))

vi.mock('@/store/modules/auth', async () => {
  const { reactive } = await import('vue')
  const state = reactive(authState)
  authStateProxy.current = state
  return { useAuthStore: () => state }
})
vi.mock('vue-i18n', () => ({ useI18n: () => ({ locale: { value: 'en-us' } }) }))
vi.mock('naive-ui', async () => {
  const { defineComponent: define, h: createElement } = await import('vue')
  return {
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
    })
  }
})

const InputStub = defineComponent({
  name: 'NInput',
  props: ['value', 'clearable'],
  emits: ['update:value'],
  setup(props, { emit }) {
    return () =>
      h('input', {
        value: props.value ?? '',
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
        { class: 'qa-data-table' },
        (props.data as Array<Record<string, unknown>>).map(row =>
          h(
            'div',
            { class: 'qa-row' },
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

const DrawerStub = defineComponent({
  name: 'NDrawer',
  props: ['show'],
  emits: ['update:show', 'after-leave'],
  setup(props, { emit, slots }) {
    return () =>
      props.show
        ? h('div', { class: 'qa-modal' }, [
            h(
              'button',
              {
                type: 'button',
                'data-close-details': '',
                onClick: () => {
                  emit('update:show', false)
                  emit('after-leave')
                }
              },
              'Close details'
            ),
            slots.default?.()
          ])
        : null
  }
})

const SlotStub = defineComponent({
  inheritAttrs: true,
  setup(_, { slots }) {
    return () => h('div', slots.default?.())
  }
})

function deferred<T>() {
  let resolvePromise!: CallableFunction
  const promise = new Promise<T>(settle => {
    resolvePromise = settle
  })
  return { promise, resolve: (value: T) => Reflect.apply(resolvePromise, undefined, [value]) }
}

const stubs = {
  RouterLink: SlotStub,
  NCard: SlotStub,
  NDivider: SlotStub,
  NForm: SlotStub,
  NFormItem: SlotStub,
  NSelect: SlotStub,
  NInput: InputStub,
  NDatePicker: SlotStub,
  NDataTable: DataTableStub,
  NEmpty: SlotStub,
  NPagination: SlotStub,
  NAlert: SlotStub,
  NDrawer: DrawerStub,
  NDrawerContent: SlotStub,
  NSpin: SlotStub
}

function delivery(id: string): NotificationV2.DeliveryView {
  return {
    deliveryId: id,
    notificationId: `notification-${id}`,
    source: { type: 'manual', id: `source-${id}` },
    instanceId: 'instance-1',
    configVersion: 1,
    recipient: { kind: 'email', display: 'ops@example.test' },
    attemptCount: 1,
    dispatchStatus: 'accepted',
    deliveryStatus: 'pending',
    error: undefined,
    createdAt: '2026-10-09T00:00:00Z'
  }
}

function blockedRequest(id: string): NotificationV2.NotificationView {
  return {
    id,
    source: { type: 'alarm', id: `legacy-${id}` },
    intakeStatus: 'blocked',
    blockedReason: 'group_revision_unavailable',
    createdAt: '2026-10-09T00:00:00Z',
    deliveries: []
  }
}

function tableWithDeliveries(wrapper: ReturnType<typeof mount>) {
  return wrapper
    .findAllComponents(DataTableStub)
    .find(table => (table.props('data') as NotificationV2.DeliveryView[]).some(row => row.deliveryId))!
}

describe('notification delivery page async lifecycle', () => {
  const writeText = vi.fn()
  const previousClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard')
  afterEach(() => {
    if (previousClipboard) Object.defineProperty(navigator, 'clipboard', previousClipboard)
    else Reflect.deleteProperty(navigator, 'clipboard')
  })
  beforeEach(() => {
    writeText.mockReset().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
    cleanups.splice(0)
    api.listInstances.mockReset().mockResolvedValue({ data: { items: [] } })
    api.listGroups.mockReset().mockResolvedValue({ data: { items: [], total: 0 } })
    api.failures.mockReset().mockResolvedValue({ items: [], total: 0 })
    api.listNotifications.mockReset().mockResolvedValue({ data: { items: [], total: 0 } })
    api.listDeliveries.mockReset().mockResolvedValue({ data: { items: [], total: 0 } })
    api.getDelivery.mockReset().mockImplementation(async (id: string) => ({ data: delivery(id) }))
    api.getNotification.mockReset().mockImplementation(async (id: string) => ({ data: { id, deliveries: [] } }))
    const auth = authStateProxy.current as typeof authState
    auth.token = 'fixture-session'
    auth.userInfo.tenant_id = 'fixture-tenant'
    ;(globalThis as { React?: unknown }).React = {
      createElement: (type: Parameters<typeof h>[0], props: Parameters<typeof h>[1], ...children: unknown[]) =>
        h(type, props, () => children)
    }
    vi.useRealTimers()
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false })
  })

  it('does not let an older filter response replace the newest delivery page', async () => {
    const oldResponse = deferred<{ data: { items: NotificationV2.DeliveryView[]; total: number } }>()
    api.listDeliveries
      .mockReturnValueOnce(oldResponse.promise)
      .mockResolvedValueOnce({ data: { items: [delivery('new')], total: 1 } })

    const wrapper = mount(NotificationDeliveries, { global: { stubs } })
    await flushPromises()
    const inputs = wrapper.findAll('input')
    await inputs[1].setValue('new-source')
    const filterButton = wrapper.findAll('button').find(button => button.text() === 'Filter')
    expect(filterButton).toBeDefined()
    await filterButton!.trigger('click')
    await flushPromises()
    expect(tableWithDeliveries(wrapper).props('data')).toEqual([delivery('new')])

    oldResponse.resolve({ data: { items: [delivery('old')], total: 1 } })
    await flushPromises()
    expect(tableWithDeliveries(wrapper).props('data')).toEqual([delivery('new')])
    expect(api.listDeliveries.mock.calls[1][0]).toMatchObject({ sourceId: 'new-source', page: 1 })
    wrapper.unmount()
  })

  it('clears and rejects a delivery response that arrives after the tenant changes', async () => {
    const oldResponse = deferred<{ data: { items: NotificationV2.DeliveryView[]; total: number } }>()
    api.listDeliveries.mockReturnValueOnce(oldResponse.promise)
    const wrapper = mount(NotificationDeliveries, { global: { stubs } })
    await flushPromises()
    const originalSignal = api.listDeliveries.mock.calls[0][1] as AbortSignal

    const auth = authStateProxy.current as typeof authState
    auth.userInfo.tenant_id = 'other-tenant'
    await nextTick()
    expect(originalSignal.aborted).toBe(true)
    oldResponse.resolve({ data: { items: [delivery('old-tenant')], total: 1 } })
    await flushPromises()

    const visibleDeliveries = wrapper
      .findAllComponents(DataTableStub)
      .flatMap(table => (table.props('data') as Array<{ deliveryId?: string }>).filter(row => row.deliveryId))
    expect(visibleDeliveries).toEqual([])
    wrapper.unmount()
  })

  it('shows historical failures separately and clears them on session invalidation', async () => {
    const items = Array.from({ length: 7 }, (_, i) => ({
      id: 'event-' + i,
      source: '告警',
      source_id: 'episode-1',
      created_at: '2025-01-01T00:00:00Z',
      reason: '策略解析失败'
    }))
    api.failures.mockResolvedValue({ items, total: 7 })
    const wrapper = mount(NotificationDeliveries, { global: { stubs } })
    await flushPromises()
    expect(api.failures).toHaveBeenCalledWith(0)
    expect(wrapper.text()).toContain('7 records')
    expect(wrapper.get('details.handoff').attributes('open')).toBeUndefined()
    expect(wrapper.get('details.handoff > summary').text()).not.toContain('event-')
    expect(wrapper.findAll('.handoff .copy-diagnostics')).toHaveLength(7)
    expect(wrapper.text()).not.toContain('episode-1')
    expect(wrapper.text().match(/通知方案解析失败/g)).toHaveLength(7)
    expect(writeText).not.toHaveBeenCalled()
    await wrapper.get('.handoff .copy-diagnostics').trigger('click')
    await flushPromises()
    expect(writeText.mock.calls[0][0]).not.toContain('episode-1')
    await wrapper.get('.handoff .toggle-ids').trigger('click')
    expect(wrapper.get('.handoff .identifiers').text()).toContain('episode-1')
    await wrapper.get('.handoff .copy-with-ids').trigger('click')
    expect(writeText.mock.calls[1][0]).toContain('Source ID = episode-1\nEvent ID = event-0')
    expect(wrapper.get('.handoff .copy-with-ids').text()).toBe('Copied')
    expect(wrapper.findAllComponents(DataTableStub)[0].props('data')).toEqual([])
    cleanups.forEach(cleanup => cleanup())
    await nextTick()
    expect(wrapper.text()).not.toContain('event-6')
    wrapper.unmount()
  })

  it('clears the reminder for one tenant and account, keeps history and alerts on a new failure', async () => {
    const failure = {
      id: 'event-1',
      source: '告警',
      source_id: 'alarm-id',
      created_at: '2026-11-01T00:00:00Z',
      reason: '未提交'
    }
    api.failures.mockResolvedValue({ items: [failure], total: 1 })
    const open = async () => {
      const page = mount(NotificationDeliveries, { global: { stubs } })
      await flushPromises()
      return page
    }
    const auth = authStateProxy.current as typeof authState
    const key = 'notification:cleared:' + JSON.stringify([auth.userInfo.tenant_id, auth.userInfo.userId])
    localStorage.removeItem(key)
    try {
      const first = await open()
      await first.get('.clear-reminder').trigger('click')
      expect(first.find('.handoff').exists()).toBe(false)
      expect(localStorage.getItem(key)).not.toContain('alarm-id')
      first.unmount()
      const next = await open()
      expect(next.find('.handoff').exists()).toBe(false)
      await next.get('.failure-history').trigger('click')
      expect(next.get('.handoff.history').text()).toContain('未提交')
      next.unmount()
      auth.userInfo.tenant_id = 'another-tenant'
      const other = await open()
      expect(other.find('.clear-reminder').exists()).toBe(true)
      other.unmount()
      auth.userInfo.tenant_id = 'fixture-tenant'
      api.failures.mockResolvedValue({ items: [{ ...failure, id: 'event-2' }], total: 1 })
      const changed = await open()
      expect(changed.find('.clear-reminder').exists()).toBe(true)
      changed.unmount()
    } finally {
      localStorage.removeItem(key)
    }
  })

  it('shows a blocked request with zero deliveries as not sent and keeps the block reason', async () => {
    api.listNotifications.mockResolvedValue({ data: { items: [blockedRequest('blocked-1')], total: 1 } })
    const wrapper = mount(NotificationDeliveries, { global: { stubs } })
    await flushPromises()

    const requestTable = wrapper.findAllComponents(DataTableStub)[0]
    expect(requestTable.props('data')).toEqual([blockedRequest('blocked-1')])
    const viewButton = requestTable.find('button')
    expect(viewButton.text()).toBe('View')
    await viewButton.trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('Not sent')
    expect(wrapper.text()).toContain('Policy version unavailable. Select a published policy.')
    expect(wrapper.text()).not.toContain('group_revision_unavailable')
    writeText.mockRejectedValueOnce(new Error('denied'))
    await wrapper.get('.qa-modal .copy-diagnostics').trigger('click')
    await flushPromises()
    expect(writeText.mock.calls[0][0]).toContain('Policy version unavailable')
    expect(writeText.mock.calls[0][0]).not.toContain('group_revision_unavailable')
    expect(wrapper.get('.qa-modal .copy-diagnostics').text()).toContain('Copy failed')
    expect(wrapper.findAll('button').some(button => /resend/i.test(button.text()))).toBe(false)
    expect(api.getDelivery).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('explains blocked notifications and distinguishes provider acceptance from delivery in Chinese', () => {
    const zh = (label: string) => label
    const blocked = blockedRequest('notice')
    expect(requestOutcome({ ...blocked, blockedReason: 'app_no_active_devices' }, zh).hint).toContain('登录应用')
    expect(requestOutcome({ ...blocked, blockedReason: 'source_projection_unavailable' }, zh).hint).toContain(
      '规则关联的通知方案'
    )
    const row: NotificationV2.NotificationView = {
      ...blocked,
      intakeStatus: 'ready',
      blockedReason: undefined,
      deliveries: [{ ...delivery('notice'), simulated: false, deliveryStatus: 'unsupported' }]
    }
    expect(requestOutcome(row, zh)).toMatchObject({ label: '服务商已接受', hint: expect.stringContaining('无法确认') })
    row.deliveries[0].simulated = true
    expect(requestOutcome(row, zh).label).toBe('模拟发送')
  })

  it('labels accepted-without-receipt and unknown delivery rows without offering a resend action', async () => {
    const accepted = {
      ...delivery('accepted-no-receipt'),
      dispatchStatus: 'accepted' as const,
      deliveryStatus: 'unsupported' as const
    }
    const unknown = { ...delivery('unknown'), dispatchStatus: 'unknown' as const, deliveryStatus: 'unknown' as const }
    api.listDeliveries.mockResolvedValue({ data: { items: [accepted, unknown], total: 2 } })
    const wrapper = mount(NotificationDeliveries, { global: { stubs } })
    await flushPromises()

    const deliveryTable = tableWithDeliveries(wrapper)
    expect(deliveryTable.props('data')).toEqual([accepted, unknown])
    expect(wrapper.text()).toContain('Provider accepted; this channel has no delivery receipt')
    expect(wrapper.text()).toContain('Acceptance is unknown; the system will not retry automatically')
    expect(wrapper.findAll('button').some(button => /retry|resend/i.test(button.text()))).toBe(false)
    wrapper.unmount()
  })

  it('labels a simulated delivered record without claiming real delivery', async () => {
    api.listDeliveries.mockResolvedValue({
      data: {
        items: [{ ...delivery('simulated'), simulated: true, dispatchStatus: 'accepted', deliveryStatus: 'delivered' }],
        total: 1
      }
    })
    const wrapper = mount(NotificationDeliveries, { global: { stubs } })
    await flushPromises()
    expect(wrapper.text()).toContain('Simulation: no external delivery; does not indicate real delivery')
    expect(wrapper.text()).not.toContain('Provider reports delivered')
    wrapper.unmount()
  })

  it('renders every dispatch and delivery status combination with the correct two-axis wording', async () => {
    const dispatchStatuses: NotificationV2.DispatchStatus[] = ['queued', 'sending', 'accepted', 'failed', 'unknown']
    const deliveryStatuses: NotificationV2.DeliveryStatus[] = [
      'unsupported',
      'pending',
      'delivered',
      'failed',
      'unknown'
    ]
    const rows = dispatchStatuses.flatMap(dispatchStatus =>
      deliveryStatuses.map(deliveryStatus => ({
        ...delivery(`${dispatchStatus}-${deliveryStatus}`),
        dispatchStatus,
        deliveryStatus
      }))
    )
    api.listDeliveries.mockResolvedValue({ data: { items: rows, total: rows.length } })
    const wrapper = mount(NotificationDeliveries, { global: { stubs } })
    await flushPromises()

    const table = tableWithDeliveries(wrapper)
    const renderedRows = table.findAll('.qa-row')
    expect(renderedRows).toHaveLength(25)
    const acceptedCopy: Record<NotificationV2.DeliveryStatus, string> = {
      unsupported: 'Provider accepted; this channel has no delivery receipt',
      pending: 'Provider accepted; waiting for a delivery receipt',
      delivered: 'Provider reports delivered; this does not mean read',
      failed: 'Provider reports delivery failed',
      unknown: 'Delivery status is unknown; the system will not retry automatically'
    }
    const dispatchCopy: Record<NotificationV2.DispatchStatus, string> = {
      queued: 'Queued',
      sending: 'Submitting',
      accepted: '',
      failed: 'Sending failed',
      unknown: 'Acceptance is unknown; the system will not retry automatically'
    }
    for (const [index, row] of rows.entries()) {
      const rendered = renderedRows[index]
      expect(rendered.text()).not.toContain(row.source.id)
      expect(rendered.text()).toContain(row.recipient.display)
      expect(rendered.text()).toContain(dispatchCopy[row.dispatchStatus] || acceptedCopy[row.deliveryStatus])
    }
    expect(wrapper.findAll('button').some(button => /retry|resend/i.test(button.text()))).toBe(false)
    wrapper.unmount()
  })

  it('pauses detail polling while hidden, resumes while visible, and stops on unmount', async () => {
    vi.useFakeTimers()
    api.listDeliveries.mockResolvedValue({ data: { items: [delivery('polling')], total: 1 } })
    let hidden = false
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden })
    const wrapper = mount(NotificationDeliveries, { global: { stubs } })
    await flushPromises()
    const viewButton = wrapper.findAll('button').find(button => button.text() === 'View')
    expect(viewButton).toBeDefined()
    await viewButton!.trigger('click')
    await flushPromises()
    expect(api.getDelivery).toHaveBeenCalledTimes(1)

    hidden = true
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.advanceTimersByTimeAsync(3000)
    expect(api.getDelivery).toHaveBeenCalledTimes(1)

    hidden = false
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.advanceTimersByTimeAsync(3000)
    await flushPromises()
    expect(api.getDelivery).toHaveBeenCalledTimes(2)

    wrapper.unmount()
    await vi.advanceTimersByTimeAsync(6000)
    expect(api.getDelivery).toHaveBeenCalledTimes(2)
    vi.useRealTimers()
  })

  it('keeps request identifiers out of the list and verifies the full address in a mixed outcome', async () => {
    const first = {
      ...delivery('first'),
      notificationId: 'request-123',
      simulated: false,
      deliveryStatus: 'delivered' as const
    }
    const second = { ...delivery('second'), notificationId: first.notificationId, dispatchStatus: 'failed' as const }
    const notification = {
      ...blockedRequest(first.notificationId),
      policyId: 'policy-uuid',
      policyRevision: 3,
      actionId: 'action-id',
      intakeStatus: 'ready',
      blockedReason: undefined,
      deliveries: [first, second]
    }
    api.listGroups.mockResolvedValue({
      data: { items: [{ id: 'policy-uuid', revision: 3, name: 'Fish pond alerts' }], total: 1 }
    })
    api.listInstances.mockResolvedValue({ data: { items: [{ id: 'instance-1', name: 'SMTP mailbox' }], total: 1 } })
    api.listNotifications.mockResolvedValue({ data: { items: [notification], total: 1 } })
    api.getDelivery.mockResolvedValueOnce({ data: first }).mockResolvedValueOnce({
      data: {
        ...second,
        notificationId: 'unrelated',
        recipient: { display: 'wrong-recipient' }
      }
    })
    const wrapper = mount(NotificationDeliveries, { global: { stubs } })
    await flushPromises()
    const table = wrapper.findAllComponents(DataTableStub)[0]
    expect(table.text()).toContain('Partially failed')
    expect(table.text()).toContain('Fish pond alerts')
    for (const id of [notification.source.id, notification.policyId, notification.actionId])
      expect(table.text()).not.toContain(id)
    expect(api.getDelivery).not.toHaveBeenCalled()
    await table.get('button').trigger('click')
    await flushPromises()
    const drawer = wrapper.get('.qa-modal')
    expect(drawer.text()).toContain(first.recipient.display)
    expect(drawer.text()).toContain('SMTP mailbox')
    expect(drawer.text()).not.toContain('wrong-recipient')
    expect(drawer.text()).toContain('could not be verified')
    expect(drawer.text()).not.toMatch(/action-id|request-123|policy-uuid|accepted|unsupported/)
    expect(writeText).not.toHaveBeenCalled()
    await drawer.get('.copy-diagnostics').trigger('click')
    await flushPromises()
    const copied = writeText.mock.calls[0][0] as string
    expect(copied).toContain('Fish pond alerts')
    expect(copied).toContain('Channel = SMTP mailbox')
    expect(copied).toContain('Dispatch status = Accepted')
    expect(copied).not.toMatch(/action-id|request-123|instance-1|policy-uuid/)
    await drawer.get('.toggle-ids').trigger('click')
    expect(drawer.text()).toContain('action-id')
    expect(drawer.text()).toContain('request-123')
    expect(drawer.text()).toContain('instance-1')
    await drawer.get('.copy-with-ids').trigger('click')
    expect(writeText.mock.calls[1][0]).toContain('action-id')
    expect(writeText.mock.calls[1][0]).not.toContain(first.recipient.display)
    await drawer.get('.toggle-ids').trigger('click')
    expect(drawer.text()).not.toContain('request-123')
    expect(copied).not.toContain(first.recipient.display)
    expect(copied).not.toContain('wrong-recipient')
    wrapper.unmount()
  })

  it('does not mark a simulated receipt as delivered when the request summary omits its flag', async () => {
    const target = { ...delivery('sim'), simulated: true, deliveryStatus: 'delivered' }
    const notification = {
      ...blockedRequest(target.notificationId),
      intakeStatus: 'ready',
      blockedReason: undefined,
      deliveries: [{ deliveryId: 'sim', deliveryStatus: 'delivered', dispatchStatus: 'accepted', attemptCount: 1 }]
    }
    api.listNotifications.mockResolvedValue({ data: { items: [notification], total: 1 } })
    api.listDeliveries.mockResolvedValue({ data: { items: [target], total: 1 } })
    const wrapper = mount(NotificationDeliveries, { global: { stubs } })
    await flushPromises()
    const table = wrapper.findAllComponents(DataTableStub)[0]
    expect(table.text()).toContain('Simulation')
    expect(table.text()).not.toContain('Delivered')
    wrapper.unmount()
  })

  it('clears the detail timer when the drawer closes', async () => {
    vi.useFakeTimers()
    api.listDeliveries.mockResolvedValue({ data: { items: [delivery('close')], total: 1 } })
    const wrapper = mount(NotificationDeliveries, { global: { stubs } })
    await flushPromises()
    const viewButton = wrapper.findAll('button').find(button => button.text() === 'View')
    await viewButton!.trigger('click')
    await flushPromises()
    expect(api.getDelivery).toHaveBeenCalledTimes(1)

    await wrapper.get('[data-close-details]').trigger('click')
    await vi.advanceTimersByTimeAsync(6000)
    expect(api.getDelivery).toHaveBeenCalledTimes(1)
    wrapper.unmount()
    vi.useRealTimers()
  })
})
