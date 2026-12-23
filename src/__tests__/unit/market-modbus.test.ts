import { afterEach, expect, it, vi } from 'vitest'
import { importMarketModbus } from '@/service/api/market-modbus'
import type { TemplateNativeClient } from '@/service/api/template-native'

const source = 'fe72f61b-f61d-480f-8508-459df429900a'
const config = {
  id: 'imported-config',
  name: '温湿度',
  device_type: '1',
  protocol_type: 'MODBUS_TCP',
  native_thing_model_id: 'local-model',
  native_thing_model_revision: 1,
  protocol_config: JSON.stringify({
    host: 'do-not-copy',
    CommandRawList: [{ FunctionCode: 3, Interval: 30, StartingAddress: 140 }]
  })
}
const status = {
  enabled: true,
  checkedAt: Date.now() / 1000,
  version: '1.0.2+current',
  providerIds: { standalone: 'provider' }
}
function mockClient() {
  const provider = {
    id: 'provider',
    protocols: ['MODBUS_TCP'],
    deviceKinds: ['standalone'],
    schemaDigest: 'digest',
    configurationSchema: { 'x-connection-direction': 'platform_to_device' }
  }
  return {
    list: vi.fn().mockResolvedValue({ items: [] }),
    listConnectionProviders: vi.fn().mockResolvedValue({
      items: [
        { ...provider, version: '1.0.1' },
        { ...provider, version: status.version }
      ],
      total: 2
    }),
    create: vi.fn().mockResolvedValue({ template: { id: 'native' } })
  } as unknown as TemplateNativeClient
}
afterEach(() => vi.unstubAllGlobals())
it('pins the installed release, imports only polling commands and reuses the local model on retry', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json(status))
  )
  const client = mockClient()
  expect(await importMarketModbus(client, source, config)).toBe('native')
  const [body, key] = vi.mocked(client.create).mock.calls[0]
  expect(key).toBe('market-modbus:imported-config')
  expect(body.tags).toEqual(['market:' + source])
  expect(body.tags?.[0].length).toBeLessThanOrEqual(64)
  expect(body.configuration.access.providerVersion).toBe(status.version)
  expect(body.configuration.access.parameters).toEqual({
    CommandRawList: JSON.parse(config.protocol_config).CommandRawList
  })
  expect(body.configuration.access.onlinePolicy.timeoutSeconds).toBe(90)
  vi.mocked(client.list).mockResolvedValue({ items: [{ ...body, id: 'native' }] } as Awaited<
    ReturnType<typeof client.list>
  >)
  expect(await importMarketModbus(client, source, config)).toBe('native')
  expect(client.create).toHaveBeenCalledTimes(1)
})
it('does not create a template against a disabled plugin and can retry', async () => {
  const client = mockClient()
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValueOnce(Response.json({ ...status, enabled: false }))
      .mockResolvedValueOnce(Response.json(status))
  )
  await expect(importMarketModbus(client, source, config)).rejects.toThrow('Modbus')
  expect(client.create).not.toHaveBeenCalled()
  expect(await importMarketModbus(client, source, config)).toBe('native')
})
it('rejects write commands before resolving a plugin', async () => {
  const client = mockClient()
  await expect(
    importMarketModbus(client, source, {
      ...config,
      protocol_config: '{"CommandRawList":[{"FunctionCode":6,"Interval":10}]}'
    })
  ).rejects.toThrow('采集表')
  expect(client.listConnectionProviders).not.toHaveBeenCalled()
})
