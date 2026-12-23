import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { DeliverySummary, DeliveryView, NotificationView, SourceRef } from '@/service/api/notification-v2.types'
import { describeDeliveryStatus, hasFailureHint } from './workflow'

export function useRecordText() {
  const { locale } = useI18n()
  const isZh = computed(() => locale.value.toLowerCase().startsWith('zh'))
  const tx = (zh: string, en: string) => (isZh.value ? zh : en)
  return { tx, isZh }
}
type Translate = ReturnType<typeof useRecordText>['tx']
export type Outcome = { tone: 'info' | 'warning' | 'error' | 'success' | 'neutral'; label: string; hint: string }

export function recordTime(value: string) {
  const d = new Date(value)
  if (!Number.isFinite(d.getTime())) return '—'
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

export function sourceName(source: SourceRef['type'], tx: Translate) {
  return (
    {
      alarm: tx('告警', 'Alarm'),
      automation: tx('自动化', 'Automation'),
      test: tx('测试', 'Test'),
      manual: tx('手动发送', 'Manual send')
    }[source] || tx('其他', 'Other')
  )
}

export function channelName(row: DeliveryView, names: Map<string, string>, tx: Translate) {
  return (
    names.get(row.instanceId) ||
    {
      email: tx('邮件', 'Email'),
      phone: tx('电话或短信', 'Phone or SMS'),
      webhook: 'Webhook',
      chat_id: tx('群消息', 'Group chat'),
      user_id: tx('应用消息', 'App message')
    }[row.recipient.kind] ||
    '—'
  )
}

export function recipientName({ recipient }: DeliveryView, tx: Translate) {
  if (recipient.kind === 'user_id') return tx('App 推送设备', 'App device')
  if (recipient.kind === 'webhook') return tx('Webhook 接收端', 'Webhook endpoint')
  if (recipient.kind === 'chat_id') return tx('聊天群组', 'Group chat')
  if (recipient.kind === 'email' && recipient.display.includes('***'))
    return tx('未能获取完整邮箱', 'Full email unavailable')
  return recipient.display || tx('未提供接收地址', 'Recipient unavailable')
}

export function submissionHint(reason: string, tx: Translate) {
  switch (reason) {
    case '通知策略解析失败，请检查策略配置和自动化服务的读取权限':
      return tx(
        '无法读取通知方案，请检查方案配置和自动化服务的读取权限。',
        'Check the policy settings and automation read access.'
      )
    case '自动化服务未配置通知服务':
      return tx(
        '自动化服务尚未连接通知服务，请联系管理员配置。',
        'Ask an administrator to connect automation to the notification service.'
      )
    case '通知提交失败，请检查通知服务及策略配置':
      return tx(
        '请检查通知服务是否可用，以及通知方案是否已正确配置。',
        'Check the notification service and policy settings.'
      )
    default:
      return reason.replaceAll('策略', '通知方案')
  }
}

export type PolicyNames = Map<string, { name: string; revision: number }>
export function policyName(row: NotificationView, names: PolicyNames, tx: Translate) {
  if (!row.policyId) return row.source.type === 'test' ? tx('渠道测试', 'Channel test') : '—'
  if (row.policyId.startsWith('rule-')) return tx('规则专属', 'Rule-specific')
  const current = names.get(row.policyId)
  if (!current) return tx('历史方案', 'Historical policy')
  if (row.policyRevision === current.revision) return current.name
  return tx('现名 ', 'Now called ') + current.name
}

export function dispatchLabel(status: DeliverySummary['dispatchStatus'], tx: Translate) {
  return (
    {
      queued: tx('排队中', 'Queued'),
      sending: tx('发送中', 'Sending'),
      accepted: tx('已接受', 'Accepted'),
      failed: tx('提交失败', 'Submission failed'),
      unknown: tx('提交结果未知', 'Acceptance unknown')
    }[status] ?? tx('暂不确定', 'Unknown')
  )
}

export function receiptLabel(status: DeliverySummary['deliveryStatus'], tx: Translate) {
  return (
    {
      unsupported: tx('渠道不支持送达回执', 'No receipt available for this channel'),
      pending: tx('等待送达确认', 'Awaiting receipt'),
      delivered: tx('已送达', 'Delivered'),
      failed: tx('送达失败', 'Delivery failed'),
      unknown: tx('送达结果未知', 'Delivery unknown')
    }[status] ?? tx('暂不确定', 'Unknown')
  )
}

export function deliveryOutcome(row: DeliverySummary, tx: Translate): Outcome {
  const status = describeDeliveryStatus(row.dispatchStatus, row.deliveryStatus, row.error?.code, row.simulated)
  const hint = tx(status.zh.replace('；', '，'), status.en)
  if (row.simulated) return { tone: 'neutral', label: tx('模拟发送', 'Simulation'), hint }
  switch (row.dispatchStatus) {
    case 'queued':
      return { tone: 'info', label: tx('排队中', 'Queued'), hint: tx('通知正在排队，尚未发出。', status.en) }
    case 'sending':
      return { tone: 'info', label: tx('发送中', 'Sending'), hint: tx('正在向服务商发送通知。', status.en) }
    case 'failed':
      return {
        tone: 'error',
        label: tx('发送失败', 'Send failed'),
        hint: hasFailureHint(row.error?.code)
          ? hint
          : tx('请检查通知渠道和接收地址。', 'Sending failed. Check the channel and recipient.')
      }
    case 'unknown':
      return {
        tone: 'warning',
        label: tx('发送结果未知', 'Acceptance unknown'),
        hint: tx('无法确认服务商是否接收，系统不会自动重发。', status.en)
      }
  }
  switch (row.deliveryStatus) {
    case 'delivered':
      // Older request summaries lack the simulation flag. A receipt alone cannot prove an external send.
      if (row.simulated === undefined && !('notificationId' in row))
        return {
          tone: 'neutral',
          label: tx('有回执', 'Receipt recorded'),
          hint: tx(
            '查看接收人详情，核实是否为模拟发送。',
            'Check recipient details to verify whether this was a simulation.'
          )
        }
      return {
        tone: 'success',
        label: tx('已送达', 'Delivered'),
        hint: tx('服务商已确认送达，无法确认对方是否已读。', status.en)
      }
    case 'pending':
      return {
        tone: 'info',
        label: tx('等待送达确认', 'Awaiting receipt'),
        hint: tx('服务商已接受，正在等待送达回执。', status.en)
      }
    case 'failed':
      return {
        tone: 'error',
        label: tx('送达失败', 'Delivery failed'),
        hint:
          row.error?.code === 'UNDELIV' || row.error?.code === 'sms_delivery_failed'
            ? tx('短信未送达，请核对手机号和运营商拦截情况。', 'Check the phone number and possible carrier filtering.')
            : tx(
                '服务商反馈未能送达，请核对接收地址和服务商记录。',
                'Provider reports delivery failed. Check the recipient and provider logs.'
              )
      }
    case 'unsupported':
      return {
        tone: 'info',
        label: tx('服务商已接受', 'Accepted by provider'),
        hint: tx('该渠道不提供送达回执，无法确认收件人是否收到。', status.en)
      }
    default:
      return {
        tone: 'warning',
        label: tx('送达结果未知', 'Delivery unknown'),
        hint: tx('无法确认是否送达，系统不会自动重发。', status.en)
      }
  }
}

function blockedHint(reason: string | undefined, tx: Translate) {
  switch (reason) {
    case 'no_default':
      return tx('未设置默认通知方案，本次仅记录告警。', 'No default policy. Alarm recorded only.')
    case 'group_revision_unavailable':
    case 'policy_unavailable':
      return tx(
        '通知方案或版本不可用，请在规则中重新选择已启用的方案。',
        'Policy version unavailable. Select a published policy.'
      )
    case 'app_no_active_devices':
      return tx(
        '接收人没有可用的 App 推送设备，请在手机上登录应用并开启推送。',
        'No active app device. Sign in on the phone and enable push notifications.'
      )
    case 'source_projection_unavailable':
      return tx(
        '触发时未能读取通知配置，请核对规则关联的通知方案。',
        'Notification settings were unavailable. Check the policy linked to the rule.'
      )
    case 'template_version_unavailable':
      return tx('消息模板不可用，请在通知方案中重新选择模板。', 'Select an available message template in the policy.')
    case 'event_type_mismatch':
      return tx(
        '消息模板与通知来源不匹配，请检查模板的适用事件。',
        'Check the event type allowed by the message template.'
      )
    case 'template_variable_unavailable':
    case 'missing_variable':
      return tx('缺少模板变量，请检查消息模板和变量设置。', 'Check the message template for missing variables.')
    case 'channel_mismatch':
    case 'invalid_group_binding':
      return tx('渠道和发送设置不匹配，请核对接收方式和模板。', 'Check the channel, recipient type and template.')
    case 'blocked_expired':
      return tx('通知已过期，请检查触发时间。', 'Notification expired. Check when it was triggered.')
    case 'target_limit_exceeded':
    case 'expanded_intent_limit_exceeded':
      return tx('接收目标过多，请缩小接收范围。', 'Reduce the number of recipients.')
    case 'group_has_no_targets':
    case 'binding_target_unavailable':
    case 'member_contact_unavailable':
    case 'member_scope_forbidden':
      return tx('没有可用的接收地址，请检查接收人和联系方式。', 'Check the recipients and their contact details.')
    default:
      return tx('请检查通知方案、渠道和接收对象。', 'Check the policy, channel and recipients.')
  }
}

export function requestOutcome(row: NotificationView, tx: Translate): Outcome {
  if (row.intakeStatus === 'blocked') {
    const recordOnly = row.blockedReason === 'no_default'
    return {
      label: recordOnly ? tx('仅记录', 'Recorded only') : tx('未发送', 'Not sent'),
      tone: recordOnly ? 'neutral' : 'warning',
      hint: blockedHint(row.blockedReason, tx)
    }
  }
  if (!row.deliveries.length)
    return {
      tone: 'neutral',
      label: tx('暂无投递', 'No deliveries'),
      hint: tx('平台已接收请求，暂无投递记录。', 'Request received. No delivery records yet.')
    }
  const results = row.deliveries.map(d => deliveryOutcome(d, tx))
  const first = results[0]
  const skipped = row.recipientIssues?.length ?? 0
  if (!skipped && results.every(r => r.label === first.label)) {
    return results.every(r => r.hint === first.hint)
      ? first
      : { ...first, hint: tx('请逐项查看失败原因。', 'See each target for the failure reason.') }
  }
  const failures = results.filter(r => r.tone === 'error').length
  const counts = new Map<string, number>()
  for (const r of results) counts.set(r.label, (counts.get(r.label) ?? 0) + 1)
  if (skipped) counts.set(tx('已跳过', 'Skipped'), skipped)
  return {
    tone: failures || skipped || results.some(r => r.tone === 'warning') ? 'warning' : 'info',
    label: failures
      ? failures === results.length
        ? tx('全部失败', 'All failed')
        : tx('部分失败', 'Partially failed')
      : skipped
        ? tx('部分跳过', 'Partially skipped')
        : tx('多种结果', 'Mixed results'),
    hint: Array.from(counts, ([label, count]) => label + ' ' + count).join(' · ')
  }
}
