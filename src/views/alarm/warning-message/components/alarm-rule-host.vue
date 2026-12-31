<script setup lang="ts">
import LinkedAlarm from '@tp/alarm-notification/LinkedAlarm.vue'
import type { RuleHost, NotificationGroup } from '@tp/alarm-notification/rules'
import { useAuthStore } from '@/store/modules/auth'
import { automationApiBase } from '@/service/api/automation-base-url'
import { canManageAutomationRules } from '@/service/api/automation-rule-permissions'
import { deviceNative } from '@/service/api/device-native'
import { thingModelNative } from '@/service/api/thingmodel-native'
import * as notifications from '@/service/api/notification'
import { getNotificationUiCapabilities } from '@/service/api/notification-v2'

const auth = useAuthStore()
const base = automationApiBase(import.meta.env.VITE_AUTOMATION_API_BASE_URL)
const tenantID = () => auth.userInfo.tenant_id || null
const sessionKey = () => auth.token && tenantID()
  ? JSON.stringify([auth.token, tenantID(), auth.userInfo.id, auth.userInfo.userId, auth.userInfo.roles, auth.userInfo.authority]) : null
const canManageRules = () => Boolean(sessionKey() && canManageAutomationRules(auth.userInfo.roles))
const canReadDirectory = () => canManageRules() && getNotificationUiCapabilities().canRead
const host: RuleHost = {
  sessionKey, tenantID, canManageRules, canReadDirectory,
  request(path, init) {
    if (!canManageRules()) throw new Error('无权访问')
    const headers = new Headers(init.headers)
    headers.set('Authorization', 'Bearer ' + auth.token)
    return fetch(base + path, { ...init, headers, redirect: 'error', cache: 'no-store' })
  },
  async notificationDirectory() {
    const tenantId = tenantID()
    if (!tenantId || !canReadDirectory()) throw new Error('无权读取通知目录')
    const api: typeof notifications & { getAutomationNotificationPolicies?: typeof notifications.getNotificationDefaultPolicy } = { ...notifications }
    const pinned = typeof api.getAutomationNotificationPolicies === 'function'
    const result = await (api.getAutomationNotificationPolicies ?? api.getNotificationDefaultPolicy)()
    if (result.error || !result.data) throw new Error('目录不可用')
    const { availablePolicies, selected } = result.data
    function item(p: notifications.NotificationDefaultPolicySummary & { eventType?: string }): NotificationGroup[] {
      if (p.ready !== true || p.status !== 'published' || (p.eventType && p.eventType !== 'alarm')) return []
      if (pinned && (!p.nativeGroupId.startsWith('native:') || !Number.isSafeInteger(p.groupRevision) || p.groupRevision < 1)) return []
      return [{ nativeGroupId: p.nativeGroupId, name: p.name, groupRevision: pinned ? p.groupRevision : undefined }]
    }
    const current = selected ? item(selected)[0] : undefined
    return { tenantId, selected: current, defaultSelectable: !pinned || Boolean(current), availablePolicies: availablePolicies.flatMap(item) }
  },
  async devices(search) {
    const page = await deviceNative.list({ page: 1, pageSize: 50, search })
    return page.items.filter(d => d.tenantId === tenantID()).map(({ id, name }) => ({ id, name }))
  },
  async metrics(deviceId) {
    const { binding } = await deviceNative.readTemplateBinding(deviceId)
    const model = binding.modelBinding
    if (binding.deviceId !== deviceId || !model?.snapshotId) throw new Error('设备未绑定已发布的物模型')
    const snapshot = await thingModelNative.version(model.modelId, model.publishedRevision)
    if (snapshot.modelID !== model.modelId || snapshot.snapshotID !== model.snapshotId ||
        snapshot.publishedRevision !== model.publishedRevision) throw new Error('设备物模型已变更')
    return snapshot.model.fields.filter(f => f.kind === 'TELEMETRY' && f.access.read &&
      ['INT', 'FLOAT', 'NUMBER'].includes(f.valueType.kind))
      .map(f => ({ key: f.identifier, name: f.nameI18n.default || f.identifier, unit: f.unit ?? undefined }))
  }
}
</script>

<template>
  <LinkedAlarm :services="host" />
</template>
