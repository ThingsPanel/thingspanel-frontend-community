import { notificationRequest } from '@/service/api/notification-v2'

export interface RecipientRef {
  kind: 'member' | 'contact'
  id: string
}
export interface Person extends RecipientRef {
  name: string
  enabled: boolean
  email: string
  phone: string
  version: number
}
export interface RecipientGroup {
  id: string
  name: string
  version: number
  members: RecipientRef[]
  reachable: { email: number; sms: number }
  missing: (RecipientRef & { name: string; channel: 'email' | 'sms'; reason: string })[]
}
type List<T> = { items: T[]; total: number }
type Versioned = { name: string; expectedVersion?: number }
export type ContactInput = Versioned & { enabled: boolean; email?: string; phone?: string }
export type GroupInput = Versioned & { members: RecipientRef[] }

const root = '/api/v2/notification-'
function save<T>(resource: string, id: string, body: ContactInput | GroupInput, idempotencyKey: string) {
  return notificationRequest<T>(root + resource + (id ? '/' + encodeURIComponent(id) : ''), {
    method: id ? 'PUT' : 'POST',
    body,
    idempotencyKey
  })
}
export const peopleApi = {
  directory: (signal?: AbortSignal) => notificationRequest<List<Person>>(root + 'recipients', { signal }),
  groups: (signal?: AbortSignal) => notificationRequest<List<RecipientGroup>>(root + 'recipient-groups', { signal }),
  references: (id: string) =>
    notificationRequest<List<{ id: string; name: string; version: number }>>(
      root + 'recipient-groups/' + encodeURIComponent(id) + '/references?page=1&pageSize=10'
    ),
  saveContact: (id: string, body: ContactInput, key: string) => save<Person>('contacts', id, body, key),
  saveGroup: (id: string, body: GroupInput, key: string) => save<RecipientGroup>('recipient-groups', id, body, key)
}
