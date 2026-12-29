import { defineComponent, h } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import naive from 'naive-ui'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { $t } from '@/locales'
import NativeDeviceCredentials from '@/views/device/details/modules/native-device-credentials.vue'

const deviceId = '7c1bdb51-842a-4baa-8f58-4cb27f7132fd'
const activeId = '11111111-1111-1111-1111-111111111111'
const pendingId = '22222222-2222-2222-2222-222222222222'
const { credentials, devices, runtime, toast } = vi.hoisted(() => ({
  credentials: { list: vi.fn(), create: vi.fn(), revoke: vi.fn(), rotate: vi.fn() },
  devices: { get: vi.fn() },
  runtime: { readConnectionInfo: vi.fn() },
  toast: { info: vi.fn(), success: vi.fn(), error: vi.fn(), warning: vi.fn() }
}))

vi.mock('@/service/api/device-credentials-native', () => ({
  deviceCredentialsNative: credentials,
  DeviceCredentialNativeError: class extends Error {}
}))
vi.mock('@/service/api/device-native', () => ({ deviceNative: devices }))
vi.mock('@/service/api/device-runtime-native', () => ({ deviceRuntimeNative: runtime }))
vi.mock('@/store/modules/auth', async () => {
  const { reactive } = await import('vue')
  return { useAuthStore: () => reactive({ token: 'session', userInfo: { id: 'u1', tenant_id: 't1' } }) }
})
vi.mock('vue-router', () => ({ onBeforeRouteLeave: vi.fn(), onBeforeRouteUpdate: vi.fn() }))
vi.mock('naive-ui', async importOriginal => {
  const original = await importOriginal<typeof import('naive-ui')>()
  return { ...original, useMessage: () => toast }
})

// A popconfirm that confirms on trigger click, so the confirmed flow runs without a popover.
const Popconfirm = defineComponent({
  props: { onPositiveClick: { type: Function, default: undefined } },
  setup(props, { slots }) {
    return () =>
      h('span', { onClick: () => (props.onPositiveClick as (() => void) | undefined)?.() }, slots.trigger?.())
  }
})

function summary(id: string, status: string, extra: Record<string, unknown> = {}) {
  return {
    id,
    deviceId,
    kind: 'token',
    status,
    publicIdentifier: null,
    fingerprint: 'a'.repeat(64),
    createdAt: '2026-10-29T01:00:00Z',
    revokedAt: null,
    ...extra
  }
}

const accepted = { operationId: '9b1b3c0e-5f5d-4d0f-9d0e-0c1b6f3a1e11', state: 'pending' }

async function mountPage() {
  const wrapper = mount(NativeDeviceCredentials, {
    props: { id: deviceId },
    global: {
      mocks: { $t },
      plugins: [
        naive,
        {
          install: (app: any) => {
            app.component('NPopconfirm', Popconfirm)
            app.component('n-popconfirm', Popconfirm)
          }
        }
      ]
    },
    attachTo: document.body
  })
  await flushPromises()
  return wrapper
}

const buttons = (wrapper: Awaited<ReturnType<typeof mountPage>>, label: string) =>
  wrapper.findAll('button').filter(button => button.text() === label)

describe('device credentials page: rotation, revocation and connection info', () => {
  beforeEach(() => {
    Object.values(credentials).forEach(fn => fn.mockReset())
    Object.values(toast).forEach(fn => fn.mockReset())
    devices.get.mockReset().mockResolvedValue({ device: { resourceVersion: 5 }, etag: '"sha256-x"' })
    runtime.readConnectionInfo.mockReset().mockResolvedValue({
      deviceId,
      protocol: 'mqtt',
      endpoint: null,
      clientIdentifier: null,
      gatewayId: null,
      observedAt: null
    })
    credentials.list.mockResolvedValue({
      items: [
        summary(activeId, 'active'),
        summary(pendingId, 'pending'),
        summary('33333333-3333-3333-3333-333333333333', 'revoked', { runtimeConfirmation: 'confirmed' })
      ],
      page: 1,
      pageSize: 20,
      total: 3
    })
  })

  it('keeps imported source credentials read-only and does not fetch a misleading empty native list', async () => {
    runtime.readConnectionInfo.mockResolvedValue({
      protocol: 'CTWING',
      endpoint: null,
      importedAccess: { sourceOwner: 'community', readOnly: true }
    })
    const wrapper = await mountPage()
    expect(wrapper.text()).toContain('CTWING')
    expect(wrapper.text()).toContain('由源系统管理')
    expect(wrapper.text()).not.toContain('设置登录信息')
    expect(wrapper.text()).not.toContain('还没有设置设备登录信息')
    expect(credentials.list).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('shows redacted connection info and offers revoke only for credentials that are not revoked', async () => {
    runtime.readConnectionInfo.mockResolvedValueOnce({
      deviceId,
      protocol: 'mqtt',
      endpoint: null,
      clientIdentifier: null,
      gatewayId: null,
      observedAt: null,
      mqttTopics: {
        available: true,
        reason: null,
        mappingVersion: 'standard-v1',
        items: [{ purpose: 'command', direction: 'subscribe', topic: 'devices/command/device-number/+' }]
      }
    })
    const wrapper = await mountPage()
    const text = wrapper.text()
    expect(text).toContain('mqtt')
    expect(text).toContain('devices/command/device-number/+')
    expect(text).toContain('未配置（由部署方提供）')
    expect(buttons(wrapper, '撤销')).toHaveLength(2)
    expect(buttons(wrapper, '启用新登录信息')).toHaveLength(1)
  })

  it('revokes with the freshly read device version and a key, then reloads the list', async () => {
    credentials.revoke.mockResolvedValue(accepted)
    const wrapper = await mountPage()
    await buttons(wrapper, '撤销')[0].element.parentElement!.click()
    await flushPromises()
    expect(devices.get).toHaveBeenCalledWith(deviceId)
    expect(credentials.revoke).toHaveBeenCalledTimes(1)
    const [id, credentialId, body, key] = credentials.revoke.mock.calls[0]
    expect([id, credentialId]).toEqual([deviceId, activeId])
    expect(body.expectedDeviceVersion).toBe(5)
    expect(body.reason).toBeTruthy()
    expect(key).toMatch(/^[A-Za-z0-9._:-]{8,128}$/)
    expect(toast.success).not.toHaveBeenCalled()
    expect(toast.info).toHaveBeenCalled()
    expect(wrapper.text()).toContain('撤销中')
    expect(credentials.list.mock.calls.length).toBeGreaterThanOrEqual(2)
    wrapper.unmount()
  })

  it('waits for runtime confirmation on reload, polls the same page and stops at confirmation', async () => {
    vi.useFakeTimers()
    const row = (runtimeConfirmation: string, runtimeFailureCode?: string) => ({
      items: [summary(activeId, 'revoked', { runtimeConfirmation, runtimeFailureCode })],
      page: 1,
      total: 1
    })
    credentials.list.mockResolvedValueOnce(row('pending', 'RUNTIME_UNAVAILABLE')).mockResolvedValueOnce(row('confirmed'))
    const wrapper = await mountPage()
    try {
      expect(wrapper.text()).toContain('撤销中')
      expect(wrapper.text()).toContain('自动重试')
      expect(wrapper.text()).not.toContain('已撤销')
      expect(buttons(wrapper, '撤销')).toHaveLength(0)
      await vi.advanceTimersByTimeAsync(1500)
      expect(wrapper.text()).toContain('已撤销')
      expect(wrapper.text()).not.toContain('撤销中')
      await vi.advanceTimersByTimeAsync(3000)
      expect(credentials.list).toHaveBeenCalledTimes(2)
      expect(credentials.revoke).not.toHaveBeenCalled()
    } finally {
      wrapper.unmount()
      vi.useRealTimers()
    }
  })

  it('never infers completion or renders arbitrary runtime error messages', async () => {
    credentials.list.mockResolvedValue({
      items: [
        summary(activeId, 'revoked'),
        summary(pendingId, 'revoked', { runtimeConfirmation: 'failed', runtimeFailureCode: 'private detail' })
      ],
      page: 1,
      total: 2
    })
    const wrapper = await mountPage()
    expect(wrapper.text()).toContain('撤销中')
    expect(wrapper.text()).toContain('撤销失败')
    expect(wrapper.text()).not.toContain('已撤销')
    expect(wrapper.text()).not.toContain('private detail')
    wrapper.unmount()
  })

  it('keeps a pending first credential in revocation when the list is stale after acceptance', async () => {
    credentials.list.mockResolvedValue({ items: [summary(pendingId, 'pending')], page: 1, total: 1 })
    credentials.revoke.mockResolvedValue(accepted)
    const wrapper = await mountPage()
    try {
      await buttons(wrapper, '撤销')[0].element.parentElement!.click()
      await flushPromises()
      expect(wrapper.text()).toContain('撤销中')
      expect(wrapper.text()).not.toContain('正在激活设备凭据')
      expect(buttons(wrapper, '撤销')).toHaveLength(0)
      expect(wrapper.emitted('credentialActivated')).toBeUndefined()
    } finally {
      wrapper.unmount()
    }
  })

  it('drops a credential action if the selected device changed while reading its version', async () => {
    let resolve!: (response: unknown) => void
    devices.get.mockReturnValueOnce(
      new Promise(done => {
        resolve = done
      })
    )
    const wrapper = await mountPage()
    await buttons(wrapper, '撤销')[0].element.parentElement!.click()
    await wrapper.setProps({ id: '22222222-2222-4222-b222-222222222222' })
    resolve({ device: { resourceVersion: 5 } })
    await flushPromises()
    expect(credentials.revoke).not.toHaveBeenCalled()
    expect(toast.info).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('rotates the active credential onto the pending one', async () => {
    credentials.rotate.mockResolvedValue(accepted)
    const wrapper = await mountPage()
    await buttons(wrapper, '启用新登录信息')[0].element.parentElement!.click()
    await flushPromises()
    const [, credentialId, body] = credentials.rotate.mock.calls[0]
    expect(credentialId).toBe(activeId)
    expect(body).toEqual({ replacementCredentialId: pendingId, overlapSeconds: 0, expectedDeviceVersion: 5 })
  })

  it('reuses the key when the revoke outcome is unknown and takes a new key after a definite refusal', async () => {
    credentials.revoke
      .mockRejectedValueOnce(new TypeError('network down'))
      .mockRejectedValueOnce(Object.assign(new Error('stale'), { status: 412 }))
      .mockResolvedValue(accepted)
    const wrapper = await mountPage()
    for (let i = 0; i < 3; i++) {
      await buttons(wrapper, '撤销')[0].element.parentElement!.click()
      await flushPromises()
    }
    const keys = credentials.revoke.mock.calls.map(call => call[3])
    expect(keys[1]).toBe(keys[0])
    expect(keys[2]).not.toBe(keys[1])
    expect(toast.error).toHaveBeenCalled()
  })

  it('shows a warning instead of connection info when the server cannot provide it', async () => {
    runtime.readConnectionInfo.mockRejectedValue(new Error('device access is not configured'))
    const wrapper = await mountPage()
    expect(wrapper.text()).toContain('尚未设置接入方式')
    expect(wrapper.text()).not.toContain('device access is not configured')
  })

  it('keeps other connection-info errors as the server wrote them', async () => {
    runtime.readConnectionInfo.mockRejectedValue(new Error('runtime unavailable'))
    const wrapper = await mountPage()
    expect(wrapper.text()).toContain('runtime unavailable')
  })

  it('automatically refreshes connection and runtime state when the first MQTT credential becomes active', async () => {
    vi.useFakeTimers()
    credentials.list
      .mockResolvedValueOnce({ items: [summary(pendingId, 'pending')], page: 1, total: 1 })
      .mockResolvedValueOnce({ items: [summary(pendingId, 'active')], page: 1, total: 1 })
    const wrapper = await mountPage()
    try {
      expect(wrapper.text()).toContain('正在激活设备凭据')
      await vi.advanceTimersByTimeAsync(1500)
      expect(wrapper.text()).toContain('已生效')
      expect(runtime.readConnectionInfo).toHaveBeenCalledTimes(2)
      expect(wrapper.emitted('credentialActivated')).toEqual([[deviceId]])
      await vi.advanceTimersByTimeAsync(3000)
      expect(credentials.list).toHaveBeenCalledTimes(2)
    } finally {
      wrapper.unmount()
      vi.useRealTimers()
    }
  })

  it('does not poll a pending replacement when an active credential already exists', async () => {
    vi.useFakeTimers()
    const wrapper = await mountPage()
    try {
      await vi.advanceTimersByTimeAsync(3000)
      expect(credentials.list).toHaveBeenCalledTimes(1)
      expect(wrapper.text()).not.toContain('正在激活设备凭据')
    } finally {
      wrapper.unmount()
      vi.useRealTimers()
    }
  })
})
