<script setup lang="ts">
import { computed, defineAsyncComponent, reactive, ref, watch } from 'vue'
import SceneList from '@/views/automation/scene-linkage/modules/dataList.vue'
import { useRouter } from 'vue-router'
import { NDrawer, NDrawerContent, NAlert, NButton, NCard, NEmpty, NFlex, NInput, NSelect, NTag } from 'naive-ui'
import { useAuthStore } from '@/store/modules/auth'
import {
  AutomationNativeError,
  automationNative,
  createAutomationRequestId,
  type AutomationBinding,
  type AutomationIssue,
  type AutomationRule,
  type EffectiveAutomationRule,
  type TemplateBindingsResponse
} from '@/service/api/automation-native-client'

const props = defineProps<{
  scope: 'device' | 'template'
  targetId: string
}>()

const RuleEditor = defineAsyncComponent(() => import('@/views/automation/rule-edit/index.vue'))
const choosing = ref(false)
const kind = 'automation'
const editing = ref<{
  scope: 'device' | 'template'
  id: string
  ruleId?: string
}>()
const parentId = ref('')
async function closeEditor() {
  editing.value = undefined
  await reload()
}
const authStore = useAuthStore()
const router = useRouter()
const canManage = computed(() => authStore.userInfo.roles?.includes('TENANT_ADMIN') ?? false)
const loading = ref(false)
const writing = ref(false)
const readError = ref('')
const optionsError = ref('')
const issues = ref<AutomationIssue[]>([])
const errorIssues = ref<AutomationIssue[]>([])
const deviceRules = ref<EffectiveAutomationRule[]>([])
const templateData = ref<TemplateBindingsResponse | null>(null)
const rules = ref<AutomationRule[]>([])
const totalRules = ref(0)
const ruleOffset = ref(0)
const selectedRuleId = ref('')
const parameterValues = reactive<Record<string, string>>({})
const pendingKeys = new Map<string, string>()
let requestGeneration = 0

const selectedRule = computed(() => rules.value.find(rule => rule.id === selectedRuleId.value) ?? null)
const parameters = computed(() => selectedRule.value?.definition.params ?? [])
const hasMoreRules = computed(() => rules.value.length < totalRules.value)
function unavailable(rule: AutomationRule) {
  if (props.scope === 'device' && deviceRules.value.some(r => r.rule_id === rule.id && r.source !== 'condition'))
    return '本机已绑定或继承'
  if (
    props.scope === 'template' &&
    templateData.value?.bindings.some(b => b.rule_id === rule.id && b.enabled && !b.detached_at)
  )
    return '模板已绑定'
  const scope = rule.definition.trigger_scope as { device_ids?: string[]; device_config_ids?: string[] } | undefined
  if (!scope) return ''
  if (props.scope === 'device' && scope.device_ids?.includes(props.targetId)) return ''
  if (scope.device_config_ids?.includes(props.scope === 'template' ? props.targetId : parentId.value)) return ''
  return '不在触发范围内'
}
const candidateOptions = computed(() =>
  rules.value.map(rule => {
    const reason = unavailable(rule)
    return { label: reason ? rule.name + '（' + reason + '）' : rule.name, value: rule.id, disabled: !!reason }
  })
)
const ruleKinds = computed(() => new Map(rules.value.map(rule => [rule.id, rule.kind])))
const bindingKind = (binding: AutomationBinding) => binding.kind || ruleKinds.value.get(binding.rule_id)
const templatesBindings = computed(() => {
  if (!templateData.value) return []
  return templateData.value.bindings.filter(binding => bindingKind(binding) === kind)
})
const unresolvedBindings = computed(() => templateData.value?.bindings.filter(binding => !bindingKind(binding)) ?? [])
const activeBindings = computed(() => templatesBindings.value.filter(b => b.enabled && !b.detached_at))
const historyBindings = computed(() => templatesBindings.value.filter(b => !b.enabled || b.detached_at))
const isPartial = computed(() => issues.value.length > 0)
const visibleDeviceRules = computed(() => deviceRules.value.filter(rule => rule.kind === kind))

const sourceLabel = (source: string) =>
  ({ template: '来自设备模板', device: '本设备绑定', condition: '条件匹配' })[source] || source
const ruleName = (id: string) => rules.value.find(rule => rule.id === id)?.name || '规则名称暂不可用'

function operationKey(fingerprint: string): string {
  const existing = pendingKeys.get(fingerprint)
  if (existing) return existing
  const key = createAutomationRequestId()
  pendingKeys.set(fingerprint, key)
  return key
}

function openRule(id?: string) {
  if (props.scope === 'template') {
    editing.value = { scope: props.scope, id: props.targetId, ruleId: id }
    return
  }
  const query = { device_id: props.targetId, backType: 'device', kind }
  void router.push({ path: '/automation/rule-edit', query: { ...query, ...(id ? { id } : {}) } })
}

function visibleError(error: unknown): string {
  if (error instanceof AutomationNativeError && error.sessionUnavailable) return '会话校验暂时不可用，请稍后重新加载。'
  if (error instanceof AutomationNativeError) return `${error.code ? `[${error.code}] ` : ''}${error.message}`
  return error instanceof Error ? error.message : '自动化服务请求失败。'
}

async function loadRulePage(generation: number, append: boolean) {
  const offset = append ? ruleOffset.value : 0
  const result = await automationNative.rules({ kind, limit: 200, offset })
  if (generation !== requestGeneration) return
  rules.value = append ? [...rules.value, ...result.rules] : result.rules
  totalRules.value = result.total
  ruleOffset.value = offset + result.rules.length
}

async function reload() {
  const generation = ++requestGeneration
  if (!props.targetId) {
    deviceRules.value = []
    templateData.value = null
    rules.value = []
    totalRules.value = 0
    readError.value = ''
    issues.value = []
    return
  }
  loading.value = true
  readError.value = ''
  optionsError.value = ''
  errorIssues.value = []
  try {
    if (props.scope === 'device') {
      const [responseResult, rulesResult] = await Promise.allSettled([
        automationNative.deviceAutomation(props.targetId),
        loadRulePage(generation, false)
      ])
      if (generation !== requestGeneration) return
      if (responseResult.status === 'fulfilled') {
        parentId.value = responseResult.value.device_config_id || ''
        deviceRules.value = responseResult.value.rules
        issues.value = responseResult.value.issues ?? []
      } else {
        readError.value = visibleError(responseResult.reason)
        deviceRules.value = []
      }
      if (rulesResult.status === 'rejected')
        optionsError.value = `规则选择列表不可用：${visibleError(rulesResult.reason)}`
    } else {
      const [bindingsResult, rulesResult] = await Promise.allSettled([
        automationNative.templateBindings(props.targetId),
        loadRulePage(generation, false)
      ])
      if (generation !== requestGeneration) return
      if (bindingsResult.status === 'fulfilled') {
        templateData.value = bindingsResult.value
        issues.value = bindingsResult.value.issues ?? []
      } else {
        readError.value = visibleError(bindingsResult.reason)
        templateData.value = null
      }
      if (rulesResult.status === 'rejected') optionsError.value = `规则列表不可用：${visibleError(rulesResult.reason)}`
    }
  } catch (error) {
    if (generation === requestGeneration) {
      readError.value = visibleError(error)
      errorIssues.value = error instanceof AutomationNativeError ? error.fieldIssues : []
      issues.value = []
    }
  } finally {
    if (generation === requestGeneration) loading.value = false
  }
}

async function loadMoreRules() {
  if (loading.value || !hasMoreRules.value) return
  const generation = requestGeneration
  loading.value = true
  try {
    await loadRulePage(generation, true)
  } catch (error) {
    if (generation === requestGeneration) optionsError.value = visibleError(error)
  } finally {
    if (generation === requestGeneration) loading.value = false
  }
}

function togglePicker() {
  choosing.value = !choosing.value
  resetParameters(null)
}
function resetParameters(ruleId: string | null) {
  for (const key of Object.keys(parameterValues)) delete parameterValues[key]
  const selectedId = ruleId ?? ''
  const rule = rules.value.find(item => item.id === selectedId)
  for (const param of rule?.definition.params ?? []) parameterValues[param.key] = ''
  selectedRuleId.value = selectedId
  errorIssues.value = []
}

function setParameterValue(key: string, value: string | null) {
  parameterValues[key] = value ?? ''
}

function fieldIssue(field: string) {
  return errorIssues.value.find(issue => issue.field === field || issue.field.endsWith(`.${field}`))?.message
}

function paramsForSubmit(): Record<string, string> {
  return Object.fromEntries(
    Object.entries(parameterValues).filter(
      (entry): entry is [string, string] => typeof entry[1] === 'string' && entry[1].trim() !== ''
    )
  )
}

function isCurrentOperation(generation: number, scope: 'device' | 'template', targetId: string) {
  return generation === requestGeneration && props.scope === scope && props.targetId === targetId
}

async function attachRule() {
  if (!canManage.value || writing.value || !selectedRule.value || unavailable(selectedRule.value)) return
  const generation = requestGeneration
  const scope = props.scope
  const targetId = props.targetId
  const ruleId = selectedRule.value.id
  const params = paramsForSubmit()
  const bodyBase = {
    scope_type: scope === 'device' ? ('device' as const) : ('device_config' as const),
    scope_id: targetId,
    params
  }
  const fingerprint = JSON.stringify({ ruleId, scope, targetId, kind, ...bodyBase })
  writing.value = true
  errorIssues.value = []
  try {
    await automationNative.attach(ruleId, { ...bodyBase, request_id: operationKey(fingerprint) })
    if (!isCurrentOperation(generation, scope, targetId)) return
    pendingKeys.delete(fingerprint)
    choosing.value = false
    resetParameters('')
    writing.value = false
    await reload()
  } catch (error) {
    if (!isCurrentOperation(generation, scope, targetId)) return
    if (error instanceof AutomationNativeError) errorIssues.value = error.fieldIssues
    const outcome =
      error instanceof AutomationNativeError && error.outcomeUnknown
        ? ' 结果暂不确定，请先刷新核实；重试会沿用本次提交。'
        : ''
    readError.value = `${visibleError(error)}${outcome}`
  } finally {
    if (isCurrentOperation(generation, scope, targetId)) writing.value = false
  }
}

async function detach(binding: AutomationBinding | EffectiveAutomationRule) {
  const bindingId = 'id' in binding ? binding.id : binding.binding_id
  if (!canManage.value || writing.value || !bindingId) return
  const generation = requestGeneration
  const scope = props.scope
  const targetId = props.targetId
  const fingerprint = JSON.stringify({ op: 'detach', bindingId, scope, targetId, kind })
  writing.value = true
  errorIssues.value = []
  try {
    await automationNative.detach(bindingId, operationKey(fingerprint))
    if (!isCurrentOperation(generation, scope, targetId)) return
    pendingKeys.delete(fingerprint)
    writing.value = false
    await reload()
  } catch (error) {
    if (!isCurrentOperation(generation, scope, targetId)) return
    if (error instanceof AutomationNativeError) errorIssues.value = error.fieldIssues
    const outcome =
      error instanceof AutomationNativeError && error.outcomeUnknown
        ? ' 结果暂不确定，请先刷新核实；重试会沿用本次提交。'
        : ''
    readError.value = `${visibleError(error)}${outcome}`
  } finally {
    if (isCurrentOperation(generation, scope, targetId)) writing.value = false
  }
}

watch(
  () => [props.scope, props.targetId],
  () => {
    editing.value = undefined
    choosing.value = false
    parentId.value = ''
    deviceRules.value = []
    templateData.value = null
    rules.value = []
    totalRules.value = 0
    ruleOffset.value = 0
    selectedRuleId.value = ''
    issues.value = []
    errorIssues.value = []
    readError.value = ''
    optionsError.value = ''
    writing.value = false
    void reload()
  },
  { immediate: true }
)
</script>

<template>
  <div class="native-automation-panel">
    <NDrawer :show="!!editing" :width="'min(1360px, 100vw)'" :mask-closable="false" :close-on-esc="false">
      <NDrawerContent title="模板自动化">
        <NAlert v-if="scope === 'template'" type="info">
          当前模板关联
          {{ templateData?.device_count ?? '未知数量的' }} 台设备。启用后符合条件的关联设备均可能触发自动化。
        </NAlert>
        <NButton
          v-if="editing && !editing.ruleId"
          text
          type="primary"
          class="my-3"
          @click="
            router.push({ path: '/automation/linkage-edit', query: { device_config_id: targetId, backType: 'config' } })
          "
        >
          使用原场景联动编辑器
        </NButton>
        <RuleEditor v-if="editing" :binding-target="editing" @close="closeEditor" />
      </NDrawerContent>
    </NDrawer>
    <NAlert v-if="readError" class="mb-4" type="error" :show-icon="false">{{ readError }}</NAlert>
    <NButton v-if="readError || optionsError" class="mb-4" size="small" :disabled="loading || writing" @click="reload">
      重新加载规则
    </NButton>
    <NAlert v-if="optionsError" class="mb-4" type="warning" :show-icon="false">{{ optionsError }}</NAlert>
    <NAlert
      v-for="issue in errorIssues"
      :key="`${issue.field}:${issue.code}`"
      class="mb-2"
      type="warning"
      :show-icon="false"
    >
      <strong>{{ issue.field || issue.code }}：</strong>
      {{ issue.message }}
    </NAlert>
    <NAlert
      v-for="issue in issues"
      :key="`${issue.field}:${issue.code}`"
      class="mb-4"
      type="warning"
      :show-icon="false"
    >
      <strong>{{ issue.field || issue.code }}：</strong>
      {{ issue.message }}
    </NAlert>

    <NFlex v-if="scope === 'template'" justify="space-between" align="center" class="mb-4">
      <div>
        <strong>自动化</strong>
        <span v-if="templateData" class="ml-3 text-secondary">当前模板关联 {{ templateData.device_count }} 台设备</span>
      </div>
      <NFlex align="center">
        <NButton text :loading="loading" @click="reload">刷新</NButton>
        <template v-if="canManage">
          <NButton type="primary" @click="openRule()">新建自动化</NButton>
          <NButton :disabled="writing" @click="togglePicker">
            {{ choosing ? '取消引用' : '引用已有规则' }}
          </NButton>
        </template>
      </NFlex>
    </NFlex>
    <NCard v-if="canManage && (scope === 'device' || choosing)" size="small" class="mb-4">
      <NFlex align="center" wrap>
        <NSelect
          :value="selectedRuleId || null"
          :options="candidateOptions"
          filterable
          clearable
          class="min-w-260px flex-1"
          placeholder="选择已有自动化规则"
          @update:value="resetParameters"
        />
        <NButton
          type="primary"
          :disabled="!selectedRule || writing || loading || !!unavailable(selectedRule)"
          :loading="writing"
          @click="attachRule"
        >
          {{ scope === 'device' ? '绑定到本设备' : '确认引用' }}
        </NButton>
        <NButton v-if="scope === 'device'" @click="openRule()">新建规则</NButton>
      </NFlex>
      <div v-if="selectedRule" class="mt-3 grid gap-3 md:grid-cols-2">
        <label v-for="param in parameters" :key="param.key" class="parameter-field">
          <span class="parameter-field__label">{{ param.description || param.key }} ({{ param.key }})</span>
          <NSelect
            v-if="param.type === 'bool'"
            :value="parameterValues[param.key] || null"
            clearable
            :options="[
              { label: 'true', value: 'true' },
              { label: 'false', value: 'false' }
            ]"
            :placeholder="`默认 ${param.default}`"
            @update:value="value => setParameterValue(param.key, value)"
          />
          <NInput
            v-else
            v-model:value="parameterValues[param.key]"
            :placeholder="`默认 ${param.default}${param.unit ? ` ${param.unit}` : ''}`"
            :status="fieldIssue(`params.${param.key}`) ? 'error' : undefined"
          />
          <small v-if="fieldIssue(`params.${param.key}`)" class="parameter-field__error">
            {{ fieldIssue(`params.${param.key}`) }}
          </small>
          <small v-else-if="param.min !== undefined || param.max !== undefined" class="parameter-field__hint">
            范围 {{ param.min ?? '不限' }} 至 {{ param.max ?? '不限' }}{{ param.unit ? ` ${param.unit}` : '' }}
          </small>
        </label>
        <NEmpty v-if="parameters.length === 0" size="small" description="此规则没有可配置参数。" />
      </div>
      <NFlex v-if="hasMoreRules" justify="end" class="mt-3">
        <span class="text-secondary">已载入 {{ rules.length }} / {{ totalRules }} 条规则</span>
        <NButton size="small" :loading="loading" @click="loadMoreRules">加载更多规则</NButton>
      </NFlex>
    </NCard>

    <div v-if="loading && !deviceRules.length && !templateData && !readError" class="py-8 text-center text-secondary">
      读取自动化状态中…
    </div>
    <template v-else-if="scope === 'device'">
      <NAlert v-if="isPartial && visibleDeviceRules.length === 0" class="mb-4" type="warning" :show-icon="false">
        依赖数据未能完整读取，当前没有可确认的规则清单。
      </NAlert>
      <NEmpty
        v-else-if="visibleDeviceRules.length === 0 && !isPartial && !readError"
        description="当前没有适用于此设备的规则。"
      />
      <div v-else class="native-rule-list">
        <NCard v-for="rule in visibleDeviceRules" :key="rule.rule_id" size="small" class="mb-3">
          <NFlex justify="space-between" align="center">
            <div>
              <strong>{{ rule.rule_name }}</strong>
              <NTag class="ml-2" :type="rule.enabled ? 'success' : 'default'">
                {{ rule.enabled ? '已启用' : '已停用' }}
              </NTag>
            </div>
            <NFlex v-if="canManage" align="center">
              <NButton size="small" @click="openRule(rule.rule_id)">管理规则</NButton>
              <NButton
                v-if="canManage && rule.source === 'device' && rule.binding_id"
                size="small"
                type="error"
                :disabled="writing"
                :loading="writing"
                @click="detach(rule)"
              >
                解绑
              </NButton>
            </NFlex>
          </NFlex>
          <div class="mt-2 text-secondary">来源：{{ sourceLabel(rule.source) }}</div>
          <div v-if="rule.effective_params && Object.keys(rule.effective_params).length" class="mt-2">
            <strong>生效参数</strong>
            <div v-for="[key, value] in Object.entries(rule.effective_params)" :key="key">{{ key }}：{{ value }}</div>
          </div>
          <div v-if="rule.overridden?.length" class="mt-2 text-secondary">
            本设备覆盖：{{ rule.overridden.join('、') }}
          </div>
        </NCard>
      </div>
    </template>
    <template v-else>
      <NAlert v-if="unresolvedBindings.length > 0" class="mb-4" type="warning" :show-icon="false">
        有 {{ unresolvedBindings.length }} 条绑定尚未确认类型，未计入下方规则。
      </NAlert>
      <NAlert v-if="isPartial && templatesBindings.length === 0" class="mb-4" type="warning" :show-icon="false">
        依赖数据未能完整读取，当前没有可确认的模板规则清单。
      </NAlert>
      <SceneList
        :device_config_id="targetId"
        back-type="config"
        :bindings="activeBindings"
        :detached="historyBindings"
        :catalog="rules"
        :can-manage="canManage"
        @manage="openRule"
        @detach="detach"
      />
      <details v-if="historyBindings.length" class="mt-4 text-secondary">
        <summary class="cursor-pointer">查看解绑记录</summary>
        <div v-for="b in historyBindings" :key="b.id">
          {{ b.rule_name || ruleName(b.rule_id) }} · {{ b.detached_at || '已解绑' }}
          <NButton text @click="openRule(b.rule_id)">查看</NButton>
        </div>
      </details>
    </template>
  </div>
</template>

<style scoped>
.native-automation-panel {
  min-width: 0;
}
.parameter-field {
  display: grid;
  gap: 6px;
}
.parameter-field__label {
  font-size: 13px;
  font-weight: 600;
}
.parameter-field__hint,
.parameter-field__error {
  font-size: 12px;
}
.parameter-field__hint {
  color: var(--text-color-3);
}
.parameter-field__error {
  color: var(--error-color);
}
.text-secondary {
  color: var(--text-color-3);
  font-size: 13px;
}
</style>
