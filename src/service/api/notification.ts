import { request } from '../request'
import { notificationRequest } from './notification-v2'

export type NotificationDefaultPolicySummary = {
  eventType?: 'alarm' | 'direct'
  nativeGroupId: string
  name: string
  groupRevision: number
  routeVersion: number
  status: string
  ready: boolean
}

export type NotificationDefaultPolicyView = {
  version: number
  selected: NotificationDefaultPolicySummary | null
  availablePolicies: NotificationDefaultPolicySummary[]
}

export type NotificationDefaultPolicyUpdate = {
  nativeGroupId: string
  expectedVersion: number
}

const defaultPath = '/api/v2/notification-default-policy'
const publicationPath = '/api/v2/notification-policy-publications'

export const getNotificationDefaultPolicy = async (signal?: AbortSignal) => ({
  data: await notificationRequest<NotificationDefaultPolicyView>(defaultPath, { signal }),
  error: null
})

export const putNotificationDefaultPolicy = async (
  body: NotificationDefaultPolicyUpdate,
  signal?: AbortSignal,
  idempotencyKey?: string
) => ({
  data: await notificationRequest<NotificationDefaultPolicyView>(defaultPath, {
    method: 'PUT',
    body,
    signal,
    idempotencyKey
  }),
  error: null
})

export type NativeNotificationGroupPublishRequest = {
  operation: 'publish'
  nativeGroupId: string
  groupRevision: number
  expectedRouteVersion: number
}

export type NativeNotificationGroupUnpublishRequest = {
  operation: 'unpublish'
  nativeGroupId: string
  expectedRouteVersion: number
}

export type NativeNotificationGroupRouteRequest =
  | NativeNotificationGroupPublishRequest
  | NativeNotificationGroupUnpublishRequest

export type NativeNotificationGroupPublishStatus = NotificationDefaultPolicySummary & {
  published: boolean
  effectiveGroupRevision: number
}

function verifyPublication(status: NativeNotificationGroupPublishStatus, id: string) {
  if (
    !status ||
    status.nativeGroupId !== id ||
    typeof status.published !== 'boolean' ||
    !Number.isSafeInteger(status.routeVersion) ||
    status.routeVersion < 0 ||
    !Number.isSafeInteger(status.groupRevision) ||
    status.groupRevision < 0 ||
    (status.published && (!status.groupRevision || !status.routeVersion)) ||
    status.effectiveGroupRevision !== (status.published ? status.groupRevision : 0)
  )
    throw new Error('Invalid notification publication status.')
  return status
}

export async function getNativeNotificationGroupPublishStatus(nativeGroupId: string) {
  const result = await notificationRequest<NativeNotificationGroupPublishStatus>(
    `${publicationPath}?nativeGroupId=${encodeURIComponent(nativeGroupId)}`
  )
  return verifyPublication(result, nativeGroupId)
}

export async function publishNativeNotificationGroup(
  body: NativeNotificationGroupRouteRequest,
  idempotencyKey: string
) {
  const result = await notificationRequest<NativeNotificationGroupPublishStatus>(publicationPath, {
    method: 'POST',
    body,
    idempotencyKey
  })
  const status = verifyPublication(result, body.nativeGroupId)
  if (
    status.routeVersion !== body.expectedRouteVersion + 1 ||
    status.published !== (body.operation === 'publish') ||
    (body.operation === 'publish' && status.groupRevision !== body.groupRevision)
  )
    throw new Error('Invalid notification publication status.')
  return status
}

export const getUserList = async (params: { page: number; page_size: number; name?: string }) => {
  return await request.get('/user/selector', { params })
}
