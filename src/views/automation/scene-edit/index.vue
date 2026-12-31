<script setup lang="ts">
import { collectActionGroups, groupActions } from '@tp/scene-automation/form-mapping'
import { loadPickerDevices, loadPickerGroupOptions, pickerFailure } from '@/service/api/device-picker'
import { actionKey, useRuleNotifications } from '@/views/notification-live/rule-notification'
import NotificationActionFields from '@/views/automation/modules/notification-action-fields.vue'
import { useRoute, useRouter } from 'vue-router'
import { useAlarmOptions } from '@/views/automation/modules/use-alarm-options'
import PopUp from '@/views/alarm/warning-message/components/pop-up.vue'
import {
  deviceConfigAll,
  deviceConfigMetricsMenu,
  deviceMetricsMenu,
  sceneAdd,
  sceneEdit,
  sceneGet,
  sceneInfo
} from '@/service/api/automation-native'
import { $t } from '@/locales'
import { useTabStore } from '@/store/modules/tab'
import SceneEditor from '@tp/scene-automation/SceneEditor.vue'
const route = useRoute()
const router = useRouter()
const tabStore = useTabStore()
const { popUpVisible, openAlarm, onCreated, newEdit, alarmLoading, getAlarmList, alarmOptions } = useAlarmOptions()
const services = {
  id: route.query.id,
  actionFormat: 'value' as const,
  translate: $t,
  deviceConfigAll, deviceConfigMetricsMenu, deviceMetricsMenu, sceneGet,
  groups: () => loadPickerGroupOptions().catch(pickerFailure),
  devices: (_: unknown, groupId: any, name: any) => loadPickerDevices(groupId, name).catch(pickerFailure),
  actionKey,
  alarm: { load: getAlarmList, loading: () => alarmLoading.value, options: alarmOptions, open: openAlarm, remote: false },
  sceneInfo, sceneEdit, sceneAdd,
  reportError: (message: string) => window.$message?.error(message),
  async saved() {
    await tabStore.removeTab(route.path)
    router.replace({ path: '/automation/scene-manage' })
  },
  prepareNotifications: useRuleNotifications(), collect: collectActionGroups, group: groupActions
}
</script>

<template>
  <SceneEditor :services="services">
    <template #notification="{ item, path }">
      <NotificationActionFields v-model:policy="item.action_target"
        v-model:content="item.actionValue"
        :path="path" />
    </template>
    <template #alarmDialog>
      <PopUp v-model:visible="popUpVisible" type="add" :edit-data="null" @created="onCreated" @new-edit="newEdit" />
    </template>
  </SceneEditor>
</template>
