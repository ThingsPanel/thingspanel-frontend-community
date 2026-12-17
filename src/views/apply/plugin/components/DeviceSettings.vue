<script setup lang="ts">
import { ref } from 'vue'
import { $t } from '@/locales'
import { putRegisterService } from '@/service/api/plugin'
const props = defineProps<{ row: Record<string, any> }>()
const emit = defineEmits(['getList', 'close'])
const formRef = ref<any>(null)
const invalid = ref(false)
const loading = ref<any>(false)
const defaultForm = {
  http_address: '',
  device_type: 1,
  sub_topic_prefix: '',
  access_address: ''
}
const form = ref<any>({ ...defaultForm })

const rules = ref<any>({
  http_address: {
    required: true,
    trigger: ['blur', 'input'],
    message: $t('card.httpAddress')
  },
  device_type: {
    required: true,
    message: $t('card.chooseDeviceType')
  },
  sub_topic_prefix: {
    required: true,
    trigger: ['blur', 'input'],
    message: $t('card.subscribeSubjectPrefix')
  }
})
const options = ref<any>([
  {
    label: $t('card.directConnectDevice'),
    value: 1
  },
  {
    label: $t('card.gatewayDevice'),
    value: 2
  },
  {
    label: $t('card.gatewaySubDevice'),
    value: 3
  }
])

try {
  const raw = props.row.service_config
  if (raw) {
    const config = typeof raw === 'string' ? JSON.parse(raw) : raw
    if (!config || typeof config !== 'object' || Array.isArray(config)) invalid.value = true
    else form.value = { ...defaultForm, ...config }
  }
} catch {
  invalid.value = true
}

function save() {
  formRef.value?.validate(async errors => {
    if (errors || invalid.value) return
    loading.value = true
    try {
      const data = await putRegisterService({ ...props.row, service_config: JSON.stringify(form.value) })
      if (data.data) {
        emit('getList')
        emit('close')
      }
    } finally {
      loading.value = false
    }
  })
}
</script>
<template>
  <NAlert v-if="invalid" type="error">{{ $t('common.pluginConfig') }} · JSON {{ $t('common.error') }}</NAlert>
  <div v-else class="max-w-640px">
    <n-spin :show="loading">
      <n-form
        ref="formRef"
        :model="form"
        :rules="rules"
        label-placement="left"
        label-width="auto"
        require-mark-placement="right-hanging"
        :disabled="loading"
      >
        <n-form-item :label="$t('card.httpServerAddress')" path="http_address">
          <n-input v-model:value="form.http_address" placeholder="127.0.0.1:503" />
        </n-form-item>
        <n-form-item v-if="row.service_type === 1" :label="$t('generate.device-type')" path="device_type">
          <n-select v-model:value="form.device_type" :placeholder="$t('card.chooseDeviceType')" :options="options" />
        </n-form-item>
        <n-form-item :label="$t('card.serverSubscribeSubjectPrefix')" path="sub_topic_prefix">
          <n-input v-model:value="form.sub_topic_prefix" placeholder="plugin/xxx/" />
        </n-form-item>
        <n-form-item v-if="row.service_type === 1" :label="$t('card.deviceAccessAddress')" path="access_address">
          <n-input
            v-model:value="form.access_address"
            :placeholder="$t('card.fillDeviceAccessAddress')"
            type="textarea"
          />
        </n-form-item>
      </n-form>
      <div class="flex justify-end gap-2">
        <NButton type="primary" @click="save">{{ $t('common.save') }}</NButton>
        <NButton @click="emit('close')">{{ $t('common.cancel') }}</NButton>
      </div>
    </n-spin>
  </div>
</template>
