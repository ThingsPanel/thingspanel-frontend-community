<script setup lang="ts">
import TemplateSettings from '@tp/device-management/TemplateSettings.vue'
import type { SettingsHost } from '@tp/device-management/template-panels'
import { nativeCredentialIdentityParts } from '@tp/device-management/credential-flow'
import { nanoid } from '@sa/utils'
import { templateNative } from '@/service/api/template-native'
import { useAuthStore } from '@/store/modules/auth'
import { canManageDeviceGroups } from '@/service/api/device-group-editor-state'
import { useI18n } from 'vue-i18n'
import { fileAssetsNative } from '@/service/api/file-assets-native'

defineProps<{ id: string }>()
const emit = defineEmits<{ change: [] }>()
const auth = useAuthStore()
const host: SettingsHost = {
  templateNative,
  nanoid,
  loggedIn: () => Boolean(auth.token),
  identity: () => nativeCredentialIdentityParts(auth.userInfo),
  translate: useI18n().t as (key: string) => string,
  canWrite: () => canManageDeviceGroups(auth.userInfo.roles),
  fileAssetsNative,
  unknownSaveMessage: '暂时无法确认是否保存成功。请在当前页面重试，不要修改已提交的内容。'
}
</script>

<template>
  <TemplateSettings :id="id" :host="host" @change="emit('change')" />
</template>
