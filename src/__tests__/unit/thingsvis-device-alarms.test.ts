import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createEventAlarmReader } from '@/utils/thingsvis/event-alarms'
import { buildRequestedAlarmStatusData } from '@/utils/thingsvis/device-alarms'

const api = vi.hoisted(() => ({
  alarms: vi.fn(),
  rules: vi.fn(),
  status: vi.fn(),
  history: vi.fn()
}))
vi.mock('@/service/api/automation-native-client', () => ({ automationNative: api }))
vi.mock('@/service/api/device', () => ({ deviceAlarmStatus: api.status, deviceAlarmHistory: api.history }))

const fields = ['device_alarm_active', 'device_alarm_highest_level', 'device_alarm_count', 'device_alarm_color']
const read = () => buildRequestedAlarmStatusData(fields, 'sensor')
const alarm = { subject_id: 'sensor', id: 'alarm', level: 'M', state: 'active' }
const missing = {
  device_alarm_active: null,
  device_alarm_highest_level: null,
  device_alarm_count: null,
  device_alarm_color: '#94a3b8'
}

describe('embedded device alarms', () => {
  beforeEach(() => {
    vi.resetAllMocks()
  })

  it('updates matched events only and clears them after complete recovery on the same device', async () => {
    const read = createEventAlarmReader()
    const fields = ['temperature', 'power', 'unrelated']
    const policies = async () => [{ id: 'policy-a', name: 'temperature' }]
    const empty = async () => ({ alarms: [], total: 0, offset: 0 })
    const pages = vi
      .fn()
      .mockResolvedValueOnce({ alarms: [{ ...alarm, policy_id: 'policy-a', policy_key: 'p' }], total: 2, offset: 0 })
      .mockResolvedValueOnce({ alarms: [{ ...alarm, id: 'second', policy_key: 'power' }], total: 2, offset: 1 })
    expect(await read('sensor', fields, pages, policies)).toEqual({
      temperature: expect.objectContaining({ active: true }),
      power: expect.objectContaining({ active: true })
    })
    expect(pages).toHaveBeenLastCalledWith(1)
    await expect(
      read('other', fields, vi.fn().mockResolvedValue({ alarms: [alarm], total: 1, offset: 0 }), policies)
    ).rejects.toThrow('设备告警范围不匹配')
    expect(await read('sensor', fields, empty, policies)).toEqual({
      temperature: { active: false },
      power: { active: false }
    })
    expect(await read('other', fields, empty, policies)).toEqual({})
  })

  it('follows the selected device from normal through escalation, loss of data and recovery', async () => {
    const empty = { alarms: [], total: 0, offset: 0 }
    api.alarms.mockResolvedValueOnce(empty)
    const normal = await read()
    expect(normal).toEqual({
      device_alarm_active: 0,
      device_alarm_count: 0,
      device_alarm_highest_level: '',
      device_alarm_color: '#16a34a'
    })
    for (const [level, label, color] of [
      ['L', 'info', '#eab308'],
      ['M', 'warning', '#eab308'],
      ['H', 'critical', '#dc2626']
    ]) {
      api.alarms.mockResolvedValueOnce({ alarms: [{ ...alarm, level }], total: 1, offset: 0 })
      expect(await read()).toEqual({
        device_alarm_active: 1,
        device_alarm_count: 1,
        device_alarm_highest_level: label,
        device_alarm_color: color
      })
    }
    api.alarms.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(empty)
    expect(await read()).toEqual(missing)
    expect(await read()).toEqual(normal)
    expect(api.alarms).toHaveBeenCalledWith('sensor', 'active', 200, 0)
    expect(api.status).not.toHaveBeenCalled()
    expect(api.rules).not.toHaveBeenCalled()
  })

  it('keeps older acknowledged but uncleared critical alarms across pages', async () => {
    api.alarms.mockResolvedValueOnce({ alarms: [alarm], offset: 0, total: 2 }).mockResolvedValueOnce({
      alarms: [{ ...alarm, id: 'older', level: 'H', acked_at: '2026-01-02' }],
      offset: 1,
      total: 2
    })
    expect(await read()).toMatchObject({ device_alarm_count: 2, device_alarm_highest_level: 'critical' })
    expect(api.alarms).toHaveBeenLastCalledWith('sensor', 'active', 200, 1)
  })

  it('separates current severity from the latest recovered alarm and its details', async () => {
    api.alarms.mockResolvedValueOnce({ alarms: [], offset: 0, total: 0 }).mockResolvedValueOnce({
      alarms: [{ ...alarm, policy_id: 'p', state: 'cleared', opened_at: '2026-01-01' }],
      offset: 0,
      total: 1
    })
    api.rules.mockResolvedValueOnce({ rules: [{ id: 'p', name: '温室高温' }] })
    expect(
      await buildRequestedAlarmStatusData(
        [...fields, 'device_alarm_rows', 'latest_device_alarm_level', 'latest_device_alarm_title'],
        'sensor'
      )
    ).toMatchObject({
      device_alarm_active: 0,
      device_alarm_highest_level: '',
      latest_device_alarm_level: 'warning',
      latest_device_alarm_title: '温室高温',
      device_alarm_rows: [{ title: '温室高温 · 已恢复', level: 'success' }]
    })
  })

  it('does not accept a different device, incomplete pagination or an unavailable service as normal', async () => {
    api.alarms
      .mockResolvedValueOnce({ alarms: [{ ...alarm, subject_id: 'other' }], offset: 0, total: 1 })
      .mockResolvedValueOnce({ alarms: [], offset: 0, total: 1 })
    expect(await read()).toEqual(missing)
    expect(await read()).toEqual(missing)
    api.alarms.mockRejectedValueOnce(new Error('unavailable'))
    expect(await read()).toEqual(missing)
    expect(api.status).not.toHaveBeenCalled()
  })

  it('skips unrelated telemetry and unbound templates', async () => {
    expect(await buildRequestedAlarmStatusData(['temperature'], 'sensor')).toEqual({})
    expect(await buildRequestedAlarmStatusData(fields, '__template__')).toEqual({})
    expect(api.alarms).not.toHaveBeenCalled()
  })
})
