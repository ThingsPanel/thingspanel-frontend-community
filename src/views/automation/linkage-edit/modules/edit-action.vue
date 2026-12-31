<script setup lang="ts">
import { loadPickerDevices, loadPickerGroupOptions, pickerFailure } from '@/service/api/device-picker'
import { actionKey } from '@/views/notification-live/rule-notification'
import NotificationActionFields from '@/views/automation/modules/notification-action-fields.vue'
import { ref } from 'vue'
import { useRoute } from 'vue-router'
import { useAlarmOptions } from '@/views/automation/modules/use-alarm-options'
import PopUp from '@/views/alarm/warning-message/components/pop-up.vue'
import { deviceConfigAll, deviceConfigMetricsMenu, deviceMetricsMenu, sceneGet } from '@/service/api/automation-native'
import { $t } from '@/locales'

import LinkageActions from '@tp/scene-automation/LinkageActions.vue'
const route = useRoute()
defineProps<{ conditionsType?: any; actionData?: any }>()
const editor = ref<InstanceType<typeof LinkageActions> | null>(null)
defineExpose({
  actionGroupsReturn: () => editor.value?.actionGroupsReturn(),
  actionFormRefReturn: () => editor.value?.actionFormRefReturn()
})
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
}
</script>

<template>
  <LinkageActions ref="editor" :action-data="actionData" :conditions-type="conditionsType" :services="services">
    <template #notification="{ item, path }">
      <NotificationActionFields v-model:policy="item.action_target"
        v-model:content="item.actionValue"
        :path="path" />
    </template>
    <template #alarmDialog>
      <PopUp v-model:visible="popUpVisible" type="add" :edit-data="null" @created="onCreated" @new-edit="newEdit" />
    </template>
  </LinkageActions>
</template>
