import { describe, expect, it } from 'vitest'
import { supportsTopicMapping, protocolName } from '@/views/device/config-edit/protocol-options'

function canMap(protocol: string, setting?: boolean | string) {
  return supportsTopicMapping({
    protocol,
    parameters: { __topic_mapping__: setting }
  })
}

describe('设备模板主题映射', () => {
  it.each(['modbus-tcp', 'MODBUS_TCP', 'Modbus RTU', 'modbus_rtu', 'Modbus'])(
    'does not offer MQTT topic editing on %s',
    protocol => {
      expect(canMap(protocol)).toBe(false)
    }
  )
  it('keeps MQTT editing and honors the disabled flag', () => {
    expect(canMap('MQTT')).toBe(true)
    expect(canMap('mqtt', 'false')).toBe(false)
    expect(canMap('mqtt', false)).toBe(false)
    expect(canMap('other', true)).toBe(true)
    expect(protocolName('MODBUS_TCP')).toBe('Modbus TCP')
  })
})
