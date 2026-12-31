<script setup lang="ts">
import { useModelDetail } from '@tp/device-management/model-detail'
import ModelEditor from '@tp/device-foundation/model-editor/ModelEditor.vue'
import { $t } from '@/locales'
import { createOperationKey, thingModelNative } from '@/service/api/thingmodel-native'
import NativeModelProfile from '@/views/device/template/components/NativeModelProfile.vue'
import VersionHistoryModal from '@/views/device/template/components/version-history-modal.vue'
import WebChartConfig from '@/views/device/template/components/step/web-chart-config.vue'
import AppChartConfig from '@/views/device/template/components/step/app-chart-config.vue'

const editor = useModelDetail({
  api: thingModelNative,
  operationKey: createOperationKey,
  profileComponent: NativeModelProfile,
  historyComponent: VersionHistoryModal,
  webChartComponent: WebChartConfig,
  appChartComponent: AppChartConfig
})
</script>

<template>
  <ModelEditor v-bind="editor" :translate="$t" />
</template>
