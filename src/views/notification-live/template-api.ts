import { notificationRequest } from '@/service/api/notification-v2'

export type Channel = 'email' | 'sms'
export type EventType = 'alarm' | 'direct'
export interface Content {
  channel: Channel
  eventType: EventType
  title: string
  text: string
}
export interface Draft extends Content {
  name: string
  id: string
  version: number
  revision: number
  state: 'draft' | 'published' | 'archived'
}
export interface Published extends Omit<Draft, 'id' | 'state'> {
  templateId: string
  templateVersionId: string
  state: 'published'
}
export type Catalog = Record<
  EventType,
  { variables: string[]; sample: { subject: string; text: string; variables: Record<string, string> } }
>
type Page<T> = { items: T[]; total: number }
const root = '/api/v2/notification-templates'
const path = (id: string) => root + '/' + encodeURIComponent(id)
export const templateApi = {
  list: (page: number, channel: Channel | null, signal: AbortSignal) =>
    notificationRequest<Page<Draft>>(root + '?page=' + page + '&pageSize=20' + (channel ? '&channel=' + channel : ''), {
      signal
    }),
  catalog: () => notificationRequest<Catalog>(root + '/variables'),
  preview: (body: Content, signal: AbortSignal) =>
    notificationRequest<{ title: string; text: string; queued: number }>(root + '/preview', {
      method: 'POST',
      body,
      signal
    }),
  save: (id: string, body: Content & { name: string; expectedVersion?: number }, idempotencyKey: string) =>
    notificationRequest<Draft>(id ? path(id) : root, { method: id ? 'PUT' : 'POST', body, idempotencyKey }),
  publish: (draft: Draft, idempotencyKey: string) =>
    notificationRequest<Published>(path(draft.id) + '/versions', {
      method: 'POST',
      body: { expectedVersion: draft.version, channel: draft.channel },
      idempotencyKey
    }),
  archive: (draft: Draft, idempotencyKey: string) =>
    notificationRequest<Draft>(path(draft.id) + '/archive', {
      method: 'POST',
      body: { expectedVersion: draft.version },
      idempotencyKey
    }),
  versions: (id: string, page: number, signal: AbortSignal) =>
    notificationRequest<Page<Published>>(path(id) + '/versions?page=' + page + '&pageSize=10', { signal })
}
