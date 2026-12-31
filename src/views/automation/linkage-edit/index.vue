<script setup lang="ts">
import { useRuleNotifications } from '@/views/notification-live/rule-notification'
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import type { FormInst } from 'naive-ui'
import AutomationFields from '../modules/automation-fields.vue'
import AutomationFooter from '../modules/automation-footer.vue'
import ConditionRow from '../modules/condition-row.vue'
import { NButton, NCheckbox, NFlex, NCard, useDialog } from 'naive-ui'
import moment from 'moment'
import { linkageWarning, submitLinkage } from '@tp/scene-automation/linkage'
import { serializeConditions, restoreConditions } from '@tp/scene-automation/conditions'
import {
  collectActionGroups,
  groupActions,
  recoveryOperator,
  recoveryHint,
  recoveryError,
  splitBetweenBounds
} from '@tp/scene-automation/form-mapping'
import EditAction from '@/views/automation/linkage-edit/modules/edit-action.vue'
import EditPremise from '@/views/automation/linkage-edit/modules/edit-premise.vue'
import { sceneAutomationsAdd, sceneAutomationsEdit, sceneAutomationsInfo } from '@/service/api/automation-native'
// import { useRouterPush } from '@/hooks/common/router';
import { $t } from '@/locales'
// import {useRouteStore} from "@/store/modules/route";
import { useTabStore } from '@/store/modules/tab'

// const { routerBack } = useRouterPush();
const dialog = useDialog()
const route = useRoute()
const router = useRouter()
const backType = ref(route.query.backType || '')
const configFormRules = ref({
  name: {
    required: true,
    message: $t('generate.enter-scene-linkage-name'),
    trigger: 'blur'
  },
  description: {
    required: false,
    message: $t('generate.sceneLinkDesc'),
    trigger: 'blur'
  },
  trigger_condition_groups: {
    required: true,
    message: $t('generate.addExecutionConditions')
  },
  actions: {
    required: true,
    message: $t('generate.addExecutionAction')
  }
})
const configFormRef = ref<HTMLElement & FormInst>()
const configForm = ref<any>(defaultConfigForm())

const configId = ref(route.query.id || '')
const propsData = ref({
  device_id: route.query.device_id || '',
  device_config_id: route.query.device_config_id || ''
})

function defaultConfigForm() {
  return {
    id: '',
    name: null,
    description: null,
    enabled: 'N',
    trigger_condition_groups: [],
    actions: []
  }
}
const tabStore = useTabStore()
const editPremise = ref()
const editAction = ref()
const rows = computed(() => editPremise.value?.ifGroupsData() || [])
const first = computed(() => rows.value[0]?.[0])
const actions = computed(() =>
  (editAction.value?.actionGroupsReturn() || []).map((a: any) => ({ action_type: a.actionType }))
)
const recoveryField = computed(() => first.value && editPremise.value?.triggerField?.(first.value))
const reverse = computed(() => recoveryOperator(rows.value, actions.value))
const optedIn = ref<boolean>()
const recovering = computed(() => optedIn.value ?? (!configId.value && !!reverse.value))
const customValue = ref<string>()
const threshold = computed({
  get: () => customValue.value ?? String(first.value?.trigger_value ?? ''),
  set: (v: string | null) => {
    customValue.value = v ?? ''
  }
})
const saving = ref(false)
const submitData = async () => {
  if (saving.value) return
  saving.value = true
  try {
    await prepareSave()
  } finally {
    saving.value = false
  }
}
const prepareNotifications = useRuleNotifications()
const prepareSave = async () => {
  // 处理条件的数据保存
  configForm.value.trigger_condition_groups = handleIfData()
  // 处理动作数据保存
  configForm.value.actions = handleActionData()

  configForm.value.recoveryValue = recovering.value ? threshold.value : undefined
  const error = recoveryError(configForm.value)
  if (error) return window.$message?.error(error)
  const warning = linkageWarning(configForm.value)
  if (warning) {
    window.$message?.error($t(warning))
    return
  }
  await submitLinkage({
    dialog, text: $t,
    form: () => configForm.value,
    failed: message => window.$message?.error(message),
    async validate() {
      await configFormRef?.value?.validate()
      await editPremise.value.premiseFormRefReturn()?.validate()
      await editAction.value.actionFormRefReturn()?.validate()
    },
    async prepare() {
      await prepareNotifications(configForm.value.name || '')
      configForm.value.actions = handleActionData()
    },
    save: () => configId.value ? sceneAutomationsEdit(configForm.value) : sceneAutomationsAdd(configForm.value),
    async saved() {
      await tabStore.removeTab(route.path)
      if (backType.value === 'device') {
        router.replace({ path: '/device/details', query: { d_id: propsData.value.device_id } })
      } else if (backType.value === 'config') {
        router.replace({
          path: '/device/template/detail',
          query: { id: propsData.value.device_config_id }
        })
      } else {
        router.replace({ path: '/automation/scene-linkage' })
      }
    }
  })
}

const conditionsType = ref(null as any)
const conditionChose = (data: any) => {
  if (data) {
    conditionsType.value = data
  }
}
const automationsInfo = ref(null as any)
const conditionData = ref([] as any)
const actionData = ref([] as any)

const getSceneAutomationsInfo = async () => {
  const res = await sceneAutomationsInfo(String(configId.value))
  if (res.data) {
    automationsInfo.value = res.data
    configForm.value = res.data
    optedIn.value = configForm.value.recoveryValue !== undefined
    customValue.value = configForm.value.recoveryValue
    // 条件数据回显
    conditionData.value = echoIfData(automationsInfo.value.trigger_condition_groups || [])
    // 动作数据回显
    actionData.value = groupActions(automationsInfo.value.actions)
  }
}

// 提交时处理条件数据
const handleIfData = () => {
  if (!editPremise.value) {
    console.error('EditPremise component ref is not available yet.')
    return [] // Return empty array if the ref is not ready
  }
  return serializeConditions(editPremise.value.ifGroupsData(), moment)
}

const handleActionData = () => collectActionGroups(editAction.value?.actionGroupsReturn() ?? [])

// 回显时处理条件数据
const echoIfData = (ifData: any) => restoreConditions(ifData, moment, splitBetweenBounds)

if (configId.value) {
  // eslint-disable-next-line no-unused-expressions
  typeof configId.value === 'string' ? (configForm.value.id = configId.value) : ''
  getSceneAutomationsInfo()
}
</script>

<template>
  <div class="linkage-edit">
    <NCard
      :bordered="false"
      :title="(configId ? $t('common.edit') : $t('generate.create')) + $t('route.automation_scene-linkage')"
    >
      <NForm
        ref="configFormRef"
        :model="configForm"
        :rules="configFormRules"
        label-placement="left"
        label-width="80"
        size="small"
      >
        <AutomationFields
          v-model:name="configForm.name"
          v-model:description="configForm.description"
          :placeholder="$t('generate.enter-scene-linkage-name')"
        >
          <template #conditions>
            <EditPremise
              ref="editPremise"
              :device_id="propsData.device_id"
              :device_config_id="propsData.device_config_id"
              :condition-data="conditionData"
              @condition-chose="conditionChose"
            />
          </template>
          <EditAction ref="editAction" :conditions-type="conditionsType" :action-data="actionData" />
        </AutomationFields>
        <div v-if="recovering || actions.some((a: any) => a.action_type === '30')" class="ml-20 mt-3">
          <NCheckbox
            :checked="recovering"
            :disabled="configForm.unsupportedRecovery || (!reverse && !recovering)"
            @update:checked="v => (optedIn = v)"
          >
            自动恢复告警
          </NCheckbox>
          <div v-if="configForm.unsupportedRecovery">已有恢复条件超出本页支持范围，无法安全保存。</div>
          <div v-else-if="!reverse">{{ recoveryHint }}{{ recovering ? '请调整条件或取消自动恢复。' : '' }}</div>
          <NFlex v-else-if="recovering" align="center" class="mt-2">
            同一设备满足以下条件时恢复
            <ConditionRow
              v-model:value="threshold"
              fixed-comparison
              compare
              :metric="first.trigger_param"
              :operator="reverse"
              :metrics="[{ label: recoveryField?.label || first.trigger_param, value: first.trigger_param }]"
              :operators="editPremise?.determineOptions || []"
              :unit="recoveryField?.unit"
              :choices="[]"
            />
          </NFlex>
        </div>
      </NForm>
      <AutomationFooter
        :editing="!!configId"
        :enabled="configForm.enabled === 'Y'"
        subject="联动"
        :save-label="$t('generate.save-scene-linkage')"
        :saving="saving"
        @enabled="v => (configForm.enabled = v ? 'Y' : 'N')"
        @save="submitData"
      >
        <NButton v-if="!configId" :disabled="saving" @click="router.back()">取消</NButton>
      </AutomationFooter>
    </NCard>
  </div>
</template>

<style scoped></style>
