<script setup lang="ts">
import { useRuleNotifications } from '@/views/notification-live/rule-notification'
import RuleNotification from '@/views/notification-live/RuleNotification.vue'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useMessage } from 'naive-ui'
import { addWarningMessage, editInfo } from '@/service/api/alarm-native'
import { useNaiveForm } from '@/hooks/common/form'
import { $t } from '@/locales'
export interface Props {
  visible: boolean
  type?: 'add' | 'edit'
  editData?: any
}

export type ModalType = NonNullable<Props['type']>

defineOptions({ name: 'PopUp' })
const props = withDefaults(defineProps<Props>(), {
  type: 'add',
  editData: null
})

const title = computed(() => {
  const titles: Record<ModalType, string> = {
    add: $t('generate.addAlarm'),
    edit: $t('generate.editAlarm')
  }
  return titles[props.type]
})

interface Emits {
  'update:visible': [visible: boolean]
  newEdit: []
  created: [id: string]
}

const message = useMessage()
const { locale } = useI18n()
const tx = (zh: string, en: string) => (locale.value.toLowerCase().startsWith('zh') ? zh : en)
const emit = defineEmits<Emits>()
const { formRef } = useNaiveForm()
const modalVisible = computed({
  get() {
    return props.visible
  },
  set(visible) {
    emit('update:visible', visible)
  }
})

const alarmLevel = ref([
  {
    label: $t('common.high'),
    value: 'H'
  },
  {
    label: $t('common.middle'),
    value: 'M'
  },
  {
    label: $t('common.low'),
    value: 'L'
  }
])
const closeModal = () => {
  modalVisible.value = false
  emit('newEdit')
}

const prepareNotifications = useRuleNotifications()
const formData = ref({
  id: '',
  name: '',
  alarm_level: '',
  notification_group_id: 'record-only',
  description: ''
})
const rules = {
  name: {
    required: true,
    trigger: ['blur', 'input'],
    message: $t('common.enterAlarmName')
  },
  alarm_level: {
    required: true,
    trigger: ['blur', 'change'],
    message: $t('common.enterAlarmLevel')
  }
}
const saving = ref(false)
function handleReset(e: Event) {
  e.preventDefault()
  if (saving.value) return
  formRef.value?.validate(async errors => {
    if (errors || saving.value) return
    saving.value = true
    const editing = props.type === 'edit'
    try {
      await prepareNotifications(formData.value.name)
      const { id, notification_group_id, ...rest } = formData.value
      const data = {
        name: rest.name,
        alarm_level: rest.alarm_level,
        description: rest.description,
        enabled: editing ? props.editData.enabled : 'Y',
        notification_group_id: notification_group_id === 'record-only' ? '' : notification_group_id,
        notification_use_default: notification_group_id === ''
      }
      const res = editing
        ? await editInfo({ ...data, id, version: props.editData.version })
        : await addWarningMessage(data)
      if (!res.data) {
        message.error(editing ? $t('common.editFail') : $t('common.addFail'))
        return
      }
      if (!editing && res.data.id) emit('created', res.data.id)
      message.success(editing ? $t('common.editSuccess') : $t('common.addSuccess'))
      closeModal()
    } catch (error) {
      message.error((error as Error).message)
    } finally {
      saving.value = false
    }
  })
}

watch(
  props,
  () => {
    if (props.type === 'edit') {
      formData.value = {
        ...props.editData,
        notification_group_id: props.editData?.notification_needs_selection
          ? 'needs-selection'
          : String(
              props.editData?.notification_group_id ||
                (props.editData?.notification_use_default === false ? 'record-only' : '')
            )
      }
    } else {
      formData.value = {
        id: '',
        name: '',
        alarm_level: '',
        notification_group_id: 'record-only',
        description: ''
      }
    }
  },
  { immediate: true }
)
</script>

<template>
  <NModal
    v-model:show="modalVisible"
    preset="card"
    :title="title"
    class="alarm-dialog"
    :closable="!saving"
    :mask-closable="!saving"
    :close-on-esc="!saving"
  >
    <NAlert v-if="type === 'edit' && editData?.has_detector" type="info" class="mb-4" :show-icon="false">
      {{
        tx(
          '此告警沿用已有触发和恢复设置。保存只更新告警信息和通知。',
          'Saving updates only alarm details and notifications. Existing triggers and recovery settings are preserved.'
        )
      }}
    </NAlert>
    <NForm ref="formRef" :rules="rules" :model="formData">
      <n-form-item :label="$t('generate.alarm-name')" path="name">
        <n-input v-model:value="formData.name" :placeholder="$t('generate.alarm-name')" />
      </n-form-item>

      <n-form-item :label="$t('generate.alarm-description')">
        <n-input v-model:value="formData.description" :placeholder="$t('generate.alarm-description')" />
      </n-form-item>

      <n-form-item :label="$t('generate.alarm-level')" path="alarm_level">
        <n-select
          v-model:value="formData.alarm_level"
          :placeholder="$t('generate.alarm-level')"
          :options="alarmLevel"
        />
      </n-form-item>

      <n-form-item :label="tx('通知', 'Notification')" path="notification_group_id">
        <RuleNotification v-if="visible" v-model:policy="formData.notification_group_id" />
      </n-form-item>

      <NSpace class="w-full pt-16px" :size="24" justify="end">
        <NButton class="w-72px" :disabled="saving" @click="closeModal">{{ $t('generate.cancel') }}</NButton>
        <NButton class="w-72px" type="primary" :loading="saving" @click="handleReset">{{ $t('common.save') }}</NButton>
      </NSpace>
    </NForm>
  </NModal>
</template>

<style scoped>
:global(.alarm-dialog.n-card) {
  width: min(500px, calc(100vw - 32px));
  max-height: calc(100dvh - 32px);
  overflow-y: auto;
}
</style>
