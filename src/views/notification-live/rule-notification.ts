import { isEqual, sortBy } from 'lodash-es'
import { inject, nextTick, toRaw, onBeforeUnmount, provide, type InjectionKey } from 'vue'
import { dingTalk, fixedGroup, notificationTemplateCodes, weCom } from '@/service/api/notification-kit'
import type { NotificationInstance, NotificationPlugin } from '@/service/api/notification-v2'
import type { Recipient } from '@/service/api/notification-v2.types'
import type { Item } from './PolicyApi'

type Prepare = (name: string) => Promise<void>
const rules: InjectionKey<Set<Prepare>> = Symbol('rule-notifications')

// A form can contain multiple notification actions, including nested branches.
// Only mounted editors participate. No draft or address enters automation JSON.
export function useRuleNotifications() {
  const editors = new Set<Prepare>()
  provide(rules, editors)
  return async (name: string) => {
    await nextTick()
    for (const prepare of [...editors]) {
      if (!editors.has(prepare)) throw Error('通知动作已变更，请重新保存')
      await prepare(name)
      await nextTick()
    }
  }
}
export function registerRuleNotification(prepare: Prepare) {
  const editors = inject(rules, null)
  editors?.add(prepare)
  onBeforeUnmount(() => editors?.delete(prepare))
}

export interface Account {
  id: string
  label: string
  field?: 'email' | 'phone'
  fixed?: Recipient
  templates?: string[]
}
export function ruleAccounts(instances: NotificationInstance[], plugins: NotificationPlugin[]) {
  const result: Account[] = []
  for (const i of instances) {
    const plugin = plugins.find(p => p.id === i.pluginRegistrationId && p.enabled)
    if (!i.enabled || !plugin) continue
    const text = plugin.manifest.contentModes.includes('text')
    const fixed = fixedGroup(plugin)
    const templates = notificationTemplateCodes(plugin, i.config)
    if (fixed && text && (plugin.pluginId === dingTalk.pluginId || plugin.pluginId === weCom.pluginId)) {
      const channel = plugin.pluginId === dingTalk.pluginId ? '钉钉群' : '企业微信群'
      result.push({ id: i.id, label: channel + ' · ' + i.name, fixed })
    } else if (i.channel === 'email' && text) {
      result.push({ id: i.id, label: '邮件 · ' + i.name, field: 'email' })
    } else if (i.channel === 'sms' && (templates ? templates.length : text)) {
      result.push({ id: i.id, label: '短信 · ' + i.name, field: 'phone', templates })
    }
  }
  return result
}

export function newDraft() {
  return {
    accounts: [] as string[],
    targets: [] as string[],
    text: '{{text}}',
    sms: {} as Record<string, { code: string; param: string }>
  }
}
export type Draft = ReturnType<typeof newDraft>
export function ruleBindings(draft: Draft, accounts: Account[]): Item[] {
  const items: Item[] = []
  if (!draft.accounts.length) throw Error('请选择通知方式')
  for (const id of [...new Set(draft.accounts)].sort()) {
    const account = accounts.find(a => a.id === id)
    if (!account) throw Error('渠道不可用，请重新选择')
    const sms = draft.sms[id]
    if (account.templates && (!sms || !account.templates.includes(sms.code))) throw Error('请选择审核通过的短信模板')
    const contentBinding: Item['contentBinding'] = account.templates
      ? {
          kind: 'template',
          templateId: sms.code,
          locale: 'zh-CN',
          paramsMapping: sms.param.trim() ? { [sms.param.trim()]: 'text' } : {}
        }
      : { kind: 'text', title: '{{subject}}', text: draft.text.trim() }
    if (contentBinding.kind === 'text' && !contentBinding.text) throw Error('请填写消息内容')
    const start = items.length
    function add(recipientSource: Item['recipientSource']) {
      items.push({ instanceId: id, bindingId: 'target-' + (items.length + 1), recipientSource, contentBinding })
    }
    if (account.fixed) add({ kind: 'literal', recipient: account.fixed })
    else if (account.field) {
      for (const value of [...new Set(draft.targets)].sort()) {
        if (value.startsWith('group:')) add({ kind: 'recipientGroup', recipientGroupId: value.slice(6) })
        else if (value.startsWith('member:'))
          add({ kind: 'member', userId: value.slice(7), contactField: account.field })
        else {
          const address = value.trim()
          const kind = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)
            ? 'email'
            : /^\+?[1-9]\d{6,14}$/.test(address)
              ? 'phone'
              : null
          if (!kind || !accounts.some(a => draft.accounts.includes(a.id) && a.field === kind))
            throw Error('联系方式无效或没有匹配的通知方式')
          if (kind === account.field) add({ kind: 'literal', recipient: { kind, address } })
        }
      }
    }
    if (items.length === start) throw Error('请选择收件人或填写对应的联系方式')
  }
  return items
}

// Reject a lossy conversion instead of silently dropping unsupported fields.
export function restoreRule(bindings: Item[], accounts: Account[]) {
  const draft = newDraft()
  for (const { instanceId, recipientSource: r, contentBinding: c } of bindings) {
    if (!draft.accounts.includes(instanceId)) draft.accounts.push(instanceId)
    const account = accounts.find(a => a.id === instanceId)
    if (!account) throw Error('原渠道不可用')
    if (!account.fixed) {
      const target =
        r.kind === 'member'
          ? 'member:' + r.userId
          : r.kind === 'recipientGroup'
            ? 'group:' + r.recipientGroupId
            : r.recipient.address
      if (!draft.targets.includes(target)) draft.targets.push(target)
    }
    if (c.kind === 'text') draft.text = c.text
    if (c.kind === 'template')
      draft.sms[instanceId] = { code: c.templateId, param: Object.keys(c.paramsMapping)[0] || '' }
  }
  if (!isEqual(sortBy(ruleBindings(draft, accounts), 'bindingId'), sortBy(bindings, 'bindingId')))
    throw Error('原方案内容无法完整还原')
  return draft
}

// Keep unsaved recipients attached to the action when a sibling is removed.
const actionKeys = new WeakMap<object, symbol>()
export function actionKey(item: object) {
  const raw = toRaw(item)
  const key = actionKeys.get(raw) ?? Symbol('action')
  actionKeys.set(raw, key)
  return key
}

export function updateAction<T extends object>(item: T, patch: Partial<T>) {
  const next = { ...item, ...patch }
  actionKeys.set(next, actionKey(item))
  return next
}
