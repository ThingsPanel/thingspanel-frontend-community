import { expect, it } from 'vitest'
import { fixedGroup, dingTalk, weCom, webhookOrigins } from '@/service/api/notification-kit'

it.each([dingTalk, weCom])('uses the fixed group only for a matching group robot manifest %o', selected => {
  const properties = { kind: { const: 'chat_id' }, address: { const: 'default' } }
  const plugin = { ...selected, manifest: { recipientSchema: { properties } } }
  expect(fixedGroup(plugin)).toEqual({ kind: 'chat_id', address: 'default' })
  expect(fixedGroup({ ...plugin, pluginId: 'other' })).toBeUndefined()
  properties.address.const = 'another'
  expect(fixedGroup(plugin)).toBeUndefined()
})

it('restricts webhook settings to at most 32 comma-separated HTTPS origins', () => {
  expect(webhookOrigins('https://a.test, https://b.test:8443')).toBe('https://a.test,https://b.test:8443')
  for (const item of [
    'http://a.test',
    'https://a.test/path',
    'https://a.test?k=v',
    'https://user@a.test',
    'https://a.test#x',
    Array(33).fill('https://a.test').join(',')
  ])
    expect(webhookOrigins(item)).toBeUndefined()
})
