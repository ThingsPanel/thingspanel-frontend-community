import { describe, expect, it } from 'vitest'
import { createDeviceDebugNativeClient, parseStoredDebugSession } from '@/service/api/device-debug-native-transport'

describe('stored debug session', () => {
  const now = Date.parse('2026-10-28T00:00:00Z')
  it('keeps an unexpired session', () => {
    expect(parseStoredDebugSession('{"id":"s","expiresAt":"2026-10-28T00:05:00Z"}', now)).toEqual({
      id: 's',
      expiresAt: '2026-10-28T00:05:00Z'
    })
  })
  it('drops expired, malformed or missing values', () => {
    expect(parseStoredDebugSession('{"id":"s","expiresAt":"2026-10-27T00:00:00Z"}', now)).toBe(null)
    expect(parseStoredDebugSession('{bad', now)).toBe(null)
    expect(parseStoredDebugSession('{"id":1}', now)).toBe(null)
    expect(parseStoredDebugSession(null, now)).toBe(null)
  })
})

it('distinguishes an inaccessible debug device from a confirmed absent session', async () => {
  const client = (status: number) =>
    createDeviceDebugNativeClient({
      getToken: () => 'fixture',
      getLanguage: () => 'zh-CN',
      fetch: async () => new Response(JSON.stringify({ data: null, meta: { requestId: 'qa' } }), { status })
    })
  await expect(client(404).currentSession('device')).rejects.toMatchObject({ status: 404 })
  await expect(client(200).currentSession('device')).resolves.toBeNull()
})
