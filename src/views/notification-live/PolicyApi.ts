import { notificationRequest } from '@/service/api/notification-v2'
import type { GroupView, GroupBinding } from '@/service/api/notification-v2.types'
export type Item = Omit<GroupBinding, 'recipientSource' | 'contentBinding'> & {
  recipientSource: GroupBinding['recipientSource'] | { kind: 'recipientGroup'; recipientGroupId: string }
  contentBinding: GroupBinding['contentBinding'] | { kind: 'templateVersion'; templateVersionId: string }
}
export type Policy = Omit<GroupView, 'bindings'> & { bindings: Item[]; readOnly?: boolean; bindingVersion?: number }
export type Preview = {
  status: string
  groupVersions: Record<string, number>
  targetCount: number
  deduplicated: number
  targets: string[]
  title: string
  text: string
  errors: unknown[]
  unchecked: string[]
  queued: number
}
export function mode(p: Policy, listSummary = false) {
  if (
    p.readOnly ||
    Number(p.bindingVersion ?? 1) > 2 ||
    p.migrationState !== 'native' ||
    !Array.isArray(p.bindings) ||
    (!listSummary && !p.bindings.length)
  )
    return 'locked'
  let references = false
  for (const b of p.bindings) {
    const r = b?.recipientSource?.kind,
      c = b?.contentBinding?.kind
    if (!['literal', 'member', 'recipientGroup'].includes(r) || !['template', 'text', 'templateVersion'].includes(c))
      return 'locked'
    if (r === 'recipientGroup' || c === 'templateVersion') references = true
  }
  return references ? 'references' : 'standard'
}
export function requestPolicy<T>(
  suffix: string,
  options: { method?: string; body?: unknown; idempotencyKey?: string; signal?: AbortSignal } = {}
) {
  return notificationRequest<T>('/api/v2/notification-groups' + suffix, options)
}
export function policyBody(
  name: string,
  state: { enabled: boolean; expectedRouteVersion: number },
  bindings: Item[],
  version?: number
) {
  if (
    !name.trim() ||
    !bindings.length ||
    bindings.some(
      b =>
        !b.instanceId ||
        (b.recipientSource.kind === 'recipientGroup' && !b.recipientSource.recipientGroupId) ||
        (b.contentBinding.kind === 'templateVersion' && !b.contentBinding.templateVersionId)
    )
  )
    throw Error('请填写方案名称并补全每条发送项')
  return { name: name.trim(), ...state, bindings, ...(version === undefined ? {} : { expectedVersion: version }) }
}
