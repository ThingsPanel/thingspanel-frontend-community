<script setup lang="ts">
import ConditionGroups from './condition-groups.vue'
import ConditionRow from './condition-row.vue'
import { $t } from '@/locales'
import { computed } from 'vue'
import { NSelect, NInput, NFlex } from 'naive-ui'
import type { Condition, Trigger } from '@/service/api/automation-rules'
import type { ModelField } from '@/service/api/thingmodel-native-transport'
import { newAlarmCondition } from '@/utils/automation/device-alarm'
const props = defineProps<{
  trigger: Trigger
  fields: ModelField[]
  title: string
  scopeText?: string
  templateScope?: boolean
  deviceNames: Record<string, string>
}>()
const kinds = { TELEMETRY: '遥测', ATTRIBUTE: '属性', EVENT: '事件', COMMAND: '命令' }
const options = computed(() => [
  ...props.fields
    .filter((f) => f.kind !== 'COMMAND')
    .map((f) => ({
      label: f.nameI18n.default + ' · ' + kinds[f.kind],
      value: f.kind.toLowerCase() + '/' + f.identifier,
      field: f
    })),
  { label: '在线状态', value: 'status/online', field: undefined }
])
const operators = computed<Record<string, string>>(() => ({
  '=': $t('common.equal'),
  '!=': $t('common.unequal'),
  '>': $t('common.pass'),
  '<': $t('common.under'),
  '>=': $t('common.greaterOrEqual'),
  '<=': $t('common.lessOrEqual'),
  between: $t('common.between'),
  in: $t('common.includeList'),
  exists: '存在'
}))
const groups = computed(() =>
  Object.entries({ ...kinds, STATUS: '状态' })
    .map(([kind, label]) => ({
      label,
      value: kind,
      options: options.value
        .filter((o) => o.value.startsWith(kind.toLowerCase() + '/'))
        .map((o) => ({ label: o.field?.nameI18n.default || o.label, value: o.value }))
    }))
    .filter((g) => g.options.length)
)
function metrics(c: Condition) {
  const value = metric(c)
  return value && !options.value.some((o) => o.value === value)
    ? [...groups.value, { label: '原指标 · ' + c.key, value, disabled: true }]
    : groups.value
}
// Keep partially typed exponents and signs independent of the separator.
const drafts = new WeakMap<Condition, string[]>()
function bounds(c: Condition) {
  const draft = drafts.get(c)
  if (draft && draft.join('-') === c.value) return draft
  const match = /^([+-]?[\d.]*(?:[eE][+-]?\d+)?)-(.*)$/.exec(c.value)
  return match ? [match[1], match[2]] : [c.value, '']
}
function setBound(c: Condition, index: number, v: string | null | undefined) {
  const pair = bounds(c)
  pair[index] = v ?? ''
  drafts.set(c, pair)
  c.value = pair.every((v) => !v) ? '' : pair.join('-')
}
const metric = (c: Condition) => (c.key ? c.signal + '/' + c.key : null)
function field(c: Condition) {
  return options.value.find((o) => o.value === metric(c))?.field
}
function valueOptions(c: Condition) {
  if (c.operator === 'exists')
    return [
      { label: '是', value: 'true' },
      { label: '否', value: 'false' }
    ]
  if (c.signal === 'status')
    return [
      { label: '在线', value: 'true' },
      { label: '离线', value: 'false' }
    ]
  const t = field(c)?.valueType
  if (t?.kind === 'BOOL')
    return [
      { label: '开启', value: 'true' },
      { label: '关闭', value: 'false' }
    ]
  if (t?.kind === 'ENUM') return t.enumValues.map((e) => ({ label: e.label.default, value: String(e.code) }))
  return []
}
function choose(c: Condition, value: string) {
  drafts.delete(c)
  const picked = options.value.find((o) => o.value === value)
  if (!picked) return
  const f = picked.field
  c.signal = f ? (f.kind.toLowerCase() as Condition['signal']) : 'status'
  c.key = f?.identifier ?? 'online'
  c.unit = f?.unit || undefined
  delete c.event_match
  c.operator =
    c.signal === 'event' ? 'exists' : f?.valueType && ['INT', 'FLOAT', 'NUMBER'].includes(f.valueType.kind) ? '>' : '='
  c.value = c.signal === 'event' || c.signal === 'status' ? 'true' : ''
}
function changeOperator(c: Condition, next: Condition['operator']) {
  if (next === c.operator) return
  drafts.delete(c)
  if (next === 'exists') c.value = 'true'
  else if (c.operator === 'exists' || ['between', 'in'].includes(next) || ['between', 'in'].includes(c.operator))
    c.value = ''
  c.operator = next
}
function opOptions(c: Condition) {
  const type = field(c)?.valueType?.kind
  const keys =
    c.signal === 'event'
      ? ['exists']
      : c.signal === 'status' || (type && ['STRING', 'BOOL', 'ENUM'].includes(type))
        ? ['=', '!=']
        : Object.keys(operators.value)
  return [...new Set([...keys, c.operator])].map((value) => ({ value, label: operators.value[value] || value }))
}
function sourceName(c: Condition) {
  return c.source === 'device' ? props.deviceNames[c.device_id || ''] || '指定设备' : props.scopeText
}
const durations = [
  { label: '立即', value: '0s' },
  { label: '持续 30 秒', value: '30s' },
  { label: '持续 1 分钟', value: '1m' },
  { label: '持续 5 分钟', value: '5m' }
]
</script>
<template>
  <NFlex vertical class="w-100%" :aria-label="title">
    <ConditionGroups
      :recovery="title === '恢复'"
      :groups="trigger.groups.map((group) => group.conditions)"
      @add="(g) => trigger.groups[g].conditions.push(newAlarmCondition())"
      @remove="(g, i) => trigger.groups[g].conditions.splice(i, 1)"
      @add-group="trigger.groups.push({ conditions: [newAlarmCondition()] })"
      @remove-group="(g) => trigger.groups.splice(g, 1)"
      v-slot="{ item: c }"
    >
      <span class="source ml-10 max-w-25 w-full">{{ $t('common.deviceConditions') }}</span>
      <NFlex class="flex-1">
        <span class="source max-w-25 w-full">
          {{ templateScope && c.source !== 'device' ? $t('common.singleClassDevice') : $t('common.singleDevice') }}
        </span>
        <span class="source max-w-40 w-full" :title="sourceName(c)">{{ sourceName(c) }}</span>
        <ConditionRow
          :metric="metric(c)"
          :metrics="metrics(c)"
          compare
          :operator="c.operator"
          :operators="opOptions(c)"
          :choices="valueOptions(c)"
          :value="c.value"
          :unit="c.unit || field(c)?.unit || undefined"
          :min="bounds(c)[0]"
          :max="bounds(c)[1]"
          @update:metric="(v) => v && choose(c, v)"
          @update:operator="(v) => v && changeOperator(c, v)"
          @update:value="(v) => (c.value = v ?? '')"
          @update:min="(v) => setBound(c, 0, v)"
          @update:max="(v) => setBound(c, 1, v)"
        >
          <template #after>
            <NInput
              v-if="!fields.length && c.signal === 'telemetry'"
              v-model:value="c.key"
              placeholder="遥测标识，如 level"
            />
          </template>
        </ConditionRow>
      </NFlex>
    </ConditionGroups>
    <NFlex align="center">
      <span>持续时间</span>
      <NSelect v-model:value="trigger.for" filterable tag :options="durations" style="width: 145px" />
    </NFlex>
  </NFlex>
</template>

<style scoped>
.source {
  line-height: 26px;
  padding-inline: 10px;
  border: 1px solid var(--border-color, #ddd);
  border-radius: 3px;
  background: var(--body-color);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
</style>
