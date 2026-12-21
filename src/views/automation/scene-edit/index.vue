<script setup lang="ts">
import { actionKey, useRuleNotifications } from '@/views/notification-live/rule-notification'
import NotificationActionFields from '@/views/automation/modules/notification-action-fields.vue'
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { NButton, NCard, NFlex, useDialog, useMessage } from 'naive-ui'
import type { FormInst } from 'naive-ui'
import { deviceGroupTree } from '@/service/api'
import { useAlarmOptions } from '@/views/automation/modules/use-alarm-options'
import PopUp from '@/views/alarm/warning-message/components/pop-up.vue'
import {
  deviceConfigAll,
  deviceConfigMetricsMenu,
  deviceListAll,
  deviceMetricsMenu,
  sceneAdd,
  sceneEdit,
  sceneGet,
  sceneInfo
} from '@/service/api/automation-native'
// import { useRouterPush } from '@/hooks/common/router';
import { $t } from '@/locales'
import { useTabStore } from '@/store/modules/tab'
const route = useRoute()
const router = useRouter()
const dialog = useDialog()
// const { routerBack } = useRouterPush();

const configId = ref(route.query.id || '')

// 场景表单实例
const configFormRef = ref<FormInst | null>(null)
// 场景表单数据
const configForm = ref({
  id: '',
  name: '',
  description: '',
  notification_device_ids: [] as string[],
  actions: [] as any
})
const needsNotificationDevices = computed(
  () =>
    configForm.value.actions.some((action: any) => action.actionType === 'notify') &&
    !configForm.value.actions.some((action: any) => action.actionType === '1')
)
// 场景表单规则
const configFormRules = ref({
  name: {
    required: true,
    message: $t('generate.enter-scene-name')
  },
  description: {
    required: false,
    message: $t('generate.enterSceneDesc')
  },
  actionType: {
    required: true,
    message: $t('common.select'),
    trigger: 'change'
  },
  action_type: {
    required: true,
    message: $t('common.select'),
    trigger: 'change'
  },
  action_target: {
    required: true,
    message: $t('common.select'),
    trigger: 'change'
  },
  action_param_type: {
    required: true,
    message: $t('common.select'),
    trigger: 'change'
  },
  action_param: {
    required: true,
    message: $t('common.select'),
    trigger: 'change'
  },
  actionValue: {
    required: true,
    message: $t('common.select')
  }
})
// 下拉选择器加载状态
const loadingSelect = ref(false)

// 下拉菜单使用内容宽度，避免数据源/属性名称被截断
const wideSelectMenuProps = {
  class: 'scene-wide-select-menu'
}

// 动作选项
const actionOptions = ref([
  { label: $t('common.sendNotification'), value: 'notify', disabled: false },
  {
    label: $t('common.operateDevice'),
    value: '1',
    disabled: false
  }
  // {
  //   label: $t('common.activateScene'),
  //   value: '20'
  // },
  // {
  //   label: $t('common.triggerAlarm'),
  //   value: '30'
  // },
  // {
  //   label: $t('common.triggerService'),
  //   value: '40'
  // }
])

// 动作选择action值改变时
const actionChange = (actionGroupItem: any, actionGroupIndex: any, data: any) => {
  // eslint-disable-next-line array-callback-return
  actionOptions.value.map(item => {
    item.disabled = false
  })
  actionGroupItem.actionInstructList = []
  actionGroupItem.action_type = null
  actionGroupItem.action_target = null
  actionGroupItem.action_value = null
  if (data === '1') {
    // eslint-disable-next-line array-callback-return
    actionOptions.value.map(item => {
      if (item.value === '1') {
        item.disabled = true
      }
    })

    addIfGroupsSubItem(actionGroupIndex)
  }
}
// 设备类型选项
const actionTypeOptions = ref([
  {
    label: $t('common.singleDevice'),
    value: '10'
  },
  {
    label: $t('common.singleClassDevice'),
    value: '11'
  }
])

// 选择设备类型
const actionTypeChange = (instructItem: any, data: any) => {
  instructItem.action_target = null
  instructItem.action_param_type = null
  instructItem.action_param = null
  instructItem.action_param_key = null
  instructItem.action_value = null

  if (data === '10') {
    getDevice(null, null)
  } else if (data === '11') {
    getDeviceConfig('')
  }
}

// 设备分组列表
const deviceGroupOptions = ref([] as any)
// 获取设备分组
const getGroup = async () => {
  deviceGroupOptions.value = []
  const res = await deviceGroupTree({})
  // 新装环境没有分组时接口返回 data:null，这里不兜住会整页抛异常，
  // 「添加执行动作」就再也点不开了。
  // eslint-disable-next-line array-callback-return
  ;(res.data || []).map((item: any) => {
    deviceGroupOptions.value.push(item.group)
  })
}

// 设备列表
const deviceOptions = ref([] as any)
const queryDevice = ref({
  group_id: null,
  device_name: null,
  bind_config: 0
})

// 获取设备列表
const getDevice = async (groupId: any, name: any) => {
  queryDevice.value.group_id = groupId || null
  queryDevice.value.device_name = name || null
  const res = await deviceListAll(queryDevice.value)
  deviceOptions.value = res.data || []
}

const queryDeviceName = ref([] as any)
const handleFocus = (ifIndex: any) => {
  queryDeviceName.value[ifIndex].focus()
}

// 设备配置列表
const deviceConfigOption = ref<{ id: string; name: string }[]>([])
// 设备配置列表查询条件
const queryDeviceConfig = ref({
  device_config_name: ''
})
// 获取设备配置列表
const getDeviceConfig = async (name: any) => {
  queryDeviceConfig.value.device_config_name = name || ''
  const res = await deviceConfigAll(queryDeviceConfig.value)
  deviceConfigOption.value = res.data || []
}

// 选择动作目标
const actionTargetChange = (instructItem: any) => {
  instructItem.action_param_type = null
  instructItem.action_param = null
  instructItem.actionValue = null
  instructItem.actionParamOptionsData = []
  instructItem.actionParamTypeOptions = []
  instructItem.actionParamOptions = []
  actionParamShow(instructItem)
}

// 下拉获取的动作标识符
const actionParamShow = async (instructItem: any) => {
  let res = null as any
  if (instructItem.action_type === '10') {
    res = await deviceMetricsMenu({ device_id: instructItem.action_target })
  } else if (instructItem.action_type === '11') {
    res = await deviceConfigMetricsMenu({
      device_config_id: instructItem.action_target
    })
  }
  // eslint-disable-next-line array-callback-return
  if (res?.data) {
    // eslint-disable-next-line array-callback-return
    res.data.map((item: any) => {
      item.value = item.data_source_type
      item.label = `${item.label ? `(${item.label})` : ''}${item.data_source_type}`

      // eslint-disable-next-line array-callback-return
      item.options.map((subItem: any) => {
        subItem.value = subItem.key
        subItem.label = `${subItem.key}${subItem.label ? `(${subItem.label})` : ''}`
      })
    })
    // eslint-disable-next-line require-atomic-updates
    instructItem.actionParamOptionsData = res.data
    // eslint-disable-next-line require-atomic-updates
    instructItem.actionParamTypeOptions = res.data.map((item: any) => {
      return {
        label: item.label,
        value: item.value
      }
    })
    if (instructItem.action_param_type) {
      instructItem.actionParamOptions =
        instructItem.actionParamOptionsData.find(item => item.data_source_type === instructItem.action_param_type)
          ?.options || []
      if (
        instructItem.action_param_type === 'c_attribute' ||
        instructItem.action_param_type === 'c_telemetry' ||
        instructItem.action_param_type === 'c_command'
      ) {
        instructItem.showSubSelect = false
      } else {
        instructItem.showSubSelect = true
      }
    }
    if (instructItem.action_param && instructItem.actionParamOptions.length > 0) {
      instructItem.actionParamData =
        instructItem.actionParamOptions.find(item => item.key === instructItem.action_param) || null
      if (instructItem.actionParamData?.data_type) {
        instructItem.actionParamData.data_type = instructItem?.actionParamData?.data_type?.toLowerCase()
      }
    }
  }
}
const placeholderMap = {
  telemetry: '20',
  attributes: 'on-line',
  command: '{"param1":1}',
  c_telemetry: '{"switch":1,"switch1":0}',
  c_attribute: '{"addr":1,"port":0}',
  c_command: '{"method":"switch1","params":{"false":0}}',
  event: '{"identify":"alarm","params":{}}'
}
// 选择设备属性类型
const actionParamTypeChange = (instructItem: any, data: any) => {
  instructItem.action_param = null
  instructItem.actionParamData = null
  instructItem.actionParamOptions =
    instructItem.actionParamOptionsData.find(item => item.data_source_type === data)?.options || []
  instructItem.placeholder = placeholderMap[data]
  instructItem.actionValue = null
  if (
    instructItem.action_param_type === 'c_attribute' ||
    instructItem.action_param_type === 'c_telemetry' ||
    instructItem.action_param_type === 'c_command'
  ) {
    instructItem.showSubSelect = false
  } else {
    instructItem.showSubSelect = true
  }
}
// 选择动作标识符
const actionParamChange = (instructItem: any, data: any) => {
  instructItem.actionValue = null
  instructItem.actionParamData = instructItem.actionParamOptions.find(item => item.key === data) || null
  if (instructItem.actionParamData?.data_type) {
    instructItem.actionParamData.data_type = instructItem?.actionParamData?.data_type?.toLowerCase()
  }
}
const message = useMessage()
// 动作值标识
const actionValueChange = (instructItem: any) => {
  if (
    instructItem.action_param_type === 'command' ||
    instructItem.action_param_type === 'c_attribute' ||
    instructItem.action_param_type === 'c_telemetry' ||
    instructItem.action_param_type === 'c_command'
  ) {
    try {
      JSON.parse(instructItem.actionValue)
      if (typeof JSON.parse(instructItem.actionValue) === 'object') {
        instructItem.inputFeedback = ''
        instructItem.inputValidationStatus = undefined
      } else {
        message.error($t('common.enterJson'))
        instructItem.inputValidationStatus = 'error'
      }
    } catch (e) {
      message.error($t('common.enterJson'))
      // instructItem.inputFeedback=$t('common.enterJson')
      instructItem.inputValidationStatus = 'error'
    }
  }
}
// // 选择动作标识符
// const actionParamChange = (instructItem: any, pathValues: any) => {
//   instructItem.action_param_type = pathValues[0].value;
//   instructItem.action_param = pathValues[1].key;
//   // instructItem.action_param_type = pathValues[0].value;
//   instructItem.action_value = null;
// };

// 场景列表
const sceneList = ref([])
// 场景查询条件
const queryScene = ref({
  page: 1,
  page_size: 10,
  name: ''
})
// 获取场景列表
const getSceneList = async (name: string) => {
  queryScene.value.name = name || ''
  loadingSelect.value = true
  const res = await sceneGet(queryScene.value)
  if (res.error || !res.data) {
    loadingSelect.value = false
    return
  }
  sceneList.value = res.data.list
  loadingSelect.value = false
}

const { popUpVisible, openAlarm, onCreated, newEdit, nativeAlarm, alarmLoading, getAlarmList, alarmOptions } =
  useAlarmOptions()

// 操作设备类型的数据Item
const instructListItem = ref({
  action_target: null, //  动作目标id  设备id、设备配置id，场景id、告警id
  action_type: null, // 动作标识符类型
  action_param_type: null, // 动作标识符类型
  action_param: null, // 动作标识符类型
  action_param_key: null,
  action_value: null, // 参数值
  deviceGroupId: null, // 设备分组ID
  actionParamOptions: [], // 动作标识属性下拉列表数据选项
  actionParamOptionsData: [], // 动作标识菜单下拉列表数据选项
  actionParamTypeOptions: [] // 动作标识类型下拉列表
})

// interface ActionInstructItem {
//   action_target: string;
//   action_type: string;
//   action_param_type: string;
//   action_param: string; // 动作标识符类型
//   action_value: string; // 参数值
//   deviceGroupId: string;
//   actionParamType: object | any;
// }

// 动作数组的item
const actionItem = ref({
  actionType: null,
  action_type: null, // 动作类型后端
  action_target: null, // 动作目标id   设备id、设备配置id，场景id、告警id
  actionInstructList: []
})
// interface ActionItem {
//   actionType: string;
//   action_type: string;
//   action_target: string;
//   actionInstructList: Array<ActionInstructItem>;
// }

// 动作数组的值
// let actionGroups: Array<ActionItem> = reactive([] as any);

// 新增一个动作组
const addActionGroupItem = async () => {
  if (configForm.value.actions.length !== 0) {
    await configFormRef.value?.validate()
  }
  const actionItemData = JSON.parse(JSON.stringify(actionItem.value))
  // actionItemData.actionInstructList.push(JSON.parse(JSON.stringify(instructListItem.value)));
  configForm.value.actions.push(actionItemData)
}
// 删除一个动作组
const deleteActionGroupItem = (actionGroupIndex: any) => {
  configForm.value.actions.splice(actionGroupIndex, 1)
}

// 给某个动作组中增加指令
const addIfGroupsSubItem = async (actionGroupIndex: any) => {
  // if (configForm.value.actions[actionGroupIndex].actionInstructList.length != 0) {
  //   await configFormRef.value?.validate();
  // }
  configForm.value.actions[actionGroupIndex].actionInstructList.push(JSON.parse(JSON.stringify(instructListItem.value)))
}
// 删除某个动作组中的某个指令
const deleteIfGroupsSubItem = (actionGroupIndex: any, ifIndex: any) => {
  configForm.value.actions[actionGroupIndex].actionInstructList.splice(ifIndex, 1)
}

const tabStore = useTabStore()
// 表单提交
const prepareNotifications = useRuleNotifications()
const collectActions = () =>
  configForm.value.actions.flatMap((item: any) => {
    if (item.actionType === '1') {
      return item.actionInstructList.map((instructItem: any) => {
        const actionItem = { ...instructItem }
        // 如果是c_telemetry/c_attribute,那么action_value示例格式：{"c_telemetry":2}
        // 如果是c_command,那么action_value示例格式：{"method":"switch1","params":{"false":0}}
        if (
          actionItem.action_param_type === 'c_telemetry' ||
          actionItem.action_param_type === 'c_attribute' ||
          actionItem.action_param_type === 'c_command'
        ) {
          actionItem.action_value = actionItem.actionValue
        }
        // 如果是telemetry/attribute，那么 action_value示例格式：{"humidity":2}
        if (actionItem.action_param_type === 'telemetry' || actionItem.action_param_type === 'attributes') {
          const action_value = {}
          action_value[actionItem.action_param] = actionItem.actionValue
          actionItem.action_value = JSON.stringify(action_value)
        }
        // 如果是command/c_command，那么 action_value示例格式:	{"method":"ReSet","params":{"switch":1,"light":"close"}}
        if (actionItem.action_param_type === 'command') {
          const action_value = {
            method: actionItem.action_param,
            params: JSON.stringify(JSON.parse(actionItem.actionValue))
          }
          actionItem.action_value = JSON.stringify(action_value)
        }
        return actionItem
      })
    }
    return [{ ...item, action_type: item.actionType }]
  })

const submitData = async () => {
  await configFormRef.value?.validate()
  dialog.warning({
    title: $t('common.tip'),
    content: $t('common.saveSceneInfo'),
    positiveText: $t('device_template.confirm'),
    negativeText: $t('common.cancel'),
    onPositiveClick: async () => {
      try {
        await prepareNotifications(configForm.value.name)
      } catch (error) {
        window.$message?.error((error as Error).message)
        return
      }
      const configFormData = JSON.parse(JSON.stringify(configForm.value))
      configFormData.actions = collectActions()
      if (configId.value) {
        const res = await sceneEdit(configFormData)
        if (!res.error) {
          await tabStore.removeTab(route.path)
          router.replace({ path: '/automation/scene-manage' })
        }
      } else {
        const res = await sceneAdd(configFormData)
        if (!res.error) {
          await tabStore.removeTab(route.path)
          router.replace({ path: '/automation/scene-manage' })
        }
      }
    }
  })
}

const getSceneInfo = async () => {
  const res = await sceneInfo(String(configId.value))
  if (res.error || !res.data) return
  configForm.value = { ...configForm.value, ...res.data.info }
  configForm.value.actions = res.data.actions
  dataEcho(configForm.value.actions)
}

// 处理页面回去回显
const dataEcho = actionsData => {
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
      item.actionParamOptions = []
      actionParamShow(item)
      const previous = actionGroupsData[actionGroupsData.length - 1]
      if (previous?.actionType === '1') previous.actionInstructList.push(item)
      else actionGroupsData.push({ actionType: '1', actionInstructList: [item] })
    } else {
      item.actionType = item.action_type
      actionGroupsData.push(item)
    }
  })

  configForm.value.actions = actionGroupsData
}

onMounted(() => {
  getGroup()
  getDevice(null, null)
  getAlarmList('')
  getSceneList('')
  getDeviceConfig('')
  if (configId.value) {
    // eslint-disable-next-line no-unused-expressions
    typeof configId.value === 'string' ? (configForm.value.id = configId.value) : ''
    getSceneInfo()
  } else {
    addActionGroupItem()
  }
})
</script>

<template>
  <div class="scene-edit">
    <NCard :bordered="false" :title="`${configId ? $t('card.editScene') : $t('card.addScene')}`">
      <NForm
        ref="configFormRef"
        :model="configForm"
        :rules="configFormRules"
        label-placement="left"
        label-width="100"
        size="small"
      >
        <NFormItem :label="$t('generate.labelName')" path="name" class="w-150">
          <NInput v-model:value="configForm.name" :placeholder="$t('generate.enterSceneName')" />
        </NFormItem>
        <NFormItem :label="$t('generate.description')" path="description" class="w-150">
          <NInput
            v-model:value="configForm.description"
            type="textarea"
            :placeholder="$t('generate.enter-description')"
            rows="1"
          />
        </NFormItem>
        <NFormItem
          v-if="needsNotificationDevices"
          :label="$t('common.notificationDeviceScope')"
          path="notification_device_ids"
          :rule="{ type: 'array', required: true, min: 1, message: $t('generate.select-device'), trigger: 'change' }"
        >
          <NSelect
            v-model:value="configForm.notification_device_ids"
            :options="deviceOptions"
            multiple
            remote
            filterable
            value-field="id"
            label-field="name"
            class="max-w-100"
            :loading="loadingSelect"
            @search="name => getDevice(null, name)"
          />
        </NFormItem>
        <NFormItem :label="$t('generate.action')" required class="w-100%" :show-feedback="false">
          <NFlex vertical class="scene-actions mt-1 w-100%">
            <NFlex
              v-for="(actionGroupItem, actionGroupIndex) in configForm.actions"
              :key="actionKey(actionGroupItem)"
              class="action-group mt-1 w-100%"
            >
              <NFormItem
                :show-label="false"
                :show-feedback="false"
                :path="`actions[${actionGroupIndex}].actionType`"
                :rule="configFormRules.actionType"
                class="action-group__type max-w-30 w-full"
              >
                <NSelect
                  v-model:value="actionGroupItem.actionType"
                  :options="actionOptions"
                  :placeholder="$t('common.select')"
                  :consistent-menu-width="false"
                  :menu-props="wideSelectMenuProps"
                  @update:value="data => actionChange(actionGroupItem, actionGroupIndex, data)"
                />
              </NFormItem>
              <template v-if="actionGroupItem.actionType === '1'">
                <!--          执行动作是操作设备->添加指令--->
                <NCard class="action-instruction-card flex-1">
                  <div class="action-instruction-card__header">
                    <div>
                      <div class="action-instruction-card__title">{{ $t('common.operateDevice') }}</div>
                      <div class="action-instruction-card__hint">{{ $t('generate.scene-action-hint') }}</div>
                    </div>
                  </div>
                  <NFlex
                    v-for="(instructItem, instructIndex) in actionGroupItem.actionInstructList"
                    :key="instructIndex"
                    class="action-instruction mb-2"
                  >
                    <NFormItem
                      :show-label="false"
                      :show-feedback="false"
                      :path="`actions[${actionGroupIndex}].actionInstructList[${instructIndex}].action_type`"
                      :rule="configFormRules.action_type"
                      class="max-w-30 w-full"
                    >
                      <NSelect
                        v-model:value="instructItem.action_type"
                        :options="actionTypeOptions"
                        :placeholder="$t('common.select')"
                        :consistent-menu-width="false"
                        :menu-props="wideSelectMenuProps"
                        @update:value="data => actionTypeChange(instructItem, data)"
                      />
                    </NFormItem>
                    <template v-if="instructItem.action_type === '10'">
                      <NFormItem
                        :show-label="false"
                        :show-feedback="false"
                        :path="`actions[${actionGroupIndex}].actionInstructList[${instructIndex}].action_target`"
                        :rule="configFormRules.action_target"
                        class="max-w-40 w-full"
                      >
                        <NSelect
                          v-model:value="instructItem.action_target"
                          :options="deviceOptions"
                          value-field="id"
                          label-field="name"
                          :consistent-menu-width="false"
                          :menu-props="wideSelectMenuProps"
                          :loading="loadingSelect"
                          :placeholder="$t('generate.select-device')"
                          @update:value="() => actionTargetChange(instructItem)"
                        >
                          <template #header>
                            <NFlex align="center" class="w-500px">
                              {{ $t('generate.group') }}
                              <n-select
                                v-model:value="queryDevice.group_id"
                                :options="deviceGroupOptions"
                                label-field="name"
                                value-field="id"
                                class="max-w-40"
                                clearable
                                @update:value="data => getDevice(data, queryDevice.device_name)"
                              />
                              <NInput
                                ref="queryDeviceName"
                                v-model:value="queryDevice.device_name"
                                class="flex-1"
                                clearable
                                autofocus
                                @click="handleFocus(instructIndex)"
                              ></NInput>
                              <NButton
                                type="primary"
                                @click.stop="getDevice(queryDevice.group_id, queryDevice.device_name)"
                              >
                                {{ $t('common.search') }}
                              </NButton>
                            </NFlex>
                          </template>
                        </NSelect>
                      </NFormItem>
                    </template>
                    <template v-if="instructItem.action_type === '11'">
                      <NFormItem
                        :show-label="false"
                        :show-feedback="false"
                        :path="`actions[${actionGroupIndex}].actionInstructList[${instructIndex}].action_target`"
                        :rule="configFormRules.action_target"
                        class="max-w-40 w-full"
                      >
                        <NSelect
                          v-model:value="instructItem.action_target"
                          :options="deviceConfigOption"
                          label-field="name"
                          value-field="id"
                          :placeholder="$t('common.select')"
                          :consistent-menu-width="false"
                          :menu-props="wideSelectMenuProps"
                          remote
                          filterable
                          @search="getDeviceConfig"
                          @update:value="() => actionTargetChange(instructItem)"
                        />
                      </NFormItem>
                    </template>
                    <template v-if="instructItem.action_type">
                      <NFormItem
                        :show-label="false"
                        :show-feedback="false"
                        :path="`actions[${actionGroupIndex}].actionInstructList[${instructIndex}].action_param_type`"
                        :rule="configFormRules.action_param_type"
                        class="max-w-30 w-full"
                      >
                        <NSelect
                          v-model:value="instructItem.action_param_type"
                          :options="instructItem.actionParamTypeOptions"
                          :placeholder="$t('common.select')"
                          :consistent-menu-width="false"
                          :menu-props="wideSelectMenuProps"
                          @update:value="data => actionParamTypeChange(instructItem, data)"
                        />

                        <!--                        <NCascader-->
                        <!--                          v-model:value="instructItem.action_param_key"-->
                        <!--                          :placeholder="$t('common.select')"-->
                        <!--                          :options="instructItem.actionParamType"-->
                        <!--                          check-strategy="child"-->
                        <!--                          children-field="options"-->
                        <!--                          size="small"-->
                        <!--                          class="max-w-40"-->
                        <!--                          @update:show="data => actionParamShow(instructItem, data)"-->
                        <!--                          @update:value="(value, option, pathValues) => actionParamChange(instructItem, pathValues)"-->
                        <!--                        />-->
                      </NFormItem>
                      <NFormItem
                        v-if="instructItem.showSubSelect"
                        :show-label="false"
                        :show-feedback="false"
                        :path="`actions[${actionGroupIndex}].actionInstructList[${instructIndex}].action_param`"
                        :rule="configFormRules.action_param"
                        class="max-w-40 w-full"
                      >
                        <NSelect
                          v-model:value="instructItem.action_param"
                          :options="instructItem.actionParamOptions"
                          :placeholder="$t('common.select')"
                          :consistent-menu-width="false"
                          :menu-props="wideSelectMenuProps"
                          @update:value="data => actionParamChange(instructItem, data)"
                        />
                      </NFormItem>
                      <NFormItem
                        v-if="instructItem.showSubSelect && instructItem.actionParamData"
                        :show-label="false"
                        :show-feedback="false"
                        :path="`actions[${actionGroupIndex}].actionInstructList[${instructIndex}].actionValue`"
                        :rule="configFormRules.actionValue"
                        :validation-status="instructItem.inputValidationStatus"
                        :feedback="instructItem.inputFeedback"
                        class="max-w-60 w-full"
                      >
                        <NInput
                          v-if="instructItem.actionParamData.data_type === 'string'"
                          v-model:value="instructItem.actionValue"
                          :placeholder="
                            instructItem.placeholder ? $t('common.as') + '：' + instructItem.placeholder : ''
                          "
                          class="w-full"
                          @blur="actionValueChange(instructItem)"
                        />
                        <n-input-number
                          v-if="instructItem.actionParamData.data_type === 'number'"
                          v-model:value="instructItem.actionValue"
                          class="w-full"
                          :placeholder="
                            instructItem.placeholder ? $t('common.as') + '：' + instructItem.placeholder : ''
                          "
                          :show-button="false"
                        />
                        <n-radio-group
                          v-if="instructItem.actionParamData.data_type === 'boolean'"
                          v-model:value="instructItem.actionValue"
                          name="radiogroup"
                        >
                          <n-space>
                            <n-radio :value="true">true</n-radio>
                            <n-radio :value="false">false</n-radio>
                          </n-space>
                        </n-radio-group>
                      </NFormItem>
                      <NFormItem
                        v-if="!instructItem.showSubSelect"
                        :show-label="false"
                        :show-feedback="false"
                        :path="`actions[${actionGroupIndex}].actionInstructList[${instructIndex}].actionValue`"
                        :rule="configFormRules.actionValue"
                        :validation-status="instructItem.inputValidationStatus"
                        :feedback="instructItem.inputFeedback"
                        class="w-60"
                      >
                        <NInput
                          v-model:value="instructItem.actionValue"
                          :placeholder="
                            instructItem.placeholder ? $t('common.as') + '：' + instructItem.placeholder : ''
                          "
                          class="w-full"
                          @blur="actionValueChange(instructItem)"
                        />
                      </NFormItem>
                    </template>
                    <NButton
                      v-if="instructIndex === 0"
                      type="primary"
                      class="action-instruction__add absolute right-5"
                      @click="addIfGroupsSubItem(actionGroupIndex)"
                    >
                      {{ $t('generate.add-row') }}
                    </NButton>
                    <NButton
                      v-if="instructIndex !== 0"
                      type="error"
                      class="action-instruction__delete absolute right-5"
                      @click="deleteIfGroupsSubItem(actionGroupIndex, instructIndex)"
                    >
                      {{ $t('common.delete') }}
                    </NButton>
                  </NFlex>
                </NCard>
              </template>
              <template v-if="actionGroupItem.actionType === '20'">
                <NFlex class="ml-6 w-auto" align="center">
                  <NFormItem
                    :label="$t('generate.activate')"
                    label-width="60px"
                    :show-feedback="false"
                    :path="`actions[${actionGroupIndex}].action_target`"
                    :rule="configFormRules.action_target"
                    class="w-full"
                  >
                    <NSelect
                      v-model:value="actionGroupItem.action_target"
                      :options="sceneList"
                      label-field="name"
                      value-field="id"
                      :placeholder="$t('common.select')"
                      :loading="loadingSelect"
                      filterable
                      class="max-w-50"
                      remote
                      @search="getSceneList"
                    />
                  </NFormItem>
                </NFlex>
              </template>
              <NotificationActionFields
                v-if="actionGroupItem.actionType === 'notify'"
                v-model:policy="actionGroupItem.action_target"
                v-model:content="actionGroupItem.action_value"
                :path="`actions[${actionGroupIndex}].action_target`"
              />
              <template v-if="actionGroupItem.actionType === '30'">
                <NFlex class="ml-6 w-auto">
                  <NFormItem
                    :label="$t('generate.trigger')"
                    label-width="60px"
                    :show-feedback="false"
                    :path="`actions[${actionGroupIndex}].action_target`"
                    :rule="configFormRules.action_target"
                  >
                    <NSelect
                      v-model:value="actionGroupItem.action_target"
                      :options="alarmOptions(actionGroupItem.action_target)"
                      label-field="name"
                      value-field="id"
                      :placeholder="$t('common.select')"
                      class="max-w-50"
                      filterable
                      :remote="!nativeAlarm"
                      :loading="alarmLoading"
                      @search="!nativeAlarm && getAlarmList($event)"
                    />
                  </NFormItem>
                  <NButton class="w-20" dashed type="info" @click="openAlarm(actionGroupItem)">
                    {{ $t('generate.create-alarm') }}
                  </NButton>
                </NFlex>
                <small v-if="nativeAlarm" class="ml-6">
                  仅可选择已启用且允许场景联动触发的事件告警。执行此动作时直接触发，无需在告警中重复设置条件。
                </small>
              </template>
              <NButton
                v-if="actionGroupIndex > 0"
                class="action-group__delete"
                quaternary
                type="error"
                @click="deleteActionGroupItem(actionGroupIndex)"
              >
                {{ $t('generate.delete-execution-action') }}
              </NButton>
            </NFlex>
            <NButton type="primary" class="w-30" @click="addActionGroupItem()">
              {{ $t('generate.add-execution-action') }}
            </NButton>
          </NFlex>
        </NFormItem>
      </NForm>
      <n-divider class="divider-class" />
      <NFlex justify="center" class="mb-5">
        <NButton type="primary" @click="submitData">{{ $t('generate.save-scene-configuration') }}</NButton>
      </NFlex>
    </NCard>
    <PopUp v-model:visible="popUpVisible" type="add" :edit-data="null" @created="onCreated" @new-edit="newEdit" />
  </div>
</template>

<style scoped>
.scene-edit {
  min-height: 100%;
}

:global(.scene-wide-select-menu) {
  width: max-content !important;
  min-width: 100%;
  max-width: min(640px, calc(100vw - 24px));
  overflow-x: auto;
}

:global(.scene-wide-select-menu .n-base-select-option__content) {
  max-width: none;
  overflow: visible;
  text-overflow: clip;
  white-space: nowrap;
}

:deep(.n-card__content) {
  padding: 10px 10px 4px 10px !important;
}

.scene-actions {
  gap: 14px;
}

.action-group {
  align-items: flex-start;
  gap: 14px;
  padding: 14px;
  border: 1px solid var(--n-border-color);
  border-radius: 8px;
  background: var(--n-color-modal);
}

.action-group__type {
  flex: 0 0 150px;
  margin-top: 2px;
}

.action-instruction-card {
  min-width: 0;
  border: 1px solid var(--n-border-color);
  background: var(--n-color);
}

.action-instruction-card :deep(.n-card__content) {
  padding: 0 14px 8px !important;
}

.action-instruction-card__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 2px 10px;
  border-bottom: 1px solid var(--n-divider-color);
}

.action-instruction-card__title {
  color: var(--n-text-color-1);
  font-size: 14px;
  font-weight: 600;
}

.action-instruction-card__hint {
  margin-top: 3px;
  color: var(--n-text-color-3);
  font-size: 12px;
}

.action-instruction {
  position: relative;
  align-items: flex-start;
  flex-wrap: wrap;
  gap: 10px;
  padding: 12px 108px 4px 2px;
}

.action-instruction + .action-instruction {
  border-top: 1px solid var(--n-divider-color);
}

.action-instruction :deep(.n-form-item) {
  min-width: 130px;
  margin-bottom: 0;
}

.action-instruction :deep(.n-form-item:nth-child(2)) {
  min-width: 190px;
}

.action-instruction :deep(.n-form-item:nth-child(3)),
.action-instruction :deep(.n-form-item:nth-child(4)) {
  min-width: 150px;
}

.action-instruction :deep(.n-form-item:nth-child(5)) {
  min-width: 210px;
}

.action-instruction__add,
.action-instruction__delete {
  top: 12px;
  right: 8px;
}

.action-group__delete {
  flex: 0 0 auto;
  margin-top: 2px;
}

@media (max-width: 900px) {
  .action-group {
    flex-wrap: wrap;
  }

  .action-group__type {
    flex-basis: 100%;
  }

  .action-instruction-card {
    width: 100%;
  }

  .action-group__delete {
    margin-left: auto;
  }
}
</style>
