<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { NAlert, NButton, NSelect, NSpace, NText } from 'naive-ui'
import { MAX_REGISTRATION_GROUPS, registrationGroupMessages, registrationGroupOptions } from './groups'
import type { RegistrationGroup } from './groups'

const props = defineProps<{
  value: string[]
  disabled?: boolean
  locale?: string
  load: () => Promise<RegistrationGroup[]>
}>()
const emit = defineEmits<{ 'update:value': [value: string[]] }>()
const groups = ref<RegistrationGroup[]>([])
const loading = ref(false)
const error = ref<'forbidden' | 'failed' | ''>('')
const text = computed(() => registrationGroupMessages(props.locale))
let active = true
onBeforeUnmount(() => { active = false })
const options = computed(() => registrationGroupOptions(groups.value))
async function reload() {
  if (loading.value || props.disabled) return
  loading.value = true
  error.value = ''
  try {
    const result = await props.load()
    if (active) groups.value = result
  } catch (cause) {
    if (active) error.value = (cause as { status?: number })?.status === 403
      ? 'forbidden' : 'failed'
  } finally {
    if (active) loading.value = false
  }
}
onMounted(reload)
</script>

<template>
  <NSpace vertical class="w-full">
    <NSelect
      :value="value"
      :options="options"
      :loading="loading"
      :disabled="disabled || loading"
      multiple filterable clearable
      :max-tag-count="5"
      :max="MAX_REGISTRATION_GROUPS"
      :placeholder="text.placeholder"
      @update:value="emit('update:value', $event ?? [])"
    />
    <NText depth="3">{{ text.help }}</NText>
    <NAlert v-if="error" type="warning" :show-icon="false">{{ text[error] }}</NAlert>
    <NButton v-if="error" size="tiny" :disabled="disabled || loading" @click="reload">{{ text.retry }}</NButton>
  </NSpace>
</template>
