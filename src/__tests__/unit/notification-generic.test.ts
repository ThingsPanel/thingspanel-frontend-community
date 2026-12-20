import { expect, it } from 'vitest'
import {
  cacheNotificationCatalog,
  fixedGroup,
  notificationMetadata,
  notificationTemplateCodes
} from '@/service/api/notification-kit'
it('uses version-bound metadata for unknown plugin IDs without changing manifests', () => {
  const plugin = { pluginId: 'unknown.vendor', pluginVersion: '9.0.0', manifest: { recipientSchema: {} } }
  cacheNotificationCatalog([
    {
      ...plugin,
      name: 'Unknown',
      summary: '',
      instructions: [],
      channel: 'im',
      ui: {
        recipient: { fixed: { kind: 'chat_id', address: 'room' } },
        templates: { configField: 'approved' },
        configFields: { token: { label: { zh: '令牌', en: 'Token' }, showWhen: { field: 'mode', equals: 'live' } } }
      }
    }
  ])
  expect(fixedGroup(plugin)).toEqual({ kind: 'chat_id', address: 'room' })
  expect(notificationTemplateCodes(plugin, { approved: ['T1', '', 1] })).toEqual(['T1'])
  expect(notificationMetadata(plugin)?.configFields?.token.label?.en).toBe('Token')
  expect(notificationMetadata({ ...plugin, pluginVersion: '8.0.0' })).toBeUndefined()
  cacheNotificationCatalog([])
})
