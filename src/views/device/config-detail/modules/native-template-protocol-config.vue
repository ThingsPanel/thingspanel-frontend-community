<script setup lang="ts">
import TemplateProtocol from '@tp/device-management/TemplateProtocol.vue'
import type { ProtocolHost } from '@tp/device-management/template-panels'
import { nativeCredentialIdentityParts } from '@tp/device-management/credential-flow'
import { nanoid } from '@sa/utils'
import { templateNative } from '@/service/api/template-native'
import { useAuthStore } from '@/store/modules/auth'
import { canManageDeviceGroups } from '@/service/api/device-group-editor-state'
import { v4 as uuidv4 } from 'uuid'
import ModbusCommands from '../../config-edit/ModbusCommands.vue'
import type { Command } from '../../config-edit/modbus-commands'
import { protocolName, supportsTopicMapping, isModbusProtocol } from '../../config-edit/protocol-options'
import { $t } from '@/locales'

defineProps<{ id: string }>()
const emit = defineEmits<{ change: [] }>()
const auth = useAuthStore()
const host: ProtocolHost = {
  templateNative,
  nanoid,
  loggedIn: () => Boolean(auth.token),
  identity: () => nativeCredentialIdentityParts(auth.userInfo),
  translate: $t as (key: string) => string,
  canWrite: () => canManageDeviceGroups(auth.userInfo.roles),
  newId: () => uuidv4({ random: globalThis.crypto.getRandomValues(new Uint8Array(16)) }),
  protocolName, supportsTopicMapping, isModbusProtocol,
  unknownSaveMessage: '暂时无法确认是否保存成功。请在当前页面重试，不要修改已提交的内容。'
}
</script>

<template>
  <TemplateProtocol :id="id" :host="host" @change="emit('change')">
    <template #commands="{ rows }"><ModbusCommands :rows="rows as Command[]" readonly /></template>
  </TemplateProtocol>
</template>
