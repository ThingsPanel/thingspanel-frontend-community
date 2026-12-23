import { expect, it } from 'vitest'
import {
  fixedGroup,
  dingTalk,
  weCom,
  webhookOrigins,
  notificationEditableConfigSchema
} from '@/service/api/notification-kit'
import weComManifest from '../fixtures/wecom-manifest-1.0.0.json'

it.each([dingTalk, weCom])('uses the fixed group only for a matching group robot manifest %o', selected => {
  const properties = { kind: { const: 'chat_id' }, address: { const: 'default' } }
  const plugin = { ...selected, manifest: { recipientSchema: { properties } } }
  expect(fixedGroup(plugin)).toEqual({ kind: 'chat_id', address: 'default' })
  expect(fixedGroup({ ...plugin, pluginId: 'other' })).toBeUndefined()
  properties.address.const = 'another'
  expect(fixedGroup(plugin)).toBeUndefined()
})

it('validates HTTP and HTTPS origins without the old global count limit', () => {
  expect(webhookOrigins('https://a.test, https://b.test:8443')).toBe('https://a.test,https://b.test:8443')
  expect(webhookOrigins('http://a.test,https://a.test')).toBe('http://a.test,https://a.test')
  const many = Array.from({ length: 33 }, (_, i) => `https://host${i}.example.com`).join(',')
  expect(webhookOrigins(many)).toBe(many)
  for (const item of [
    'ftp://a.test',
    'http://a.test/private',
    'https://a.test/path',
    'https://a.test?k=v',
    'https://user@a.test',
    'https://a.test#x'
  ])
    expect(webhookOrigins(item)).toBeUndefined()
})

it('uses only the reviewed WeCom schema for the editor check without changing its manifest', () => {
  const schema = weComManifest.config_schema
  const snapshot = structuredClone(schema)
  const selected = { ...weCom, manifest: { configSchema: schema } }
  const editable = notificationEditableConfigSchema(selected) as Record<string, unknown>
  const { oneOf, ...fields } = snapshot
  expect(editable).toEqual(fields)
  expect(schema).toEqual(snapshot)
  expect(schema.oneOf).toEqual(oneOf)
  expect(notificationEditableConfigSchema({ ...selected, pluginId: 'other' })).toBe(schema)
  expect(notificationEditableConfigSchema({ ...selected, pluginVersion: '1.0.1' })).toBe(schema)
})

it.each([
  schema => {
    schema.oneOf[0].required.push('mock_mode')
  },
  schema => {
    schema.oneOf.reverse()
  },
  schema => {
    schema.oneOf[0].properties = {}
  },
  schema => {
    schema.properties.extra = { type: 'string' }
  },
  schema => {
    schema.properties.webhook.format = 'custom-account'
  },
  schema => {
    schema.additionalProperties = true
  }
] as Array<(schema: any) => void>)('preserves an unreviewed schema for the normal rejection check', change => {
  const schema = structuredClone(weComManifest.config_schema)
  change(schema)
  const selected = { ...weCom, manifest: { configSchema: schema } }
  expect(notificationEditableConfigSchema(selected)).toBe(schema)
  expect(schema).toHaveProperty('oneOf')
})
