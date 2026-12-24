import { expect, it, vi } from 'vitest'
import {
  readThingsVisTemplates,
  nativeAccessFilter,
  readThingsVisDeviceRow,
  readThingsVisGroup,
  readThingsVisPage
} from '@/utils/thingsvis/native-device-row'

const api = vi.hoisted(() => ({ list: vi.fn(), get: vi.fn(), groupsForDevice: vi.fn() }))
vi.mock('@/service/api/device-native', () => ({ deviceNative: api }))
vi.mock('@/service/api/device-group-native', () => ({ deviceGroupNative: api }))

it('reads the exact device and pins its snapshot without inventing a configuration ID', async () => {
  api.get.mockResolvedValueOnce({
    device: {
      id: 'd',
      name: 'pump',
      deviceKind: 'gateway',
      resourceVersion: 6,
      templateId: 'template',
      modelBinding: { modelId: 'm', snapshotId: 's', publishedRevision: 3 }
    }
  })
  api.groupsForDevice.mockResolvedValueOnce([{ id: 'g', name: 'group' }])
  const row = await readThingsVisDeviceRow('d')
  expect(api.get).toHaveBeenCalledWith('d')
  expect(api.groupsForDevice).toHaveBeenCalledWith('d')
  expect(row).toMatchObject({
    id: 'd',
    groupId: 'g',
    device_type: '2',
    nativeBinding: { native_thing_model_snapshot_id: 's', native_binding_revision: 6, native_thing_model_revision: 3 }
  })
  expect(JSON.stringify(row)).not.toContain('template')
  expect(row).not.toHaveProperty('device_config_id')
})

it('rejects a different device without attempting a directory scan', async () => {
  api.get.mockResolvedValueOnce({ device: { id: 'other' } })
  api.groupsForDevice.mockResolvedValueOnce([])
  await expect(readThingsVisDeviceRow('d')).rejects.toThrow('设备标识不一致')
})

it('pages the entire subtree and preserves unknown connectivity and alarm states', async () => {
  const items = Array.from({ length: 100 }, (_, id) => ({ id: String(id), deviceKind: 'standalone' }))
  api.list.mockResolvedValueOnce({ items, total: 101 }).mockResolvedValueOnce({
    items: [
      {
        id: 'last',
        runtimeSummary: { available: true, connectivity: 'unknown' },
        alarmSummary: { available: false, state: 'none' }
      }
    ],
    total: 101
  })
  const rows = await readThingsVisGroup('parent', vi.fn())
  expect(api.list).toHaveBeenLastCalledWith({
    groupId: 'parent',
    includeDescendants: true,
    includeSummaries: true,
    page: 2,
    pageSize: 100
  })
  expect(rows).toHaveLength(101)
  expect(rows[100]?.isOnline).toBeUndefined()
  expect(rows[100]?.warnStatus).toBeUndefined()
})

it('discards stale group results before loading more pages', async () => {
  api.list.mockClear().mockResolvedValueOnce({ items: [], total: 0 })
  const check = vi
    .fn()
    .mockImplementationOnce(() => {})
    .mockImplementationOnce(() => {
      throw new Error('scope')
    })
  await expect(readThingsVisGroup('__ungrouped__', check)).rejects.toThrow('scope')
  expect(api.list).toHaveBeenCalledWith(expect.objectContaining({ groupScope: 'ungrouped' }))
  expect(api.list).toHaveBeenCalledTimes(1)
})

it('keeps devices without a template or model selectable by their real ID', async () => {
  const device = { id: 'sensor-id', name: 'sensor', deviceKind: 'standalone', modelBinding: null, templateId: null }
  api.list.mockResolvedValueOnce({ items: [device], total: 1 })
  const query = { search: 'sensor', page: 1, pageSize: 10 }
  const page = await readThingsVisPage(query)
  expect(api.list).toHaveBeenLastCalledWith({ ...query, includeSummaries: true })
  expect(page.items[0]).toMatchObject({ id: device.id, name: device.name, nativeBinding: null })
  api.get.mockResolvedValueOnce({ device })
  api.groupsForDevice.mockResolvedValueOnce([])
  const selected = await readThingsVisDeviceRow(page.items[0]!.id)
  expect(selected.nativeBinding).toBeNull()
  expect(selected).not.toHaveProperty('device_config_id')
})

it('distinguishes same-name devices by ID when selecting the second result', async () => {
  const items = ['first', 'second'].map(id => ({ id, name: 'sensor', deviceKind: 'standalone', modelBinding: null }))
  api.list.mockResolvedValueOnce({ items, total: 2 })
  const { items: rows } = await readThingsVisPage({ search: 'sensor' })
  api.get.mockResolvedValueOnce({ device: items[1] })
  api.groupsForDevice.mockResolvedValueOnce([])
  expect((await readThingsVisDeviceRow(rows[1]!.id)).id).toBe('second')
  expect(api.get).toHaveBeenLastCalledWith('second')
})

it('keeps service providers separate from protocol filters', () => {
  expect(nativeAccessFilter('service:p1')).toEqual({ accessWay: 'service', providerId: 'p1' })
  expect(nativeAccessFilter('MQTT')).toEqual({ accessWay: 'protocol', protocol: 'mqtt' })
  expect(nativeAccessFilter('')).toEqual({})
})

it('includes templates after the first hundred and fails on a stalled page', async () => {
  const items = Array.from({ length: 100 }, (_, i) => ({ id: String(i), name: 'template' }))
  const list = vi
    .fn()
    .mockResolvedValueOnce({ items, total: 101 })
    .mockResolvedValueOnce({
      items: [{ id: 'last', name: 'last template' }],
      total: 101
    })
  expect((await readThingsVisTemplates({ list }))[100]).toEqual({ value: 'last', label: 'last template' })
  list.mockResolvedValue({ items, total: 101 })
  await expect(readThingsVisTemplates({ list })).rejects.toThrow('刷新')
})
