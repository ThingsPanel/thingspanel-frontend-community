import { beforeEach, expect, it, vi } from 'vitest'
import { deviceMetrics, templateMetrics } from '@/service/api/device-metrics-native'

const api = vi.hoisted(() => ({ readTemplateBinding: vi.fn(), get: vi.fn(), version: vi.fn() }))
vi.mock('@/service/api/device-native', () => ({ deviceNative: api }))
vi.mock('@/service/api/template-native', () => ({ templateNative: api }))
vi.mock('@/service/api/thingmodel-native', () => ({ thingModelNative: api }))
vi.mock('@/views/device/template/native-field-mapping', () => ({ fromNativeField: () => ({ data_type: 'String' }) }))

const binding = { modelId: 'model', snapshotId: 'published', publishedRevision: 2 }
const snapshot = {
  modelID: 'model',
  snapshotID: 'published',
  publishedRevision: 2,
  model: {
    fields: ['COMMAND', 'ATTRIBUTE', 'EVENT', 'TELEMETRY'].flatMap(kind =>
      [true, false].map(allowed => ({
        kind,
        identifier: allowed ? kind : 'private',
        nameI18n: { default: kind },
        access: {
          write: allowed && kind === 'COMMAND',
          read: allowed && kind !== 'EVENT',
          observe: allowed && kind === 'EVENT'
        }
      }))
    )
  }
}
beforeEach(() => {
  api.readTemplateBinding.mockResolvedValue({ binding: { modelBinding: binding } })
  api.get.mockResolvedValue({ template: { configuration: { model: binding } } })
  api.version.mockResolvedValue(snapshot)
})
it('uses the pinned device snapshot without reloading the mutable template', async () => {
  const result = await deviceMetrics('device', ['COMMAND'])
  expect(api.get).not.toHaveBeenCalled()
  expect(api.version).toHaveBeenCalledWith('model', 2)
  expect(result.data.map(group => group.options.map(option => option.key))).toEqual([['COMMAND']])
})
it('selects readable conditions and observable events', async () => {
  const result = await templateMetrics('template', ['ATTRIBUTE', 'EVENT', 'TELEMETRY'])
  expect(result.data.map(group => group.options.map(option => option.key))).toEqual([
    ['ATTRIBUTE'],
    ['EVENT'],
    ['TELEMETRY']
  ])
})
it('does not offer commands for a mismatched snapshot or missing binding', async () => {
  api.version.mockResolvedValue({ ...snapshot, snapshotID: 'other' })
  expect((await deviceMetrics('device', ['COMMAND'])).error).toBeTruthy()
  api.readTemplateBinding.mockResolvedValue({ binding: {} })
  expect((await deviceMetrics('device', ['COMMAND'])).data).toEqual([])
  expect(api.version).toHaveBeenCalledTimes(1)
})
