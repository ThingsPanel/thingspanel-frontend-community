<script setup lang="ts">
import TemplateFields from '@tp/device-management/TemplateFields.vue'
import type { FieldsHost } from '@tp/device-management/template-panels'
import { nativeCredentialIdentityParts } from '@tp/device-management/credential-flow'
import { nanoid } from '@sa/utils'
import { templateNative } from '@/service/api/template-native'
import { useAuthStore } from '@/store/modules/auth'
import { $t } from '@/locales'

defineProps<{ id: string }>()
const emit = defineEmits<{ change: [] }>()
const auth = useAuthStore()
const host: FieldsHost = {
  templateNative,
  nanoid,
  loggedIn: () => Boolean(auth.token),
  identity: () => nativeCredentialIdentityParts(auth.userInfo),
  translate: $t as (key: string) => string,
  explicitNull: false,
  unknownSaveMessage: '暂时无法确认是否保存成功。请在当前页面重试，不要修改已提交的内容。'
}
</script>

<template>
  <TemplateFields :id="id" :host="host" @change="emit('change')" />
</template>
