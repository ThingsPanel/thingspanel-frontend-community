import { EventEmitter } from 'node:events'
import { describe, expect, it, vi } from 'vitest'

const service = vi.hoisted(() => ({ baseURL: 'http://business.example.test/api/v1', otherBaseURL: {} }))

vi.mock('../../../env.config', () => ({
  createProxyPattern: () => '/proxy-default',
  createServiceConfig: () => service
}))

import { createViteProxy } from '../../../build/config/proxy'

function gateway(target?: string) {
  const proxies = createViteProxy({
    VITE_HTTP_PROXY: 'Y',
    VITE_AUTH_DEV_PROXY_TARGET: target
  } as Env.ImportMeta)!
  const [pattern, config] = Object.entries(proxies)[0]
  return { matches: (path: string) => new RegExp(pattern).test('/proxy-default/' + path), config }
}

describe('native authentication proxy', () => {
  it('routes authentication before generic business operations', () => {
    const { matches, config } = gateway()
    for (const path of [
      'login',
      'user/refresh',
      'auth/login-options?channel=web',
      'board/user/update/password',
      'tenant/super-admin/init',
      'verification/code?is_register=2',
      'reset/password'
    ])
      expect(matches(path)).toBe(true)
    expect(matches('user/selector')).toBe(false)
    expect(matches('user/update/other')).toBe(false)
    expect(config.rewrite!('/proxy-default/user/detail')).toBe('/api/v1/user/detail')
    expect(config.target).toBe('http://business.example.test')
    expect(() => gateway('http://untrusted.example.test')).toThrow()
  })

  it('rewrites only the development page origin', () => {
    const { config } = gateway('http://127.0.0.1:14000')
    const server = new EventEmitter()
    config.configure!(server as never, config)
    const outgoing = { setHeader: vi.fn() }
    const host = 'localhost:5003'
    for (const origin of ['http://localhost:5003', 'http://other.example.test', undefined]) {
      server.emit('proxyReq', outgoing, { headers: { host, origin } })
    }
    expect(outgoing.setHeader).toHaveBeenCalledTimes(1)
    expect(outgoing.setHeader).toHaveBeenCalledWith('Origin', 'http://127.0.0.1:14000')
  })

  it('uses the native listener for local development', () => {
    service.baseURL = 'http://127.0.0.1:9999/api/v1'
    expect(gateway().config.target).toBe('http://127.0.0.1:14000')
  })
})
