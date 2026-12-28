import { expect, it, vi } from 'vitest'
import { createDeviceStatusSubscriptions } from '@/utils/thingsvis/device-status'
import { readDeviceStatus } from '@/utils/device-status-frame'

it('selects only the subscribed device from snapshots and subsequent updates', () => {
  const rows = [
    { device_id: 'b', is_online: 1 },
    { device_id: 'a', is_online: 0 }
  ]
  expect(readDeviceStatus(rows, 'a')).toMatchObject({ is_online: 0, online_text: '离线' })
  expect(readDeviceStatus(rows[0], 'b')).toMatchObject({ is_online: 1, online_text: '在线' })
  expect(readDeviceStatus(rows[0], 'a')).toBeUndefined()
  expect(readDeviceStatus({ device_id: 'a', is_online: null }, 'a')).toBeUndefined()
  expect(readDeviceStatus({ is_online: 1 }, 'a')).toBeUndefined()
})

const getToken = vi.hoisted(() => vi.fn())
vi.mock('@/utils/storage', () => ({ localStg: { get: getToken } }))
vi.mock('@/utils/common/tool', () => ({ getWebsocketServerUrl: () => 'ws://test/api/v1' }))

it('subscribes once per device, refreshes credentials on retry and ignores stale sockets', () => {
  vi.useFakeTimers()
  const sockets: Socket[] = []
  class Socket {
    static OPEN = 1
    readyState = 1
    onopen = vi.fn()
    onmessage = vi.fn()
    onclose = vi.fn()
    send = vi.fn()
    close = vi.fn(() => this.onclose())
    constructor(public url: string) {
      sockets.push(this)
    }
  }
  vi.stubGlobal('WebSocket', Socket)
  const push = vi.fn()
  const status = createDeviceStatusSubscriptions(push)
  try {
    getToken.mockReturnValue('first')
    status.ensure('a')
    status.ensure('a')
    expect(sockets).toHaveLength(1)
    const first = sockets[0]
    expect(first.url).toBe('ws://test/api/v1/device/online/status/ws/batch')
    first.onopen()
    expect(first.send).toHaveBeenCalledWith(JSON.stringify({ device_ids: ['a'], token: 'first' }))
    first.onmessage({ data: JSON.stringify([{ device_id: 'a', is_online: 1 }]) })
    expect(push).toHaveBeenCalledWith(expect.objectContaining({ is_online: 1 }), 'a')
    vi.advanceTimersByTime(8000)
    expect(first.send).toHaveBeenLastCalledWith('ping')
    first.onclose()
    getToken.mockReturnValue('updated')
    vi.advanceTimersByTime(3000)
    expect(sockets).toHaveLength(2)
    sockets[1].onopen()
    expect(sockets[1].send).toHaveBeenCalledWith(JSON.stringify({ device_ids: ['a'], token: 'updated' }))
    first.onmessage({ data: JSON.stringify({ device_id: 'a', is_online: 0 }) })
    status.clear()
    sockets[1].onmessage({ data: JSON.stringify({ device_id: 'a', is_online: 0 }) })
    expect(push).toHaveBeenCalledTimes(1)
    expect(vi.getTimerCount()).toBe(0)
  } finally {
    status.clear()
    vi.unstubAllGlobals()
    vi.useRealTimers()
  }
})
