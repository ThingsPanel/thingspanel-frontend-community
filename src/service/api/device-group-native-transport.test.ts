import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createGroupClient, DeviceGroupNativeError } from '@tp/device-foundation/group-management/client'
import { createDeviceGroupOperationKey, groupRequest, type DeviceGroup } from './device-group-native-transport'

const group: DeviceGroup = {
  id: 'group-1',
  tenantId: 'tenant-1',
  createdAt: '2026-10-26T00:00:00Z',
  updatedAt: '2026-10-26T00:00:00Z',
  createdBy: 'user-1',
  updatedBy: 'user-1',
  resourceVersion: 2,
  name: 'Root',
  description: null,
  parentId: null,
  sortOrder: 0,
  directDeviceCount: 0,
  descendantDeviceCount: 0,
  subtreeDeviceCount: 0,
  path: [],
  pathComplete: true,
  activeAlarmCount: null,
  alarmsObservedAt: null
}

const etag = '"sha256-' + 'a'.repeat(64) + '"'
const nextEtag = '"sha256-' + 'b'.repeat(64) + '"'
function makeClient(fetcher: typeof fetch = async () => new Response('{}')) {
  const seen: Array<{ path: string; init: RequestInit }> = []
  const request = groupRequest('/api/v2', () => 'secret-token', () => 'zh-CN', async (input, init = {}) => {
    seen.push({ path: String(input), init })
    return fetcher(input, init)
  })
  const client = createGroupClient({ request, sessionKey: () => 'current-session' })
  return { client, seen }
}

test('list sends pagination and opts in to the summary view', async () => {
  const page = { items: [group], page: 2, pageSize: 10, total: 11 }
  const { client, seen } = makeClient(
    async () => new Response(JSON.stringify({ data: page, meta: { requestId: 'r1' } }))
  )
  assert.deepEqual(
    await client.list({ page: 2, pageSize: 10, rootOnly: true, summaryOnly: true, search: 'a & b' }),
    page
  )
  assert.equal(seen[0].path, '/api/v2/device-groups?page=2&pageSize=10&rootOnly=true&summaryOnly=true&search=a+%26+b')
  const headers = new Headers(seen[0].init.headers)
  assert.equal(headers.get('Authorization'), 'Bearer secret-token')
  assert.equal(headers.get('Accept-Language'), 'zh-CN')
})

test('list supports direct-child filtering for group detail pages', async () => {
  const page = { items: [group], page: 3, pageSize: 15, total: 1 }
  const { client, seen } = makeClient(
    async () => new Response(JSON.stringify({ data: page, meta: { requestId: 'r1' } }))
  )
  assert.deepEqual(await client.list({ parentId: 'group-1', page: 3, pageSize: 15 }), page)
  assert.equal(seen[0].path, '/api/v2/device-groups?parentId=group-1&page=3&pageSize=15')
})

test('member queries preserve OAS filters and membership writes preserve expected version and idempotency key', async () => {
  const page = { items: [], page: 2, pageSize: 25, total: 0 }
  const calls: Response[] = [
    new Response(JSON.stringify({ data: page, meta: { requestId: 'r1' } })),
    new Response(JSON.stringify({ data: { ...group, id: 'group/1' }, meta: { requestId: 'r2' } })),
    new Response(JSON.stringify({ data: { ...group, id: 'group/1' }, meta: { requestId: 'r3' } })),
    new Response(JSON.stringify({ data: { ...group, id: 'group/1' }, meta: { requestId: 'r4' } }))
  ]
  const { client, seen } = makeClient(async () => calls.shift()!)
  const body = { deviceIds: ['device-1', 'device-2'], expectedGroupVersion: 7 }
  const key = 'member-operation-1'

  assert.deepEqual(
    await client.members('group/1', { page: 2, pageSize: 25, includeDescendants: false, search: 'pump' }),
    page
  )
  await client.addMembers('group/1', body, key)
  await client.addMembers('group/1', body, key)
  await client.removeMembers('group/1', body, key)

  assert.equal(
    seen[0].path,
    '/api/v2/device-groups/group%2F1/members?page=2&pageSize=25&includeDescendants=false&search=pump'
  )
  assert.equal(seen[1].path, '/api/v2/device-groups/group%2F1/member-additions')
  assert.equal(seen[2].path, seen[1].path)
  assert.equal(seen[3].path, '/api/v2/device-groups/group%2F1/member-removals')
  for (const call of seen.slice(1)) {
    assert.equal(new Headers(call.init.headers).get('Idempotency-Key'), key)
    assert.deepEqual(JSON.parse(String(call.init.body)), body)
  }
})

test('member write 503 remains a typed failure with no legacy fallback request', async () => {
  const { client, seen } = makeClient(
    async () =>
      new Response(
        JSON.stringify({
          type: 'about:blank',
          title: 'Unavailable',
          status: 503,
          detail: 'try later',
          instance: '/i',
          code: 'UNAVAILABLE',
          requestId: 'r1'
        }),
        { status: 503, headers: { 'Content-Type': 'application/problem+json' } }
      )
  )

  await assert.rejects(
    client.addMembers('group-1', { deviceIds: ['device-1'], expectedGroupVersion: 8 }, 'member-operation-2'),
    error => {
      assert.ok(error instanceof DeviceGroupNativeError)
      assert.equal(error.status, 503)
      return true
    }
  )
  assert.equal(seen.length, 1)
  assert.equal(seen[0].path, '/api/v2/device-groups/group-1/member-additions')
})

test('create, PATCH, move, and DELETE use formal routes, stable keys, and current ETags', async () => {
  const calls: Response[] = [
    new Response(JSON.stringify({ data: group, meta: { requestId: 'r1' } }), { status: 201 }),
    new Response(JSON.stringify({ data: group, meta: { requestId: 'r2' } }), {
      status: 200,
      headers: { ETag: etag }
    }),
    new Response(JSON.stringify({ data: group, meta: { requestId: 'r3' } }), {
      status: 200,
      headers: { ETag: nextEtag }
    }),
    new Response(JSON.stringify({ data: group, meta: { requestId: 'r4' } }), {
      status: 200,
      headers: { ETag: etag }
    }),
    Response.json({ data: group, meta: { requestId: 'reload' } }, { headers: { ETag: nextEtag } }),
    new Response(JSON.stringify({ data: group, meta: { requestId: 'r5' } }), { status: 200 })
  ]
  const { client, seen } = makeClient(async () => calls.shift()!)
  const key = 'user-operation-1'
  await client.create({ name: 'Root', description: null, parentId: null, sortOrder: 0 }, key)
  const current = await client.get('group-1')
  const updated = await client.update(current.group.id, { name: 'Renamed' }, current.etag, key)
  await client.move(current.group.id, { parentId: null, expectedResourceVersion: 2 }, key)
  assert.deepEqual(updated, { id: group.id, resourceVersion: group.resourceVersion })
  const refreshed = await client.get(group.id)
  await client.delete(group.id, refreshed.etag, key)

  assert.deepEqual(
    seen.map(call => call.path),
    [
      '/api/v2/device-groups',
      '/api/v2/device-groups/group-1',
      '/api/v2/device-groups/group-1',
      '/api/v2/device-groups/group-1/moves',
      '/api/v2/device-groups/group-1',
      '/api/v2/device-groups/group-1'
    ]
  )
  assert.deepEqual(
    seen.map(({ init }) => init.method),
    ['POST', undefined, 'PATCH', 'POST', undefined, 'DELETE']
  )
  for (const call of [seen[0], seen[2], seen[3], seen[5]]) {
    assert.equal(new Headers(call.init.headers).get('Idempotency-Key'), key)
  }
  assert.equal(new Headers(seen[2].init.headers).get('If-Match'), etag)
  assert.equal(new Headers(seen[5].init.headers).get('If-Match'), nextEtag)
  assert.deepEqual(JSON.parse(String(seen[0].init.body)), {
    name: 'Root',
    description: null,
    parentId: null,
    sortOrder: 0
  })
  assert.deepEqual(JSON.parse(String(seen[3].init.body)), { parentId: null, expectedResourceVersion: 2 })
})

test('tree unwraps data and validates strong ETags for resource reads', async () => {
  const tree = { nodes: [], truncated: false }
  const { client, seen } = makeClient(
    async () => new Response(JSON.stringify({ data: tree, meta: { requestId: 'r1' } }))
  )
  assert.deepEqual(await client.tree(32), tree)
  assert.equal(seen[0].path, '/api/v2/device-group-tree?maxDepth=32')
  await assert.rejects(client.get('group-1'), /数据不完整/)
})

test('rejects success envelopes that omit contract metadata', async () => {
  const { client } = makeClient(
    async () => new Response(JSON.stringify({ data: { items: [], page: 1, pageSize: 10, total: 0 } }))
  )
  await assert.rejects(client.list({ page: 1, pageSize: 10, rootOnly: true }), /数据不完整/)
})

test('RFC 9457 and Encore auth failures remain typed and redact bearer tokens', async () => {
  const problem = {
    type: 'about:blank',
    title: 'Conflict',
    status: 409,
    detail: 'token secret-token denied',
    instance: '/i',
    code: 'VERSION_CONFLICT',
    requestId: 'r1'
  }
  const { client } = makeClient(
    async () =>
      new Response(JSON.stringify(problem), { status: 409, headers: { 'Content-Type': 'application/problem+json' } })
  )
  await assert.rejects(client.list({ page: 1, pageSize: 10, rootOnly: true }), error => {
    assert.ok(error instanceof DeviceGroupNativeError)
    assert.equal(error.status, 409)
    assert.doesNotMatch(error.message, /secret-token/)
    return true
  })

  const auth = { code: 'unauthorized', message: 'secret-token expired', details: {} }
  const authClient = makeClient(async () => new Response(JSON.stringify(auth), { status: 401 }))
  await assert.rejects(authClient.client.list({ page: 1, pageSize: 10, rootOnly: true }), error => {
    assert.ok(error instanceof DeviceGroupNativeError)
    assert.equal(error.status, 401)
    assert.doesNotMatch(error.message, /secret-token/)
    return true
  })
})

test('operation key uses secure random UUID v4', () => {
  assert.match(
    createDeviceGroupOperationKey(),
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
  )
})

test('direct memberships use device identity, preserve versions and collect all pages', async () => {
  const second = { ...group, id: 'group-2', resourceVersion: 7 }
  const { client, seen } = makeClient(async input => {
    const page = String(input).includes('page=1&') ? 1 : 2
    return Response.json({
      data: { items: [page === 1 ? group : second], total: 2, page, pageSize: 100 },
      meta: { requestId: 'r1' }
    })
  })
  assert.deepEqual(await client.groupsForDevice('foo/bar'), [group, second])
  assert.deepEqual(
    seen.map(r => r.path),
    ['/api/v2/devices/foo%2Fbar/groups?page=1&pageSize=100', '/api/v2/devices/foo%2Fbar/groups?page=2&pageSize=100']
  )
})

test('a changing direct membership list fails closed rather than treating groups as absent', async () => {
  const { client } = makeClient(async input =>
    Response.json({
      data: { items: [group], total: 2, page: String(input).includes('page=1&') ? 1 : 2, pageSize: 100 },
      meta: { requestId: 'r2' }
    })
  )
  await assert.rejects(client.groupsForDevice('d'), /数据不完整/)
})
