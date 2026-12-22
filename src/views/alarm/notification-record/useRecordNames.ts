import { onBeforeUnmount, reactive } from 'vue'
import { notificationV2, registerNotificationSessionCleanup } from '@/service/api/notification-v2'
import type { PolicyNames } from './record'

export type RecordNames = { channels: Map<string, string>; policies: PolicyNames }

// Names are optional. A missing directory must not prevent access to historical records.
export function useRecordNames() {
  const names = reactive<RecordNames>({ channels: new Map(), policies: new Map() })
  const controller = new AbortController()
  const { signal } = controller
  function clear() {
    controller.abort()
    names.channels = new Map()
    names.policies = new Map()
  }
  const unregister = registerNotificationSessionCleanup(clear)
  onBeforeUnmount(() => {
    unregister()
    clear()
  })

  async function loadNames(kind: keyof RecordNames) {
    try {
      for (let page = 1; !signal.aborted; page++) {
        const params = { page, pageSize: 100 }
        const { data } =
          kind === 'channels'
            ? await notificationV2.listInstances(params)
            : await notificationV2.listGroups(params, signal)
        if (signal.aborted) break
        for (const row of data.items) {
          if ('revision' in row) names.policies.set(row.id, { name: row.name, revision: row.revision })
          else names.channels.set(row.id, row.name)
        }
        if (!data.items.length || page * params.pageSize >= data.total) break
      }
    } catch {
      // Users with read-only record access may not have directory access.
    }
  }
  void loadNames('channels')
  void loadNames('policies')
  return names
}
