import { describe, expect, it } from 'vitest'
import { explainTrace, readTrace, traceSource } from '@/views/alarm/notification-record/trace'
describe('alarm notification history', () => {
  it('keeps missing evidence unknown', () => {
    for (const input of [undefined, 'invalid', '"legacy"', '{}'])
      expect(explainTrace(readTrace(input))).toBe('历史决策未知')
  })
  it('distinguishes no policy, resolution error and queued', () => {
    expect(explainTrace({ reason: 'no_default' })).toContain('没有默认策略')
    expect(explainTrace({ reason: 'resolution_failed', outboxState: 'unresolved' })).toContain('无法解析')
    expect(explainTrace({ outboxState: 'pending' })).toBe('等待提交')
  })
  it('keeps detector provenance separate from historical hints', () => {
    expect(traceSource({ source: 'detector' })).toContain('绑定未知')
    expect(traceSource({ source: 'detector', bindingHint: 'template' })).toContain('历史绑定参考')
    expect(traceSource({ source: 'device', bindingHint: 'template' })).toBe('设备本机')
    expect(traceSource({ source: 'event:automation' })).toBe('场景联动')
  })
})
