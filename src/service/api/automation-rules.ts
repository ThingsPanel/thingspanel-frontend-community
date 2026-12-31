import axios, { type AxiosInstance } from 'axios'
import { localStg } from '@/utils/storage'
import { automationApiBase } from './automation-base-url'

import { AutomationApiError, createRuleApi, type AutomationErrorDetail, type CallOptions } from '@tp/scene-automation/client'

export * from '@tp/scene-automation/client'

function baseUrl(): string {
  return automationApiBase(import.meta.env.VITE_AUTOMATION_API_BASE_URL)
}

let transport: AxiosInstance | null = null

function http(): AxiosInstance {
  if (!transport) {
    transport = axios.create({ baseURL: baseUrl(), timeout: 20000 })
  }
  return transport
}

function readDetail(payload: unknown): AutomationErrorDetail {
  if (!payload || typeof payload !== 'object') return {}
  const body = payload as { details?: unknown; code?: unknown; message?: unknown }
  const detail = (body.details && typeof body.details === 'object' ? body.details : {}) as AutomationErrorDetail
  if (!detail.code && typeof body.code === 'string') detail.code = body.code
  return detail
}

function readMessage(payload: unknown, fallback: string): string {
  if (payload && typeof payload === 'object') {
    const message = (payload as { message?: unknown }).message
    if (typeof message === 'string' && message.trim()) return message
  }
  return fallback
}

async function call<T>(method: 'get' | 'post' | 'put' | 'delete', path: string, options: CallOptions = {}) {
  const headers: Record<string, string> = {}
  const token = localStg.get('token')
  if (token) headers.Authorization = `Bearer ${token}`
  if (options.idempotencyKey) {
    // The header is for proxies and logs. The body copy below is what the
    // service actually reads, because a typed handler cannot see headers.
    headers['Idempotency-Key'] = options.idempotencyKey
  }

  let body = options.body
  if (options.idempotencyKey && body && typeof body === 'object' && !Array.isArray(body)) {
    body = { ...(body as Record<string, unknown>), request_id: options.idempotencyKey }
  }

  const mutating = method !== 'get'
  try {
    const response = await http().request<T>({
      method,
      url: path,
      params: options.query,
      data: body,
      headers
    })
    return response.data
  } catch (error) {
    if (!axios.isAxiosError(error)) {
      throw new AutomationApiError(String((error as Error)?.message ?? '请求失败'), null, {})
    }
    const status = error.response?.status ?? null
    const detail = readDetail(error.response?.data)
    // No response at all: the request may or may not have been applied.
    const unknown = mutating && !error.response
    throw new AutomationApiError(
      readMessage(error.response?.data, unknown ? '网络中断，结果未知' : '请求失败'),
      status,
      detail,
      unknown
    )
  }
}

export const {
  listRules,
  getRule,
  validateRule,
  previewRuleChange,
  createRule,
  updateRule,
  setRuleEnabled,
  deleteRule,
  simulateRule,
  explainRule,
  runRule,
  listRuns,
  getRun,
  listAlarms,
  getAlarm,
  ackAlarm,
  getDeviceAutomation,
  getTemplateBindings,
  getAlarmTransitions,
  listNotificationFailures
} = createRuleApi(call, { checkPages: false, sendRunDeviceQuery: true })
