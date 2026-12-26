<script setup lang="ts">
import { useRoute, useRouter } from 'vue-router'
import ModelEditor from '@tp/device-foundation/model-editor/ModelEditor.vue'
import { $t } from '@/locales'
import { createOperationKey, thingModelNative, ThingModelNativeError } from '@/service/api/thingmodel-native'
import NativeModelProfile from '@/views/device/template/components/NativeModelProfile.vue'
import VersionHistoryModal from '@/views/device/template/components/version-history-modal.vue'
import WebChartConfig from '@/views/device/template/components/step/web-chart-config.vue'
import AppChartConfig from '@/views/device/template/components/step/app-chart-config.vue'
import { nativeModelFieldsToPlatformFields } from '@/views/device/template/native-model-resources'
const route = useRoute()
const router = useRouter()
const isNotFound = (error: unknown) => error instanceof ThingModelNativeError && error.status === 404
</script>

<template>
  <ModelEditor
    :model-id="typeof route.query.id === 'string' ? route.query.id : ''"
    :api="thingModelNative"
    :operation-key="createOperationKey"
    :is-not-found="isNotFound"
    :translate="$t"
    :platform-fields="nativeModelFieldsToPlatformFields"
    :profile-component="NativeModelProfile"
    :history-component="VersionHistoryModal"
    :web-chart-component="WebChartConfig"
    :app-chart-component="AppChartConfig"
    @back="router.push('/device/thingsmodel')"
  />
</template>
