<script setup lang="ts">
import RuleNotification from '@/views/notification-live/RuleNotification.vue'
import { NFormItem, NInput } from 'naive-ui'
import { $t } from '@/locales'
defineProps<{ path: string }>()
const policy = defineModel<string | null>('policy')
const content = defineModel<string | null>('content')
</script>
<template>
  <NFormItem :label="$t('common.sendNotification')" :path="path">
    <RuleNotification v-model:policy="policy" direct :content="content" />
  </NFormItem>
  <NFormItem :label="$t('common.notificationContent')">
    <NInput v-model:value="content" class="w-260px" />
  </NFormItem>
</template>
