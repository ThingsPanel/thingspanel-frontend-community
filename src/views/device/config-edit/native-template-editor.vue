<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import ModelImpact from '@tp/device-foundation/ModelImpact.vue'
import { modelBindingChanged, readModelImpact } from '@tp/device-foundation/model-impact'
import { computed, h, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  NAlert,
  NButton,
  NCard,
  NCollapse,
  NCollapseItem,
  NDataTable,
  NDynamicTags,
  NEmpty,
  NForm,
  NFormItem,
  NInput,
  NInputNumber,
  NSelect,
  NModal,
  NPagination,
  NPopconfirm,
  NRadio,
  NRadioGroup,
  NSpace,
  NSpin,
  NTag,
  useMessage,
  type DataTableColumns,
  type DataTableInst,
  type FormInst,
  type FormRules
} from 'naive-ui'
import {
  createOperationKey,
  thingModelNative,
  type ModelSummary,
  type VersionSummary
} from '@/service/api/thingmodel-native'
import { TemplateNativeError, templateNative } from '@/service/api/template-native'
import { useAuthStore } from '@/store/modules/auth'
import { canManageDeviceGroups } from '@/service/api/device-group-editor-state'
import type {
  ConnectionProviderPage,
  CreateDeviceAccessTemplate,
  DeviceAccessTemplate,
  UpdateDeviceAccessTemplate
} from '@/service/api/template-native'

import ModbusCommands from './ModbusCommands.vue'
import { command, commandError, type Command } from './modbus-commands'
import { protocolName, protocolOptions } from './protocol-options'

type TemplateConfiguration = DeviceAccessTemplate['configuration']
type DeviceKind = TemplateConfiguration['deviceKind']
const { locale } = useI18n()
const route = useRoute()
const router = useRouter()
const message = useMessage()
const authStore = useAuthStore()
const canWrite = computed(() => canManageDeviceGroups(authStore.userInfo.roles))
const formRef = ref<FormInst>()
const templateID = computed(() => (typeof route.query.id === 'string' ? route.query.id : ''))
const isEdit = computed(() => templateID.value.length > 0)
const pageTitle = computed(() => (isEdit.value ? '编辑设备模板' : '新建设备模板'))

const loading = ref(false)
const saving = ref(false)
const modelImpact = ref<InstanceType<typeof ModelImpact>>()
const loadError = ref('')
const conflict = ref(false)
const etag = ref('')
const original = ref<DeviceAccessTemplate | null>(null)
const configurationBase = ref<TemplateConfiguration | null>(null)
const protocolEditable = ref(true)
const modelLabel = ref('')
const optionalExpandedNames = ref<string[]>([])

const form = reactive({
  name: '',
  description: '',
  brand: '',
  productName: '',
  modelNumber: '',
  tags: [] as string[],
  deviceKind: 'standalone' as DeviceKind
})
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

const selectedModelID = ref('')
const selectedRevision = ref<number | null>(null)

function searchModels() {
  modelPage.value = 1
  loadModels()
}

function clearModelSelection() {
  selectedModelID.value = ''
  selectedRevision.value = null
  modelLabel.value = ''
}
const pickerModalProps = {
  preset: 'card',
  style: { width: 'min(720px, calc(100vw - 32px))', maxHeight: '80vh' },
  contentStyle: { display: 'flex', flexDirection: 'column', overflow: 'auto', overscrollBehavior: 'contain' }
} as const
const modelPickerVisible = ref(false)
const versionPickerVisible = ref(false)
const modelLoading = ref(false)
const versionLoading = ref(false)
const modelSearch = ref('')
const modelPage = ref(1)
const modelPageSize = 20
const modelTotal = ref(0)
const modelRows = ref<ModelSummary[]>([])
const modelTable = ref<DataTableInst>()
const activePickerModel = ref<ModelSummary | null>(null)
const versionPage = ref(1)
const versionPageSize = 20
const versionTotal = ref(0)
const versionRows = ref<VersionSummary[]>([])
const pickerRevision = ref<number | null>(null)

const rules: FormRules = {
  name: [
    {
      validator: (_rule, value: string) => typeof value === 'string' && value.trim().length > 0,
      message: '请输入模板名称',
      trigger: ['input', 'blur']
    }
  ]
}

let routeEpoch = 0
let loadSequence = 0
let modelSequence = 0
let versionSequence = 0
let writeSequence = 0
let pendingCreate: { fingerprint: string; key: string } | null = null
let pendingUpdate: { fingerprint: string; key: string } | null = null

const modelColumns: DataTableColumns<ModelSummary> = [
  { title: '物模型名称', key: 'name', ellipsis: { tooltip: true } },
  {
    title: '最新已发布版本',
    key: 'publishedRevision',
    width: 150,
    render: row =>
      row.publishedRevision
        ? `v${row.publishedRevision} · ${row.lifecycle === 'DRAFT' ? '有已发布版本' : row.lifecycle === 'ARCHIVED' ? '已归档' : '已发布'}`
        : '暂无已发布版本'
  },
  {
    title: '操作',
    key: 'action',
    width: 110,
    fixed: 'right',
    render: row =>
      h(
        NButton,
        {
          size: 'small',
          type: 'primary',
          disabled: !canWrite.value || !canChooseModelVersions(row),
          onClick: () => void chooseModel(row)
        },
        { default: () => '选择版本' }
      )
  }
]

function nullable(value: string): string | null {
  return value === '' ? null : value
}

function nullableFormValue(value: string, previous: string | null): string | null {
  if (value === (previous ?? '')) return previous
  return nullable(value)
}

function cloneConfiguration(value: TemplateConfiguration): TemplateConfiguration {
  return JSON.parse(JSON.stringify(value)) as TemplateConfiguration
}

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

function isEditableMqtt(configuration: TemplateConfiguration): boolean {
  return (
    configuration.access.mode === 'direct' &&
    configuration.access.protocol === 'mqtt' &&
    configuration.access.providerId === null &&
    configuration.access.serviceInstanceId === null
  )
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

function resetCreateForm() {
  chooseProtocol('mqtt')
  providers.value = []
  catalogFailed.value = false
  catalogLoading.value = false
  optionalExpandedNames.value = []
  original.value = null
  configurationBase.value = null
  etag.value = ''
  protocolEditable.value = true
  loadError.value = ''
  conflict.value = false
  form.name = ''
  form.description = ''
  form.brand = ''
  form.productName = ''
  form.modelNumber = ''
  form.tags = []
  form.deviceKind = 'standalone'
  selectedModelID.value = ''
  selectedRevision.value = null
  modelLabel.value = ''
}

async function loadTemplate(id: string, epoch: number) {
  const sequence = ++loadSequence
  loading.value = true
  loadError.value = ''
  try {
    const result = await templateNative.get(id)
    if (epoch !== routeEpoch || sequence !== loadSequence || templateID.value !== id) return
    const template = result.template
    original.value = template
    configurationBase.value = cloneConfiguration(template.configuration)
    etag.value = result.etag
    optionalExpandedNames.value = []
    protocolEditable.value = isEditableMqtt(template.configuration)
    form.name = template.name
    form.description = template.description ?? ''
    form.brand = template.brand ?? ''
    form.productName = template.productName ?? ''
    form.modelNumber = template.modelNumber ?? ''
    form.tags = [...template.tags]
    form.deviceKind = template.configuration.deviceKind
    if (template.configuration.access.mode === 'protocol_connector') void loadProviders()
    selectedModelID.value = template.configuration.model?.modelId ?? ''
    selectedRevision.value = template.configuration.model?.publishedRevision ?? null
    modelLabel.value = selectedModelID.value ? `已绑定物模型 · v${selectedRevision.value}` : ''
    if (selectedModelID.value) {
      const modelID = selectedModelID.value
      void thingModelNative
        .get(modelID)
        .then(detail => {
          if (epoch === routeEpoch && sequence === loadSequence && selectedModelID.value === modelID) {
            modelLabel.value = `${detail.draft.name} · v${selectedRevision.value}`
          }
        })
        .catch(() => {
          if (epoch === routeEpoch && sequence === loadSequence && selectedModelID.value === modelID) {
            modelLabel.value = `物模型名称暂不可用 · v${selectedRevision.value}`
          }
        })
    }
  } catch (error) {
    if (epoch !== routeEpoch || sequence !== loadSequence || templateID.value !== id) return
    loadError.value = error instanceof Error ? error.message : '模板加载失败，请重试。'
  } finally {
    if (epoch === routeEpoch && sequence === loadSequence && templateID.value === id) loading.value = false
  }
}

watch(
  () => route.query.id,
  rawID => {
    const epoch = ++routeEpoch
    ++writeSequence
    ++modelSequence
    ++versionSequence
    modelPickerVisible.value = false
    versionPickerVisible.value = false
    saving.value = false
    conflict.value = false
    formRef.value?.restoreValidation()
    if (typeof rawID === 'string' && rawID) {
      resetCreateForm()
      void loadTemplate(rawID, epoch)
    } else {
      ++loadSequence
      loading.value = false
      resetCreateForm()
      if (canWrite.value) void loadProviders()
    }
  },
  { immediate: true }
)

async function loadModels() {
  const sequence = ++modelSequence
  modelLoading.value = true
  try {
    const result = await thingModelNative.list({
      page: modelPage.value,
      pageSize: modelPageSize,
      query: modelSearch.value.trim() || undefined
    })
    if (sequence !== modelSequence || !modelPickerVisible.value) return
    modelRows.value = result.items
    modelTotal.value = result.total
    modelTable.value?.scrollTo({ top: 0, left: 0 })
  } catch {
    if (sequence === modelSequence) message.error('已发布物模型加载失败，请稍后重试。')
  } finally {
    if (sequence === modelSequence) modelLoading.value = false
  }
}

function openModelPicker() {
  if (!canWrite.value || !protocolEditable.value || (isEdit.value && (!original.value || Boolean(loadError.value))))
    return
  modelPickerVisible.value = true
  modelPage.value = 1
  void loadModels()
}

async function chooseModel(model: ModelSummary) {
  if (!canWrite.value || !canChooseModelVersions(model)) return
  activePickerModel.value = model
  versionPage.value = 1
  pickerRevision.value = selectedModelID.value === model.modelID ? selectedRevision.value : model.publishedRevision
  const sequence = ++versionSequence
  versionLoading.value = true
  versionPickerVisible.value = true
  try {
    const result = await thingModelNative.versions(model.modelID, {
      page: versionPage.value,
      pageSize: versionPageSize
    })
    if (
      sequence !== versionSequence ||
      !versionPickerVisible.value ||
      activePickerModel.value?.modelID !== model.modelID
    )
      return
    versionRows.value = result.items
    versionTotal.value = result.total
    if (!versionRows.value.some(version => version.publishedRevision === pickerRevision.value)) {
      pickerRevision.value = versionRows.value[0]?.publishedRevision ?? null
    }
  } catch {
    if (sequence === versionSequence) {
      versionPickerVisible.value = false
      message.error('物模型已发布版本加载失败，请稍后重试。')
    }
  } finally {
    if (sequence === versionSequence) versionLoading.value = false
  }
}

function canChooseModelVersions(model: ModelSummary): boolean {
  return model.lifecycle !== 'ARCHIVED' && model.publishedRevision !== null && model.publishedRevision > 0
}

async function loadVersions(page = versionPage.value) {
  const model = activePickerModel.value
  if (!model) return
  versionPage.value = page
  const sequence = ++versionSequence
  versionLoading.value = true
  try {
    const result = await thingModelNative.versions(model.modelID, { page, pageSize: versionPageSize })
    if (
      sequence !== versionSequence ||
      !versionPickerVisible.value ||
      activePickerModel.value?.modelID !== model.modelID
    )
      return
    versionRows.value = result.items
    versionTotal.value = result.total
  } catch {
    if (sequence === versionSequence) message.error('物模型版本读取失败，请稍后重试。')
  } finally {
    if (sequence === versionSequence) versionLoading.value = false
  }
}

function confirmModelVersion() {
  const model = activePickerModel.value
  if (
    !canWrite.value ||
    !model ||
    !canChooseModelVersions(model) ||
    pickerRevision.value === null ||
    !versionRows.value.some(row => row.publishedRevision === pickerRevision.value)
  )
    return
  selectedModelID.value = model.modelID
  selectedRevision.value = pickerRevision.value
  modelLabel.value = `${model.name} · v${pickerRevision.value}`
  versionPickerVisible.value = false
  modelPickerVisible.value = false
}

function changedTemplateFields(): UpdateDeviceAccessTemplate {
  const saved = original.value
  if (!saved) return {}
  const patch: UpdateDeviceAccessTemplate = {}
  if (form.name.trim() !== saved.name) patch.name = form.name.trim()
  const description = nullableFormValue(form.description, saved.description)
  if (description !== saved.description) patch.description = description
  const brand = nullableFormValue(form.brand, saved.brand)
  if (brand !== saved.brand) patch.brand = brand
  const productName = nullableFormValue(form.productName, saved.productName)
  if (productName !== saved.productName) patch.productName = productName
  const modelNumber = nullableFormValue(form.modelNumber, saved.modelNumber)
  if (modelNumber !== saved.modelNumber) patch.modelNumber = modelNumber
  if (JSON.stringify(form.tags) !== JSON.stringify(saved.tags)) patch.tags = [...form.tags]
  if (protocolEditable.value) {
    const configuration = buildConfiguration()
    if (JSON.stringify(configuration) !== JSON.stringify(saved.configuration)) patch.configuration = configuration
  }
  return patch
}

function keyForWrite(kind: 'create' | 'update', fingerprint: string): string {
  const pending = kind === 'create' ? pendingCreate : pendingUpdate
  if (pending?.fingerprint === fingerprint) return pending.key
  const next = { fingerprint, key: createOperationKey() }
  if (kind === 'create') pendingCreate = next
  else pendingUpdate = next
  return next.key
}

async function save() {
  if (!canWrite.value) {
    message.error('只有租户管理员可以修改设备模板。')
    return
  }
  if (isEdit.value && (!original.value || Boolean(loadError.value))) return
  if (saving.value || loading.value) return
  try {
    await formRef.value?.validate()
  } catch {
    return
  }
  if (!isEdit.value && protocolKey.value !== 'mqtt' && !selected.value) {
    message.error('协议已不可用，请重新选择。')
    return
  }
  for (const field of selected.value?.fields ?? []) {
    const value = parameters.value[field.key]
    if (field.required && (value == null || String(value).trim() === '')) {
      message.warning('请填写' + field.label)
      return
    }
    if (
      typeof value === 'number' &&
      ((field.type === 'integer' && !Number.isSafeInteger(value)) ||
        (field.min !== undefined && value < field.min) ||
        (field.max !== undefined && value > field.max))
    ) {
      message.warning(field.label + '超出允许范围')
      return
    }
  }
  if (
    ['MODBUS_TCP', 'modbus-tcp'].includes(selected.value?.protocol ?? '') &&
    Number(parameters.value.address) + Number(parameters.value.quantity) > 65536
  ) {
    message.warning('起始地址与读取数量之和不能超过 65536。')
    return
  }
  if (
    selected.value?.protocol === 'MODBUS_TCP' &&
    'identifier' in parameters.value &&
    !/^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(String(parameters.value.identifier ?? ''))
  ) {
    message.warning('属性标识符须以字母或下划线开头，限 64 个字母、数字或下划线。')
    return
  }
  if (selected.value?.commands) {
    const codes = selected.value.allowedCodes
    if (codes && commands.value.some(row => !codes.includes(row.FunctionCode))) {
      message.warning('所选插件不支持该功能码。')
      return
    }
    const issue = commandError(commands.value)
    if (issue) {
      message.warning(issue)
      return
    }
  }
  if (form.tags.length > 32) {
    optionalExpandedNames.value = ['optional']
    message.error('标签最多支持32个。')
    return
  }
  const epoch = routeEpoch
  const sequence = ++writeSequence
  saving.value = true
  conflict.value = false
  try {
    if (!isEdit.value) {
      const body: CreateDeviceAccessTemplate = {
        name: form.name.trim(),
        description: nullable(form.description),
        brand: nullable(form.brand),
        productName: nullable(form.productName),
        modelNumber: nullable(form.modelNumber),
        tags: [...form.tags],
        configuration: buildConfiguration()
      }
      const fingerprint = JSON.stringify(body)
      const result = await templateNative.create(body, keyForWrite('create', fingerprint))
      if (epoch !== routeEpoch || sequence !== writeSequence) return
      pendingCreate = null
      message.success('模板已保存，正在读取最新内容。')
      await router.replace({ path: '/device/template/edit', query: { ...route.query, id: result.template.id } })
      return
    }

    const id = templateID.value
    const patch = changedTemplateFields()
    if (!Object.keys(patch).length) {
      message.info('没有需要保存的修改。')
      return
    }
    const fingerprint = `${id}\n${etag.value}\n${JSON.stringify(patch)}`
    const beforeModel = original.value?.configuration.model ?? null
    const afterModel = patch.configuration?.model ?? (patch.configuration ? null : beforeModel)
    if (modelBindingChanged(beforeModel, afterModel)) {
      const preview = await readModelImpact(original.value!.name, beforeModel, afterModel,
        () => templateNative.references(id, { page: 1, pageSize: 20 }))
      if (epoch !== routeEpoch || sequence !== writeSequence) return
      if (!await modelImpact.value?.confirm(preview)) return
      if (epoch !== routeEpoch || sequence !== writeSequence) return
      if (fingerprint !== `${templateID.value}\n${etag.value}\n${JSON.stringify(changedTemplateFields())}`) {
        message.warning('模板内容已变化，请重新保存并确认影响范围。')
        return
      }
    }
    await templateNative.update(id, patch, etag.value, keyForWrite('update', fingerprint))
    if (epoch !== routeEpoch || sequence !== writeSequence) return
    pendingUpdate = null
    const reloadEpoch = routeEpoch
    try {
      await loadTemplate(id, reloadEpoch)
      if (reloadEpoch === routeEpoch) {
        if (loadError.value) message.warning('模板已保存，但最新内容读取失败，请重新加载确认。')
        else message.success('模板已保存。')
      }
    } catch {
      message.warning('模板已保存，但最新内容读取失败，请重新加载确认。')
    }
  } catch (error) {
    if (epoch !== routeEpoch || sequence !== writeSequence) return
    if (error instanceof TemplateNativeError && error.status === 412) {
      conflict.value = true
      message.warning('模板已被其他人修改。当前输入已保留，请选择重新加载后再编辑。')
    } else {
      message.error(error instanceof Error ? error.message : '模板保存失败，请重试。')
    }
  } finally {
    if (epoch === routeEpoch && sequence === writeSequence) saving.value = false
  }
}

async function reloadAfterConflict() {
  if (!templateID.value) return
  await loadTemplate(templateID.value, routeEpoch)
  if (!loadError.value) conflict.value = false
}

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
          <NButton size="small" type="primary" @click="templateID && loadTemplate(templateID, routeEpoch)">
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
                    @click="openModelPicker"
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

    <NModal v-model:show="modelPickerVisible" v-bind="pickerModalProps" title="选择物模型">
      <div class="model-search">
        <NInput v-model:value="modelSearch" clearable placeholder="搜索物模型名称" @keydown.enter="searchModels" />
        <NButton type="primary" @click="searchModels">搜索</NButton>
      </div>
      <NDataTable
        ref="modelTable"
        class="model-table"
        flex-height
        :scroll-x="420"
        :loading="modelLoading"
        :columns="modelColumns"
        :data="modelRows"
        :row-key="row => row.modelID"
        :pagination="false"
      >
        <template #empty>
          <NEmpty description="没有可选择的已发布物模型" />
        </template>
      </NDataTable>
      <template v-if="modelTotal > modelPageSize" #footer>
        <NPagination
          v-model:page="modelPage"
          class="picker-pagination"
          :page-slot="5"
          :page-size="modelPageSize"
          :item-count="modelTotal"
          :disabled="modelLoading"
          @update:page="loadModels"
        />
      </template>
    </NModal>

    <NModal v-model:show="versionPickerVisible" v-bind="pickerModalProps" title="选择已发布版本">
      <p v-if="activePickerModel" class="mb-3">{{ activePickerModel.name }}</p>
      <NSpin :key="versionPage" class="version-list" :show="versionLoading">
        <NRadioGroup v-model:value="pickerRevision">
          <NSpace vertical>
            <NRadio v-for="version in versionRows" :key="version.publishedRevision" :value="version.publishedRevision">
              v{{ version.publishedRevision }} · {{ new Date(version.createdAt).toLocaleString() }}
            </NRadio>
          </NSpace>
        </NRadioGroup>
        <NEmpty v-if="!versionRows.length && !versionLoading" class="py-6" description="没有已发布版本" />
      </NSpin>
      <template #footer>
        <NSpace :justify="versionTotal > versionPageSize ? 'space-between' : 'end'">
          <NPagination
            v-if="versionTotal > versionPageSize"
            v-model:page="versionPage"
            class="picker-pagination"
            :page-slot="5"
            :page-size="versionPageSize"
            :item-count="versionTotal"
            :disabled="versionLoading"
            @update:page="loadVersions"
          />
          <NSpace>
            <NButton @click="versionPickerVisible = false">取消</NButton>
            <NButton
              type="primary"
              :disabled="
                !canWrite ||
                pickerRevision === null ||
                versionLoading ||
                !versionRows.some(row => row.publishedRevision === pickerRevision)
              "
              @click="confirmModelVersion"
            >
              使用此版本
            </NButton>
          </NSpace>
        </NSpace>
      </template>
    </NModal>
  </div>
</template>

<style scoped lang="scss">
.native-template-editor {
  min-height: 100%;
}

.editor-width {
  width: min(680px, 100%);
}

.model-search {
  display: flex;
  gap: 12px;
  margin-bottom: 12px;
}

.model-table {
  height: min(60vh, 560px);
  min-height: 144px;
}

.picker-pagination {
  flex-wrap: wrap;
  justify-content: flex-end;
  row-gap: 8px;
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

.version-list {
  overflow: auto;
}

.version-list {
  max-height: 360px;
}
</style>
