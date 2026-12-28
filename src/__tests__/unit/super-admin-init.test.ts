import { expect, it, vi } from 'vitest'
import { fetchSuperAdminInit } from '@/service/api/auth'

const post = vi.hoisted(() => vi.fn())
vi.mock('@/service/request', () => ({ request: { post } }))

it('does not repeat the first-admin write on a missing endpoint', async () => {
  const payload = { email: 'admin@example.org', password: 'fixture', confirm_password: 'fixture' }
  const error = { response: { status: 404, data: { code: 100404 } } }
  post.mockRejectedValueOnce(error)
  await expect(fetchSuperAdminInit(payload)).rejects.toBe(error)
  expect(post).toHaveBeenCalledTimes(1)
  expect(post).toHaveBeenCalledWith('/tenant/super-admin/init', payload, expect.anything())
})
