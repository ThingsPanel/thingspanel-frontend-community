export interface NodeRedStatus {
  version?: string
  managed: boolean
  state: 'uninstalled' | 'enabled' | 'disabled' | 'failed'
  canManage: boolean
  canOpen: boolean
  editorUrl: string
}

export function editorLink(status?: NodeRedStatus) {
  if (status?.state !== 'enabled' || status.canOpen !== true) return ''
  if (status.managed) return ''
  return safeEditorUrl(status.editorUrl)
}

export function canLaunch(status?: NodeRedStatus) {
  return status?.managed === true ? status.state === 'enabled' && status.canOpen === true : Boolean(editorLink(status))
}

export function safeEditorUrl(value: string, origin?: string) {
  if (!value) return ''
  try {
    const url = value.startsWith('/') && origin ? new URL(value, origin) : new URL(value)
    if (value.startsWith('/') && (value.startsWith('//') || url.origin !== origin)) return ''
    if (['https:', 'http:'].includes(url.protocol) && !url.username && !url.password) return url.href
  } catch {
    return ''
  }
  return ''
}

export function applicationMenus(
  menus: App.Global.Menu[],
  status: NodeRedStatus | undefined,
  icon?: App.Global.Menu['icon']
) {
  if (!canLaunch(status)) return menus
  return menus.map(menu => {
    if (menu.key !== 'automation') return menu
    const action: App.Global.Menu = {
      key: 'automation_node-red',
      label: 'Node-RED',
      icon,
      remark: 'Node-RED',
      routeKey: 'automation_node-red' as App.Global.Menu['routeKey'],
      routePath: '/automation/node-red' as App.Global.Menu['routePath']
    }
    return { ...menu, children: [...(menu.children || []), action] }
  })
}
