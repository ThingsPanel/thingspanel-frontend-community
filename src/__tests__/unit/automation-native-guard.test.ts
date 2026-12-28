import { expect, it, vi } from 'vitest'
import { createRule } from '@/service/api/automation-rules'

const { send, oldApi } = vi.hoisted(() => ({ send: vi.fn(), oldApi: vi.fn() }))
vi.mock('axios', () => ({ default: { create: () => ({ request: send }), isAxiosError: () => false } }))
vi.mock('@/utils/storage', () => ({ localStg: { get: vi.fn() } }))
vi.mock('@/service/request', () => ({ request: { get: oldApi, post: oldApi } }))

it('submits a rule once and preserves the request id when the response is lost', async () => {
  send.mockRejectedValueOnce(new Error('unknown outcome'))
  await expect(createRule({ name: 'Rule', definition: {} as any, enabled: true }, 'save-1')).rejects.toThrow(
    'unknown outcome'
  )
  expect(send).toHaveBeenCalledTimes(1)
  expect(send.mock.calls[0][0]).toMatchObject({
    method: 'post',
    url: '/v1/rules',
    headers: { 'Idempotency-Key': 'save-1' },
    data: { request_id: 'save-1' }
  })
  expect(oldApi).not.toHaveBeenCalled()
})
