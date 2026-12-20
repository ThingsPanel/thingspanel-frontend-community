import { expect, it } from 'vitest'
import {
  currentInstallationStage,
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

it('only accepts progress for the active ID, version and time window', () => {
  const started = Date.now()
  const plugin = { pluginId: 'unknown.robot', pluginVersion: '1.0.0' }
  const progress = { ...plugin, stage: 'routed', updatedAt: Math.floor(started / 1000) }
  expect(currentInstallationStage(progress, plugin, started)).toBe('routed')
  for (const patch of [
    { pluginId: 'other.robot' },
    { pluginVersion: '2.0.0' },
    { updatedAt: Math.floor(started / 1000) - 1 },
    { updatedAt: '' },
    { stage: '' }
  ])
    expect(currentInstallationStage({ ...progress, ...patch }, plugin, started)).toBe('')
})
