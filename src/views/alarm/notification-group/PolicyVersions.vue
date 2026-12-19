<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { NativeNotificationGroupPublishStatus } from '@/service/api/notification'

defineProps<{ revision: number; status?: NativeNotificationGroupPublishStatus; enabled: boolean }>()
const { locale } = useI18n()
const tx = (zh: string, en: string) => (locale.value.toLowerCase().startsWith('zh') ? zh : en)
</script>

<template>
  <div>
    {{ tx('草稿', 'Draft') }} v{{ revision }} · {{ tx('生效', 'Active') }}
    {{ !status ? tx('待确认', 'Unknown') : status.published ? 'v' + status.effectiveGroupRevision : tx('无', 'None') }}
  </div>
  <div class="text-xs text-secondary">
    <slot />
    <span v-if="!enabled">{{ tx('。请先编辑并启用策略', '. Edit and enable the policy first') }}</span>
    <span v-else-if="status && !status.published">
      {{ tx('。请发布以启用告警通知', '. Publish to enable alerts') }}
    </span>
  </div>
</template>
