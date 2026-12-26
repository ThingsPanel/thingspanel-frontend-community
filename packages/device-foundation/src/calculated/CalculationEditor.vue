<script setup lang="ts">
import { NAlert, NButton, NCheckbox, NEmpty, NInput, NInputNumber, NRadio, NRadioGroup, NSelect, NSpace, NSpin } from 'naive-ui'
import { computed, ref, watch } from 'vue'
import { createOperationKey } from '@/service/api/thingmodel-native'
import {
  availableOperations,
  formulaLibrary,
  candidates,
  fieldID,
  match,
  operations,
  type Field,
  type Operation
} from './matching'
import {
  displayValue,
  letter,
  request,
  substitution,
  type Context,
  type Definition,
  type Entry,
  type Result
} from './api'

const { context: ctx, entry } = defineProps<{ context: Context; entry?: Entry }>()
const emit = defineEmits<{ close: [saved: boolean] }>()
const previous = entry?.definition
const remembered = ctx.definitions.filter(e => e.compatible && !e.definition.forgetMapping).map(e => e.definition)
const choices = availableOperations(ctx.fields, remembered)
const manual = formulaLibrary(ctx.fields).filter(op => !choices.includes(op))
const suggestions = choices
  .map(op => ({ op, ...match(op, ctx.fields, remembered) }))
  .sort((a, b) => Number(b.inputs.every(Boolean)) - Number(a.inputs.every(Boolean)))
const op = ref(previous?.operation)
const selected = ref<(Field | null)[]>(
  previous?.inputs.map(input =>
    entry?.compatible ? (ctx.fields.find(f => fieldID(f) === fieldID(input) && f.unit === input.unit) ?? null) : null
  ) ?? []
)
const reason = ref(entry?.compatible ? '已保存的输入' : '物模型版本有变化，请重新确认输入。')
const expression = ref(previous?.expression ?? '')
const name = ref(previous?.name ?? '')
const namedByUser = ref(!!previous)
const key = ref(previous?.key ?? '')
const unit = ref(previous?.unit ?? '')
const output = ref<Definition['output']>(previous?.output ?? 'TELEMETRY')
const remember = ref(!previous?.forgetMapping)
const devices = ctx.devices.map(d => ({ label: d.name + ' · ' + d.templateName + ' · ' + d.id, value: d.id }))
const targets = ref(devices.filter(d => !entry?.compatible || entry.deviceIDs.includes(d.value)).map(d => d.value))
const example = ref<string | null>(targets.value[0] ?? devices[0]?.value ?? null)
const samples = ref<(number | null)[]>(selected.value.map(() => null))
const expressions = {
  difference: 'A-B',
  ratio: 'A/B*100',
  temperature_delta: 'A-B',
  dc_power: 'A*B/1000',
  conversion: 'A*',
  custom: 'A'
}
const quotientMode = computed(() => op.value === 'custom' && expression.value === 'A/B' && selected.value.length === 2)
const editableUnit = computed(() => op.value === 'conversion' || op.value === 'custom')
const busy = ref(false)
const failure = ref('')
const previewError = ref('')
const result = ref<Result>()
const checking = ref(false)
const retry = ref(0)

function choose(operation: Operation, quotient = false) {
  op.value = operation
  const proposal = match(operation, ctx.fields, remembered)
  selected.value = quotient ? [null, null] : proposal.inputs
  reason.value = quotient ? '请依次选择分子和分母，单位由两项输入生成。' : proposal.reason
  samples.value = selected.value.map(() => null)
  expression.value = quotient ? 'A/B' : expressions[operation]
  namedByUser.value = false
  name.value = quotient ? '两值相除' : operations[operation]
  const base = quotient ? 'quotient' : operation
  key.value = base
  for (let i = 2; ctx.definitions.some(e => e.definition.key === key.value); i++) key.value = base + '_' + i
  unit.value = operation === 'dc_power' ? 'kW' : operation === 'ratio' ? '%' : ''
  suggestUnit()
}
function suggestUnit() {
  if (entry?.activePublishedRevision) return
  const [a, b] = selected.value
  if (!namedByUser.value && op.value) {
    const sign = quotientMode.value || op.value === 'ratio' ? ' ÷ ' : op.value === 'difference' ? ' − ' : ''
    name.value =
      sign && a && b
        ? [a.name.slice(0, 48), sign, b.name.slice(0, 48), op.value === 'ratio' ? '（%）' : ''].join('')
        : quotientMode.value
          ? '两值相除'
          : operations[op.value]
  }
  if (op.value === 'difference' || op.value === 'temperature_delta') unit.value = a?.unit || b?.unit || ''
  if (op.value === 'custom') {
    if (expression.value === 'A/B') unit.value = a?.unit && b?.unit ? a.unit + '/' + b.unit : ''
    else if (expression.value === 'A') unit.value = a?.unit || ''
    else unit.value = ''
  }
}
const roles = computed(() => {
  if (quotientMode.value) return ['分子', '分母']
  switch (op.value) {
    case 'dc_power':
      return ['直流电压 V', '直流电流 A']
    case 'temperature_delta':
      return ['回水温度', '供水温度']
    case 'difference':
      return ['被减数', '减数']
    case 'ratio':
      return ['分子', '分母']
    default:
      return []
  }
})
function options(i: number) {
  if (!op.value) return []
  return candidates(op.value, ctx.fields, i, selected.value[1 - i]).map(f => ({
    label: [
      f.name,
      f.identifier,
      f.kind === 'ATTRIBUTE' ? '属性' : '遥测',
      f.valueType,
      f.unit || '无单位',
      f.description
    ]
      .filter(Boolean)
      .join(' · '),
    value: fieldID(f)
  }))
}
function select(i: number, id: string | null) {
  selected.value[i] = ctx.fields.find(f => fieldID(f) === id) ?? null
  samples.value[i] = null
  reason.value = '按当前选择计算。'
  suggestUnit()
}
function changeInputs(add: boolean) {
  if (add) {
    selected.value.push(null)
    samples.value.push(null)
  } else {
    selected.value.pop()
    samples.value.pop()
  }
}
function reverse() {
  selected.value = [...selected.value].reverse()
  samples.value = [...samples.value].reverse()
  suggestUnit()
  reason.value = '已交换输入顺序，请核对代入值。'
}
function reuse(d: Definition) {
  choose(d.operation)
  selected.value = d.inputs.map(
    input => ctx.fields.find(f => fieldID(f) === fieldID(input) && f.unit === input.unit) ?? null
  )
  samples.value = selected.value.map(() => null)
  expression.value = d.expression
  unit.value = d.unit
  namedByUser.value = true
  name.value = d.name.slice(0, 120) + ' 副本'
  output.value = d.output
  reason.value = '已带入本模型的「' + d.name + '」，本次保存会新增独立字段。'
}
function clear() {
  selected.value.fill(null)
  samples.value.fill(null)
  reason.value = '已清除本次输入，请重新选择。'
  suggestUnit()
}
const definition = computed<Definition | undefined>(() => {
  if (
    !op.value ||
    !selected.value.length ||
    !selected.value.every((f): f is Field => !!f) ||
    !name.value.trim() ||
    !/^[a-z][a-z0-9_]{0,63}$/.test(key.value) ||
    !expression.value.trim()
  )
    return
  return {
    key: key.value,
    name: name.value.trim(),
    unit: unit.value.trim(),
    output: output.value,
    operation: op.value,
    expression: expression.value,
    forgetMapping: !remember.value,
    inputs: selected.value.map(({ kind, identifier, unit }) => ({ kind, identifier, unit }))
  }
})
watch(
  () => [definition.value, example.value, ...samples.value, retry.value],
  (_, __, onCleanup) => {
    result.value = undefined
    previewError.value = ''
    checking.value = false
    const def = definition.value
    if (!def) return
    checking.value = true
    let active = true
    const timer = setTimeout(async () => {
      try {
        const data = await request<Result>('preview', {
          modelID: ctx.modelID,
          definition: def,
          ...(example.value ? { deviceID: example.value } : { samples: samples.value })
        })
        if (active) result.value = data
      } catch (e) {
        if (active) previewError.value = String(e)
      } finally {
        if (active) checking.value = false
      }
    }, 200)
    onCleanup(() => {
      active = false
      clearTimeout(timer)
    })
  },
  { immediate: true, flush: 'sync' }
)

let lastRequest = { body: '', id: '' }
async function save(publish: boolean) {
  if (!definition.value || busy.value) return
  const payload = {
    modelID: ctx.modelID,
    draftRevision: ctx.draftRevision,
    publishedRevision: ctx.publishedRevision,
    expectedRevision: entry?.revision ?? 0,
    definition: definition.value,
    deviceIDs: targets.value,
    publish
  }
  const body = JSON.stringify(payload)
  if (lastRequest.body !== body) lastRequest = { body, id: createOperationKey() }
  busy.value = true
  failure.value = ''
  try {
    const receipt = await request<{ published: boolean; revision: number; deviceIDs: string[] }>('save', {
      ...payload,
      requestID: lastRequest.id
    })
    if (
      receipt.published !== publish ||
      receipt.revision !== payload.expectedRevision + 1 ||
      receipt.deviceIDs.length !== payload.deviceIDs.length ||
      !receipt.deviceIDs.every(id => payload.deviceIDs.includes(id))
    ) {
      throw new Error('回执与本次提交不符，请刷新核对生效范围')
    }
    window.$message?.success(
      publish ? '计算字段已发布并应用到 ' + receipt.deviceIDs.length + ' 台设备' : '已保存计算字段草稿'
    )
    emit('close', true)
  } catch (e) {
    failure.value = String(e) + '。请核对后重试。'
  } finally {
    busy.value = false
  }
}
</script>
<template>
  <n-spin :show="busy">
    <div class="calc">
      <n-space v-if="!entry">
        <n-button
          v-for="s in suggestions"
          :key="s.op"
          :type="op === s.op && !quotientMode ? 'primary' : 'default'"
          secondary
          @click="choose(s.op)"
        >
          {{ operations[s.op] }}{{ s.inputs.every(Boolean) ? ' · 已匹配' : '' }}
        </n-button>
        <n-button
          v-if="ctx.fields.length > 1"
          :type="quotientMode ? 'primary' : 'default'"
          secondary
          @click="choose('custom', true)"
        >
          两值相除
        </n-button>
      </n-space>
      <n-button v-if="!entry && remembered.length === 1" secondary @click="reuse(remembered[0])">
        复用「{{ remembered[0].name }}」的公式与输入
      </n-button>
      <details v-if="!entry && remembered.length > 1">
        <summary>复用已保存的公式与输入</summary>
        <n-space>
          <n-button v-for="d in remembered" :key="d.key" @click="reuse(d)">{{ d.name }} · {{ d.key }}</n-button>
        </n-space>
      </details>
      <details v-if="!entry && manual.length">
        <summary>更多公式 · 需手动确认测点含义</summary>
        <n-space>
          <n-button v-for="item in manual" :key="item" @click="choose(item)">{{ operations[item] }}</n-button>
        </n-space>
      </details>
      <n-empty v-if="!choices.length" description="请先添加可读的数值遥测或属性" />
      <small v-else-if="!op">按可读数值字段与单位筛选。只有测点含义明确且唯一，或已确认过映射时，才会自动填入。</small>
      <template v-if="op">
        <n-space justify="space-between" align="center">
          <strong>{{ quotientMode ? '两值相除' : operations[op] }} · {{ expression }}</strong>
          <n-button v-if="op === 'difference' || op === 'ratio'" text type="primary" @click="reverse">
            交换顺序
          </n-button>
          <n-button text type="primary" @click="clear">清除输入</n-button>
        </n-space>
        <small>{{ reason }}</small>
        <div v-for="(f, i) in selected" :key="i" class="row">
          <label>{{ letter(i) }} {{ roles[i] }}</label>
          <n-select
            :value="f ? fieldID(f) : null"
            filterable
            clearable
            :options="options(i)"
            placeholder="搜索名称、标识、说明或单位"
            @update:value="select(i, $event)"
          />
        </div>
        <n-space v-if="op === 'custom'">
          <n-button size="small" :disabled="selected.length >= 16" @click="changeInputs(true)">添加输入</n-button>
          <n-button size="small" :disabled="selected.length <= 1" @click="changeInputs(false)">移除末项</n-button>
        </n-space>
        <div v-if="editableUnit" class="row">
          <label>公式</label>
          <n-input
            v-model:value="expression"
            :placeholder="op === 'custom' ? '使用 A 至 P、数字、四则和括号' : 'A*系数+偏移量'"
            @update:value="suggestUnit"
          />
        </div>
        <small v-if="editableUnit">
          请核对换算系数和输出单位。{{
            op === 'conversion' ? '格式为 A*系数，可加减偏移量。' : '使用输入字母、数字、四则运算和括号。'
          }}
        </small>
        <div class="row">
          <label>名称与单位</label>
          <n-input v-model:value="name" placeholder="名称" maxlength="128" @update:value="namedByUser = true" />
          <n-input
            v-model:value="unit"
            style="width: 130px"
            placeholder="单位"
            :disabled="!editableUnit || !!entry?.activePublishedRevision"
          />
        </div>
        <div class="row">
          <label>标识</label>
          <n-input
            v-model:value="key"
            :disabled="!!entry"
            maxlength="64"
            placeholder="小写字母开头，可用数字和下划线"
          />
        </div>
        <small v-if="!/^[a-z][a-z0-9_]{0,63}$/.test(key)">标识须以小写字母开头，仅含小写字母、数字和下划线。</small>
        <n-radio-group v-model:value="output" :disabled="!!entry?.activePublishedRevision">
          <n-radio value="TELEMETRY">遥测</n-radio>
          <n-radio value="ATTRIBUTE">只读属性 · 仅当前值</n-radio>
        </n-radio-group>
        <n-checkbox v-model:checked="remember">允许在本模型当前版本复用这组输入</n-checkbox>
        <div class="row">
          <label>试算来源</label>
          <n-select v-model:value="example" filterable clearable placeholder="手填样本（模拟）" :options="devices" />
          <n-button v-if="example" @click="example = null">手填</n-button>
        </div>
        <template v-if="!example">
          <div v-for="(f, i) in selected" :key="i" class="row">
            <label>模拟 {{ letter(i) }}</label>
            <n-input-number v-model:value="samples[i]" :placeholder="f?.unit || '输入数值'" />
          </div>
        </template>
        <n-alert v-if="result" :type="result.quality === 'GOOD' ? 'success' : 'warning'">
          {{ example ? '设备' : '模拟' }} · {{ substitution(result) }} = {{ displayValue(result.value) }} {{ unit }}
          {{ result.reason }}
        </n-alert>
        <n-alert v-else-if="previewError" type="error">
          {{ previewError }}
          <n-button text @click="retry++">重新试算</n-button>
        </n-alert>
        <small v-else>{{ checking ? '正在试算…' : '请补全输入、名称、标识和公式。' }}</small>
        <template v-if="ctx.canApply && devices.length">
          <label>应用范围 · 已绑定模型 v{{ ctx.publishedRevision }} 的设备</label>
          <n-select
            v-model:value="targets"
            multiple
            :max-tag-count="3"
            clearable
            filterable
            :options="devices"
            placeholder="选择生效设备"
          />
          <n-alert v-if="entry?.activePublishedRevision" type="warning">
            发布将替换该字段原有的
            {{ entry.activeDeviceIDs.length }} 台设备范围，未选中的设备将停止使用。仅存草稿不影响已发布版本。
          </n-alert>
        </template>
        <n-alert v-else type="info">
          {{ ctx.canApply ? '暂无设备通过模板绑定此版本。' : '物模型尚未发布或有未发布修改。' }}可先保存草稿。
        </n-alert>
      </template>
      <n-alert v-if="failure" type="error">{{ failure }}</n-alert>
      <n-space justify="end" class="actions">
        <n-button :disabled="busy" @click="emit('close', false)">取消</n-button>
        <n-button :disabled="busy || !definition" @click="save(false)">仅存草稿</n-button>
        <n-button
          type="primary"
          :disabled="busy || !definition || !result || result.quality === 'ERROR' || !ctx.canApply || !targets.length"
          @click="save(true)"
        >
          发布并应用到 {{ targets.length }} 台设备
        </n-button>
      </n-space>
    </div>
  </n-spin>
</template>
<style scoped>
.calc {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 12px;
}
.row {
  display: flex;
  gap: 10px;
  align-items: center;
}
.row label {
  flex: 0 0 90px;
}
.row :deep(.n-select),
.row :deep(.n-input) {
  min-width: 0;
}
small {
  font-size: 13px;
  color: var(--tp-secondary);
}
.actions {
  padding-top: 8px;
}
</style>
