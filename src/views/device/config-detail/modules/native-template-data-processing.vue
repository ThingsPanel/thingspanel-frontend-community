<script setup lang="ts">
import TemplateScripts from '@tp/device-management/TemplateScripts.vue'
import type { ScriptHost } from '@tp/device-management/template-panels'
import { nativeCredentialIdentityParts } from '@tp/device-management/credential-flow'
import { nanoid } from '@sa/utils'
import { templateNative } from '@/service/api/template-native'
import { useAuthStore } from '@/store/modules/auth'
import { canManageDeviceGroups } from '@/service/api/device-group-editor-state'
import { v4 as uuidv4 } from 'uuid'
import { $t } from '@/locales'

defineProps<{ id: string }>()
const emit = defineEmits<{ change: [] }>()
const auth = useAuthStore()
const host: ScriptHost = {
  templateNative,
  nanoid,
  loggedIn: () => Boolean(auth.token),
  identity: () => nativeCredentialIdentityParts(auth.userInfo),
  translate: $t as (key: string) => string,
  canWrite: () => canManageDeviceGroups(auth.userInfo.roles),
  newId: () => uuidv4({ random: globalThis.crypto.getRandomValues(new Uint8Array(16)) }),
  unknownSaveMessage: '暂时无法确认是否保存成功。请在当前页面重试，不要修改已提交的内容。'
}
</script>

<template>
  <TemplateScripts :id="id" :host="host" @change="emit('change')" />
</template>
