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
import {
  recoveryOperator,
  recoveryHint,
  recoveryError,
  splitBetweenBounds
} from '@/service/api/automation-legacy-mapping'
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
  const isTimeRangeError = configForm.value.trigger_condition_groups.some((item: any) => {
    return item.every(subItem => {
      return subItem.trigger_conditions_type === '22'
    })
  })
  if (isTimeRangeError) {
    window.$message?.error($t('generate.timeRangeWarning'))
    return
  }

  const isAlarmError =
    configForm.value.trigger_condition_groups.some((item: any) => {
      return item.some(subItem => {
        return ['20', '21'].includes(subItem.trigger_conditions_type)
      })
    }) &&
    configForm.value.actions.some((item: any) => {
      return item.actionType === '30'
    })
  if (isAlarmError) {
    window.$message?.error($t('generate.timeTypeWarning'))
    return
  }
  await configFormRef?.value?.validate()
  await editPremise.value.premiseFormRefReturn()?.validate()
  await editAction.value.actionFormRefReturn()?.validate()
  await new Promise<void>(resolve => {
    let submitting = false
    dialog.warning({
      onAfterLeave: () => {
        if (!submitting) resolve()
      },
      title: $t('common.tip'),
      content: configForm.value.enabled === 'Y' ? '确认保存并启用该联动？' : '确认保存并停用该联动？',
      positiveText: $t('device_template.confirm'),
      negativeText: $t('common.cancel'),
      onPositiveClick: async () => {
        if (submitting) return false
        submitting = true
        try {
          await prepareNotifications(configForm.value.name || '')
        } catch (error) {
          window.$message?.error((error as Error).message)
          resolve()
          return
        }
        try {
          configForm.value.actions = handleActionData()
          if (configId.value) {
            const res = await sceneAutomationsEdit(configForm.value)
            if (!res.error) {
              await tabStore.removeTab(route.path)
              if (backType.value === 'device') {
                router.replace({ path: '/device/details', query: { d_id: propsData.value.device_id } })
              } else if (backType.value === 'config') {
                router.replace({ path: '/device/template/detail', query: { id: propsData.value.device_config_id } })
              } else {
                router.replace({ path: '/automation/scene-linkage' })
              }
            }
          } else {
            const res = await sceneAutomationsAdd(configForm.value)
            if (!res.error) {
              await tabStore.removeTab(route.path)
              if (backType.value === 'device') {
                router.replace({ path: '/device/details', query: { d_id: propsData.value.device_id } })
              } else if (backType.value === 'config') {
                router.replace({ path: '/device/template/detail', query: { id: propsData.value.device_config_id } })
              } else {
                router.replace({ path: '/automation/scene-linkage' })
              }
            }
          }
        } finally {
          resolve()
        }
      }
    })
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
    actionData.value = echoActionData(automationsInfo.value.actions)
  }
}

// 提交时处理条件数据
const handleIfData = () => {
  if (!editPremise.value) {
    console.error('EditPremise component ref is not available yet.')
    return [] // Return empty array if the ref is not ready
  }
  const ifGroupsData = JSON.parse(JSON.stringify(editPremise.value.ifGroupsData()))
  // eslint-disable-next-line array-callback-return
  ifGroupsData.map((ifGroupItem: any) => {
    // eslint-disable-next-line array-callback-return
    ifGroupItem.map((ifItem: any) => {
      // ifItem.expiration_time = moment().format();
      if (ifItem.trigger_conditions_type === '10' || ifItem.trigger_conditions_type === '11') {
        if (ifItem.trigger_param_type === 'event') {
          // Preserve a loaded scalar event comparison when the user edits only the rule name or actions.
          const fields = (ifItem.eventParamConditions || []).filter((condition: any) => condition.field)
          if (!fields.length && ifItem.trigger_operator && !String(ifItem.trigger_value ?? '').startsWith('{')) return
          ifItem.trigger_operator = '='
          ifItem.trigger_value = JSON.stringify({
            match_mode: 'field',
            conditions: fields.map((condition: any) => {
              const operator = condition.operator || '='
              let value = condition.value
              if (operator === 'between') {
                value = [condition.minValue, condition.maxValue]
              } else if (operator === 'in') {
                value = Array.isArray(condition.value)
                  ? condition.value
                  : String(condition.value || '')
                      .split(',')
                      .map(item => item.trim())
                      .filter(Boolean)
              } else if (operator === 'exists') {
                value = condition.value !== false
              }
              return {
                field: condition.field,
                operator,
                value
              }
            })
          })
        } else if (ifItem.trigger_operator === 'between') {
          ifItem.trigger_value = `${ifItem.minValue}-${ifItem.maxValue}`
        }
      }
      if (ifItem.trigger_conditions_type === '22') {
        const offset = ifItem.windowOffset || moment().format('Z')
        const clock = (value: number) => moment(value).format('HH:mm:ss') + offset
        ifItem.trigger_value = [
          ifItem.weekChoseValue.join(''),
          clock(ifItem.startTimeValue),
          clock(ifItem.endTimeValue)
        ].join('|')
      }
      if (ifItem.trigger_conditions_type === '20') {
        ifItem.execution_time = moment(ifItem.onceTimeValue).format()
      }
      if (ifItem.trigger_conditions_type === '21') {
        if (ifItem.task_type === 'HOUR') {
          ifItem.params = moment(ifItem.hourTimeValue).format('mm:00Z')
        }
        if (ifItem.task_type === 'DAY') {
          ifItem.params = moment(ifItem.dayTimeValue).format('HH:mm:00Z')
        }
        if (ifItem.task_type === 'WEEK') {
          let params = ''
          // eslint-disable-next-line array-callback-return
          ifItem.weekChoseValue.map((item: any) => {
            params += item
          })
          ifItem.params = `${params}|${moment(ifItem.weekTimeValue).format('HH:mm:00Z')}`
        }
        if (ifItem.task_type === 'MONTH') {
          ifItem.params = `${ifItem.monthChoseValue}T${moment(ifItem.monthTimeValue).format(`HH:mm:00Z`)}`
        }
      }
    })
  })
  return ifGroupsData
}

// 提交时处理动作数据
const handleActionData = () => {
  if (!editAction.value) {
    console.error('EditAction component ref is not available yet.')
    return [] // Return empty array if the ref is not ready
  }
  // 处理动作的数据
  const actionGroupsData = JSON.parse(JSON.stringify(editAction.value.actionGroupsReturn()))
  const actionsData = [] as any
  // eslint-disable-next-line array-callback-return
  actionGroupsData.map((item: any) => {
    if (item.actionType === '1') {
      // eslint-disable-next-line array-callback-return
      item.actionInstructList.map((instructItem: any) => {
        // 如果是c_telemetry/c_attribute,那么action_value示例格式：{"c_telemetry":2}
        // 如果是c_command,那么action_value示例格式：{"method":"switch1","params":{"false":0}}
        if (
          instructItem.action_param_type === 'c_telemetry' ||
          instructItem.action_param_type === 'c_attribute' ||
          instructItem.action_param_type === 'c_command'
        ) {
          instructItem.action_value = instructItem.actionValue
        }
        // 如果是telemetry/attribute，那么 action_value示例格式：{"humidity":2}
        if (instructItem.action_param_type === 'telemetry' || instructItem.action_param_type === 'attributes') {
          const action_value = {}
          action_value[instructItem.action_param] = instructItem.actionValue
          instructItem.action_value = JSON.stringify(action_value)
        }
        // 如果是command/c_command，那么 action_value示例格式:	{"method":"ReSet","params":{"switch":1,"light":"close"}}
        if (instructItem.action_param_type === 'command') {
          const action_value = {
            method: instructItem.action_param,
            params: instructItem.actionValue
          }
          instructItem.action_value = JSON.stringify(action_value)
        }
        actionsData.push(instructItem)
      })
    } else {
      item.action_type = item.actionType
      actionsData.push(item)
    }
  })
  return actionsData
}

// 回显时处理条件数据
const echoIfData = (ifData: any) => {
  // eslint-disable-next-line array-callback-return
  ifData.map((item: any) => {
    // eslint-disable-next-line array-callback-return
    item.map((ifItem: any) => {
      if (ifItem.trigger_conditions_type === '10' || ifItem.trigger_conditions_type === '11') {
        ifItem.ifType = '1'
        if (ifItem.trigger_param_type === 'event') {
          ifItem.eventParamConditions = []
          try {
            const eventMatchConfig = JSON.parse(ifItem.trigger_value || '{}')
            if (eventMatchConfig.match_mode === 'field') {
              ifItem.eventParamConditions = (eventMatchConfig.conditions || []).map((condition: any) => ({
                field: condition.field,
                operator: condition.operator || '=',
                value:
                  condition.operator === 'in' && Array.isArray(condition.value)
                    ? condition.value.join(',')
                    : condition.value,
                minValue:
                  condition.operator === 'between' && Array.isArray(condition.value) ? condition.value[0] : null,
                maxValue: condition.operator === 'between' && Array.isArray(condition.value) ? condition.value[1] : null
              }))
            }
          } catch {
            // 旧版完整 JSON 或空值不按字段级规则回显，保持空条件表示仅按事件名触发。
          }
        } else if (ifItem.trigger_operator === 'between') {
          const [min, max] = splitBetweenBounds(ifItem.trigger_value)
          ifItem.minValue = min
          ifItem.maxValue = max
        }
        ifItem.trigger_param_key = `${ifItem.trigger_param_type}/${ifItem.trigger_param}`
      }
      if (ifItem.trigger_conditions_type === '22') {
        ifItem.ifType = '2'
        const weekChoseValue = ifItem.trigger_value.split('|')[0]
        ifItem.weekChoseValue = weekChoseValue.split('')
        const [, start, end] = ifItem.trigger_value.split('|')
        ifItem.windowOffset = start.slice(8)
        ifItem.startTimeValue = moment(start.slice(0, 8), 'HH:mm:ss').valueOf()
        ifItem.endTimeValue = moment(end.slice(0, 8), 'HH:mm:ss').valueOf()
      }
      if (ifItem.trigger_conditions_type === '20') {
        ifItem.ifType = '2'
        ifItem.onceTimeValue = moment(ifItem.execution_time).valueOf()
      }
      if (ifItem.trigger_conditions_type === '21') {
        ifItem.ifType = '2'
        if (ifItem.task_type === 'HOUR') {
          const hourTimeValue = `${String(moment().format('yyyy-MM-DD HH'))}:${ifItem.params}`
          ifItem.hourTimeValue = moment(hourTimeValue).valueOf()
        }
        if (ifItem.task_type === 'DAY') {
          const dayTimeValue = `${String(moment().format('yyyy-MM-DD'))} ${ifItem.params}`
          ifItem.dayTimeValue = moment(dayTimeValue).valueOf()
        }
        if (ifItem.task_type === 'WEEK') {
          const weekStr = ifItem.params.split('|')[0] || null
          const timStr = ifItem.params.split('|')[1] || null
          ifItem.weekChoseValue = weekStr.split('')
          const weekTimeValue = `${String(moment().format('yyyy-MM-DD'))} ${timStr}`
          ifItem.weekTimeValue = moment(weekTimeValue).valueOf()
        }
        if (ifItem.task_type === 'MONTH') {
          ifItem.monthChoseValue = ifItem.params.split('T')[0] || null
          const monthTimeStr = ifItem.params.split('T')[1] || null
          const monthTimeValue = `${String(moment().format('yyyy-MM-DD'))} ${monthTimeStr}`
          ifItem.monthTimeValue = moment(monthTimeValue).valueOf()
        }
      }
    })
  })
  return ifData
}

// 回显时处理条件数据
const echoActionData = (actionsData: any) => {
  const actionGroupsData = [] as any
  // eslint-disable-next-line array-callback-return
  actionsData.map((item: any) => {
    if (item.action_type === '10' || item.action_type === '11') {
      item.actionParamOptions = []
      const actionValueObj = JSON.parse(item.action_value)
      if (
        item.action_param_type === 'c_telemetry' ||
        item.action_param_type === 'c_attribute' ||
        item.action_param_type === 'c_command'
      ) {
        item.actionValue = item.action_value
      }
      // 如果是telemetry/attribute，那么 action_value示例格式：{"humidity":2}
      if (item.action_param_type === 'telemetry' || item.action_param_type === 'attributes') {
        // item.action_value = JSON.stringify(action_value);
        item.actionValue = actionValueObj[item.action_param]
      }
      // 如果是command/c_command，那么 action_value示例格式:	{"method":"ReSet","params":{"switch":1,"light":"close"}}
      if (item.action_param_type === 'command') {
        item.actionValue = actionValueObj.params
      }
      const previous = actionGroupsData[actionGroupsData.length - 1]
      if (previous?.actionType === '1') previous.actionInstructList.push(item)
      else actionGroupsData.push({ actionType: '1', actionInstructList: [item] })
    } else {
      item.actionType = item.action_type
      actionGroupsData.push(item)
    }
  })

  return actionGroupsData
}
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
