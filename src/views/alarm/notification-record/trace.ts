export interface AlarmTrace {
  mode?: string
  reason?: string
  policyId?: string
  revision?: number
  source?: string
  bindingHint?: string
  ruleId?: string
  deviceId?: string
  eventId?: string
  actionId?: string
  requestId?: string
  outboxState?: string
}
export function readTrace(evidence?: string): AlarmTrace {
  try {
    const value = JSON.parse(evidence || '{}')?.notification
    return value && typeof value === 'object' ? value : {}
  } catch {
    return {}
  }
}
export function explainTrace(t: AlarmTrace) {
  const reasons: Record<string, string> = {
    disabled: '未启用通知，未生成发送任务',
    no_default: '当时没有默认策略，未生成发送任务',
    policy_migration_required: '原策略未迁移，请重新选择已发布的通知策略',
    alias_missing: '指定策略不存在，未生成发送任务',
    resolution_failed: '当时无法解析策略，请检查策略和通知服务'
  }
  return (
    reasons[t.reason || ''] ||
    (
      {
        pending: '等待提交',
        dispatched: '提交中',
        unresolved: '未能提交，请检查策略或服务配置',
        handed_off: '已提交通知服务，送达结果待核实',
        failed: '提交失败，请检查通知服务'
      } as Record<string, string>
    )[t.outboxState || ''] ||
    (t.eventId ? '已生成任务，结果未知' : '历史决策未知')
  )
}
export function traceSource(t: AlarmTrace) {
  if (t.source === 'template') return '模板继承'
  if (t.source === 'device') return '设备本机'
  if (t.source === 'event:automation' || t.source === 'automation') return '场景联动'
  if (t.source === 'detector') {
    if (t.bindingHint === 'template') return '模板范围（历史绑定参考）'
    if (t.bindingHint === 'device') return '设备本机范围（历史绑定参考）'
    return '设备检测（当时绑定未知）'
  }
  return t.source || '来源未知'
}
