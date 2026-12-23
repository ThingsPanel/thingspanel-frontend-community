<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  notificationRequest,
  NotificationClientError,
  registerNotificationSessionCleanup
} from '@/service/api/notification-v2'
import { NInput, NInputNumber, NButton, NAlert, NForm, NFormItem, NSelect } from 'naive-ui'

interface Mailbox {
  host: string
  port: number
  from_email: string
  ssl: boolean
  configured: boolean
  version: number
}
const { locale } = useI18n()
const tx = (zh: string, en: string) => (locale.value.toLowerCase().startsWith('zh') ? zh : en)
const path = '/api/v2/notification-plugins/verification-email/settings'
const saved = ref<Mailbox>()
const form = ref<Mailbox>()
const password = ref('')
const busy = ref(false)
const error = ref('')
const success = ref(false)
const controller = new AbortController()
function clear() {
  controller.abort()
  form.value = saved.value = undefined
  password.value = ''
}
const unregister = registerNotificationSessionCleanup(clear)
onBeforeUnmount(() => {
  unregister()
  clear()
})
const changed = computed(
  () =>
    !saved.value?.configured ||
    saved.value.host !== form.value?.host.trim() ||
    saved.value.port !== form.value?.port ||
    saved.value.ssl !== form.value?.ssl ||
    saved.value.from_email !== form.value?.from_email.trim()
)
function setTransport(value: string) {
  if (form.value) form.value.ssl = value === 'tls'
  success.value = false
}
async function request(write = false) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  success.value = false
  try {
    const data = form.value
    const body =
      write && data
        ? {
            host: data.host.trim(),
            port: data.port,
            ssl: data.ssl,
            from_email: data.from_email.trim(),
            from_password: password.value,
            version: data.version
          }
        : undefined
    const result = await notificationRequest<Mailbox>(path, {
      method: write ? 'PUT' : 'GET',
      body,
      signal: controller.signal
    })
    if (controller.signal.aborted) return
    saved.value = result
    form.value = result.configured ? { ...result } : { ...result, port: 465, ssl: true }
    password.value = ''
    success.value = write
  } catch (e) {
    if (controller.signal.aborted) return
    error.value =
      e instanceof NotificationClientError && e.httpStatus === 409
        ? tx('配置已变更，请重新读取后再保存。', 'Settings changed. Reload and try again.')
        : write
          ? tx(
              '保存未确认，请检查 SMTP 服务及网络访问策略，重新读取后再试。',
              'Check SMTP and outbound policy. Reload before retrying.'
            )
          : tx('无法读取验证码邮箱，请检查通知服务版本和连接。', 'Check notification service version and connection.')
  } finally {
    busy.value = false
  }
}
onMounted(() => request())
</script>
<template>
  <section style="max-width: 560px; padding: 12px 0">
    <h3 class="text-16px font-600">{{ tx('平台发件邮箱', 'Platform sender') }}</h3>
    <p class="tp-secondary mt-6px mb-20px">
      {{
        tx(
          '用于注册、找回密码等验证码邮件。租户的告警和自动化通知使用各自的渠道。',
          'Used for verification codes. Tenant alerts and automations use separate accounts.'
        )
      }}
    </p>
    <NAlert v-if="error" type="error" class="mb-16px">{{ error }}</NAlert>
    <NAlert v-else-if="success" type="success" class="mb-16px">
      {{ tx('配置已保存，尚未实际发送邮件。', 'Saved. No email was sent.') }}
    </NAlert>
    <NForm v-if="form" label-placement="top" :disabled="busy" @submit.prevent="request(true)" @input="success = false">
      <NFormItem :label="tx('发件邮箱', 'Sender address')">
        <NInput v-model:value="form.from_email" placeholder="notify@example.com" />
      </NFormItem>
      <div style="display: grid; grid-template-columns: minmax(0, 1fr) 120px; gap: 14px">
        <NFormItem :label="tx('SMTP 服务器', 'SMTP server')">
          <NInput v-model:value="form.host" placeholder="smtp.example.com" />
        </NFormItem>
        <NFormItem :label="tx('端口', 'Port')">
          <NInputNumber v-model:value="form.port" :min="1" :max="65535" :precision="0" />
        </NFormItem>
      </div>
      <NFormItem :label="tx('连接方式', 'Transport')">
        <NSelect
          :value="form.ssl ? 'tls' : 'starttls'"
          :options="[
            { label: 'TLS', value: 'tls' },
            { label: 'STARTTLS', value: 'starttls' }
          ]"
          @update:value="setTransport"
        />
      </NFormItem>
      <NFormItem :label="tx('邮箱授权码或密码', 'App password or password')">
        <NInput
          v-model:value="password"
          type="password"
          autocomplete="new-password"
          :placeholder="
            changed
              ? tx('请输入授权码或密码', 'Enter a password')
              : tx('已配置，留空保留原密码', 'Leave blank to keep current password')
          "
        />
      </NFormItem>
      <NButton
        type="primary"
        attr-type="submit"
        :loading="busy"
        :disabled="!form.host.trim() || !form.port || !form.from_email.trim() || (changed && !password)"
      >
        {{ tx('保存', 'Save') }}
      </NButton>
    </NForm>
    <NButton v-if="error" class="mt-12px" :loading="busy" @click="request()">{{ tx('重新读取', 'Reload') }}</NButton>
  </section>
</template>
