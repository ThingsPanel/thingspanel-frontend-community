import { alarmSubjectNames } from '@/utils/alarm-subjects'
import { deviceNative } from './device-native'
import { formatAlarmEvidence } from '@/utils/alarm-presentation'
/**
 * 告警页面的数据入口。
 *
 * 「告警配置」在新模型里就是一类规则（kind=alarm_policy），所以它和场景、联动
 * 走同一个引擎，只是长得不一样：没有触发条件（旧告警配置本来就没有），靠
 * 「事件」这条通道被场景/联动里「触发告警」的动作拉起来。
 *
 * 两处必须说清楚的差异，写在下面的代码里：
 *
 * 1. 旧表单的「触发重复次数」「触发持续时间」在新模型里没有对应字段。旧引擎靠
 *    它们做去抖，新引擎的去抖是规则级的（同一条事件只算一次）。留着输入框但
 *    不生效，比没有这个输入框更糟，所以页面把这两项收起来了。
 * 2. 旧的「维护备注」是往告警行上写一段文字，新模型的告警事件是事实记录，
 *    不可改写。页面上的「维护」因此变成「确认处理」，对应新模型的确认动作。
 */

import {
  AutomationApiError,
  createRule,
  deleteRule,
  getRule,
  getAlarmTransitions,
  listAlarms,
  listRules,
  ackAlarm,
  setRuleEnabled,
  updateRule
} from './automation-rules'
import { getNotificationDefaultPolicy } from './notification'

import { createAlarmActions, type FlatResult } from '@tp/alarm-notification/actions'

export type { FlatResult } from '@tp/alarm-notification/actions'

function describe(error: unknown): string {
  if (error instanceof AutomationApiError) {
    const fields = error.fields.map(item => item.message).filter(Boolean)
    if (fields.length > 0) return Array.from(new Set(fields)).join('；')
    if (error.message) return error.message
  }
  return error instanceof Error ? error.message : String(error)
}

function failed<T = any>(error: unknown): FlatResult {
  const detail = describe(error)
  window.$message?.error(detail)
  return { data: null, error: new Error(detail), response: null }
}

async function notificationGroupNames(): Promise<Record<string, string>> {
  try {
    const { data } = await getNotificationDefaultPolicy()
    return Object.fromEntries(data.availablePolicies.map(policy => [policy.nativeGroupId, policy.name]))
  } catch {
    // 拿不到名字不是错误：表格里退化成显示空，而不是整页报错。
    return {}
  }
}

export const {
  warningMessageList, addWarningMessage, editInfo, delInfo, alarmHistory, processingOperation, alarmTransitions
} = createAlarmActions({
  listRules, getRule, createRule, updateRule, deleteRule, setRuleEnabled, listAlarms, ackAlarm,
  getAlarmTransitions: id => getAlarmTransitions(id), notificationGroupNames, formatAlarmEvidence, failed,
  selection: 'policy',
  subjectNames: ids => alarmSubjectNames(ids, async (id, signal) => (await deviceNative.get(id, { signal })).device.name)
})

export const infoList = alarmHistory
