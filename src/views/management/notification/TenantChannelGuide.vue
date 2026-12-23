<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Channel } from '@/service/api/notification-v2.types'
import type { NotificationPlugin } from '@/service/api/notification-v2'

const props = defineProps<{
  channel?: Channel
  plugins: NotificationPlugin[]
  editable?: boolean
  total: number
  loading: boolean
}>()
const emit = defineEmits<{ select: [channel?: Channel] }>()
const { locale } = useI18n()
const tx = (zh: string, en: string) => (locale.value.toLowerCase().startsWith('zh') ? zh : en)
const labels = computed<Record<Channel, string>>(() => ({
  email: tx('邮件', 'Email'),
  sms: tx('短信', 'SMS'),
  voice: tx('语音', 'Voice'),
  im: tx('即时消息', 'IM'),
  webhook: 'Webhook'
}))
const guide = computed(() => {
  const matching = props.plugins.filter(p => !props.channel || p.manifest.channels.includes(props.channel))
  if (!matching.length)
    return tx(
      '暂无可用插件，请联系平台管理员检查插件状态。',
      'No available plugins. Contact your platform administrator.'
    )
  if (!matching.some(p => p.enabled))
    return tx('插件已停用，请联系平台管理员启用。', 'Plugins disabled. Ask a platform administrator to enable them.')
  if (!props.total && props.editable)
    return tx(
      '暂无渠道，点击「新增渠道」配置发送账号。',
      'No channels yet. Select Create instance to set up a channel.'
    )
  if (!props.total) return tx('暂无可用渠道，请联系租户管理员添加。', 'Ask a tenant administrator to add a channel.')
  return ''
})
</script>

<template>
  <div class="mb-12px">
    <NSpace>
      <NButton :disabled="loading" :type="!channel ? 'primary' : 'default'" @click="emit('select')">
        {{ tx('全部渠道', 'All channels') }}
      </NButton>
      <NButton
        v-for="(label, key) in labels"
        :key="key"
        :disabled="loading"
        :type="channel === key ? 'primary' : 'default'"
        @click="emit('select', key)"
      >
        {{ label }}
      </NButton>
    </NSpace>
    <NAlert v-if="!loading && guide" class="mt-12px" type="info">{{ guide }}</NAlert>
  </div>
</template>
