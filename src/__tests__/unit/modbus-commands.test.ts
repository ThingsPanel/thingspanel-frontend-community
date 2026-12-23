import { it, expect } from 'vitest'
import { command, commandError } from '@/views/device/config-edit/modbus-commands'
import { createNativeDeviceRegistrationAttempt as register } from '@/views/device/manage/modules/native-device-registration'
const a = { ...command(), StartingAddress: 10, Quantity: 2, DataIdentifierListStr: 'temp,humidity' }
const b = { ...command(), StartingAddress: 90, DataIdentifierListStr: 'flow' }
it('accepts separate ranges and independent cycles', () => {
  expect(commandError([a, { ...b, Interval: 15 }])).toBeUndefined()
  expect(commandError([{ ...b, Quantity: 2, DataType: 'float32' }])).toBeUndefined()
})
it('rejects overlapping keys, bad lengths and overflows', () => {
  expect(commandError([a, a])).toContain('重复')
  expect(commandError([{ ...a, StartingAddress: 65535 }])).toContain('地址')
  expect(commandError([{ ...b, DataType: 'float32' }])).toContain('不匹配')
})
it('keeps Modbus addressing per device', () => {
  const common = { name: 'sensor', tags: [], modbus: true, templateId: 'test' }
  expect(
    register({ ...common, deviceKind: 'gateway', modbusRegPkg: 'gateway1' }, 'k').payload.deviceParameters
  ).toEqual({ reg_pkg: 'gateway1' })
  expect(
    register({ ...common, deviceKind: 'subdevice', gatewayId: 'g', subdeviceAddress: '5' }, 'k').payload
  ).toMatchObject({ gatewayId: 'g', subdeviceAddress: '5' })
  expect(() => register({ ...common, deviceKind: 'subdevice', gatewayId: 'g', subdeviceAddress: '248' }, 'k')).toThrow()
  expect(register({ ...common, deviceKind: 'gateway', modbus: false }, 'k').payload.deviceParameters).toBeUndefined()
})

it('sends the direct endpoint only for a direct Modbus template', () => {
  const input = { name: 'meter', tags: [], modbus: true, deviceKind: 'standalone' as const, templateId: 'direct' }
  const endpoint = { host: '192.168.1.50', port: 502, unitId: 1 }
  const payload = register({ ...input, endpoint }, 'request').payload
  expect(payload.deviceParameters).toEqual(endpoint)
  expect(payload).not.toHaveProperty('gatewayId')
  expect(payload).not.toHaveProperty('directAccess')
  expect(register({ ...input, endpoint, modbus: false }, 'request').payload.deviceParameters).toBeUndefined()
  for (const invalid of [
    { port: 0 },
    { port: 65536 },
    { unitId: 248 },
    { unitId: 0 },
    { host: '127.0.0.1' },
    { host: '192.168.1.256' },
    { host: '192.168.1.1:502' }
  ]) {
    expect(() => register({ ...input, endpoint: { ...endpoint, ...invalid } }, 'request')).toThrow()
  }
})
