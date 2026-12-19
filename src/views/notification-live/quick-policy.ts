import { notificationRequest, notificationV2 } from '@/service/api/notification-v2'
import { peopleApi } from './people-api'
import { templateApi } from './template-api'
import type { Preview } from './PolicyApi'

export type QuickDraft = {
  name: string
  email: string
  recipientGroupId?: string
  instanceId: string
  source: 'direct' | 'alarm'
}

// Each write has its own stable key. Replaying an interrupted setup reuses the same resources.
export function quickAttempt(input: QuickDraft) {
  const key = notificationV2.createIdempotencyKey
  const contact = key(),
    group = key(),
    template = key(),
    publish = key(),
    binding = key(),
    policy = key()
  const label = input.name.slice(0, 36)
  return async (active: () => boolean) => {
    const check = () => {
      if (!active()) throw new Error('会话已切换')
    }
    check()
    let recipientGroupId = input.recipientGroupId
    if (!recipientGroupId) {
      const person = await peopleApi.saveContact(
        '',
        { name: '邮件联系人 ' + contact.slice(-6), enabled: true, email: input.email },
        contact
      )
      check()
      const recipients = await peopleApi.saveGroup(
        '',
        { name: label + ' · 接收组', members: [{ kind: 'contact', id: person.id }] },
        group
      )
      recipientGroupId = recipients.id
      check()
    }
    const draft = await templateApi.save(
      '',
      {
        name: label + ' · 消息模板',
        channel: 'email',
        eventType: input.source,
        title: '{{subject}}',
        text: '{{text}}'
      },
      template
    )
    check()
    const version = await templateApi.publish(draft, publish)
    check()
    const bindings = [
      {
        bindingId: binding,
        instanceId: input.instanceId,
        recipientSource: { kind: 'recipientGroup', recipientGroupId },
        contentBinding: { kind: 'templateVersion', templateVersionId: version.templateVersionId }
      }
    ]
    const preview = await notificationRequest<Preview>('/api/v2/notification-groups/preview', {
      method: 'POST',
      body: {
        bindings,
        event: { sourceType: input.source, subject: '通知预演', text: '仅校验通知配置', variables: {} }
      }
    })
    check()
    if (
      preview.status !== 'ready' ||
      (!input.recipientGroupId ? preview.targetCount !== 1 : !(preview.targetCount > 0)) ||
      preview.queued !== 0
    )
      throw new Error('通知预演未通过，请检查账号和接收组')
    return notificationRequest<{ id: string; revision: number }>('/api/v2/notification-groups', {
      method: 'POST',
      idempotencyKey: policy,
      body: { name: input.name, enabled: true, bindings }
    })
  }
}
