<script setup lang="ts">
import { NAlert, NButton, NInput, NList, NListItem, NRadioButton, NRadioGroup, NSelect, NSpace, NSwitch } from 'naive-ui'
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { displayValue, request } from './api'
const props = defineProps<{ groupId: string; canSave: boolean }>()
const methods = { sum: '求和', avg: '平均值', min: '最小值', max: '最大值', count: '有效台数' }
type Field = { modelID: string; key: string; name: string; unit: string }
type Scope = { memberships: number; expected: number }
type Summary = Field &
  Scope & {
    method: keyof typeof methods
    includeDescendants: boolean
    value: number | null
    quality: string
    valid: number
  }
type Report = Scope & { fields: Field[]; saved: Summary[]; result?: Summary }
const report = ref<Report>()
const error = ref('')
const loading = ref(false)
const descendants = ref(false)
const selected = ref<string | null>(null)
const method = ref<keyof typeof methods | null>(null)
const name = ref('')
const idOf = (f: Field) => f.modelID + ':' + f.key
const selectedField = computed(() => report.value?.fields.find(f => idOf(f) === selected.value))
const fieldOptions = computed(
  () =>
    report.value?.fields.map(f => ({
      label: [f.name, f.key, f.unit, '模型 ' + f.modelID].filter(Boolean).join(' · '),
      value: idOf(f)
    })) ?? []
)
function describe(s: Summary) {
  return [
    s.quality === 'PARTIAL' ? '已知' : s.quality === 'WAITING' ? '等待数据' : s.quality === 'ERROR' ? '计算异常' : '',
    displayValue(s.value),
    s.unit,
    '· 有效 ' + s.valid + '/' + s.expected + ' 台'
  ].join(' ')
}
function changeField(id: string) {
  selected.value = id
  method.value = null
  if (report.value) report.value.result = undefined
}
const sumNote = '求和只把各台设备的结果相加。若字段是比值，合计不代表整个分组的比值。'
async function load(save = false, reset = false) {
  if (loading.value) return
  loading.value = true
  error.value = ''
  if (reset) {
    method.value = null
    selected.value = null
    report.value = undefined
  }
  const field = selectedField.value
  const scope = { groupID: props.groupId, includeDescendants: descendants.value }
  try {
    const query = (f?: Field) =>
      request<Report>(
        'group',
        f
          ? {
              ...scope,
              modelID: f.modelID,
              key: f.key,
              method: method.value,
              save,
              name: save ? name.value.trim() : ''
            }
          : scope
      )
    let next = await query(method.value ? field : undefined)
    if (!field && next.fields.length === 1) {
      selected.value = idOf(next.fields[0])
      if (method.value) next = await query(next.fields[0])
    }
    report.value = next
    if (save) {
      if (
        !next.saved.some(
          item =>
            item.name === name.value.trim() &&
            idOf(item) === selected.value &&
            item.method === method.value &&
            item.includeDescendants === descendants.value
        )
      )
        throw new Error('未收到完整保存回执')
      window.$message?.success('已保存分组汇总')
      name.value = ''
    }
  } catch (e) {
    error.value = String(e)
    report.value = undefined
  } finally {
    loading.value = false
  }
}
let timer: number
onMounted(() => {
  load()
  timer = window.setInterval(() => {
    if (!document.hidden && !error.value) load()
  }, 15000)
})
onUnmounted(() => clearInterval(timer))
</script>
<template>
  <section class="scope">
    <n-space justify="space-between">
      <strong>分组汇总 · 每 15 秒刷新</strong>
      <n-button :loading="loading" @click="load(false, true)">刷新</n-button>
    </n-space>
    <n-alert v-if="error" type="error">{{ error }}</n-alert>
    <n-list v-if="report?.saved.length">
      <n-list-item v-for="s in report.saved" :key="s.name">
        <strong>{{ s.name }} · {{ describe(s) }}</strong>
        <div>
          {{ s.includeDescendants ? '含全部子组' : '仅直属' }} · {{ s.memberships }} 条归属 · {{ s.key }} ·
          {{ methods[s.method] }}
        </div>
        <small v-if="s.method === 'sum'">{{ sumNote }}</small>
      </n-list-item>
    </n-list>
    <strong>新建汇总</strong>
    <n-space align="center">
      <n-switch v-model:value="descendants" :disabled="loading" @update:value="load(false, true)" />
      {{ descendants ? '含全部子组' : '仅直属设备' }}
      <span v-if="report">{{ report.memberships }} 条归属 · 去重后 {{ report.expected }} 台</span>
    </n-space>
    <n-alert v-if="report && !report.fields.length" type="info">
      范围内暂无已应用的计算字段。{{ !descendants ? '可切换为含全部子组。' : '' }}
    </n-alert>
    <template v-else-if="report">
      <n-select
        :value="selected"
        :disabled="loading"
        filterable
        :options="fieldOptions"
        placeholder="选择同一物模型的计算字段"
        @update:value="changeField"
      />
      <span v-if="selected && !method">请按指标含义选择统计方法。平均值按有效设备等权计算。</span>
      <n-radio-group v-model:value="method" :disabled="loading || !selected" @update:value="load()">
        <n-radio-button v-for="(label, value) in methods" :key="value" :value="value">{{ label }}</n-radio-button>
      </n-radio-group>
      <small v-if="method === 'sum'">{{ sumNote }}</small>
      <n-alert v-if="report.result && !loading" :type="report.result.quality === 'GOOD' ? 'success' : 'warning'">
        {{ describe(report.result) }} · 缺少字段、遥测超过 5 分钟或计算失败的设备仅计入总台数
      </n-alert>
      <n-space v-if="canSave">
        <n-input v-model:value="name" :disabled="loading" placeholder="汇总名称" />
        <n-button type="primary" :disabled="loading || !method || !report.result || !name.trim()" @click="load(true)">
          保存汇总
        </n-button>
      </n-space>
    </template>
  </section>
</template>
<style scoped>
.scope {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 16px;
  max-width: 900px;
}
</style>
