import type { ProxyOptions } from 'vite'
import { createProxyPattern, createServiceConfig } from '../../env.config'

/**
 * Set http proxy
 *
 * @param env - The current env
 */
export function createViteProxy(env: Env.ImportMeta) {
  const isEnableHttpProxy = env.VITE_HTTP_PROXY === 'Y'

  if (!isEnableHttpProxy) return undefined

  const { baseURL, otherBaseURL } = createServiceConfig(env)

  const defaultProxyPattern = createProxyPattern()

  const proxy: Record<string, ProxyOptions> = {}
  const authTarget = env.VITE_AUTH_DEV_PROXY_TARGET?.trim()
  const service = /^https?:\/\//.test(baseURL) ? new URL(baseURL) : undefined
  if (authTarget || service) {
    const target = new URL(authTarget || service!.origin)
    if (!authTarget && ['localhost', '127.0.0.1', '[::1]'].includes(target.hostname) && target.port === '9999') {
      target.port = '14000'
    }
    const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(target.hostname)
    if (
      (authTarget && !loopback && target.protocol !== 'https:') ||
      !['http:', 'https:'].includes(target.protocol) ||
      target.username ||
      target.password ||
      target.search ||
      target.hash ||
      !['', '/'].includes(target.pathname)
    ) {
      throw new Error('Authentication development proxy requires an HTTPS origin or HTTP loopback origin.')
    }
    // Match before the generic business proxy; retain one authentication owner.
    proxy[
      `^${defaultProxyPattern}/(?:auth/|(?:login|verification/code|reset/password|board/user/update(?:/password)?)(?:$|\\?)|user/(?:detail|logout|refresh|transform|update)(?:$|\\?)|tenant/(?:setup-state|has-admin|super-admin/init|email/register)(?:$|\\?))`
    ] = {
      target: target.origin,
      changeOrigin: true,
      configure(server) {
        server.on('proxyReq', (outgoing, req) => {
          const origin = req.headers.origin
          const host = req.headers.host
          if (host && (origin === 'http://' + host || origin === 'https://' + host)) {
            outgoing.setHeader('Origin', target.origin)
          }
        })
      },
      rewrite: path => path.replace(new RegExp(`^${defaultProxyPattern}`), '/api/v1')
    }
  }
  proxy[defaultProxyPattern] = {
    target: baseURL,
    changeOrigin: true,
    ws: true,
    rewrite: path => path.replace(new RegExp(`^${defaultProxyPattern}`), '')
  }

  // Native metadata APIs use their Encore contracts directly. Keep these
  // routes separate from the Community /api/v1 proxy; no DTO translation.
  const thingModelNativeURL = env.VITE_THINGMODEL_NATIVE_URL || 'http://127.0.0.1:14210'
  // Everything the native Encore services answer under /api/v2. Without a route here Vite answers 404
  // itself (nginx.conf in the release image carries the same list).
  for (const prefix of [
    'thing-models',
    'thing-model-commands',
    'devices',
    'device-access-templates',
    'device-groups',
    'calculated-fields',
    'device-group-tree',
    'device-statistics',
    'device-status-summaries',
    'device-number-validations',
    'metadata-operations',
    'metadata-downloads',
    'reading-exports',
    'processing-script-tests',
    'file-assets',
    'connection-providers'
  ]) {
    proxy[`/api/v2/${prefix}`] = { target: thingModelNativeURL, changeOrigin: true }
  }

  // The automation owner shares the /v1 contract with the production Encore
  // gateway; development may target its isolated listener explicitly.
  const automationNativeURL = env.VITE_AUTOMATION_NATIVE_URL || thingModelNativeURL
  for (const prefix of [
    '/v1/device-automation',
    '/v1/device-configs',
    '/v1/rules',
    '/v1/rule-validation',
    '/v1/runs',
    '/v1/bindings',
    '/v1/alarms'
  ]) {
    proxy[prefix] = { target: automationNativeURL, changeOrigin: true }
  }

  // Explicit development-only, same-origin route to a split Encore service.
  // Credentials stay in the Authorization header; the target has no fallback.
  const northboundTarget = env.VITE_NORTHBOUND_DEV_PROXY_TARGET?.trim()
  if (northboundTarget) {
    const target = new URL(northboundTarget)
    if (
      !['localhost', '127.0.0.1', '[::1]'].includes(target.hostname) ||
      !['http:', 'https:'].includes(target.protocol) ||
      target.username ||
      target.password ||
      target.search ||
      target.hash ||
      target.pathname !== '/'
    ) {
      throw new Error('Northbound development proxy requires a loopback origin.')
    }
    proxy['/api/v1/northbound/'] = {
      target: target.origin,
      changeOrigin: true,
      headers: { Origin: target.origin },
      rewrite: path => path.replace(/^\/api\/v1\/northbound\//, '/v1/')
    }
  }

  const notificationTarget = env.VITE_NOTIFICATION_DEV_PROXY_TARGET?.trim()
  if (notificationTarget) {
    // A unified deployment exposes the notification API at the business gateway.
    // This explicit mode uses that already configured origin, without allowing
    // arbitrary remote HTTP destinations or falling back after a failed request.
    const businessGateway = notificationTarget === 'business'
    const target = new URL(businessGateway ? baseURL : notificationTarget)
    const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(target.hostname)
    if (
      !['http:', 'https:'].includes(target.protocol) ||
      (target.protocol === 'http:' && !loopback && !businessGateway) ||
      target.username ||
      target.password ||
      target.search ||
      target.hash ||
      (!businessGateway && !['', '/'].includes(target.pathname))
    )
      throw new Error(
        'Notification development proxy requires an HTTPS origin, HTTP loopback origin, or business mode.'
      )
    proxy['/notification-core'] = {
      target: target.origin,
      changeOrigin: true,
      headers: { Origin: target.origin },
      // Only browser-facing v2 endpoints belong on this proxy.
      bypass(req) {
        try {
          const path = decodeURIComponent((req.url ?? '').split('?')[0])
          const { pathname } = new URL(path, target.origin)
          if (
            !/^\/notification-core\/api\/v2\/(notification-|notifications(?:\/[^/]+)?$|platform\/notification-tenants\/)/.test(
              pathname
            ) ||
            pathname.startsWith('/notification-core/api/v2/notification-ingress')
          ) {
            return false
          }
        } catch {
          return false
        }
      },
      rewrite: path => path.replace(/^\/notification-core/, '')
    }
  }

  // The automation engine is a separate Encore service. It is reached through a
  // same-origin development path so the browser keeps sending the ordinary
  // Authorization header and no CORS rule has to be invented for local work.
  // "business" explicitly selects the already configured unified gateway.
  // Standalone services retain the HTTPS/loopback origin restrictions.
  const automationTarget = env.VITE_AUTOMATION_DEV_PROXY_TARGET?.trim()
  if (automationTarget) {
    const businessGateway = automationTarget === 'business'
    const target = new URL(businessGateway ? baseURL : automationTarget)
    const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(target.hostname)
    const acceptable =
      (target.protocol === 'https:' || (target.protocol === 'http:' && (loopback || businessGateway))) &&
      !target.username &&
      !target.password &&
      !target.search &&
      !target.hash &&
      (businessGateway || ['', '/'].includes(target.pathname))
    if (!acceptable)
      throw new Error('Automation development proxy requires an HTTPS origin, HTTP loopback origin, or business mode.')
    proxy['/automation-core'] = {
      target: target.origin,
      changeOrigin: true,
      headers: { Origin: target.origin },
      rewrite: path => (businessGateway ? path : path.replace(/^\/automation-core/, ''))
    }
  }

  const otherURLEntries = Object.entries(otherBaseURL)

  for (const [key, url] of otherURLEntries) {
    const proxyPattern = createProxyPattern(key as App.Service.OtherBaseURLKey)

    proxy[proxyPattern] = {
      target: url,
      changeOrigin: true,
      rewrite: path => path.replace(new RegExp(`^${proxyPattern}`), '')
    }
  }

  // ThingsVis API 代理 (从环境变量获取，默认8000)
  const thingsvisApiUrl = env.VITE_THINGSVIS_API_URL || 'http://localhost:8000'
  proxy['/thingsvis-api'] = {
    target: thingsvisApiUrl,
    changeOrigin: true,
    rewrite: path => path.replace(/^\/thingsvis-api/, '/api/v1')
  }

  // ThingsVis uploaded assets (GLB/images) are stored on the ThingsVis server under /uploads.
  proxy['/uploads'] = {
    target: thingsvisApiUrl,
    changeOrigin: true
  }

  // Important: ThingsVis 前端代理 (新增)
  // 将 /thingsvis/* 请求转发到本地开发的 Studio 服务
  // 这解决了 "Iframe 加载 ThingsPanel 自身页面" 的问题
  let studioHost = 'http://localhost:3000'
  if (env.VITE_THINGSVIS_STUDIO_URL) {
    try {
      studioHost = new URL(env.VITE_THINGSVIS_STUDIO_URL).origin
    } catch {
      // ignore invalid URL, use default
    }
  }

  proxy['/thingsvis'] = {
    target: studioHost,
    changeOrigin: true,
    rewrite: path => path.replace(/^\/thingsvis/, '')
  }

  // account-service 代理 (account-service 运行在 Docker 8080，映射到 18081)
  // 请求: /api/account/* → http://localhost:18081/api/account/*
  const accountServiceUrl = env.VITE_ACCOUNT_SERVICE_URL || 'http://localhost:18081'
  proxy['/api/account'] = {
    target: accountServiceUrl,
    changeOrigin: true,
    rewrite: path => path.replace(/^\/api\/account/, '/api/account')
  }

  return proxy
}
