import { computed, ref, shallowRef } from 'vue'
import {
  getNativeNotificationGroupPublishStatus,
  getNotificationDefaultPolicy,
  publishNativeNotificationGroup,
  putNotificationDefaultPolicy,
  type NativeNotificationGroupPublishStatus as Publication,
  type NotificationDefaultPolicyView
} from '@/service/api/notification'
import { notificationV2, NotificationClientError, NotificationSessionChangedError } from '@/service/api/notification-v2'
import type { GroupView } from '@/service/api/notification-v2.types'

export function saveState(row: GroupView, status: Publication) {
  return {
    enabled: status.published || (status.status !== 'stopped' && row.enabled),
    expectedRouteVersion: status.routeVersion
  }
}

export function usePolicyActions(refresh: () => Promise<void>, tx: (zh: string, en: string) => string) {
  const directory = shallowRef<NotificationDefaultPolicyView>()
  const statuses = ref<Record<string, Publication | null>>({})
  const defaultError = ref(false)
  const message = ref('')
  const busy = ref(false)
  const pending = shallowRef<{ id: string; run: () => Promise<unknown> }>()
  const blocked = computed(() => busy.value || !!pending.value)
  const selected = computed(() => directory.value?.selected)

  function reset() {
    pending.value = undefined
    directory.value = undefined
    statuses.value = {}
    busy.value = defaultError.value = false
    message.value = ''
  }

  async function load(rows: GroupView[], signal: AbortSignal) {
    statuses.value = {}
    directory.value = undefined
    defaultError.value = false
    const defaults = getNotificationDefaultPolicy(signal)
      .then(({ data }) => {
        if (!signal.aborted) directory.value = data
      })
      .catch(() => {
        if (!signal.aborted) defaultError.value = true
      })
    await Promise.all([
      defaults,
      ...rows.map(async row => {
        const status = await getNativeNotificationGroupPublishStatus(row.id).catch(() => null)
        if (!signal.aborted) statuses.value[row.id] = status
      })
    ])
  }

  function canSetDefault(id: string) {
    const status = statuses.value[id]
    return (
      status?.published &&
      status.ready &&
      status.eventType !== 'direct' &&
      directory.value?.availablePolicies.some(p => p.nativeGroupId === id && p.ready && p.eventType !== 'direct')
    )
  }

  async function submit(action = pending.value) {
    if (!action || busy.value) return
    busy.value = true
    message.value = ''
    pending.value = action
    try {
      await action.run()
    } catch (error) {
      if (pending.value !== action) return
      if (error instanceof NotificationSessionChangedError) {
        reset()
        return
      }
      const status =
        error instanceof NotificationClientError ? error.httpStatus : (error as { status?: number })?.status
      if (!status || status >= 500 || (error instanceof NotificationClientError && error.outcomeUncertain)) {
        message.value = tx('操作结果未确认，请重试。', 'Result unconfirmed. Retry the same request.')
        return
      }
      message.value =
        status === 409
          ? tx('方案状态已变化或渠道不可用，请核对后再操作。', 'Policy changed or unavailable. Check before retrying.')
          : tx('操作失败，请检查权限和方案配置。', 'Request rejected. Check permissions and settings.')
    } finally {
      if (pending.value === action) busy.value = false
    }
    if (pending.value !== action) return
    pending.value = undefined
    await refresh()
  }

  function setDefault(id: string) {
    if (blocked.value || !directory.value || (id && !canSetDefault(id))) return
    const body = { nativeGroupId: id, expectedVersion: directory.value.version }
    const key = notificationV2.createIdempotencyKey()
    return submit({
      id: id || selected.value?.nativeGroupId || '',
      run: () => putNotificationDefaultPolicy(body, undefined, key)
    })
  }

  function toggle(row: GroupView, enable: boolean) {
    const status = statuses.value[row.id]
    if (blocked.value || !status) return
    const key = notificationV2.createIdempotencyKey()
    const expectedRouteVersion = status.routeVersion
    const id = row.id
    if (enable && !row.enabled) {
      // Disabled configurations need an enabled revision before they can be published.
      const body = {
        name: row.name,
        bindings: row.bindings,
        enabled: true,
        expectedVersion: row.version,
        expectedRouteVersion
      }
      return submit({ id, run: () => notificationV2.updateGroup(id, body, key) })
    }
    const base = { nativeGroupId: id, expectedRouteVersion }
    const body = enable
      ? { ...base, operation: 'publish' as const, groupRevision: row.revision }
      : { ...base, operation: 'unpublish' as const }
    return submit({ id, run: () => publishNativeNotificationGroup(body, key) })
  }

  return {
    load,
    reset,
    statuses,
    selected,
    defaultError,
    message,
    busy,
    pending,
    blocked,
    canSetDefault,
    setDefault,
    toggle,
    retry: () => submit()
  }
}
