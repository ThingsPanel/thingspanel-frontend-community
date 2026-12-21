<script setup lang="ts">
import { useRuleNotifications } from '@/views/notification-live/rule-notification'
/**
 * Rule editor.
 *
 * One screen, one save. The old form already worked that way and adding a
 * draft/publish step would have made the common case ("change the threshold")
 * three clicks longer, so the save button does the whole job:
 *
 *   local pre-flight -> server validation -> change preview -> save with token
 *
 * Only the preview needs explaining: when a change would touch devices, the
 * dialog lists them before anything is written. It is not a required step for
 * a small edit — an edit that touches one device still shows the dialog, but the
 * dialog is a confirmation, not a wizard.
 */
import { useAlarmOptions } from '../modules/use-alarm-options'
import { computed, defineAsyncComponent, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  NAlert,
  NButton,
  NCard,
  NCollapse,
  NCollapseItem,
  NDivider,
  NFlex,
  NForm,
  NFormItem,
  NInput,
  NInputNumber,
  NModal,
  NSelect,
  NSpace,
  NSwitch,
  NTag,
  useDialog,
  useMessage
} from 'naive-ui'
import { useTabStore } from '@/store/modules/tab'
import {
  AutomationApiError,
  createRule,
  getRule,
  previewRuleChange,
  setRuleEnabled,
  updateRule,
  validateRule,
  type ChangePreviewResponse,
  type RuleDefinition,
  type RuleKind
} from '@/service/api/automation-rules'
import {
  definitionToForm,
  emptyForm,
  formToDefinition,
  issuesToFieldMap,
  mergeDefinition,
  validateForm
} from '@/utils/automation/form'
import { firstIssueMessage, summarizeDefinition, toFormFieldErrors } from '@/utils/automation/summary'
import { newDeviceAlarm } from '@/utils/automation/device-alarm'
import ConditionEditor from '../modules/condition-editor.vue'
import StepEditor from '../modules/step-editor.vue'
import SimulateDrawer from '../modules/simulate-drawer.vue'

import AutomationFooter from '../modules/automation-footer.vue'
const AlarmRuleFields = defineAsyncComponent(() => import('../modules/alarm-rule-fields.vue'))
const route = useRoute()
const router = useRouter()
const dialog = useDialog()
const message = useMessage()
const tabStore = useTabStore()
const props = withDefaults(
  defineProps<{
    initialKind?: 'scene' | 'automation'
    templateDeviceCount?: number
    alarmTarget?: { kind?: 'automation' | 'alarm_policy'; scope: 'device' | 'template'; id: string; ruleId?: string }
  }>(),
  { initialKind: 'automation' }
)

const emit = defineEmits<{ close: [] }>()
const target = props.alarmTarget
const createKeys = new Map<string, string>()
const ruleId = ref(target ? target.ruleId || '' : String(route.query.id ?? ''))
const backType = ref(String(route.query.backType ?? ''))
const deviceId = ref(target ? (target.scope === 'device' ? target.id : '') : String(route.query.device_id ?? ''))
const deviceConfigId = ref(
  target ? (target.scope === 'template' ? target.id : '') : String(route.query.device_config_id ?? '')
)

const form = ref(
  emptyForm({
    kind: target
      ? (target.kind ?? 'alarm_policy')
      : route.query.kind === 'alarm_policy'
        ? 'alarm_policy'
        : props.initialKind,
    deviceID: deviceId.value || undefined,
    deviceConfigID: deviceConfigId.value || undefined
  })
)
/**
 * What was loaded, kept so a save cannot drop the parts this form does not edit
 * (parameter slots, recovery trigger, queue limits, budget, alarm spec).
 */
const originalDefinition = ref<RuleDefinition | null>(null)
const version = ref(0)
const savedEnabled = ref(true)
const loading = ref(false)
const saving = ref(false)
const fieldErrors = ref<Record<string, string>>({})
const formError = ref('')
const { getAlarmList, alarmOptions } = useAlarmOptions()
const simulateVisible = ref(false)
const impact = ref<ChangePreviewResponse | null>(null)
const impactVisible = ref(false)

const alarmDraft = ref(newDeviceAlarm(deviceId.value, deviceConfigId.value))
if (target && form.value.kind === 'alarm_policy' && !ruleId.value) {
  alarmDraft.value.alarm!.notify_use_default = true
  form.value.enabled = false
}
const alarmEditor = ref<InstanceType<typeof AlarmRuleFields> | null>(null)
const hasLoaded = ref(!ruleId.value)
const isEdit = computed(() => Boolean(ruleId.value))
const isAlarm = computed(() => form.value.kind === 'alarm_policy')
const deviceLocked = computed(() => Boolean(deviceId.value) || Boolean(deviceConfigId.value))

const kindOptions = [
  { label: '自动化（条件触发）', value: 'automation' },
  { label: '场景（手动执行）', value: 'scene' },
  { label: '告警策略', value: 'alarm_policy' }
]

const modeOptions = [
  { label: '忽略（还在执行时忽略新的触发）', value: 'single' },
  { label: '重来（中止旧的，重新开始）', value: 'restart' },
  { label: '排队（等这次跑完再跑）', value: 'queued' },
  { label: '并行（各跑一份）', value: 'parallel' }
]

const summary = computed(() => summarizeDefinition(buildDefinition()))

function addGroup() {
  form.value.groups = [
    ...form.value.groups,
    {
      conditions: [{ source: 'self', device_id: '', signal: 'telemetry', key: '', operator: '>', value: '', unit: '' }]
    }
  ]
}

function removeGroup(index: number) {
  if (form.value.groups.length <= 1) return
  form.value.groups = form.value.groups.filter((_, position) => position !== index)
}

async function loadRule() {
  loading.value = true
  try {
    const rule = await getRule(ruleId.value)
    form.value = definitionToForm(rule.definition, rule.name, rule.enabled)
    originalDefinition.value = rule.definition
    if (rule.definition.kind === 'alarm_policy') alarmDraft.value = structuredClone(rule.definition)
    hasLoaded.value = true
    version.value = rule.version
    savedEnabled.value = rule.enabled
  } catch (error) {
    formError.value = (error as AutomationApiError).message || '规则加载失败'
  } finally {
    loading.value = false
  }
}

async function toggleEnabled(next: boolean) {
  if (!isEdit.value) {
    form.value.enabled = next
    return
  }
  try {
    const updated = await setRuleEnabled(ruleId.value, next, version.value)
    version.value = updated.version
    savedEnabled.value = updated.enabled
    form.value.enabled = updated.enabled
    message.success(next ? '已启用' : '已停用')
  } catch (error) {
    const apiError = error as AutomationApiError
    form.value.enabled = savedEnabled.value
    message.error(apiError.message || '启停失败')
  }
}

/** The payload for every check and save: the form, plus what it does not own. */
function buildDefinition(): RuleDefinition {
  if (isAlarm.value) return alarmDraft.value
  return mergeDefinition(originalDefinition.value, formToDefinition(form.value))
}

function requestAlarmEnabled(next: boolean) {
  if (!isEdit.value) return toggleEnabled(next)
  const action = next ? '启用' : '停用'
  dialog.warning({
    title: '立即' + action + '告警规则？',
    content: '确认后立即生效。',
    positiveText: action,
    negativeText: '取消',
    onPositiveClick: () => toggleEnabled(next)
  })
}

function goBack() {
  if (target) return emit('close')
  if (backType.value === 'device' && deviceId.value) {
    router.replace({
      path: '/device/details',
      query: {
        d_id: deviceId.value,
        ...(isAlarm.value ? { tab: 'give-an-alarm', alarmTab: route.query.alarmTab || 'policies' } : {})
      }
    })
    return
  }
  if (backType.value === 'config' && deviceConfigId.value) {
    router.replace({
      path: '/device/template/detail',
      query: { id: deviceConfigId.value, ...(isAlarm.value ? { tab: 'alarm' } : {}) }
    })
    return
  }
  if (isAlarm.value) {
    router.replace('/alarm/warning-message')
    return
  }
  router.replace({ path: form.value.kind === 'scene' ? '/automation/scene-manage' : '/automation/scene-linkage' })
}

async function persist(options: { force?: boolean; previewToken?: string } = {}) {
  const definition = buildDefinition()
  saving.value = true
  try {
    if (isEdit.value) {
      const updated = await updateRule(ruleId.value, {
        name: form.value.name,
        definition,
        version: version.value,
        previewToken: options.previewToken,
        force: options.force
      })
      version.value = updated.version
      message.success('已保存')
      if (target) return emit('close')
      await tabStore.removeTab(route.path)
      goBack()
    } else {
      if (target) {
        const { automationNative, createAutomationRequestId } = await import('@/service/api/automation-native-client')
        const enable = form.value.enabled
        const input = { name: form.value.name.trim(), definition, enabled: false }
        const fingerprint = JSON.stringify(input)
        const key = createKeys.get(fingerprint) ?? createAutomationRequestId()
        createKeys.set(fingerprint, key)
        const created = await createRule(input, key)
        let bound = false
        try {
          await automationNative.attach(created.id, {
            scope_type: target.scope === 'device' ? 'device' : 'device_config',
            scope_id: target.id,
            params: {},
            request_id: createAutomationRequestId()
          })
          bound = true
          if (enable) await setRuleEnabled(created.id, true, created.version, createAutomationRequestId())
          message.success(enable ? '规则已保存并启用' : '已绑定告警规则，当前停用')
        } catch (error) {
          dialog.warning({
            title: bound ? '规则已绑定，请核对启用状态' : '规则已保存为停用，请核对绑定',
            content:
              (error instanceof Error ? error.message : '操作未确认') +
              '。请刷新核对，若未绑定可选择已有规则重新绑定，无需新建。',
            positiveText: '知道了'
          })
        }
        return emit('close')
      }
      const created = await createRule({
        name: form.value.name,
        definition,
        enabled: form.value.enabled
      })
      if (isAlarm.value) {
        message.success('告警规则已创建')
        await tabStore.removeTab(route.path)
        goBack()
        return
      }
      ruleId.value = created.id
      version.value = created.version
      message.success('已创建')
      await tabStore.removeTab(route.path)
      router.replace({ path: '/automation/rule-edit', query: { id: created.id } })
    }
  } catch (error) {
    if (!target || error instanceof AutomationApiError) handleSaveError(error as AutomationApiError, options)
    else formError.value = error instanceof Error ? error.message : '保存失败，请核对后重试'
  } finally {
    saving.value = false
  }
}

function handleSaveError(apiError: AutomationApiError, options: { force?: boolean; previewToken?: string }) {
  if (apiError.outcomeUnknown) {
    dialog.warning({
      title: '结果未知',
      content:
        '网络在保存过程中中断，规则可能已经保存成功。先刷新列表确认，不要直接再点保存，否则可能建出两条一样的规则。',
      positiveText: '去列表确认',
      negativeText: '留在这里',
      onPositiveClick: goBack
    })
    return
  }
  if (apiError.code === 'preview_stale' || apiError.code === 'preview_expired') {
    impact.value = null
    message.warning('预览已过期，请重新点击保存以确认最新影响范围')
    return
  }
  if (apiError.code === 'binding_incompatible') {
    impact.value = null
    formError.value = apiError.message || '绑定参数已变化，请重新检查规则和影响范围'
    message.warning('绑定参数不兼容，请修改后重新保存')
    return
  }
  if (apiError.code === 'version_conflict' || apiError.httpStatus === 409) {
    dialog.warning({
      title: '这条规则刚被改过',
      content: '你打开之后，这条规则在别处被修改了。覆盖保存会丢掉别人的改动；刷新可以看到最新的内容。',
      positiveText: '以我的版本覆盖',
      negativeText: '刷新',
      onPositiveClick: async () => {
        try {
          const latest = await getRule(ruleId.value)
          version.value = latest.version
          await persist({ force: true, previewToken: options.previewToken })
        } catch (error) {
          message.error((error as AutomationApiError).message || '刷新失败')
        }
        return true
      },
      onNegativeClick: () => {
        loadRule()
      }
    })
    return
  }
  const mapped = apiError.fieldMap()
  if (Object.keys(mapped).length) {
    fieldErrors.value = { ...fieldErrors.value, ...mapped }
  }
  formError.value = apiError.message || '保存失败'
}

const prepareNotifications = useRuleNotifications()
async function save() {
  if (saving.value) return
  fieldErrors.value = {}
  formError.value = ''

  if (!hasLoaded.value) return
  if (isAlarm.value) {
    if (!alarmEditor.value) return
    const issue = alarmEditor.value.validation()
    if (issue) {
      formError.value = issue
      return
    }
  }
  const issues = isAlarm.value ? [] : validateForm(form.value)
  if (issues.length) {
    fieldErrors.value = issuesToFieldMap(issues)
    message.error(issues[0].message)
    return
  }

  saving.value = true
  try {
    await prepareNotifications(form.value.name)
  } catch (error) {
    formError.value = (error as Error).message
    message.error(formError.value)
    return
  } finally {
    saving.value = false
  }
  const definition = buildDefinition()

  saving.value = true
  try {
    const validation = await validateRule(definition)
    if (!validation.valid) {
      fieldErrors.value = toFormFieldErrors(validation.issues)
      const problem = firstIssueMessage(validation.issues) ?? '规则没有通过校验'
      if (isAlarm.value) formError.value = problem
      else message.error(problem)
      return
    }
  } catch (error) {
    const apiError = error as AutomationApiError
    fieldErrors.value = apiError.fieldMap()
    formError.value = apiError.message || '校验失败'
    return
  } finally {
    saving.value = false
  }

  if (!isEdit.value) {
    if (isAlarm.value && form.value.enabled && target?.scope === 'template') {
      dialog.warning({
        title: '保存并启用模板告警？',
        content: `当前模板关联 ${props.templateDeviceCount ?? '未知数量的'} 台设备，符合条件的设备都可能触发告警和通知。`,
        positiveText: '保存并启用',
        negativeText: '取消',
        onPositiveClick: () => persist()
      })
      return
    }
    await persist()
    return
  }

  // Editing: show what the change would touch before writing it.
  saving.value = true
  try {
    const preview = await previewRuleChange(ruleId.value, definition)
    if (preview.issues?.length) {
      fieldErrors.value = toFormFieldErrors(preview.issues)
      formError.value = firstIssueMessage(preview.issues) ?? '规则没有通过校验'
      return
    }
    if (
      !preview.scope ||
      !Number.isSafeInteger(preview.scope.deviceCount) ||
      preview.scope.deviceCount < 0 ||
      typeof preview.requiresConfirmation !== 'boolean' ||
      !preview.token
    ) {
      formError.value = '未能获取完整的影响范围，请重试'
      return
    }
    if (preview.requiresConfirmation || preview.scope.deviceCount > 0 || preview.bindingIssues?.length) {
      impact.value = preview
      impactVisible.value = true
      return
    }
    await persist({ previewToken: preview.token })
  } catch (error) {
    handleSaveError(error as AutomationApiError, {})
  } finally {
    saving.value = false
  }
}

async function confirmImpact() {
  if (saving.value || !impact.value || impact.value.bindingIssues?.length) return
  const token = impact.value.token
  impactVisible.value = false
  await persist({ previewToken: token })
}

onMounted(() => {
  if (isEdit.value) loadRule()
  if (!isAlarm.value) void getAlarmList('')
})
</script>

<template>
  <div class="rule-edit">
    <NCard
      :bordered="false"
      :title="
        !hasLoaded ? undefined : isAlarm ? (isEdit ? '编辑告警规则' : '新建告警规则') : isEdit ? '编辑规则' : '新建规则'
      "
    >
      <NAlert
        v-if="formError && (!hasLoaded || !isAlarm)"
        type="error"
        :bordered="false"
        class="mb-4"
        closable
        @close="formError = ''"
      >
        {{ formError }}
      </NAlert>

      <div v-if="!hasLoaded">
        <NButton v-if="target" @click="goBack">取消</NButton>
        <NButton v-if="!loading" @click="loadRule">重新读取规则</NButton>
        <span v-else>正在读取规则…</span>
      </div>
      <AlarmRuleFields
        v-else-if="isAlarm"
        ref="alarmEditor"
        v-model="alarmDraft"
        v-model:name="form.name"
        :locked="deviceLocked"
        :editing="isEdit"
      />
      <NForm v-else label-placement="left" label-width="90" size="small">
        <NFlex>
          <NFormItem label="名称" required class="w-160">
            <NInput v-model:value="form.name" placeholder="例如：高温开风机" />
            <div v-if="fieldErrors.name" class="field-error">{{ fieldErrors.name }}</div>
          </NFormItem>
          <NFormItem label="类型" class="w-160">
            <NSelect
              v-model:value="form.kind"
              :options="kindOptions"
              :disabled="isEdit || !!target"
              @update:value="(value: RuleKind) => (form.kind = value)"
            />
          </NFormItem>
          <NFormItem label="启用" class="w-100">
            <NSwitch :value="form.enabled" @update:value="toggleEnabled" />
          </NFormItem>
        </NFlex>

        <NFormItem v-if="form.kind !== 'scene'" label="如果" class="w-100%">
          <div class="w-100%">
            <div v-for="(group, index) in form.groups" :key="index" class="group">
              <div class="group__head">
                <NTag size="small" :bordered="false" type="info">条件组 {{ index + 1 }}</NTag>
                <span class="hint">组内条件同时满足；组与组之间满足任一组即可</span>
                <NButton v-if="form.groups.length > 1" text type="error" size="tiny" @click="removeGroup(index)">
                  删除本组
                </NButton>
              </div>
              <ConditionEditor
                v-model="group.conditions"
                :field-errors="fieldErrors"
                :path-prefix="`definition.trigger.groups[${index}].conditions`"
                :device-locked="deviceLocked"
              />
            </div>
            <NButton dashed size="small" @click="addGroup">加一组条件（或者）</NButton>
          </div>
        </NFormItem>

        <NFormItem v-if="form.kind !== 'scene'" label="持续时间" :required="isAlarm" class="w-100%">
          <div class="w-100%">
            <NFlex align="center">
              <NInput v-model:value="form.holdFor" placeholder="例如 5m；留空表示条件一满足就执行" class="w-220px" />
              <span class="hint">
                条件要连续满足这么久才执行。0 或留空表示立刻执行；{{
                  isAlarm ? '告警建议至少 1 分钟，避免临界值抖动' : '可以填 30s、5m、1h'
                }}
              </span>
            </NFlex>
            <div v-if="fieldErrors['definition.trigger.for']" class="field-error">
              {{ fieldErrors['definition.trigger.for'] }}
            </div>
          </div>
        </NFormItem>

        <NDivider dashed />

        <NFormItem label="就执行" class="w-100%">
          <StepEditor
            v-model="form.steps"
            :field-errors="fieldErrors"
            path-prefix="definition.steps"
            :allow-scene="form.kind === 'scene'"
            :alarm-policy-options="alarmOptions"
          />
        </NFormItem>

        <NDivider dashed />

        <NCollapse>
          <NCollapseItem title="高级：执行方式、目标范围、数据新鲜度" name="advanced">
            <NFormItem label="重复触发">
              <NFlex align="center">
                <NSelect v-model:value="form.mode" :options="modeOptions" class="w-320px" />
                <span class="hint">同一条规则还在执行时又满足了条件，按这里处理</span>
              </NFlex>
            </NFormItem>

            <NFormItem v-if="form.kind !== 'scene'" label="触发设备范围">
              <div class="w-100%">
                <NFlex align="center">
                  <NInput
                    :value="form.triggerDeviceIDs.join(',')"
                    placeholder="触发设备 ID，多个用逗号分隔"
                    :disabled="deviceLocked"
                    class="w-360px"
                    @update:value="
                      (value: string) =>
                        (form.triggerDeviceIDs = value
                          .split(',')
                          .map(item => item.trim())
                          .filter(Boolean))
                    "
                  />
                  <NInput
                    :value="form.triggerDeviceConfigIDs.join(',')"
                    placeholder="触发设备模板 ID，多个用逗号分隔"
                    :disabled="deviceLocked"
                    class="w-360px"
                    @update:value="
                      (value: string) =>
                        (form.triggerDeviceConfigIDs = value
                          .split(',')
                          .map(item => item.trim())
                          .filter(Boolean))
                    "
                  />
                </NFlex>
                <span class="hint">留空时按条件匹配当前租户的设备；填写后仅这些设备可触发。</span>
              </div>
            </NFormItem>

            <NFormItem label="动作目标设备">
              <div class="w-100%">
                <NFlex align="center">
                  <NInput
                    :value="form.deviceIDs.join(',')"
                    placeholder="设备 ID，多个用逗号分隔"
                    class="w-360px"
                    @update:value="
                      (value: string) =>
                        (form.deviceIDs = value
                          .split(',')
                          .map(item => item.trim())
                          .filter(Boolean))
                    "
                  />
                  <NInput
                    :value="form.deviceConfigIDs.join(',')"
                    placeholder="设备模板 ID（按模板批量）"
                    class="w-300px"
                    @update:value="
                      (value: string) =>
                        (form.deviceConfigIDs = value
                          .split(',')
                          .map(item => item.trim())
                          .filter(Boolean))
                    "
                  />
                </NFlex>
                <NFlex align="center" class="mt-2">
                  <NInput
                    :value="form.areaIDs.join(',')"
                    placeholder="区域 ID（区域里以后新增的设备也会纳入）"
                    class="w-360px"
                    @update:value="
                      (value: string) =>
                        (form.areaIDs = value
                          .split(',')
                          .map(item => item.trim())
                          .filter(Boolean))
                    "
                  />
                  <NInput
                    :value="form.labels.join(',')"
                    placeholder="设备标签"
                    class="w-240px"
                    @update:value="
                      (value: string) =>
                        (form.labels = value
                          .split(',')
                          .map(item => item.trim())
                          .filter(Boolean))
                    "
                  />
                  <NSelect
                    v-model:value="form.labelMatch"
                    :options="[
                      { label: '同时满足所有标签', value: 'and' },
                      { label: '满足任一标签', value: 'or' }
                    ]"
                    class="w-180px"
                  />
                </NFlex>
                <NFlex align="center" class="mt-2">
                  <span class="hint">一次最多影响</span>
                  <NInputNumber v-model:value="form.maxTargets" :min="1" :max="5000" class="w-120px" />
                  <span class="hint">台设备，超出会被服务端拒绝，避免误操作全场</span>
                </NFlex>
              </div>
            </NFormItem>

            <NFormItem label="数据新鲜度">
              <NFlex align="center">
                <span class="hint">读数最多</span>
                <NInput v-model:value="form.maxAge" class="w-100px" />
                <span class="hint">秒内有效；两次上报间隔超过</span>
                <NInput v-model:value="form.maxGap" class="w-100px" />
                <span class="hint">就按“没有数据”处理，而不是当作条件不成立</span>
              </NFlex>
            </NFormItem>
          </NCollapseItem>
        </NCollapse>
      </NForm>

      <NDivider v-if="!isAlarm && hasLoaded" />

      <div v-if="!isAlarm && hasLoaded" class="summary">
        <span class="summary__label">保存后它会这样做</span>
        <span class="summary__text">{{ summary }}</span>
      </div>

      <AutomationFooter
        v-if="isAlarm && hasLoaded"
        :enabled="form.enabled"
        :editing="isEdit"
        subject="告警规则"
        :saving="saving"
        :save-label="target?.scope === 'device' && !isEdit ? '保存并绑定' : '保存规则'"
        @enabled="requestAlarmEnabled"
        @save="save"
      >
        <template #error>
          <span v-if="formError" role="alert" class="alarm-action-error">{{ formError }}</span>
        </template>
        <NFlex v-if="isEdit" align="center">
          启用
          <NSwitch :value="form.enabled" @update:value="requestAlarmEnabled" />
        </NFlex>
        <NButton :disabled="saving" @click="goBack">取消</NButton>
        <NButton v-if="isEdit" @click="simulateVisible = true">试运行</NButton>
      </AutomationFooter>
      <NFlex v-else-if="hasLoaded" justify="center" :size="12" class="mt-4">
        <NButton :disabled="!isEdit" @click="simulateVisible = true">试运行（不会真的执行）</NButton>
        <NButton type="primary" :loading="saving" @click="save">保存</NButton>
        <NButton quaternary @click="goBack">返回</NButton>
      </NFlex>
    </NCard>

    <SimulateDrawer v-if="isEdit" v-model:visible="simulateVisible" :rule-id="ruleId" :rule-name="form.name" />

    <NModal
      v-model:show="impactVisible"
      preset="card"
      :style="{ width: '640px' }"
      :bordered="false"
      title="这次改动会影响这些设备"
    >
      <template v-if="impact">
        <NSpace vertical :size="8">
          <div>
            共
            <strong>{{ impact.scope.deviceCount }}</strong>
            台设备会按新规则执行。
          </div>
          <div v-if="impact.scope.truncated" class="hint">仅显示前 50 台设备。</div>
          <NSpace :size="6">
            <NTag v-for="id in (impact.scope.deviceIds ?? []).slice(0, 50)" :key="id" size="small" :bordered="false">
              {{ isAlarm ? alarmEditor?.names[id] || '受影响设备' : id }}
            </NTag>
          </NSpace>
          <NAlert v-if="impact.bindingIssues?.length" type="warning" :bordered="false">
            <div v-for="(issue, index) in impact.bindingIssues" :key="index">{{ issue.message }}</div>
          </NAlert>
        </NSpace>
      </template>
      <template #footer>
        <NFlex justify="end" :size="8">
          <NButton @click="impactVisible = false">返回修改</NButton>
          <NButton
            type="primary"
            :loading="saving"
            :disabled="Boolean(impact?.bindingIssues?.length)"
            @click="confirmImpact"
          >
            确认保存
          </NButton>
        </NFlex>
      </template>
    </NModal>
  </div>
</template>

<style scoped>
.alarm-action-error {
  align-self: center;
  margin-inline-end: auto;
  color: var(--n-text-color-error, #b42318);
}
@media (max-width: 700px) {
  .alarm-action-error {
    flex-basis: 100%;
  }
}
.group {
  padding: 10px 12px;
  border: 1px solid var(--border-color);
  border-radius: 8px;
  margin-bottom: 10px;
}

.group__head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
}

.hint {
  color: var(--text-color-3);
  font-size: 12px;
}

.field-error {
  margin-top: 4px;
  color: rgb(220 38 38);
  font-size: 12px;
}

.summary {
  padding: 12px 14px;
  border-radius: 8px;
  background: var(--body-color);
  line-height: 1.7;
}

.summary__label {
  display: block;
  margin-bottom: 4px;
  color: var(--text-color-3);
  font-size: 12px;
}

.summary__text {
  color: var(--text-color);
  font-size: 14px;
}
</style>
