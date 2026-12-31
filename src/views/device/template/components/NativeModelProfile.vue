<script setup lang="ts">
import ModelProfile from '@tp/device-management/ModelProfile.vue'
import { localStg } from '@/utils/storage'
import { getDemoServerUrl } from '@/utils/common/tool'
import type { NativeModelProfile } from '@/service/api/thingmodel-native'

defineProps<{ modelValue: NativeModelProfile; disabled?: boolean }>()
const emit = defineEmits<{ 'update:modelValue': [value: NativeModelProfile] }>()
const apiBase = getDemoServerUrl()
const uploadHeaders = () => ({ 'x-token': localStg.get('token') || '' })
const reportError = (message: string) => window.$message?.error(message)
</script>

<template>
  <ModelProfile
    :model-value="modelValue"
    :disabled="disabled"
    :api-base="apiBase"
    :upload-headers="uploadHeaders"
    :report-error="reportError"
    @update:model-value="emit('update:modelValue', $event)"
  />
</template>
