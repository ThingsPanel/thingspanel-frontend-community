<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Channel, ContentBinding } from '@/service/api/notification-v2.types'
import DeliveryChoice from './DeliveryChoice.vue'
import {
  isOriginal,
  displayTokens,
  messageVariables,
  placeholderPattern,
  newTemplate,
  originalMessage,
  readPlaceholders,
  type MappingRow,
  type TextBinding
} from './delivery'

const props = defineProps<{
  channel: Channel
  modes: ('text' | 'template')[]
  codes?: string[]
  legacy: boolean
  disabled: boolean
  field: (name: string) => { id: string; 'aria-label': string }
}>()
const content = defineModel<ContentBinding>({ required: true })
const rows = defineModel<MappingRow[]>('rows', { required: true })
const emit = defineEmits<{ templateChanged: [] }>()
const { locale } = useI18n()
const tx = (zh: string, en: string) => (locale.value.toLowerCase().startsWith('zh') ? zh : en)
const isEmail = computed(() => props.channel === 'email')
const variables = computed(() => messageVariables(tx))
const choices = computed(() => [
  ...(props.modes.includes('text')
    ? [
        { value: 'original', label: tx('使用原始消息', 'Use original message') },
        { value: 'custom', label: tx('自定义内容', 'Custom message') }
      ]
    : []),
  ...(props.modes.includes('template') ? [{ value: 'template', label: tx('使用服务商模板', 'Provider template') }] : [])
])
const mode = ref(content.value.kind === 'template' ? 'template' : isOriginal(content.value) ? 'original' : 'custom')
let previousText: TextBinding | undefined
let previousTemplate: Extract<ContentBinding, { kind: 'template' }> | undefined
function selectMode(next: string) {
  if (content.value.kind === 'template') previousTemplate = content.value
  else if (mode.value === 'custom') previousText = content.value
  mode.value = next
  content.value =
    next === 'original'
      ? originalMessage()
      : next === 'template'
        ? (previousTemplate ?? newTemplate(props.codes, props.legacy))
        : (previousText ?? { kind: 'text', title: '', text: '' })
}

const target = ref<'title' | 'text'>('text')
function changeText(field: 'title' | 'text', text: string) {
  if (content.value.kind !== 'text') return
  content.value[field] = text.replace(/\{\{([^{}]+)\}\}/g, (token, label) => {
    const variable = variables.value.find(v => v.label === label)
    return variable ? '{{' + variable.value + '}}' : token
  })
}
async function insertVariable(label: string) {
  if (content.value.kind !== 'text') return
  const field = target.value
  const control = document.getElementById(props.field(field).id) as HTMLInputElement | HTMLTextAreaElement | null
  if (!control) return
  const start = control.selectionStart ?? control.value.length
  const end = control.selectionEnd ?? start
  const token = '{{' + label + '}}'
  changeText(field, control.value.slice(0, start) + token + control.value.slice(end))
  await nextTick()
  control.focus()
  control.setSelectionRange(start + token.length, start + token.length)
}

const sample = ref('')
const placeholders = computed(() => readPlaceholders(sample.value))
const missing = computed(() => placeholders.value.filter(name => !rows.value.some(row => row.name.trim() === name)))
function addMissing() {
  rows.value = [...rows.value, ...missing.value.map(name => ({ name, source: '' }))]
}
const preview = computed(() =>
  sample.value.replace(placeholderPattern, (token, a, b) => {
    const source = rows.value.find(row => row.name.trim() === (a || b).trim())?.source
    return variables.value.find(v => v.value === source)?.example ?? token
  })
)
function selectTemplate(id: string) {
  if (content.value.kind !== 'template' || content.value.templateId === id) return
  content.value.templateId = id
  rows.value = []
  sample.value = ''
  emit('templateChanged')
}
const templateLabel = computed(() =>
  props.channel === 'sms' ? tx('短信模板', 'SMS template') : tx('服务商模板', 'Provider template')
)
function sources(current: string) {
  if (!current || variables.value.some(v => v.value === current)) return variables.value
  return [...variables.value, { value: current, label: tx('已有变量 · ', 'Existing variable · ') + current }]
}
</script>

<template>
  <div class="policy-message">
    <DeliveryChoice
      v-if="choices.length > 1"
      :name="field('content-mode').id"
      :label="tx('消息内容', 'Message content')"
      :value="mode"
      :options="choices"
      :disabled="disabled"
      @select="selectMode"
    />
    <template v-if="content.kind === 'text'">
      <p v-if="mode === 'original'" class="hint">
        {{
          tx(
            '自动使用告警的标题与详情，或自动化通知动作的内容。',
            'Use the alert title and details or the message from the automation action.'
          )
        }}
      </p>
      <template v-else>
        <NFormItem :label="isEmail ? tx('邮件标题', 'Email subject') : tx('消息标题', 'Message title')">
          <NInput
            :value="displayTokens(content.title, variables)"
            :input-props="field('title')"
            :disabled="disabled"
            :placeholder="tx('输入标题（可选）', 'Enter a title (optional)')"
            @focus="target = 'title'"
            @update:value="value => changeText('title', value)"
          />
        </NFormItem>
        <NFormItem :label="isEmail ? tx('邮件正文', 'Email body') : tx('消息正文', 'Message body')">
          <NInput
            :value="displayTokens(content.text, variables)"
            :input-props="field('text')"
            :disabled="disabled"
            :placeholder="tx('输入正文，或点击下方变量插入动态内容', 'Enter text or insert a variable below')"
            type="textarea"
            :autosize="{ minRows: 3, maxRows: 8 }"
            @focus="target = 'text'"
            @update:value="value => changeText('text', value)"
          />
        </NFormItem>
        <div v-if="!disabled" class="variables">
          <span>{{ tx('插入变量', 'Insert variable') }}</span>
          <NButton v-for="v in variables" :key="v.value" size="tiny" secondary @click="insertVariable(v.label)">
            {{ v.label }}
          </NButton>
        </div>
        <small class="hint">
          {{ tx('告警编号和告警类型仅适用于告警通知。', 'Alarm number and type are only available for alerts.') }}
        </small>
      </template>
    </template>
    <template v-else>
      <NFormItem :label="templateLabel">
        <NSelect
          v-if="codes"
          :value="content.templateId || null"
          :options="codes.map(value => ({ label: value, value }))"
          :input-props="field('template-id')"
          :disabled="disabled || !codes.length"
          filterable
          :placeholder="
            codes.length
              ? tx('选择已审核的模板', 'Select an approved template')
              : tx('暂无可用模板，请联系管理员授权', 'Ask the administrator to approve a template')
          "
          @update:value="selectTemplate"
        />
        <NInput
          v-else
          v-model:value="content.templateId"
          :input-props="field('template-id')"
          :disabled="disabled"
          :placeholder="tx('填写服务商提供的模板编号', 'Enter the template code from your provider')"
        />
      </NFormItem>
      <p v-if="codes && rows.length && codes.length > 1" class="hint">
        {{ tx('更换模板后需要重新设置变量。', 'Changing templates clears the variable assignments.') }}
      </p>
      <details v-if="!disabled" class="sample">
        <summary>{{ tx('粘贴模板原文，识别变量并预览', 'Detect variables and preview from a sample') }}</summary>
        <p class="hint">
          {{
            tx(
              '仅在本页预览，实际发送使用服务商已审核的模板。',
              'This sample stays on this page. Delivery uses the approved provider template.'
            )
          }}
        </p>
        <NInput
          v-model:value="sample"
          type="textarea"
          :autosize="{ minRows: 2, maxRows: 6 }"
          :placeholder="tx('例如：您的设备发生 ${event}，请及时处理。', 'Example: Your device reported ${event}.')"
        />
        <NButton v-if="missing.length" size="small" @click="addMissing">
          {{ tx('添加识别到的变量', 'Add detected variables') }} ({{ missing.length }})
        </NButton>
        <p v-else-if="sample && !placeholders.length" class="hint">
          {{ tx('没有识别到变量，可在下方手动添加。', 'No placeholders found. You can add them below.') }}
        </p>
      </details>
      <div :id="field('params').id" class="mapping" tabindex="-1">
        <strong>{{ tx('模板变量', 'Template variables') }}</strong>
        <span class="hint">
          {{
            tx(
              '例如，模板中有 ${event}，就填写 event，并选择「消息标题」。没有变量可留空。',
              'Match each variable in the provider template to its data. Leave empty for a fixed message.'
            )
          }}
        </span>
        <div v-for="(row, index) in rows" :key="index" class="mapping-row">
          <NInput
            v-model:value="row.name"
            :disabled="disabled"
            :placeholder="tx('变量名，如 event', 'Name, e.g. event')"
            :input-props="{ 'aria-label': tx('变量名', 'Variable name') + ' ' + (index + 1) }"
          />
          <NSelect
            :value="row.source || null"
            :options="sources(row.source)"
            :disabled="disabled"
            :input-props="{ 'aria-label': tx('对应数据', 'Source') + ' ' + (index + 1) }"
            :placeholder="tx('选择对应数据', 'Choose a source')"
            @update:value="value => (row.source = value)"
          />
          <NButton v-if="!disabled" text @click="rows.splice(index, 1)">{{ tx('删除', 'Delete') }}</NButton>
        </div>
        <div v-if="!disabled">
          <NButton size="small" dashed @click="rows.push({ name: '', source: '' })">
            {{ tx('添加变量', 'Add variable') }}
          </NButton>
        </div>
        <small v-if="rows.length" class="hint">
          {{ tx('告警编号和告警类型仅适用于告警通知。', 'Alarm number and type are only available for alerts.') }}
        </small>
      </div>
      <div v-if="sample" class="sample-output">
        <strong>{{ tx('模板预览（示例数据）', 'Template preview with sample data') }}</strong>
        <div>{{ preview }}</div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.policy-message,
.sample[open],
.mapping {
  display: grid;
  gap: 10px;
  min-width: 0;
  grid-template-columns: minmax(0, 1fr);
}
.policy-message {
  border-top: 1px solid var(--n-border-color, #e5e7eb);
  padding-top: 14px;
  margin-top: 2px;
}
.policy-message :deep(.n-form-item) {
  margin-bottom: 0;
}
.hint,
.variables {
  color: var(--n-text-color-3, #788091);
  font-size: 13px;
  line-height: 1.6;
  margin: 0;
}
.variables {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}
.mapping-row {
  display: grid;
  align-items: center;
  gap: 12px;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) auto;
}
.mapping strong,
.sample-output strong {
  font-weight: 500;
}
.sample summary {
  cursor: pointer;
  color: var(--delivery-primary);
  font-size: 13px;
}
.sample[open] > * {
  margin-bottom: 8px;
}
.sample-output {
  padding: 12px;
  background-color: rgba(128, 128, 128, 0.06);
  border-radius: 6px;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}
@media (max-width: 540px) {
  .mapping-row {
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 6px 10px;
  }
  .mapping-row > :first-child {
    grid-column: 1 / -1;
  }
}
</style>
