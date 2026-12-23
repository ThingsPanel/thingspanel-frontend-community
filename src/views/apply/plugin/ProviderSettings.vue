<script setup lang="ts">
import { webhookOrigins } from '@/service/api/notification-kit'
import { NCard, NModal } from 'naive-ui'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { notificationV2, NotificationClientError } from '@/service/api/notification-v2'

const props = defineProps<{ plugin: string; inline?: boolean }>()
const emit = defineEmits<{ close: []; saved: [] }>()
const { locale } = useI18n()
const tx = (zh: string, en: string) => (locale.value.startsWith('zh') ? zh : en)
const webhook = computed(() => props.plugin === 'thingspanel.legacywebhook')
const smtp = computed(() => props.plugin === 'thingspanel.smtp')
const restricted = ref(false)
const address = ref('')
const savedAddress = ref('')
const secret = ref('')
const hasSecret = ref(false)
const version = ref<number | null>(null)
const busy = ref(false)
const error = ref('')
const needsSecret = computed(
  () => !webhook.value && !smtp.value && (!hasSecret.value || address.value.trim() !== savedAddress.value)
)
async function read() {
  busy.value = true
  error.value = ''
  version.value = null
  secret.value = ''
  try {
    const { data } = await notificationV2.providerSettings(props.plugin)
    restricted.value = !!data.address && data.address !== 'public'
    address.value = savedAddress.value = data.address === 'public' ? '' : data.address
    hasSecret.value = data.hasSecret
    version.value = data.version
  } catch {
    error.value = tx(
      '无法读取插件配置，请检查插件服务后重试。',
      'Could not load settings. Check the plugin service and retry.'
    )
  } finally {
    busy.value = false
  }
}
async function save() {
  if (version.value === null || busy.value) return
  const target =
    (webhook.value || smtp.value) && !restricted.value
      ? 'public'
      : webhook.value
        ? webhookOrigins(address.value)
        : address.value.trim()
  if (!target) {
    error.value = tx(
      '请填写 HTTP 或 HTTPS 来源，不能包含路径、凭据、查询参数或片段。',
      'Enter HTTP or HTTPS origins without paths, credentials, queries or fragments.'
    )
    return
  }
  busy.value = true
  error.value = ''
  try {
    await notificationV2.saveProviderSettings(props.plugin, {
      version: version.value,
      address: target,
      ...(!webhook.value && secret.value ? { secret: secret.value } : {})
    })
    secret.value = ''
    emit('saved')
    if (props.inline) await read()
    else emit('close')
  } catch (e) {
    if (e instanceof NotificationClientError && e.httpStatus === 409) {
      version.value = null
      error.value = tx('配置已更新，请重新读取。', 'Settings changed. Reload before saving.')
    } else {
      error.value = tx('保存失败，请核对服务地址和配置后重试。', 'Save failed. Check the service address and settings.')
    }
  } finally {
    busy.value = false
  }
}
onMounted(read)
</script>
<template>
  <component
    :is="inline ? NCard : NModal"
    :bordered="!inline"
    show
    preset="card"
    :class="inline ? 'max-w-640px' : 'w-560px max-w-95vw'"
    :title="
      webhook
        ? tx('Webhook 服务配置', 'Webhook settings')
        : smtp
          ? tx('邮箱服务配置', 'Email service settings')
          : tx('App 推送配置', 'App push settings')
    "
    :mask-closable="!busy"
    @update:show="emit('close')"
  >
    <NForm label-placement="top" :disabled="busy || version === null" @submit.prevent="save">
      <template v-if="webhook || smtp">
        <NFormItem :label="tx('限制目标服务器', 'Restrict destinations')">
          <NSwitch v-model:value="restricted" />
        </NFormItem>
        <p class="mb-18px tp-secondary">
          {{
            restricted
              ? tx(
                  '只允许下列服务器。修改会影响所有租户和现有发送渠道。',
                  'Only listed destinations are permitted. Changes affect all tenants and existing channels.'
                )
              : smtp
                ? tx('允许连接公网 SMTP 服务器的 465 和 587 端口。', 'Allow public SMTP servers on ports 465 and 587.')
                : tx(
                    '允许公网 HTTPS（443）和 HTTP（80）。建议使用 HTTPS。',
                    'Allow public HTTPS (443) and HTTP (80). Prefer HTTPS.'
                  )
          }}
        </p>
      </template>
      <NFormItem
        v-if="restricted || (!webhook && !smtp)"
        :label="
          webhook
            ? tx('允许的 HTTP 或 HTTPS 来源（用英文逗号分隔）', 'Allowed HTTP or HTTPS origins (comma-separated)')
            : smtp
              ? tx('允许的 SMTP 服务器和端口', 'Allowed SMTP hosts and ports')
              : tx('UniPush 云函数地址', 'UniPush function URL')
        "
      >
        <NInput
          v-model:value="address"
          :placeholder="
            webhook ? 'https://example.com,https://hooks.example.org:8443' : smtp ? 'smtp.163.com:465' : 'https://…'
          "
        />
      </NFormItem>
      <NFormItem v-if="!smtp && !webhook" :label="tx('云函数调用凭据', 'Cloud credential')">
        <NInput
          v-model:value="secret"
          type="password"
          autocomplete="new-password"
          :placeholder="
            needsSecret
              ? tx('请输入调用凭据', 'Enter credential')
              : tx('已保存，留空可保留', 'Saved. Leave blank to keep')
          "
        />
      </NFormItem>
    </NForm>
    <NAlert v-if="error" type="error">{{ error }}</NAlert>
    <template #footer>
      <NSpace justify="end">
        <NButton v-if="!inline" @click="emit('close')">{{ tx('关闭', 'Close') }}</NButton>
        <NButton v-if="version === null && error" @click="read">{{ tx('重新读取', 'Reload') }}</NButton>
        <NButton
          type="primary"
          :loading="busy"
          :disabled="
            version === null || ((restricted || (!webhook && !smtp)) && !address.trim()) || (needsSecret && !secret)
          "
          @click="save"
        >
          {{ tx('保存', 'Save') }}
        </NButton>
      </NSpace>
    </template>
  </component>
</template>
