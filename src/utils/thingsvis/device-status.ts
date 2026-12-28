import { localStg } from '@/utils/storage'
import { getWebsocketServerUrl } from '@/utils/common/tool'
import { deviceStatusPath, readDeviceStatus } from '@/utils/device-status-frame'

type Status = NonNullable<ReturnType<typeof readDeviceStatus>>

// Each device authenticates independently. Losing a status socket must not
// restart telemetry or cancel the retry timer of another subscription.
export function createDeviceStatusSubscriptions(push: (fields: Status, id: string) => void) {
  const subscriptions = new Map<string, () => void>()

  function ensure(id?: string) {
    if (!id || subscriptions.has(id)) return
    const deviceId = id
    let socket: WebSocket | undefined
    let retry: ReturnType<typeof setTimeout> | undefined
    let heartbeat: ReturnType<typeof setInterval> | undefined

    function open() {
      const token = localStg.get('token')
      if (!token) {
        retry = setTimeout(open, 3000)
        return
      }
      let ws: WebSocket
      try {
        ws = new WebSocket(getWebsocketServerUrl() + deviceStatusPath)
      } catch {
        retry = setTimeout(open, 3000)
        return
      }
      socket = ws
      ws.onopen = () => {
        if (socket !== ws) return
        ws.send(JSON.stringify({ device_ids: [deviceId], token }))
        heartbeat = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) ws.send('ping')
        }, 8000)
      }
      ws.onmessage = event => {
        if (socket !== ws || typeof event.data !== 'string' || event.data === 'pong') return
        let frame: unknown
        try {
          frame = JSON.parse(event.data)
        } catch {
          return
        }
        const status = readDeviceStatus(frame, deviceId)
        if (status) push(status, deviceId)
      }
      ws.onclose = () => {
        if (socket !== ws) return
        socket = undefined
        clearInterval(heartbeat)
        retry = setTimeout(open, 3000)
      }
    }

    subscriptions.set(deviceId, () => {
      clearTimeout(retry)
      clearInterval(heartbeat)
      const ws = socket
      socket = undefined
      ws?.close()
    })
    open()
  }

  function clear() {
    for (const stop of subscriptions.values()) stop()
    subscriptions.clear()
  }

  return { ensure, clear }
}
