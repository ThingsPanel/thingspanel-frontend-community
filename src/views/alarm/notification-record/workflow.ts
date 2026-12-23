import type { DeliveryStatus, DispatchStatus, IntakeStatus } from '@/service/api/notification-v2.types'

export interface NotificationStatusLabel {
  zh: string
  en: string
  polling: boolean
  retryAllowed: false
}

const failureHints: Record<string, [string, string]> = {
  unsupported_locale: [
    '短信模板不支持语言参数，请重新编辑并发布通知方案。',
    'Edit and republish the SMS policy without a locale.'
  ],
  unsupported_request: ['渠道不支持此内容，请检查接收地址和模板类型。', 'Check the recipient and template type.'],
  invalid_recipient: ['接收地址无效，请核对手机号或目标地址。', 'Verify the recipient address.'],
  invalid_configuration: [
    '渠道配置无效，请联系平台管理员重新校验账号。',
    'Ask the administrator to validate the channel account.'
  ],
  template_not_allowed: ['模板未授权，请选择该渠道允许的模板代码。', 'Select an approved template code.'],
  invalid_template_params: ['模板参数无效，请核对变量名与参数映射。', 'Check template variable names and mappings.'],
  provider_rejected: [
    '服务商拒绝请求，请核对签名、模板审核状态及账号余额。',
    'Verify the signature, template approval and account balance.'
  ],
  provider_rate_limited: ['服务商限流，请检查发送频率与配额。', 'Review the provider rate limits and quota.']
}
export function hasFailureHint(code?: string): code is string {
  return !!code && Object.hasOwn(failureHints, code)
}

export function describeDeliveryStatus(
  dispatchStatus: DispatchStatus,
  deliveryStatus: DeliveryStatus,
  code?: string,
  simulated = false
): NotificationStatusLabel {
  if (simulated)
    return {
      zh: '模拟记录：未实际外发，不代表真实送达',
      en: 'Simulation: no external delivery; does not indicate real delivery',
      polling: false,
      retryAllowed: false
    }
  if (dispatchStatus === 'queued') return { zh: '已排队', en: 'Queued', polling: true, retryAllowed: false }
  if (dispatchStatus === 'sending') return { zh: '提交中', en: 'Submitting', polling: true, retryAllowed: false }
  if (dispatchStatus === 'failed' && hasFailureHint(code)) {
    const [zh, en] = failureHints[code]
    return { zh, en, polling: false, retryAllowed: false }
  }
  if (dispatchStatus === 'failed') return { zh: '发送失败', en: 'Sending failed', polling: false, retryAllowed: false }
  if (dispatchStatus === 'unknown') {
    return {
      zh: '是否受理未知；系统不会自动重发',
      en: 'Acceptance is unknown; the system will not retry automatically',
      polling: false,
      retryAllowed: false
    }
  }

  if (deliveryStatus === 'failed' && (code === 'UNDELIV' || code === 'sms_delivery_failed')) {
    return {
      zh: '短信投递失败（' + code + '），请核对手机号、运营商拦截情况和阿里云发送记录。',
      en:
        'SMS delivery failed (' +
        code +
        '). Check the mobile number, carrier filtering and Alibaba Cloud send history.',
      polling: false,
      retryAllowed: false
    }
  }
  const accepted: Record<DeliveryStatus, Omit<NotificationStatusLabel, 'retryAllowed'>> = {
    unsupported: {
      zh: '服务商已受理；此通道不提供送达回执',
      en: 'Provider accepted; this channel has no delivery receipt',
      polling: false
    },
    pending: {
      zh: '服务商已受理；等待送达回执',
      en: 'Provider accepted; waiting for a delivery receipt',
      polling: true
    },
    delivered: {
      zh: '服务商报告已送达；不代表已读',
      en: 'Provider reports delivered; this does not mean read',
      polling: false
    },
    failed: {
      zh: '服务商报告投递失败',
      en: 'Provider reports delivery failed',
      polling: false
    },
    unknown: {
      zh: '送达状态未知；系统不会自动重发',
      en: 'Delivery status is unknown; the system will not retry automatically',
      polling: false
    }
  }
  return { ...accepted[deliveryStatus], retryAllowed: false }
}

export function describeIntakeStatus(intakeStatus: IntakeStatus, blockedReason?: string) {
  if (intakeStatus === 'blocked') {
    return {
      zh: '配置/目标待处理，尚未发送',
      en: 'Configuration/recipient needs attention; nothing was sent',
      reason: blockedReason || '',
      retryAllowed: false as const
    }
  }
  return {
    zh: '请求已接收',
    en: 'Request received',
    reason: '',
    retryAllowed: false as const
  }
}

export function getLegacyHistoryStatus(status: string) {
  return `历史记录 · ${status}`
}

const recipientReasons: Record<string, [string, string]> = {
  missing_address: ['缺少地址', 'Missing address'],
  invalid_address: ['地址无效', 'Invalid address'],
  disabled: ['联系人已停用', 'Contact disabled'],
  member_unavailable: ['成员不可用', 'Member unavailable'],
  app_no_active_devices: ['没有可用的推送设备', 'No active device']
}

export function recipientReason(reason: string, zh = true) {
  return recipientReasons[reason]?.[zh ? 0 : 1] ?? (zh ? '请检查接收人信息' : 'Check the recipient')
}
