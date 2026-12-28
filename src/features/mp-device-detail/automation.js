const root = '/automation-core/v1'

function pageOf(rows, total) {
  if (!Array.isArray(rows) || !Number.isSafeInteger(total) || total < rows.length)
    throw new Error('自动化列表格式异常')
  return { list: rows, total }
}

export async function deviceRules(request, deviceId, name, page) {
  if (!deviceId) throw new Error('缺少设备标识')
  const data = await request(root + '/rules', {
    kind: 'automation', device_id: deviceId, name, limit: 10, offset: (page - 1) * 10
  }, 'GET', true)
  const result = pageOf(data.rules, data.total)
  if (result.list.some(rule => rule.kind !== 'automation' || !rule.id || typeof rule.enabled !== 'boolean' ||
    !Number.isSafeInteger(rule.version) || rule.version < 1)) throw new Error('联动规则数据不完整')
  return result
}

export async function setDeviceRule(request, rule) {
  const enabled = !rule.enabled
  const result = await request(root + '/rules/' + encodeURIComponent(rule.id) + '/enabled',
    { enabled, version: rule.version }, 'POST', true)
  if (result.id !== rule.id || result.enabled !== enabled) throw new Error('操作结果未确认，请刷新后查看')
}

export async function alarmPolicies(request) {
  const data = await request(root + '/rules', { kind: 'alarm_policy', limit: 200, offset: 0 }, 'GET', true)
  return pageOf(data.rules, data.total).list
}

export async function deviceAlarms(request, deviceId, filters, offset, limit = 10) {
  if (!deviceId) throw new Error('缺少设备标识')
  const data = await request(root + '/alarms', { ...filters, subject_id: deviceId, limit, offset }, 'GET', true)
  const result = pageOf(data.alarms, data.total)
  if (result.list.some(row => row.subject_id !== deviceId)) throw new Error('设备告警范围不匹配')
  if (filters.state !== 'active' && result.list.some(row => row.policy_id)) {
    // Historical alarms remain readable if the policy was deleted or the viewer cannot list rules.
    const policies = await alarmPolicies(request).catch(() => [])
    const byId = new Map(policies.map(rule => [rule.id, rule]))
    for (const row of result.list) {
      const policy = byId.get(row.policy_id)
      row.name = policy?.name
      row.description = policy?.definition?.description
    }
  }
  return result
}
