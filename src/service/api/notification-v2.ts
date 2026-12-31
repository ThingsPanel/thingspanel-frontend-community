import { createNotificationSession } from '@tp/alarm-notification/notification'
export { stripSecretConfig, parseNotificationIdentityFields, unsupportedNotificationSchemaPaths,
  validateNotificationConfigValue } from '@tp/alarm-notification/notification'
import { cacheNotificationCatalog, type NotificationCatalogEntry } from './notification-kit'
import { aliyunVoice, aliyunSms, dingTalk, weCom } from './notification-kit'
import axios, { type AxiosInstance, type AxiosRequestConfig, type AxiosResponse } from 'axios'
import { useAuthStore } from '@/store/modules/auth'
import type * as NotificationV2 from './notification-v2.types'

export type NotificationPage<T> = NotificationV2.Page<T>
export type NotificationPlugin = NotificationV2.PluginView
export type NotificationInstance = NotificationV2.InstanceView
export type NotificationPluginGrant = NotificationV2.PluginGrantView

import {
  createNotificationSender, createNotificationMethods, key as makeKey, NotificationClientError, NotificationServiceUnavailableError
} from '@tp/alarm-notification/client'
export { NotificationClientError, NotificationSessionChangedError, NotificationServiceUnavailableError } from '@tp/alarm-notification/client'

function readSession() {
  const auth = useAuthStore()
  const user = auth.userInfo
  return {
    token: String(auth.token || ''),
    tenantId: String(user.tenant_id || ''),
    principalId: String(user.userId || user.id || '')
  }
}

const notificationSession = createNotificationSession(readSession)
export const { invalidateNotificationSession, registerNotificationSessionCleanup } = notificationSession

export function getNotificationUiCapabilities() {
  const auth = useAuthStore()
  const roles = new Set([...(auth.userInfo.roles || []), auth.userInfo.authority].filter(Boolean))
  const canManage = roles.has('SYS_ADMIN') || roles.has('TENANT_ADMIN')
  return {
    canRead: canManage || roles.has('TENANT_USER'),
    canManage,
    canSendTest: canManage,
    canManagePlugins: roles.has('SYS_ADMIN'),
    canManageAccounts: roles.has('SYS_ADMIN')
  }
}

function apiBaseUrl() {
  const configured = import.meta.env.VITE_NOTIFICATION_API_BASE_URL?.trim()
  if (!configured) throw new NotificationServiceUnavailableError()
  return configured.replace(/\/+$/, '')
}

export function resolveNotificationPluginOrigin(
  value: string,
  options = {
    development: import.meta.env.DEV,
    allowInsecureLoopback: import.meta.env.VITE_NOTIFICATION_ALLOW_INSECURE_PLUGIN_ORIGIN === 'true'
  }
) {
  let parsed: URL
  try {
    parsed = new URL(value)
  } catch {
    throw new Error('Enter a valid plugin origin.')
  }
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname.toLowerCase())
  const secure = parsed.protocol === 'https:'
  const optedInLoopback =
    options.development && options.allowInsecureLoopback && parsed.protocol === 'http:' && loopback
  if (
    (!secure && !optedInLoopback) ||
    parsed.username ||
    parsed.password ||
    !['', '/'].includes(parsed.pathname) ||
    parsed.search ||
    parsed.hash
  ) {
    throw new Error(
      'The plugin origin must be HTTPS; HTTP is allowed only for opted-in Vite development loopback hosts.'
    )
  }
  return parsed.origin
}

function createTransport(): AxiosInstance {
  return axios.create({ baseURL: apiBaseUrl(), timeout: 15000, withCredentials: true })
}

const send = createNotificationSender(notificationSession, { request, responseOf, unauthorized })

function responseOf(error: unknown) {
  return axios.isAxiosError(error) ? error.response : undefined
}
function unauthorized() { void useAuthStore().resetStore() }

function request(config: AxiosRequestConfig, controller: AbortController, session: { token: string }): Promise<AxiosResponse> {
  return createTransport().request({
      ...config,
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${session.token}`,
        ...(config.url?.startsWith('/api/v2/notification-groups') ? { 'X-Notification-Binding-Version': '2' } : {}),
        ...(config.headers || {})
      }
    })
}

// Catalog pages use the same authenticated transport and session invalidation as Core groups.
export async function notificationRequest<T>(
  path: string,
  options: { method?: string; body?: unknown; idempotencyKey?: string; signal?: AbortSignal } = {}
): Promise<T> {
  if (!path.startsWith('/api/v2/notification-')) throw new Error('Invalid notification route')
  const method = (options.method || 'GET').toUpperCase()
  const writing = method !== 'GET'
  const response = await send<T>(
    {
      method,
      url: path,
      data: options.body,
      headers: writing ? { 'Idempotency-Key': options.idempotencyKey || key() } : {}
    },
    path === '/api/v2/notification-groups/test' ? [202] : writing ? [200, 201] : [200],
    writing,
    options.signal
  )
  return response.data
}

function key() {
  return makeKey()
}

function instanceCollectionPath(targetTenantId?: string) {
  if (!targetTenantId) return '/api/v2/notification-instances'
  if (!getNotificationUiCapabilities().canManageAccounts) {
    throw new NotificationClientError('Only the system administrator can manage service accounts.', 403)
  }
  if (!targetTenantId.trim() || targetTenantId.length > 128) {
    throw new NotificationClientError('Select a valid target tenant.', 400)
  }
  return `/api/v2/platform/notification-tenants/${encodeURIComponent(targetTenantId)}/notification-instances`
}

interface ProviderSettings {
  address: string
  version: number
  hasSecret: boolean
}

export const notificationV2 = {
  providerSettings(id: string) {
    return send<ProviderSettings>(
      { method: 'GET', url: `/api/v2/notification-plugins/${encodeURIComponent(id)}/settings` },
      [200]
    )
  },
  saveProviderSettings(id: string, data: { address: string; version: number; secret?: string }) {
    return send<ProviderSettings>(
      { method: 'PUT', url: `/api/v2/notification-plugins/${encodeURIComponent(id)}/settings`, data },
      [200],
      true
    )
  },
  installationProgress() {
    return send<import('./notification-kit').NotificationInstallationProgress>(
      { method: 'GET', url: '/api/v2/notification-plugin-catalog?progress=1' },
      [200]
    )
  },
  async listCatalog() {
    const response = await send<{ items: NotificationCatalogEntry[] }>(
      { method: 'GET', url: '/api/v2/notification-plugin-catalog' },
      [200]
    )
    cacheNotificationCatalog(response.data.items)
    return response
  },
  installPlugin(pluginId: string, pluginVersion: string, uninstall = false, idempotencyKey = key()) {
    return send<{ status: string }>(
      {
        method: 'POST',
        url: '/api/v2/notification-plugin-installations' + (uninstall ? '/uninstall' : ''),
        timeout: 100000,
        data: { pluginId, pluginVersion },
        headers: { 'Idempotency-Key': idempotencyKey }
      },
      [200],
      true
    )
  },
  listPlugins() {
    return send<{ items: NotificationPlugin[] }>({ method: 'GET', url: '/api/v2/notification-plugins' }, [200])
  },
  installDingTalk(idempotencyKey = key()) {
    return send<typeof dingTalk & { status: 'registered' }>(
      {
        method: 'POST',
        url: '/api/v2/notification-plugin-installations',
        timeout: 100000,
        data: dingTalk,
        headers: { 'Idempotency-Key': idempotencyKey }
      },
      [200],
      true
    )
  },
  uninstallDingTalk(idempotencyKey = key()) {
    return send<typeof dingTalk & { status: 'uninstalled' }>(
      {
        method: 'POST',
        url: '/api/v2/notification-plugin-installations/uninstall',
        timeout: 100000,
        data: dingTalk,
        headers: { 'Idempotency-Key': idempotencyKey }
      },
      [200],
      true
    )
  },
  installWeCom(idempotencyKey = key()) {
    return send<typeof weCom & { status: 'registered' }>(
      {
        method: 'POST',
        url: '/api/v2/notification-plugin-installations',
        timeout: 100000,
        data: weCom,
        headers: { 'Idempotency-Key': idempotencyKey }
      },
      [200],
      true
    )
  },
  uninstallWeCom(idempotencyKey = key()) {
    return send<typeof weCom & { status: 'uninstalled' }>(
      {
        method: 'POST',
        url: '/api/v2/notification-plugin-installations/uninstall',
        timeout: 100000,
        data: weCom,
        headers: { 'Idempotency-Key': idempotencyKey }
      },
      [200],
      true
    )
  },
  installAliyunVoice(idempotencyKey = key()) {
    return send<typeof aliyunVoice & { status: 'registered' }>(
      {
        method: 'POST',
        url: '/api/v2/notification-plugin-installations',
        timeout: 100000,
        data: aliyunVoice,
        headers: { 'Idempotency-Key': idempotencyKey }
      },
      [200],
      true
    )
  },
  installAliyunSms(idempotencyKey = key()) {
    return send<typeof aliyunSms & { status: 'registered' }>(
      {
        method: 'POST',
        url: '/api/v2/notification-plugin-installations',
        timeout: 100000,
        data: aliyunSms,
        headers: { 'Idempotency-Key': idempotencyKey }
      },
      [200],
      true
    )
  },
  uninstallAliyun(pluginVersion: string, voice: boolean, idempotencyKey = key()) {
    return send<{ pluginId: string; pluginVersion: string; status: 'uninstalled' }>(
      {
        method: 'POST',
        url: '/api/v2/notification-plugin-installations/uninstall',
        timeout: 100000,
        data: { ...(voice ? aliyunVoice : aliyunSms), pluginVersion },
        headers: { 'Idempotency-Key': idempotencyKey }
      },
      [200],
      true
    )
  },
  ...createNotificationMethods<
    NotificationV2.GroupCreate, NotificationV2.GroupUpdate, NotificationV2.GroupView,
    NotificationV2.DeliveryView, NotificationV2.NotificationView, NotificationV2.NotificationListQuery
  >(send, instanceCollectionPath),
  validateInstance(body: NotificationV2.InstanceValidate, targetTenantId?: string) {
    return send<NotificationV2.ValidationResult>(
      { method: 'POST', url: `${instanceCollectionPath(targetTenantId)}/validate`, data: body },
      [200]
    )
  },
  archiveInstance(id: string, expectedVersion: number) {
    return send<{ archived: boolean }>(
      { method: 'DELETE', url: instanceCollectionPath() + '/' + encodeURIComponent(id), params: { expectedVersion } },
      [200],
      true
    )
  },
  testInstance(id: string, body: NotificationV2.TestSendRequest, idempotencyKey: string) {
    return send<NotificationV2.AcceptedData>(
      {
        method: 'POST',
        url: `/api/v2/notification-instances/${encodeURIComponent(id)}/test`,
        data: body,
        headers: { 'Idempotency-Key': idempotencyKey }
      },
      [202],
      true
    )
  },
  createIdempotencyKey: key
}
