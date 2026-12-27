import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { confirmNodeRedInstall, applicationMenus, editorLink, safeEditorUrl } from '../src/store/modules/route/node-red.ts'

const active = {
  state: 'enabled',
  canManage: true,
  canOpen: true,
  editorUrl: 'https://example.org/editor/'
}

describe('Node-RED application access', () => {
  const menus = [{ key: 'automation', children: [{ key: 'scene' }] }, { key: 'resource-hub' }]

  it('preserves existing items and removes only the flow link when disabled', () => {
    const enabled = applicationMenus(menus, active)
    assert.equal(enabled[0].children.at(-1).label, 'Node-RED')
    assert.equal(enabled[0].children.at(-1).routePath, '/automation/node-red')
    const disabled = applicationMenus(menus, { ...active, state: 'disabled' })
    assert.deepEqual(disabled[0].children, [{ key: 'scene' }])
    assert.equal(enabled[1], menus[1])
    assert.equal(disabled[1], menus[1])
  })

  it('hides the editor without permission', () => {
    assert.deepEqual(applicationMenus(menus, { ...active, canManage: false, canOpen: false }), menus)
  })

  for (const editorUrl of ['javascript:alert(1)', '//example.org', 'https://user:pwd@example.org', ''])
    it('rejects ' + editorUrl, () => {
      assert.deepEqual(editorLink({ ...active, editorUrl }), '')
    })
})

it('allows managed launch without exposing a session URL in the menu', () => {
  const managed = { ...active, managed: true, editorUrl: '' }
  const menus = [{ key: 'automation', children: [] }]
  assert.equal(applicationMenus(menus, managed)[0].children.length, 1)
  assert.equal(editorLink({ ...managed, editorUrl: active.editorUrl }), '')
  for (const blocked of [{ canOpen: false }, { state: 'disabled' }, { state: 'uninstalled' }, { state: 'failed' }]) {
    assert.deepEqual(applicationMenus(menus, { ...managed, ...blocked }), menus)
  }
})

it('accepts same-origin relative session paths and rejects protocol-relative URLs', () => {
  const origin = 'https://example.org'
  assert.equal(safeEditorUrl('/editor/', origin), origin + '/editor/')
  assert.equal(safeEditorUrl('//other.example', origin), '')
  assert.equal(safeEditorUrl('/\\other.example', origin), '')
  assert.equal(safeEditorUrl('javascript:void(0)', origin), '')
})

import { buildNodeRedMarketUrl, buildPluginMarketUrl } from '../src/views/resource-hub/dashboard/external-market.ts'

it('links to the Node-RED detail with only the tenant platform base', () => {
  const url = buildNodeRedMarketUrl('https://r.example.org/hub/', 'https://local.example.org', '/platform/?token=private#x')
  assert.equal(url, 'https://r.example.org/hub/marketplace/plugins/integration/node-red?platform_origin=https%3A%2F%2Flocal.example.org%2Fplatform')
  assert.equal(buildNodeRedMarketUrl('javascript:bad', 'https://local.example.org', '/'), null)
})

describe('Horizon plugin guide links', () => {
  const args = ['https://r.example.org/hub/', 'https://local.example.org', '/platform/?token=private#x']

  it('maps device, notification and northbound IDs to catalog categories', () => {
    assert.match(buildPluginMarketUrl('device', 'homeassistant', ...args), /\/marketplace\/plugins\/device\/homeassistant\?/)
    assert.match(buildPluginMarketUrl('notification', 'thingspanel.aliyunvoice', ...args), /\/marketplace\/plugins\/notification\/aliyunvoice\?/)
    assert.match(buildPluginMarketUrl('northbound', 'aliyun-iot', ...args), /\/marketplace\/plugins\/northbound\/aliyun-iot\?/)
    assert.match(buildPluginMarketUrl('integration', 'thingspanel-mcp', ...args), /\/marketplace\/plugins\/integration\/thingspanel-mcp\?/)
  })

  it('omits unknown IDs and category mismatches to avoid dead detail pages', () => {
    assert.equal(buildPluginMarketUrl('device', 'not-in-catalog', ...args), null)
    assert.equal(buildPluginMarketUrl('northbound', 'thingspanel.aliyunvoice', ...args), null)
    assert.equal(buildPluginMarketUrl('notification', 'thingspanel.unknown', ...args), null)
  })

  it('keeps generated destinations safe and does not forward platform query data', () => {
    assert.equal(buildPluginMarketUrl('device', 'homeassistant', 'javascript:alert(1)', ...args.slice(1)), null)
    assert.equal(
      buildPluginMarketUrl('device', 'homeassistant', ...args),
      'https://r.example.org/hub/marketplace/plugins/device/homeassistant?platform_origin=https%3A%2F%2Flocal.example.org%2Fplatform'
    )
  })
})

describe('Node-RED install confirmation', () => {
  const ready = { ...active, managed: true }
  const pause = async () => {}
  const current = () => true
  const fail = (error) => Promise.reject({ error })

  it('submits once and tolerates a busy agent and stale state', async () => {
    let writes = 0
    const reads = [
      () => fail({ status: 409 }),
      () => fail({ status: 503 }),
      () => fail({ status: 504 }),
      () => fail({ code: 'ERR_NETWORK' }),
      () => ({ ...ready, state: 'uninstalled' }),
      () => ready
    ]
    const result = await confirmNodeRedInstall(
      () => {
        writes++
        return fail({ code: 'ECONNABORTED' })
      },
      () => reads.shift()(),
      current,
      pause
    )
    assert.equal(result, ready)
    assert.equal(writes, 1)
    assert.equal(reads.length, 0)
  })

  it('stops after a bounded number of unavailable reads', async () => {
    let reads = 0
    const result = await confirmNodeRedInstall(
      () => fail({ status: 503 }),
      () => {
        reads++
        return fail({ code: 'ETIMEDOUT' })
      },
      current,
      pause
    )
    assert.equal(reads, 60)
    assert.equal(result, undefined)
  })

  it('stops before the next read on logout and discards late success from a previous session', async () => {
    let valid = true
    let reads = 0
    const result = await confirmNodeRedInstall(
      () => fail({ status: 504 }),
      () => {
        reads++
        return ready
      },
      () => valid,
      () => {
        valid = false
      }
    )
    assert.equal(result, undefined)
    assert.equal(reads, 0)
    valid = true
    assert.equal(
      await confirmNodeRedInstall(
        () => fail({ status: 503 }),
        () => {
          valid = false
          return ready
        },
        () => valid,
        pause
      ),
      undefined
    )
  })

  it('does not retry a denied request', async () => {
    let reads = 0
    await confirmNodeRedInstall(
      () => fail({ status: 403 }),
      () => {
        reads++
      },
      current,
      pause
    )
    assert.equal(reads, 0)
  })
})
