import { expect, it, vi } from 'vitest'
import { fetchDeliveries } from '@/service/api/northbound'
import { northboundRequest } from '@/service/request/northbound'

vi.mock('@/service/request', () => ({ request: {} }))
vi.mock('@/service/request/northbound', () => ({ northboundRequest: { get: vi.fn() } }))

it('sends the selected pipeline and device using Encore query keys', async () => {
  await fetchDeliveries({ pipelineId: 'p1', deviceId: 'd1', cursor: 'next', limit: 50, state: 'delivered' })
  expect(northboundRequest.get).toHaveBeenCalledWith('/deliveries', {
    params: { pipeline_id: 'p1', device_id: 'd1', cursor: 'next', limit: 50, state: 'delivered' }
  })
})
