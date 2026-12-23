<script setup lang="ts">
import { NCascader, NSelect, NInput, NFormItem } from 'naive-ui'
import type { CascaderOption, SelectOption, FormItemRule } from 'naive-ui'
import { $t } from '@/locales'

const props = defineProps<{
  fixedComparison?: boolean
  metrics: CascaderOption[]
  operators: SelectOption[]
  choices: SelectOption[]
  compare: boolean
  path?: string
  rules?: Record<string, FormItemRule | FormItemRule[]>
  unit?: string
}>()
const metric = defineModel<string | null>('metric')
const operator = defineModel<string | null>('operator')
const value = defineModel<string | null>('value')
const min = defineModel<string | null>('min')
const max = defineModel<string | null>('max')
const emit = defineEmits<{ show: [open: boolean]; select: [path: unknown] }>()
function item(key: string, width: string) {
  return props.path
    ? { showLabel: false, path: props.path + '.' + key, rule: props.rules?.[key], class: width + ' w-full' }
    : { class: width + ' w-full' }
}
</script>
<template>
  <component :is="path ? NFormItem : 'div'" v-bind="item('trigger_param', 'max-w-40')">
    <slot name="before" />
    <NCascader
      :disabled="fixedComparison"
      v-model:value="metric"
      :placeholder="$t('common.select')"
      :options="metrics"
      check-strategy="child"
      children-field="options"
      size="small"
      :filterable="!path"
      @update:show="(open) => emit('show', open)"
      @update:value="(_, __, nodes) => emit('select', nodes)"
    />
    <slot name="after" />
  </component>
  <template v-if="compare">
    <component :is="path ? NFormItem : 'div'" v-bind="item('trigger_operator', 'max-w-35')">
      <NSelect :disabled="fixedComparison" v-model:value="operator" :options="operators" />
    </component>
    <template v-if="operator === 'between'">
      <component :is="path ? NFormItem : 'div'" v-bind="item('minValue', 'max-w-35')">
        <NInput v-model:value="min" :placeholder="$t('generate.min-value')" />
      </component>
      <component :is="path ? NFormItem : 'div'" v-bind="item('maxValue', 'max-w-30')">
        <NInput v-model:value="max" :placeholder="$t('generate.max-value')">
          <template v-if="unit" #suffix>{{ unit }}</template>
        </NInput>
      </component>
    </template>
    <component
      v-else
      :is="path ? NFormItem : 'div'"
      v-bind="item('trigger_value', operator === 'in' ? 'max-w-50' : 'max-w-40')"
    >
      <NSelect v-if="operator !== 'in' && choices.length" v-model:value="value" :options="choices" />
      <NInput
        v-else
        v-model:value="value"
        :placeholder="operator === 'in' ? $t('generate.separated-by-commas') : $t('generate.value')"
      >
        <template v-if="unit" #suffix>{{ unit }}</template>
      </NInput>
    </component>
  </template>
</template>
