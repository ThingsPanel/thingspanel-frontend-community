<script setup lang="ts">
import { cloneConfiguration, useTemplateEditor, useTemplateForm } from '@tp/device-management/template-editor'
import { useI18n } from 'vue-i18n'
import ModelImpact from '@tp/device-foundation/ModelImpact.vue'
import { modelBindingChanged, readModelImpact } from '@tp/device-foundation/model-impact'
import ModelPicker from '@tp/device-management/ModelPicker.vue'
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  NAlert,
  NButton,
  NCard,
  NCollapse,
  NCollapseItem,
  NDynamicTags,
  NForm,
  NFormItem,
  NInput,
  NInputNumber,
  NSelect,
  NPopconfirm,
  NRadio,
  NRadioGroup,
  NSpace,
  NSpin,
  NTag,
  useMessage
} from 'naive-ui'
import {
  createOperationKey,
  thingModelNative,
} from '@/service/api/thingmodel-native'
import { templateNative } from '@/service/api/template-native'
import { useAuthStore } from '@/store/modules/auth'
import { canManageDeviceGroups } from '@/service/api/device-group-editor-state'
import type {
  ConnectionProviderPage,
  DeviceAccessTemplate
} from '@/service/api/template-native'

import ModbusCommands from './ModbusCommands.vue'
import { command, commandError, type Command } from './modbus-commands'
import { protocolName, protocolOptions } from './protocol-options'

type TemplateConfiguration = DeviceAccessTemplate['configuration']
const { locale } = useI18n()
const route = useRoute()
const router = useRouter()
const message = useMessage()
const authStore = useAuthStore()
const canWrite = computed(() => canManageDeviceGroups(authStore.userInfo.roles))
const state = useTemplateForm<TemplateConfiguration>()
const {
  form, formRef, loading, saving, loadError, conflict, protocolEditable, configurationBase,
  modelLabel, selectedModelID, selectedRevision, rules, selectModel, clearModelSelection
} = state
const templateID = computed(() => (typeof route.query.id === 'string' ? route.query.id : ''))
const isEdit = computed(() => templateID.value.length > 0)
const pageTitle = computed(() => (isEdit.value ? '编辑设备模板' : '新建设备模板'))

const modelImpact = ref<InstanceType<typeof ModelImpact>>()
const optionalExpandedNames = ref<string[]>([])
let routeEpoch = 0
const providers = ref<ConnectionProviderPage['items']>([])
const catalogLoading = ref(false)
const catalogFailed = ref(false)
const protocolKey = ref('mqtt')
const parameters = ref<Record<string, string | number | null>>({})
const commands = ref<Command[]>([])
const retiredProviders = new Set((import.meta.env.VITE_RETIRED_PROVIDER_IDS ?? '').split(','))
const options = computed(() =>
  protocolOptions(providers.value, form.deviceKind).filter(
    option => isEdit.value || !retiredProviders.has(option.provider.id)
  )
)
const selected = computed(() => options.value.find(option => option.value === protocolKey.value))
const protocolChoices = computed(() => [
  { label: 'MQTT', value: 'mqtt' },
  ...options.value.map(option => ({
    value: option.value,
    label: options.value.some(other => other !== option && other.label === option.label)
      ? option.provider.name + ' · ' + option.provider.version
      : option.label
  }))
])
function chooseProtocol(value: string) {
  protocolKey.value = value
  commands.value = selected.value?.commands ? [command()] : []
  parameters.value = Object.fromEntries((selected.value?.fields ?? []).map(field => [field.key, field.initial ?? null]))
}
watch(
  () => form.deviceKind,
  () => {
    if (!isEdit.value && protocolKey.value !== 'mqtt' && !selected.value) chooseProtocol('mqtt')
  },
  { flush: 'sync' }
)

async function loadProviders() {
  const epoch = routeEpoch
  catalogLoading.value = true
  catalogFailed.value = false
  try {
    const items: ConnectionProviderPage['items'] = []
    for (let page = 1; ; page++) {
      const data = await templateNative.listConnectionProviders({ page, pageSize: 100 })
      if (epoch !== routeEpoch) return
      items.push(...data.items)
      if (!data.items.length || items.length >= data.total) break
    }
    const managed = new Set<string>((import.meta.env.VITE_MANAGED_MODBUS_IDS ?? '').split(',').filter(Boolean))
    let available = true
    let installedVersion = ''
    if (!isEdit.value && managed.size) {
      try {
        const response = await fetch('/installed-protocols/modbus.json', {
          cache: 'no-store',
          signal: AbortSignal.timeout(5000)
        })
        const state = await response.json()
        installedVersion = typeof state.version === 'string' ? state.version : '1.0.1'
        available = response.ok && state.enabled === true && Math.abs(Date.now() / 1000 - state.checkedAt) < 60
      } catch {
        available = false
        catalogFailed.value = true
      }
    }
    if (epoch !== routeEpoch) return
    providers.value = items.filter(
      item => isEdit.value || !managed.has(item.id) || (available && item.version === installedVersion)
    )
    if (isEdit.value) syncExistingProtocol()
  } catch {
    if (epoch === routeEpoch) catalogFailed.value = true
  } finally {
    if (epoch === routeEpoch) catalogLoading.value = false
  }
}
function syncExistingProtocol() {
  const access = configurationBase.value?.access
  if (!access || access.mode !== 'protocol_connector' || access.serviceInstanceId !== null) return
  const match = options.value.find(
    o =>
      o.provider.id === access.providerId &&
      o.provider.version === access.providerVersion &&
      o.provider.schemaDigest === access.schemaDigest &&
      o.protocol === access.protocol
  )
  if (
    !match ||
    Object.keys(access.parameters).some(
      key => !(match.commands && key === 'CommandRawList') && !match.fields.some(f => f.key === key)
    )
  )
    return
  if (match.commands && !Array.isArray(access.parameters.CommandRawList)) return
  commands.value = match.commands ? JSON.parse(JSON.stringify(access.parameters.CommandRawList)) : []
  protocolKey.value = match.value
  parameters.value = Object.fromEntries(
    Object.entries(access.parameters).filter(([key]) => key !== 'CommandRawList')
  ) as Record<string, string | number>
  protocolEditable.value = true
}

const modelPicker = ref<InstanceType<typeof ModelPicker>>()
function defaultConfiguration(): TemplateConfiguration {
  return {
    deviceKind: form.deviceKind,
    model: null,
    access: {
      mode: 'direct',
      protocol: 'mqtt',
      providerId: null,
      parameters: {},
      credentialPolicy: { kind: 'none', autoRegister: false },
      onlinePolicy: { mode: 'transport', timeoutSeconds: 60 },
      connectionDirection: 'device_to_platform',
      serviceInstanceId: null
    },
    topicMappings: [],
    processingScripts: [],
    customFieldDefinitions: []
  }
}

function buildConfiguration(): TemplateConfiguration {
  const next = configurationBase.value ? cloneConfiguration(configurationBase.value) : defaultConfiguration()
  next.deviceKind = form.deviceKind
  const choice = selected.value
  if (choice) {
    if (!isEdit.value)
      Object.assign(next.access, {
        mode: 'protocol_connector',
        protocol: choice.protocol,
        providerId: choice.provider.id,
        providerVersion: choice.provider.version,
        schemaDigest: choice.provider.schemaDigest,
        connectionDirection: choice.direction
      })
    next.access.parameters = Object.fromEntries(
      Object.entries(parameters.value).filter(([, value]) => value !== null && value !== '')
    )
    if (choice.commands) {
      next.access.parameters.CommandRawList = commands.value.map(row => ({ ...row }))
      if (!isEdit.value && form.deviceKind !== 'gateway') {
        next.access.onlinePolicy = {
          mode: 'activity',
          timeoutSeconds: Math.min(86400, Math.max(60, ...commands.value.map(row => row.Interval * 3)))
        }
      }
    }
  }
  next.model =
    selectedModelID.value && selectedRevision.value !== null
      ? { modelId: selectedModelID.value, publishedRevision: selectedRevision.value }
      : null
  return next
}

function validateProtocol() {
  if (!isEdit.value && protocolKey.value !== 'mqtt' && !selected.value) {
    message.error('协议已不可用，请重新选择。')
    return false
  }
  for (const field of selected.value?.fields ?? []) {
    const value = parameters.value[field.key]
    if (field.required && (value == null || String(value).trim() === '')) {
      message.warning('请填写' + field.label)
      return false
    }
    if (
      typeof value === 'number' &&
      ((field.type === 'integer' && !Number.isSafeInteger(value)) ||
        (field.min !== undefined && value < field.min) ||
        (field.max !== undefined && value > field.max))
    ) {
      message.warning(field.label + '超出允许范围')
      return false
    }
  }
  if (
    ['MODBUS_TCP', 'modbus-tcp'].includes(selected.value?.protocol ?? '') &&
    Number(parameters.value.address) + Number(parameters.value.quantity) > 65536
  ) {
    message.warning('起始地址与读取数量之和不能超过 65536。')
    return false
  }
  if (
    selected.value?.protocol === 'MODBUS_TCP' &&
    'identifier' in parameters.value &&
    !/^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(String(parameters.value.identifier ?? ''))
  ) {
    message.warning('属性标识符须以字母或下划线开头，限 64 个字母、数字或下划线。')
    return false
  }
  if (selected.value?.commands) {
    const codes = selected.value.allowedCodes
    if (codes && commands.value.some(row => !codes.includes(row.FunctionCode))) {
      message.warning('所选插件不支持该功能码。')
      return false
    }
    const issue = commandError(commands.value)
    if (issue) {
      message.warning(issue)
      return false
    }
  }
  return true
}

const { original, save, reloadAfterConflict, reload } = useTemplateEditor<TemplateConfiguration>(state, {
  templateID, canWrite, message, templateNative, thingModelNative, createOperationKey, buildConfiguration,
  modelBindingChanged, validate: validateProtocol,
  reset() {
    routeEpoch++
    chooseProtocol('mqtt')
    providers.value = []
    catalogFailed.value = false
    catalogLoading.value = false
    optionalExpandedNames.value = []
  },
  onCreate: () => { if (canWrite.value) void loadProviders() },
  expandTags: () => { optionalExpandedNames.value = ['optional'] },
  onLoad(config) {
    optionalExpandedNames.value = []
    if (config.access.mode === 'protocol_connector') void loadProviders()
  },
  afterCreate: id => router.replace({ path: '/device/template/edit', query: { ...route.query, id } }),
  async confirmImpact(id, name, beforeModel, afterModel, current) {
    const preview = await readModelImpact(name, beforeModel, afterModel,
      () => templateNative.references(id, { page: 1, pageSize: 20 }))
    if (!current()) return false
    if (!await modelImpact.value?.confirm(preview)) return false
    if (!current()) return false
    return true
  }
})

function goBack() {
  void router.back()
}
</script>

<template>
  <ModelImpact ref="modelImpact" :locale="locale" />
  <div class="native-template-editor">
    <NCard :title="pageTitle">
      <NSpin :show="loading">
        <NAlert v-if="!canWrite" type="warning" class="mb-4" title="当前账号没有编辑权限">
          只有租户管理员可以创建或修改设备模板。你仍可查看已有模板内容。
        </NAlert>
        <NAlert v-if="loadError" type="error" class="mb-4" :title="loadError">
          <NButton size="small" type="primary" @click="templateID && reload()">
            重新加载
          </NButton>
        </NAlert>
        <NAlert v-if="conflict" type="warning" class="mb-4" title="模板已被修改">
          当前输入仍保留。重新加载会放弃未保存修改，并读取最新内容与版本。
          <NPopconfirm @positive-click="reloadAfterConflict">
            <template #trigger>
              <NButton size="small" type="warning">重新加载并放弃当前修改</NButton>
            </template>
            重新加载将覆盖当前输入，是否继续？
          </NPopconfirm>
        </NAlert>

        <NForm
          ref="formRef"
          :model="form"
          :rules="rules"
          :disabled="loading || saving || !canWrite || Boolean(loadError) || (isEdit && !original)"
          label-placement="left"
          label-width="120"
        >
          <NFormItem label="模板名称" path="name" class="editor-width">
            <NInput v-model:value="form.name" maxlength="128" show-count placeholder="请输入模板名称" />
          </NFormItem>
          <NFormItem v-if="!isEdit" label="设备类型" class="editor-width">
            <NRadioGroup v-model:value="form.deviceKind">
              <NSpace>
                <NRadio value="standalone">直连设备</NRadio>
                <NRadio value="gateway">网关</NRadio>
                <NRadio value="subdevice">网关子设备</NRadio>
              </NSpace>
            </NRadioGroup>
          </NFormItem>
          <NFormItem v-else label="设备类型" class="editor-width">
            <NTag>
              {{
                form.deviceKind === 'standalone' ? '直连设备' : form.deviceKind === 'gateway' ? '网关' : '网关子设备'
              }}
            </NTag>
          </NFormItem>

          <NFormItem label="接入协议" class="editor-width">
            <span v-if="isEdit">{{ protocolName(configurationBase?.access.protocol ?? '—') }}</span>
            <NSelect
              v-else-if="options.length"
              :value="protocolKey"
              :options="protocolChoices"
              @update:value="chooseProtocol"
            />
            <span v-else>{{ form.deviceKind === 'subdevice' ? 'MQTT（通过网关接入）' : 'MQTT' }}</span>
          </NFormItem>
          <div v-if="catalogFailed" class="editor-width mb-4">
            {{ isEdit ? '暂时无法读取插件参数，原有配置会保留。' : '未能加载其他协议，仍可使用 MQTT。' }}
            <NButton text type="primary" @click="loadProviders">重试</NButton>
          </div>
          <div v-if="catalogLoading" class="editor-width mb-4">正在读取可用协议…</div>
          <template v-if="selected">
            <NFormItem label="协议插件" class="editor-width">
              {{ selected.provider.name }} · {{ selected.provider.version }}
            </NFormItem>
            <NFormItem
              v-for="field in selected.fields"
              :key="field.key"
              :label="field.label"
              :required="field.required"
              class="editor-width"
            >
              <NInput
                v-if="field.type === 'string'"
                :value="String(parameters[field.key] ?? '')"
                @update:value="parameters[field.key] = $event"
              />
              <NInputNumber
                v-else
                :value="typeof parameters[field.key] === 'number' ? Number(parameters[field.key]) : null"
                :min="field.min"
                :max="field.max"
                :precision="field.type === 'integer' ? 0 : undefined"
                @update:value="parameters[field.key] = $event"
              />
            </NFormItem>
            <p v-if="selected.commands && form.deviceKind === 'standalone'" class="mb-4 text-sm text-gray-500">
              同型号设备共用下方采集表。IP 地址、端口和从站地址在创建设备时填写。
            </p>
            <ModbusCommands v-if="selected.commands" :rows="commands" :allowed-codes="selected.allowedCodes" />
            <p v-if="selected.commands && !isEdit && form.deviceKind !== 'gateway'" class="mb-4 text-sm text-gray-500">
              根据采集数据判断在线状态，超过
              {{ Math.min(86400, Math.max(60, ...commands.map(row => row.Interval * 3))) }} 秒未收到数据时判定为离线。
            </p>
          </template>
          <NCollapse :key="templateID" v-model:expanded-names="optionalExpandedNames" class="editor-width mb-4">
            <NCollapseItem name="optional" :title="isEdit ? '模板资料与物模型' : '更多设置（选填）'">
              <NFormItem label="产品名称" class="editor-width">
                <NInput v-model:value="form.productName" maxlength="128" placeholder="可选" />
              </NFormItem>
              <div class="product-row">
                <NFormItem label="品牌" class="editor-width">
                  <NInput v-model:value="form.brand" maxlength="64" placeholder="可选" />
                </NFormItem>
                <NFormItem label="型号" class="editor-width">
                  <NInput v-model:value="form.modelNumber" maxlength="64" placeholder="可选" />
                </NFormItem>
              </div>
              <NFormItem label="标签" class="editor-width">
                <NDynamicTags v-model:value="form.tags" :max="32" />
              </NFormItem>

              <NAlert v-if="isEdit && !protocolEditable" type="warning" class="mb-4 editor-width">
                此模板使用当前页面暂不支持编辑的协议配置。保存资料时会保留原有接入配置和物模型。
              </NAlert>
              <NFormItem label="物模型版本" class="editor-width">
                <NSpace align="center">
                  <span>{{ modelLabel || '未选择物模型' }}</span>
                  <NButton
                    size="small"
                    :disabled="!canWrite || !protocolEditable || saving || Boolean(loadError) || (isEdit && !original)"
                    @click="modelPicker?.open()"
                  >
                    选择物模型版本
                  </NButton>
                  <NButton
                    v-if="selectedModelID"
                    size="small"
                    quaternary
                    :disabled="!canWrite || !protocolEditable || saving || Boolean(loadError) || (isEdit && !original)"
                    @click="clearModelSelection"
                  >
                    清除
                  </NButton>
                </NSpace>
              </NFormItem>
              <NFormItem label="描述" class="editor-width">
                <NInput
                  v-model:value="form.description"
                  type="textarea"
                  maxlength="2000"
                  show-count
                  placeholder="可填写模板说明"
                />
              </NFormItem>
            </NCollapseItem>
          </NCollapse>

          <NSpace justify="end" class="editor-width">
            <NButton :disabled="saving" @click="goBack">返回</NButton>
            <NButton
              type="primary"
              :loading="saving"
              :disabled="!canWrite || loading || Boolean(loadError) || (isEdit && !original)"
              @click="save"
            >
              {{ isEdit ? '保存' : '创建模板' }}
            </NButton>
          </NSpace>
        </NForm>
      </NSpin>
    </NCard>

    <ModelPicker
      :key="templateID"
      ref="modelPicker"
      :client="thingModelNative"
      :model-id="selectedModelID"
      :revision="selectedRevision"
      :can-write="canWrite"
      :disabled="!protocolEditable || (isEdit && (!original || Boolean(loadError)))"
      @select="selectModel"
    />
  </div>
</template>

<style scoped lang="scss">
.native-template-editor {
  min-height: 100%;
}

.editor-width {
  width: min(680px, 100%);
}

.product-row {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

@media (max-width: 680px) {
  .product-row {
    grid-template-columns: 1fr;
  }
}


</style>
