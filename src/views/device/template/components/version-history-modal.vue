<script setup lang="ts">
import ModelVersions from '@tp/device-management/ModelVersions.vue'
import { thingModelNative } from '@/service/api/thingmodel-native'
import { $t } from '@/locales'

defineProps<{ visible: boolean; templateId: string }>()
const emit = defineEmits<{ 'update:visible': [value: boolean] }>()
const translate = $t as (key: string) => string
</script>

<template>
  <ModelVersions
    :visible="visible"
    :template-id="templateId"
    :client="thingModelNative"
    :translate="translate"
    :page-size="100"
    show-publish-hint
    @update:visible="emit('update:visible', $event)"
  />
</template>
