import assert from 'node:assert/strict'
import test from 'node:test'
import {
  serviceReportTime,
  serviceDeviceDetail,
  serviceDeviceFilters,
  serviceDevicePage,
  serviceReadings
} from './service-devices'

test('service device management requests scoped pages, exact access points and offline status without dropping zero', () => {
  assert.deepEqual(serviceDeviceFilters(1, 20), { page: 1, page_size: 20, access_way: 'B' })
  assert.deepEqual(serviceDeviceFilters(2, 20, 'access-b', '  plc-1 ', 0), {
    page: 2,
    page_size: 20,
    access_way: 'B',
    service_access_id: 'access-b',
    search: 'plc-1',
    is_online: 0
  })
})

test('service devices retain the server total without needing the omitted service_access_id in each row', () => {
  const row = { id: 'id', name: 'PLC', device_number: 'abc', access_way: 'B', is_online: 1 }
  assert.deepEqual(serviceDevicePage({ list: [row], total: 500 }), { rows: [row], total: 500 })
  assert.deepEqual(serviceDevicePage({ list: null, total: 0 }), { rows: [], total: 0 })
  assert.throws(() => serviceDevicePage({ list: [{ ...row, access_way: 'A' }], total: 1 }))
  const full = { ...row, voucher: 'secret', protocol_config: 'hidden', tenant_id: 'private' }
  assert.deepEqual(serviceDeviceDetail(full, 'id'), { ...row, device_config_name: '' })
  assert.throws(() => serviceDeviceDetail(full, 'another'))
  assert.throws(() => serviceDeviceDetail({ ...row, access_way: 'A' }, 'id'))
})

test('service readings preserve zero, false and structured values and reject another device', () => {
  const values = [0, false, { energy: 100 }]
  const data = values.map((value, index) => ({
    key: 'key' + index,
    device_id: 'device-1',
    tenant_id: 'tenant',
    value,
    ts: '2026-12-26T09:00:00Z',
    unit: '',
    label: '',
    name: ''
  }))
  assert.deepEqual(
    serviceReadings(data, 'device-1').map(row => row.value),
    values
  )
  assert.throws(() => serviceReadings(data, 'device-2'))
  assert.deepEqual(serviceReadings(null, 'device-1'), [])
})

test('missing and invalid service timestamps are never replaced with the current time', () => {
  for (const ts of [undefined, null, '', 'bad', 0, '0001-01-01T00:00:00Z']) {
    assert.equal(serviceReportTime(ts), '暂无上报时间')
  }
  assert.match(serviceReportTime('2026-12-26T10:00:00Z'), /^2026-12-/)
})
