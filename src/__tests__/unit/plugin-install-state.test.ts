import { describe, expect, it } from 'vitest'
import {
  buildConfig,
  errorText,
  isHttpUrl,
  missingFields,
  stateView,
  stepProgress
} from '@/views/apply/plugin/install-state'
import type { Installation } from '@/service/api/plugin-install'

const tx = (zh: string) => zh
const fields = {
  HA_BASE_URL: { required: true, secret: false, description: '', validate: 'url' },
  HA_ACCESS_TOKEN: { required: true, secret: true, description: '' }
}
const base = (over: Partial<Installation>): Installation => ({
  id: 'i',
  plugin_id: 'homeassistant',
  state: 'installing',
  desired: 'enabled',
  generation: 1,
  version: '1',
  health: '',
  op_id: 'op1',
  op_step: '',
  error_code: '',
  config: {},
  secrets_set: [],
  updated_at: '',
  ...over
})

describe('plugin install state view', () => {
  it('keeps installed, needs-configuration and enabled visibly different', () => {
    const labels = (['installed', 'pending_config', 'enabled'] as const).map(s => stateView(s, tx).label)
    expect(new Set(labels).size).toBe(3)
    expect(stateView('failed', tx).type).toBe('error')
    expect(stateView(undefined, tx).label).toBe('未安装')
  })

  it('does not send blank values, so a blank secret never overwrites the stored one', () => {
    expect(buildConfig(fields, { HA_BASE_URL: ' http://ha:8123 ', HA_ACCESS_TOKEN: '' })).toEqual({
      HA_BASE_URL: 'http://ha:8123'
    })
    expect(buildConfig(fields, { OTHER: 'x' })).toEqual({})
  })

  it('treats an already-set secret as satisfied', () => {
    expect(missingFields(fields, {}, [])).toEqual(['HA_BASE_URL', 'HA_ACCESS_TOKEN'])
    expect(missingFields(fields, { HA_BASE_URL: 'http://x' }, ['HA_ACCESS_TOKEN'])).toEqual([])
  })

  it('accepts only http(s) URLs', () => {
    expect(isHttpUrl('http://homeassistant.local:8123')).toBe(true)
    expect(isHttpUrl('javascript:alert(1)')).toBe(false)
    expect(isHttpUrl('ha.local')).toBe(false)
  })

  it('shows progress of the latest operation only', () => {
    const events = [
      { id: 3, op_id: 'op1', step: 'identity', outcome: 'ok', code: '', created_at: '' },
      { id: 2, op_id: 'op1', step: 'check', outcome: 'ok', code: '', created_at: '' },
      { id: 1, op_id: 'old', step: 'health', outcome: 'ok', code: '', created_at: '' }
    ] as any
    const p = stepProgress(base({}), events)
    expect(p.map(s => s.status)).toEqual(['done', 'done', 'active', 'todo', 'todo'])
    const failed = stepProgress(base({ state: 'failed', op_step: 'agent_grant', error_code: 'agent_rejected' }), events)
    expect(failed.find(s => s.step === 'agent')?.status).toBe('failed')
    expect(stepProgress(base({ state: 'enabled' }), []).every(s => s.status === 'done')).toBe(true)
  })

  it('maps backend error codes to readable text and never echoes unknown payloads', () => {
    expect(errorText('health_failed', tx)).toContain('健康检查')
    expect(errorText('', tx)).toBe('')
  })
})

describe('operation-specific progress', () => {
  it('explains a retry during image preparation without masking offline agents elsewhere', () => {
    const waiting = base({ op_step: 'agent_prepare', error_code: 'agent_offline' })
    expect(errorText(waiting.error_code, tx, waiting)).toContain('首次安装需要下载镜像')
    expect(errorText(waiting.error_code, (_, en) => en, waiting)).toContain('image download')
    const offline = errorText('agent_offline', tx)
    expect(offline).toContain('不在线')
    for (const other of [
      { ...waiting, op_step: 'agent_accept' },
      { ...waiting, state: 'failed' as const },
      { ...waiting, desired: 'disabled' }
    ]) {
      expect(errorText('agent_offline', tx, other)).toBe(offline)
    }
    expect(errorText('agent_rejected', tx, waiting)).toContain('拒绝')
  })

  it('does not show install steps while stopping or uninstalling', () => {
    expect(stepProgress(base({ desired: 'disabled' }))).toEqual([{ step: 'disable', status: 'active' }])
    expect(stepProgress(base({ desired: 'absent', state: 'uninstalling' }))).toEqual([
      { step: 'uninstall', status: 'active' }
    ])
    expect(stepProgress(base({ desired: 'absent', state: 'failed', op_step: 'identity_revoke' }))).toEqual([
      { step: 'uninstall', status: 'failed' }
    ])
  })
  it('keeps agent waits distinct from failures and ignores old operations', () => {
    const event = {
      id: 1,
      op_id: 'op1',
      step: 'agent_revoke',
      outcome: 'waiting' as const,
      code: 'agent_offline',
      created_at: ''
    }
    expect(stepProgress(base({ desired: 'disabled' }), [event])).toEqual([{ step: 'disable', status: 'waiting' }])
    expect(stepProgress(base({ desired: 'disabled', op_id: 'op2' }), [event])).toEqual([
      { step: 'disable', status: 'active' }
    ])
  })
  it('handles configuration and maintenance without a misleading successful installation', () => {
    expect(stepProgress(base({ state: 'pending_config' }))).toEqual([])
    expect(stepProgress(base({ state: 'failed', op_step: 'maintain' }))).toEqual([
      { step: 'maintain', status: 'failed' }
    ])
  })
})
