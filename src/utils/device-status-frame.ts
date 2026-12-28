export const deviceStatusPath = '/device/online/status/ws/batch'

// The first frame is a snapshot. Later frames carry one device change.
export function readDeviceStatus(frame: unknown, deviceId: string) {
  if (!deviceId) return
  const rows = Array.isArray(frame) ? frame : [frame]
  for (const row of rows) {
    if (row?.device_id !== deviceId || (row.is_online !== 0 && row.is_online !== 1)) continue
    return {
      is_online: row.is_online as 0 | 1,
      online_text: row.is_online === 1 ? '在线' : '离线',
      online_status_updated_at: Date.now()
    }
  }
}
