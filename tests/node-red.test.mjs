import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { applicationMenus, editorLink, safeEditorUrl } from '../src/store/modules/route/node-red.ts'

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

import { buildNodeRedMarketUrl } from '../src/views/resource-hub/dashboard/external-market.ts'

it('links to the Node-RED detail with only the tenant platform base', () => {
  const url = buildNodeRedMarketUrl('https://r.example.org/hub/', 'https://local.example.org', '/platform/?token=private#x')
  assert.equal(url, 'https://r.example.org/hub/marketplace/plugins/integration/node-red?platform_origin=https%3A%2F%2Flocal.example.org%2Fplatform')
  assert.equal(buildNodeRedMarketUrl('javascript:bad', 'https://local.example.org', '/'), null)
})
