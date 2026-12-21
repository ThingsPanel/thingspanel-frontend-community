import { request } from '../request'

export interface McpStatus {
  installed: boolean
  available: boolean
  version: string
}

/** MCP management endpoints are restricted to the platform super administrator by the backend. */
export function getMcpStatus() {
  return request.get<McpStatus>('/mcp/status', { silentError: true } as any)
}

export function installMcp() {
  return request.post<McpStatus>('/mcp/install', {}, { silentError: true } as any)
}

export function uninstallMcp() {
  return request.post<McpStatus>('/mcp/uninstall', {}, { silentError: true } as any)
}
