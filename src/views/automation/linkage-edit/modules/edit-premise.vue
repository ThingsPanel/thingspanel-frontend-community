<script setup lang="ts">
import moment from 'moment'
import { loadPickerDevices, loadPickerGroupOptions, pickerFailure } from '@/service/api/device-picker'
import ConditionGroups from '../../modules/condition-groups.vue'
import ConditionRow from '../../modules/condition-row.vue'
import { useRoute } from 'vue-router'
import { NButton, NFlex } from 'naive-ui'
import { IosAlert, IosRefresh } from '@vicons/ionicons4'
import { configMetricsConditionMenu, deviceConfigAll, deviceMetricsConditionMenu } from '@/service/api/automation'
import { $t } from '@/locales'
import { useI18n } from 'vue-i18n'

import { usePremise } from '@tp/scene-automation/premise'

interface Emits {
  (e: 'conditionChose', data: any): void
}

const route = useRoute()
const emit = defineEmits<Emits>()
const { locale } = useI18n()

interface Props {
  // eslint-disable-next-line vue/no-unused-properties
  conditionData?: object | any
  // eslint-disable-next-line vue/no-unused-properties,vue/prop-name-casing
  device_id?: string | any
  // eslint-disable-next-line vue/no-unused-properties,vue/prop-name-casing
  device_config_id?: string | any
}

const props = withDefaults(defineProps<Props>(), {
  // eslint-disable-next-line vue/require-valid-default-prop
  conditionData: [],
  device_id: '',
  device_config_id: ''
})

const {
  premiseFormRef,
  premiseForm,
  premiseFormRules,
  conditionTypes,
  deviceConditionOptions,
  triggerConditionsTypeChange,
  deviceGroupOptions,
  deviceOptions,
  queryDevice,
  btnloading,
  onKeydownEnter,
  onDeviceKeydownEnter,
  getDevice,
  triggerSourceChange,
  setQueryDeviceNameRef,
  handleFocus,
  deviceConfigOption,
  getDeviceConfig,
  actionParamShow,
  timeConditionOptions,
  serviceConditionOptions,
  cycleOptions,
  weekOptions,
  weatherOptions,
  determineOptions,
  eventExistsOptions,
  triggerField,
  triggerEnumOptions,
  getEventParamOptions,
  getEventOperatorOptions,
  addEventParamCondition,
  deleteEventParamCondition,
  eventConditionOperatorChange,
  expirationTimeOptions,
  mouthRangeOptions,
  addIfGroupsSubItem,
  deleteIfGroupsSubItem,
  deleteIfGroupsItem,
  addIfGroupItem,
  ifGroupsData,
  premiseFormRefReturn,
  triggerParamChange,
  onTapInput
} = usePremise(props, {
  id: route.query.id, locale, emit, $t,
  deviceConfigAll, deviceMetricsConditionMenu, configMetricsConditionMenu,
  groups: () => loadPickerGroupOptions().catch(pickerFailure),
  devices: (group, name) => loadPickerDevices(group, name).catch(pickerFailure),
  shortLabels: true,
  normalizeStatus: true
})

defineExpose({
  triggerField,
  determineOptions,
  deviceOptions,
  ifGroupsData,
  premiseFormRefReturn
})
</script>

<template>
  <NFlex vertical class="mt-1 w-100%">
    <NForm
      ref="premiseFormRef"
      :model="premiseForm"
      :rules="premiseFormRules"
      :submit-on-enter="false"
      label-placement="left"
      size="small"
      :show-feedback="false"
      @keydown.enter="onKeydownEnter"
    >
      <ConditionGroups
        v-slot="{ item: ifItem, index: ifIndex, group: ifGroupIndex }"
        :groups="premiseForm.ifGroups"
        @add="addIfGroupsSubItem"
        @remove="deleteIfGroupsSubItem"
        @add-group="addIfGroupItem(null)"
        @remove-group="deleteIfGroupsItem"
      >
        >
        <!-- 选项1条件类型下拉-->
        <NFormItem
          :show-label="false"
          :path="`ifGroups[${ifGroupIndex}][${ifIndex}].ifType`"
          :rule="premiseFormRules.ifType"
          class="ml-10 max-w-25 w-full"
        >
          <NSelect
            v-model:value="ifItem.ifType"
            :options="conditionTypes"
            :placeholder="$t('common.select')"
            @update:value="ifItem.trigger_conditions_type = null"
          />
        </NFormItem>
        <NFlex v-if="ifItem.ifType === '1'" class="flex-1">
          <!--  设备条件->选择类型下拉-->
          <NFormItem
            :show-label="false"
            :path="`ifGroups[${ifGroupIndex}][${ifIndex}].trigger_conditions_type`"
            :rule="premiseFormRules.trigger_conditions_type"
            class="max-w-25 w-full"
          >
            <NSelect
              v-model:value="ifItem.trigger_conditions_type"
              :options="deviceConditionOptions"
              :placeholder="$t('common.select')"
              clearable
              @update:value="data => triggerConditionsTypeChange(ifItem, data)"
            />
          </NFormItem>
          <template v-if="ifItem.trigger_conditions_type === '10'">
            <NFormItem
              :show-label="false"
              :path="`ifGroups[${ifGroupIndex}][${ifIndex}].trigger_source`"
              :rule="premiseFormRules.trigger_source"
              class="max-w-40 w-full"
            >
              <NSelect
                v-model:value="ifItem.trigger_source"
                :options="deviceOptions"
                value-field="id"
                label-field="name"
                clearable
                :consistent-menu-width="false"
                @click.prevent="
                  e => {
                    onDeviceKeydownEnter(e, ifIndex)
                  }
                "
                @keydown.enter="
                  e => {
                    onDeviceKeydownEnter(e, ifIndex)
                  }
                "
                @update:value="() => triggerSourceChange(ifItem, ifIndex)"
              >
                <template #header>
                  <NFlex align="center" class="w-500px">
                    {{ $t('generate.group') }}
                    <NSelect
                      v-model:value="queryDevice.group_id"
                      :options="deviceGroupOptions"
                      label-field="name"
                      value-field="id"
                      class="max-w-40"
                      clearable
                      :placeholder="$t('common.select')"
                      @keydown.enter="onKeydownEnter"
                      @update:value="data => getDevice(data, queryDevice.device_name)"
                    />
                    <NInput
                      :ref="el => setQueryDeviceNameRef(el, ifIndex)"
                      v-model:value="queryDevice.device_name"
                      class="flex-1"
                      clearable
                      :placeholder="$t('common.input')"
                      @keydown.enter="onTapInput(queryDevice, ifIndex)"
                      @click="handleFocus(ifIndex)"
                    ></NInput>
                    <NButton
                      :disabled="!btnloading"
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
          <template v-if="ifItem.trigger_conditions_type === '11'">
            <!--  设备条件下->单类设备>选择设备类型下拉-->
            <NFormItem
              :show-label="false"
              :path="`ifGroups[${ifGroupIndex}][${ifIndex}].trigger_source`"
              :rule="premiseFormRules.trigger_source"
              class="max-w-40 w-full"
            >
              <NSelect
                v-model:value="ifItem.trigger_source"
                :options="deviceConfigOption"
                label-field="name"
                value-field="id"
                :placeholder="$t('common.select')"
                remote
                filterable
                @search="getDeviceConfig"
                @update:value="() => triggerSourceChange(ifItem, ifIndex)"
              />
            </NFormItem>
          </template>
          <template v-if="ifItem.trigger_source">
            <!--            设备条件下->单个设备/单类设备->设备ID/设备类ID->选择设备状态-->
            <ConditionRow
              v-model:metric="ifItem.trigger_param_key"
              v-model:operator="ifItem.trigger_operator"
              v-model:value="ifItem.trigger_value"
              v-model:min="ifItem.minValue"
              v-model:max="ifItem.maxValue"
              :path="`ifGroups[${ifGroupIndex}][${ifIndex}]`"
              :rules="premiseFormRules"
              :metrics="ifItem.triggerParamOptions"
              :operators="determineOptions"
              :choices="triggerEnumOptions(ifItem)"
              :unit="triggerField(ifItem)?.unit"
              :compare="ifItem.trigger_param_type === 'telemetry' || ifItem.trigger_param_type === 'attributes'"
              @show="actionParamShow(ifItem, $event)"
              @select="triggerParamChange(ifItem, $event)"
            />
            <!--                  <template v-if="ifItem.trigger_param_type === 'attributes'">-->
            <!--                    &lt;!&ndash;          设备条件下->单个设备/单类设备>-设备ID/选择设备类ID>触发消息标识符是属性->输入参数 -&ndash;&gt;-->
            <!--                    <NFormItem-->
            <!--                      :show-label="false"-->
            <!--                      :path="`ifGroups[${ifGroupIndex}][${ifIndex}].trigger_value`"-->
            <!--                      :rule="premiseFormRules.trigger_value"-->
            <!--                      class="max-w-40 w-full"-->
            <!--                    >-->
            <!--                      <NInput-->
            <!--                        v-model:value="ifItem.trigger_value"-->
            <!--                        :placeholder="$t('common.param') + '，' + $t('common.as') + '：{param1:1}'"-->
            <!--                      />-->
            <!--                    </NFormItem>-->
            <!--                  </template>-->
            <template v-if="ifItem.trigger_param_type === 'event'">
              <NFlex vertical class="event-param-condition-panel">
                <NFlex
                  v-for="(condition, conditionIndex) in ifItem.eventParamConditions"
                  :key="conditionIndex"
                  align="center"
                  class="event-param-condition-row"
                >
                  <NFormItem :show-label="false" class="max-w-40 w-full">
                    <NSelect
                      v-model:value="condition.field"
                      :options="getEventParamOptions(ifItem)"
                      filterable
                      tag
                      clearable
                      :placeholder="$t('common.param')"
                    />
                  </NFormItem>
                  <NFormItem :show-label="false" class="max-w-35 w-full">
                    <NSelect
                      v-model:value="condition.operator"
                      :options="getEventOperatorOptions(ifItem, condition)"
                      @update:value="() => eventConditionOperatorChange(condition)"
                    />
                  </NFormItem>
                  <template v-if="condition.operator === 'exists'">
                    <NFormItem :show-label="false" class="max-w-30 w-full">
                      <NSelect
                        :value="String(condition.value)"
                        :options="eventExistsOptions"
                        @update:value="condition.value = $event === 'true'"
                      />
                    </NFormItem>
                  </template>
                  <template v-else-if="condition.operator === 'between'">
                    <NFormItem :show-label="false" class="max-w-30 w-full">
                      <NInput v-model:value="condition.minValue" :placeholder="$t('generate.min-value')" />
                    </NFormItem>
                    <NFormItem :show-label="false" class="max-w-30 w-full">
                      <NInput v-model:value="condition.maxValue" :placeholder="$t('generate.max-value')" />
                    </NFormItem>
                  </template>
                  <template v-else>
                    <NFormItem :show-label="false" class="max-w-40 w-full">
                      <NInput
                        v-model:value="condition.value"
                        :placeholder="
                          condition.operator === 'in' ? $t('generate.separated-by-commas') : $t('generate.value')
                        "
                      />
                    </NFormItem>
                  </template>
                  <NButton quaternary type="error" @click="deleteEventParamCondition(ifItem, conditionIndex)">
                    {{ $t('common.delete') }}
                  </NButton>
                </NFlex>
                <NFlex align="center">
                  <NButton dashed size="small" @click="addEventParamCondition(ifItem)">
                    {{ $t('common.add') }}{{ $t('common.param') }}
                  </NButton>
                  <NTag v-if="!ifItem.eventParamConditions?.length" type="warning" size="small">任意该事件均触发</NTag>
                </NFlex>
              </NFlex>
            </template>
            <template v-if="ifItem.trigger_param_type === 'status'">
              <!--          设备条件下->单个设备/单类设备>-设备ID/选择设备类ID>触发消息标识符是状态-> --->
            </template>
          </template>
        </NFlex>
        <NFlex v-if="ifItem.ifType === '2'" class="flex-1">
          <!--  时间条件->选择类型下拉-->
          <NFormItem
            :show-label="false"
            :path="`ifGroups[${ifGroupIndex}][${ifIndex}].trigger_conditions_type`"
            :rule="premiseFormRules.trigger_conditions_type"
            class="max-w-25 w-full"
          >
            <NSelect
              v-model:value="ifItem.trigger_conditions_type"
              :options="timeConditionOptions"
              :placeholder="$t('common.select')"
              @update:value="ifItem.task_type = null"
            />
          </NFormItem>
          <template v-if="ifItem.trigger_conditions_type === '20'">
            <!--  时间条件下->单次->输入时间-->
            <NFormItem
              :show-label="false"
              :path="`ifGroups[${ifGroupIndex}][${ifIndex}].onceTimeValue`"
              :rule="premiseFormRules.onceTimeValue"
              class="max-w-40 w-full"
            >
              <n-date-picker
                v-model:value="ifItem.onceTimeValue"
                type="datetime"
                :time-picker-props="{ format: 'HH:mm' }"
                format="yyyy-MM-dd HH:mm"
                :placeholder="$t('generate.please-select-day-hour-minute')"
              />
            </NFormItem>
            <NFlex align="center">
              {{ $t('generate.not-executed') }}
              <NButton text class="refresh-class">
                <n-icon>
                  <IosRefresh />
                </n-icon>
              </NButton>
            </NFlex>
            <!--                  <span class="ml-4"></span>-->
            <NFormItem
              :label="$t('generate.expiration-time')"
              label-width="80px"
              :path="`ifGroups[${ifGroupIndex}][${ifIndex}].expiration_time`"
              :rule="premiseFormRules.expiration_time"
            >
              <NSelect
                v-model:value="ifItem.expiration_time"
                :options="expirationTimeOptions"
                :placeholder="$t('generate.please-select')"
                class="w-25"
              />
              <n-tooltip placement="top-start" trigger="hover">
                <template #trigger>
                  <n-icon size="24" class="ml-2">
                    <IosAlert />
                  </n-icon>
                </template>
                超过执行时间{{ expirationTimeOptions.find(data => ifItem['expiration_time'])?.label || '' }}后失效
              </n-tooltip>
            </NFormItem>
          </template>
          <template v-if="ifItem.trigger_conditions_type === '21'">
            <!--  时间条件下->重复->选择周期-->
            <NFormItem
              :show-label="false"
              :path="`ifGroups[${ifGroupIndex}][${ifIndex}].task_type`"
              :rule="premiseFormRules.task_type"
              class="max-w-25 w-full"
            >
              <NSelect
                v-model:value="ifItem.task_type"
                :options="cycleOptions"
                :placeholder="$t('generate.please-select')"
                @update:value="
                  () => {
                    ifItem.hourTimeValue = null
                    ifItem.expiration_time = null
                    ifItem.dayTimeValue = null
                    ifItem.weekTimeValue = null
                    ifItem.monthChoseValue = null
                    ifItem.weekChoseValue = null
                    ifItem.monthTimeValue = null
                  }
                "
              />
            </NFormItem>
            <template v-if="ifItem.task_type === 'HOUR'">
              <!--  时间条件下->重复->每小时->选择分-->
              <NFormItem
                key="hourTimeValue"
                :show-label="false"
                :path="`ifGroups[${ifGroupIndex}][${ifIndex}].hourTimeValue`"
                :rule="premiseFormRules.hourTimeValue"
                class="max-w-25 w-full"
              >
                <NTimePicker v-model:value="ifItem.hourTimeValue" :placeholder="$t('common.select')" format="mm" />
              </NFormItem>
              <NFormItem
                key="expiration_time0"
                :label="$t('generate.expiration-time')"
                label-width="80px"
                :path="`ifGroups[${ifGroupIndex}][${ifIndex}].expiration_time`"
                :rule="premiseFormRules.expiration_time"
              >
                <NSelect
                  v-model:value="ifItem.expiration_time"
                  :options="expirationTimeOptions"
                  :placeholder="$t('generate.please-select')"
                  class="w-25"
                />
                <n-tooltip placement="top-start" trigger="hover">
                  <template #trigger>
                    <n-icon size="24" class="ml-2">
                      <IosAlert />
                    </n-icon>
                  </template>
                  超过执行时间{{ expirationTimeOptions.find(data => ifItem['expiration_time'])?.label || '' }}后失效
                </n-tooltip>
              </NFormItem>
            </template>
            <template v-if="ifItem.task_type === 'DAY'">
              <!--  时间条件下->重复->每天->选择时分秒-->
              <NFormItem
                key="dayTimeValue"
                :show-label="false"
                :path="`ifGroups[${ifGroupIndex}][${ifIndex}].dayTimeValue`"
                :rule="premiseFormRules.dayTimeValue"
                class="max-w-25 w-full"
              >
                <NTimePicker
                  v-model:value="ifItem.dayTimeValue"
                  :placeholder="$t('common.select')"
                  value-format="HH:mm"
                  format="HH:mm"
                />
              </NFormItem>
              <NFormItem
                key="expiration_time1"
                :label="$t('generate.expiration-time')"
                label-width="80px"
                :path="`ifGroups[${ifGroupIndex}][${ifIndex}].expiration_time`"
                :rule="premiseFormRules.expiration_time"
              >
                <NSelect
                  v-model:value="ifItem.expiration_time"
                  :options="expirationTimeOptions"
                  :placeholder="$t('generate.please-select')"
                  class="w-25"
                />
                <n-tooltip placement="top-start" trigger="hover">
                  <template #trigger>
                    <n-icon size="24" class="ml-2">
                      <IosAlert />
                    </n-icon>
                  </template>
                  超过执行时间{{ expirationTimeOptions.find(data => ifItem['expiration_time'])?.label || '' }}后失效
                </n-tooltip>
              </NFormItem>
            </template>
            <template v-if="ifItem.task_type === 'WEEK'">
              <!--  时间条件下->重复->每周->选择星期和输入时分-->
              <div class="weekChoseValue-box w-120">
                <NFormItem
                  key="weekChoseValue"
                  :show-label="false"
                  :path="`ifGroups[${ifGroupIndex}][${ifIndex}].weekChoseValue`"
                  :rule="premiseFormRules.weekChoseValue"
                  :show-feedback="true"
                  class="w-full"
                >
                  <NCheckboxGroup v-model:value="ifItem.weekChoseValue">
                    <NSpace item-style="display: flex;">
                      <n-checkbox
                        v-for="(weekItem, weekIndex) in weekOptions"
                        :key="weekIndex"
                        :value="weekItem.value"
                        :label="weekItem.label"
                      />
                    </NSpace>
                  </NCheckboxGroup>
                </NFormItem>
              </div>
              <NFormItem
                key="weekTimeValue"
                :show-label="false"
                :path="`ifGroups[${ifGroupIndex}][${ifIndex}].weekTimeValue`"
                :rule="premiseFormRules.weekTimeValue"
                class="max-w-25 w-full"
              >
                <NTimePicker
                  v-model:value="ifItem.weekTimeValue"
                  :placeholder="$t('common.select')"
                  value-format="HH:mm"
                  format="HH:mm"
                />
              </NFormItem>
              <NFormItem
                key="expiration_time2"
                :label="$t('generate.expiration-time')"
                label-width="80px"
                :path="`ifGroups[${ifGroupIndex}][${ifIndex}].expiration_time`"
                :rule="premiseFormRules.expiration_time"
              >
                <NSelect
                  v-model:value="ifItem.expiration_time"
                  :options="expirationTimeOptions"
                  :placeholder="$t('generate.please-select')"
                  class="w-25"
                />
                <n-tooltip placement="top-start" trigger="hover">
                  <template #trigger>
                    <n-icon size="24" class="ml-2">
                      <IosAlert />
                    </n-icon>
                  </template>
                  超过执行时间{{ expirationTimeOptions.find(data => ifItem['expiration_time'])?.label || '' }}后失效
                </n-tooltip>
              </NFormItem>
            </template>
            <template v-if="ifItem.task_type === 'MONTH'">
              <!--  时间条件下->重复->每月->选择日期和时分-->
              <NFormItem
                key="monthChoseValue"
                :show-label="false"
                :path="`ifGroups[${ifGroupIndex}][${ifIndex}].monthChoseValue`"
                :rule="premiseFormRules.monthChoseValue"
                class="max-w-25 w-full"
              >
                <NSelect
                  v-model:value="ifItem.monthChoseValue"
                  :options="mouthRangeOptions"
                  :placeholder="$t('generate.please-select-date')"
                />
              </NFormItem>
              <NFormItem
                key="monthTimeValue"
                :show-label="false"
                :path="`ifGroups[${ifGroupIndex}][${ifIndex}].monthTimeValue`"
                :rule="premiseFormRules.monthTimeValue"
                class="max-w-25 w-full"
              >
                <NTimePicker
                  v-model:value="ifItem.monthTimeValue"
                  :placeholder="$t('common.select')"
                  value-format="HH:mm"
                  format="HH:mm"
                />
              </NFormItem>
              <NFormItem
                key="expiration_time3"
                :label="$t('generate.expiration-time')"
                label-width="80px"
                :path="`ifGroups[${ifGroupIndex}][${ifIndex}].expiration_time`"
                :rule="premiseFormRules.expiration_time"
              >
                <NSelect
                  v-model:value="ifItem.expiration_time"
                  :options="expirationTimeOptions"
                  :placeholder="$t('generate.please-select')"
                  class="w-25"
                />
                <n-tooltip placement="top-start" trigger="hover">
                  <template #trigger>
                    <n-icon size="24" class="ml-2">
                      <IosAlert />
                    </n-icon>
                  </template>
                  超过执行时间{{ expirationTimeOptions.find(data => ifItem['expiration_time'])?.label || '' }}后失效
                </n-tooltip>
              </NFormItem>
            </template>
          </template>
          <template v-if="ifItem.trigger_conditions_type === '22'">
            <!--  时间条件下->范围->选择星期和时间周期-->
            <div class="weekChoseValue-box w-120">
              <NFormItem
                :show-label="false"
                :path="`ifGroups[${ifGroupIndex}][${ifIndex}].weekChoseValue`"
                :rule="premiseFormRules.weekChoseValue"
                :show-feedback="true"
                class="w-full"
              >
                <NCheckboxGroup v-model:value="ifItem.weekChoseValue">
                  <NSpace item-style="display: flex;">
                    <NCheckbox
                      v-for="(weekItem, weekIndex) in weekOptions"
                      :key="weekIndex"
                      :value="weekItem.value"
                      :label="weekItem.label"
                    />
                  </NSpace>
                </NCheckboxGroup>
              </NFormItem>
            </div>
            <NFormItem
              :show-label="false"
              :path="`ifGroups[${ifGroupIndex}][${ifIndex}].startTimeValue`"
              :rule="premiseFormRules.startTimeValue"
              class="max-w-25 w-full"
            >
              <NTimePicker
                v-model:value="ifItem.startTimeValue"
                :placeholder="$t('common.select')"
                value-format="HH:mm:ss"
                format="HH:mm:ss"
              />
            </NFormItem>
            -
            <NFormItem
              :show-label="false"
              :path="`ifGroups[${ifGroupIndex}][${ifIndex}].endTimeValue`"
              :rule="premiseFormRules.endTimeValue"
              class="max-w-25 w-full"
            >
              <NTimePicker
                v-model:value="ifItem.endTimeValue"
                :placeholder="$t('common.select')"
                value-format="HH:mm:ss"
                format="HH:mm:ss"
              />
            </NFormItem>
            <span class="self-center">UTC{{ ifItem.windowOffset || moment().format('Z') }}</span>
          </template>
        </NFlex>
        <NFlex v-if="ifItem.ifType === '3'" class="flex-1">
          <!--            服务条件->选择类型下拉-->
          <NFormItem
            :show-label="false"
            :path="`ifGroups[${ifGroupIndex}][${ifIndex}].trigger_conditions_type`"
            :rule="premiseFormRules.trigger_conditions_type"
            class="max-w-40 w-full"
          >
            <NSelect
              v-model:value="ifItem.trigger_conditions_type"
              :options="serviceConditionOptions"
              class="max-w-40"
            />
          </NFormItem>
          <NFormItem
            :show-label="false"
            :path="`ifGroups[${ifGroupIndex}][${ifIndex}].weatherValue`"
            :rule="premiseFormRules.weatherValue"
            class="max-w-40 w-full"
          >
            <NSelect v-model:value="ifItem.weatherValue" :options="weatherOptions" />
          </NFormItem>
        </NFlex>
      </ConditionGroups>
    </NForm>
  </NFlex>
</template>
<style scoped>
.refresh-class {
  font-size: 24px;
}

.weekChoseValue-box {
  :deep(.n-form-item-feedback-wrapper) {
    position: absolute;
    top: 20px;
  }
}

.event-param-condition-panel,
.event-param-condition-row {
  width: 100%;
}
</style>
