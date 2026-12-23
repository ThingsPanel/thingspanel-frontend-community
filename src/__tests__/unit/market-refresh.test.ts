import { expect, it, vi } from 'vitest'
import { marketRefresh } from '@/service/api/market'
import { useMarketAuth } from '@/views/device/config/composables/use-market-auth'

vi.mock('@/service/api/market', () => ({ marketRefresh: vi.fn() }))

it('waits for a shared refresh when two marketplace actions use an expired session', async () => {
  const auth = useMarketAuth()
  auth.setToken('expired', 'renew')
  vi.mocked(marketRefresh).mockResolvedValue({ data: { token: 'renewed' } } as any)
  expect(auth.isLoggedIn()).toBe(true)
  expect(await Promise.all([auth.requireMarketToken(), auth.requireMarketToken()])).toEqual(['renewed', 'renewed'])
  expect(marketRefresh).toHaveBeenCalledTimes(1)
  auth.clearToken()
})

it('does not restore a session cleared while refresh was pending', async () => {
  const auth = useMarketAuth()
  auth.setToken('expired', 'renew')
  vi.mocked(marketRefresh).mockResolvedValue({ data: { token: 'stale' } } as any)
  const pending = auth.requireMarketToken()
  auth.clearToken()
  expect(await pending).toBeNull()
  expect(auth.isLoggedIn()).toBe(false)
})
