<script setup lang="ts">
import { nanoid } from '@sa/utils'
import RegistrationGroups from '@tp/device-foundation/RegistrationGroups.vue'
import { initialRegistrationGroups, loadRegistrationGroups, registrationGroupMessages } from '@tp/device-foundation/groups'
import { useAppStore } from '@/store/modules/app'
import { deviceGroupNative } from '@/service/api/device-group-native'
import { computed, onMounted, ref, watch } from 'vue'
import type { FormInst } from 'naive-ui'
import { useDialog, useMessage } from 'naive-ui'
import { deviceNative, DeviceNativeError } from '@/service/api/device-native'
import type { CreateDevice, Device } from '@/service/api/device-native'
import { templateNative } from '@/service/api/template-native'
import { getMarketTemplates, getMarketTemplateDetail, installFromMarket } from '@/service/api/market'
import { marketTemplateCompatibility } from '../../config/market-template-compatibility'
import {
  createNativeDeviceRegistrationAttempt,
  selectFirstCredentialKind,
  shouldRetainNativeDeviceRegistrationAttempt
} from './native-device-registration'
import type { FirstCredentialKind } from './native-device-registration'
import { $t } from '@/locales'
import MarketLoginModal from '../../config/modules/market-login-modal.vue'
import { useMarketAuth } from '../../config/composables/use-market-auth'

const props = defineProps<{
  configOptions: any[]
  initialConfigId?: string
  nextCallback: () => void
  // eslint-disable-next-line no-unused-vars
  setDeviceCallback: (device: Device, credentialKind: FirstCredentialKind | null) => void
}>()
const appStore = useAppStore()
const groupText = computed(() => registrationGroupMessages(appStore.locale))
const initialGroupIds = ref<string[]>([])
const loadGroups = () => loadRegistrationGroups(query => deviceGroupNative.list(query))
const formRef = ref<FormInst | null>(null)
const message = useMessage()
const dialog = useDialog()
const { isLoggedIn, requireMarketToken, clearToken } = useMarketAuth()
const marketLoginRef = ref<InstanceType<typeof MarketLoginModal>>()
const marketOptions = ref<any[]>([])
const installedLocalOptions = ref<any[]>([])
const selectedTemplateValue = ref('')
const pendingMarketOption = ref<any | null>(null)
const marketLoading = ref(false)
const installLoading = ref(false)
const creating = ref(false)
const createAttempt = ref<{ payload: CreateDevice; key: string } | null>(null)
const createOutcomeUnknown = ref(false)
const firstCredentialKind = ref<FirstCredentialKind | null>(null)
const confirmedDevice = ref<Device | null>(null)
const formValue = ref({
  name: '',
  label: [],
  device_config_id: ''
})
const rules = {
  name: {
    required: true,
    message: $t('custom.devicePage.enterDeviceName'),
    trigger: 'input'
  }
}

const localOptions = computed(() => {
  const optionMap = new Map<string, any>()
  ;[...(props.configOptions || []), ...installedLocalOptions.value].forEach(option => {
    if (option?.id) {
      optionMap.set(option.id, option)
    }
  })
  return Array.from(optionMap.values())
})

const isModbus = (mode?: string, protocol?: string) =>
  mode === 'protocol_connector' && /^modbus[_-]tcp$/i.test(protocol ?? '')
const modbusKind = computed(() => {
  const option = localOptions.value.find(o => o.id === formValue.value.device_config_id)
  if (option?.deviceKind === 'standalone' && !option.modbusDirect) return ''
  return isModbus(option?.accessMode, option?.protocol) ? option?.deviceKind : ''
})
const host = ref('')
const port = ref<number | null>(502)
const registration = ref('')
const gateway = ref<string | null>(null)
const address = ref<number | null>(1)
const gateways = ref<{ label: string; value: string }[]>([])
const fetchingGateways = ref(false)
watch(
  modbusKind,
  async (kind, _, onCleanup) => {
    host.value = ''
    port.value = 502
    registration.value = ''
    gateway.value = null
    address.value = 1
    gateways.value = []
    if (kind !== 'subdevice') return
    let active = true
    onCleanup(() => {
      active = false
    })
    fetchingGateways.value = true
    try {
      const templates = new Set(
        localOptions.value.filter(o => o.deviceKind === 'gateway' && isModbus(o.accessMode, o.protocol)).map(o => o.id)
      )
      for (let page = 1; active; page++) {
        const data = await deviceNative.list({ page, pageSize: 100, deviceKind: 'gateway' })
        if (!active) return
        gateways.value.push(
          ...data.items
            .filter(d => d.administrativeState === 'enabled' && templates.has(d.templateId))
            .map(d => ({ value: d.id, label: d.name }))
        )
        if (!data.items.length || page * 100 >= data.total) break
      }
    } catch {
      if (active) message.error('读取网关失败，请重新选择模板。')
    } finally {
      if (active) fetchingGateways.value = false
    }
  },
  { immediate: true }
)
const templateOptions = computed(() => {
  const options: any[] = [
    {
      label: $t('custom.devicePage.unlimitedDeviceConfig'),
      value: ''
    }
  ]

  if (localOptions.value.length > 0) {
    options.push({
      type: 'group',
      label: $t('device_template.localTemplates'),
      key: 'local-templates',
      children: localOptions.value.map(option => ({
        label: option.name,
        value: `local:${option.id}`,
        source: 'local',
        deviceConfigId: option.id
      }))
    })
  }

  if (marketOptions.value.length > 0) {
    options.push({
      type: 'group',
      label: $t('device_template.marketTemplates'),
      key: 'market-templates',
      children: marketOptions.value.map(option => ({
        label: option.name,
        value: `market:${option.id}`,
        source: 'market',
        marketTemplateId: option.id,
        version: option.version
      }))
    })
  }

  return options
})

const fetchMarketTemplateOptions = async () => {
  marketLoading.value = true
  try {
    const res: any = await getMarketTemplates({
      page: 1,
      page_size: 99,
      sort_by: 'latest'
    })
    if (res.error) {
      message.warning($t('market.loadFailed'))
      return
    }
    marketOptions.value = res.data?.list || (Array.isArray(res.data) ? res.data : [])
  } catch {
    message.warning($t('market.loadFailed'))
  } finally {
    marketLoading.value = false
  }
}

// Keep explicit names intact when the operator switches templates.
let suggestedName = ''
const applyLocalSelection = (value: string) => {
  pendingMarketOption.value = null
  selectedTemplateValue.value = value
  formValue.value.device_config_id = value.startsWith('local:') ? value.slice('local:'.length) : ''
  if (!formValue.value.name.trim() || formValue.value.name === suggestedName) {
    const option = localOptions.value.find(o => o.id === formValue.value.device_config_id)
    suggestedName = modbusKind.value === 'standalone' && option?.name ? option.name.slice(0, 64) : ''
    formValue.value.name = suggestedName
    formRef.value?.restoreValidation()
  }
}

function applyInitialConfigSelection() {
  const configId = props.initialConfigId
  if (!configId || formValue.value.device_config_id || !localOptions.value.some(option => option.id === configId)) {
    return
  }
  applyLocalSelection(`local:${configId}`)
}

watch([() => props.initialConfigId, localOptions], applyInitialConfigSelection, { immediate: true })

const showMissingPlugins = (plugins: any[]) => {
  if (!plugins?.length) return

  const pluginNames = plugins
    .map(plugin => {
      const version = plugin.min_version ? ` (≥${plugin.min_version})` : ''
      const required = plugin.required ? $t('market.pluginRequired') : $t('market.pluginOptional')
      return `${plugin.plugin_name}${version} [${required}]`
    })
    .join('\n')

  dialog.warning({
    title: $t('market.missingPluginsTitle'),
    content: `${$t('market.missingPluginsMessage')}\n\n${pluginNames}\n\n${$t('market.contactAdmin')}`,
    positiveText: $t('common.confirm')
  })
}

const doInstallPendingTemplate = async () => {
  const option = pendingMarketOption.value
  const token = await requireMarketToken()
  if (!option || installLoading.value) return
  if (!token) {
    marketLoginRef.value?.open()
    return
  }

  installLoading.value = true
  try {
    const detailRes: any = await getMarketTemplateDetail(option.id)
    const compatibility = detailRes.error ? 'unavailable' : marketTemplateCompatibility(detailRes.data, option.version)
    if (compatibility !== 'native') {
      throw new Error(
        $t(compatibility === 'legacy' ? 'market.compatibility.legacy' : 'market.compatibility.unavailable')
      )
    }
    const res: any = await installFromMarket({
      market_template_id: option.id,
      version: option.version,
      market_token: token
    })
    if (res.error) {
      throw new Error(res.error?.msg || $t('market.installFailed'))
    }

    const data = res.data
    const deviceConfigId = data?.device_config_id || data?.device_config?.id
    if (!deviceConfigId) {
      throw new Error($t('market.installFailed'))
    }

    const { template } = await templateNative.get(deviceConfigId)
    installedLocalOptions.value.push({
      id: template.id,
      name: template.name,
      deviceKind: template.configuration.deviceKind,
      accessMode: template.configuration.access.mode,
      modbusDirect: Array.isArray(template.configuration.access.parameters?.CommandRawList),
      protocol: template.configuration.access.protocol
    })
    applyLocalSelection(`local:${template.id}`)
    message.success($t('market.installSuccess'))
    showMissingPlugins(data?.missing_plugins || [])
  } catch (error: any) {
    if (error?.response?.status === 401) {
      clearToken()
      installLoading.value = false
      message.error($t('market.tokenExpired'))
      marketLoginRef.value?.open()
      return
    }
    pendingMarketOption.value = null
    message.error(error?.message || $t('market.installFailed'))
  } finally {
    installLoading.value = false
  }
}

const beginMarketTemplateInstall = (option: any) => {
  pendingMarketOption.value = option
  if (!isLoggedIn()) {
    marketLoginRef.value?.open()
    return
  }
  void doInstallPendingTemplate()
}

const handleTemplateChange = (value: string) => {
  if (!value.startsWith('market:')) {
    applyLocalSelection(value)
    return
  }

  const marketTemplateId = value.slice('market:'.length)
  const option = marketOptions.value.find(item => item.id === marketTemplateId)
  if (!option) return

  dialog.warning({
    title: $t('market.installConfirmTitle'),
    content: `${option.name}\n${$t('market.downloadRequired')}`,
    positiveText: $t('market.downloadAndUse'),
    negativeText: $t('common.cancel'),
    onPositiveClick: () => {
      beginMarketTemplateInstall(option)
    }
  })
}

const onMarketLoginSuccess = () => {
  void doInstallPendingTemplate()
}

function handleValidateClick(e: MouseEvent) {
  e.preventDefault()
  if (installLoading.value || creating.value) return
  if (confirmedDevice.value) {
    try {
      props.setDeviceCallback(confirmedDevice.value, firstCredentialKind.value)
      props.nextCallback()
    } catch {
      message.warning('设备已登记，但页面暂未切换。请重试查看登记结果。')
    }
    return
  }
  formRef.value?.validate(async errors => {
    if (!errors) {
      creating.value = true
      let postStarted = Boolean(createAttempt.value)
      const previouslyUnknown = createOutcomeUnknown.value
      let createdDevice: Device | null = null
      try {
        if (!createAttempt.value) {
          const templateId = formValue.value.device_config_id
          const template = templateId ? (await templateNative.get(templateId)).template : null
          firstCredentialKind.value = selectFirstCredentialKind(template?.configuration)
          createAttempt.value = createNativeDeviceRegistrationAttempt(
            {
              name: formValue.value.name,
              tags: formValue.value.label,
              deviceKind: template?.configuration.deviceKind ?? 'standalone',
              ...(isModbus(template?.configuration.access.mode, template?.configuration.access.protocol)
                ? {
                    modbus:
                      template?.configuration.deviceKind !== 'standalone' ||
                      Array.isArray(template.configuration.access.parameters?.CommandRawList),
                    endpoint: { host: host.value, port: port.value, unitId: address.value },
                    modbusRegPkg: registration.value,
                    gatewayId: gateway.value ?? undefined,
                    subdeviceAddress: String(address.value ?? '')
                  }
                : {}),
              ...(templateId ? { templateId } : {})
            },
            nanoid()
          )
          createAttempt.value.payload = {
            ...createAttempt.value.payload,
            initialGroupIds: initialRegistrationGroups(initialGroupIds.value, appStore.locale)
          }
        }

        const attempt = createAttempt.value
        if (!attempt) throw new Error('设备登记请求未准备好。')
        postStarted = true
        const result = await deviceNative.create(attempt.payload, attempt.key)
        createdDevice = result.device
      } catch (error) {
        const status = error instanceof DeviceNativeError ? error.status : undefined
        const retainAttempt = postStarted && shouldRetainNativeDeviceRegistrationAttempt(status, previouslyUnknown)
        createOutcomeUnknown.value = retainAttempt
        if (!retainAttempt) {
          createAttempt.value = null
        }
        message.error(
          createOutcomeUnknown.value
            ? `登记结果仍未确认${status ? `（接口状态 ${status}）` : ''}。请用相同内容重试，系统会复用原请求编号。`
            : error instanceof Error
              ? error.message
              : '设备登记失败'
        )
        return
      } finally {
        creating.value = false
      }

      if (!createdDevice) return
      createAttempt.value = null
      createOutcomeUnknown.value = false
      confirmedDevice.value = createdDevice
      try {
        props.setDeviceCallback(confirmedDevice.value, firstCredentialKind.value)
        props.nextCallback()
      } catch {
        message.warning('设备已登记，但页面暂未切换。请返回设备列表刷新查看。')
      }
    } else {
      message.error($t('custom.devicePage.validationFailed'))
    }
  })
}

onMounted(() => {
  void fetchMarketTemplateOptions()
})
</script>

<template>
  <div>
    <n-card :bordered="false">
      <n-form ref="formRef" :label-width="80" :model="formValue" :rules="rules" size="small">
        <n-form-item :label="$t('custom.devicePage.deviceName')" path="name">
          <n-input
            v-model:value="formValue.name"
            :placeholder="$t('custom.devicePage.inputDeviceName')"
            :disabled="Boolean(createAttempt || confirmedDevice)"
          />
        </n-form-item>
        <n-form-item :label="$t('custom.devicePage.label')" path="label">
          <n-dynamic-tags v-model:value="formValue.label" :disabled="Boolean(createAttempt || confirmedDevice)" />
        </n-form-item>
        <n-form-item :label="groupText.label">
          <RegistrationGroups
            v-model:value="initialGroupIds"
            :load="loadGroups"
            :locale="appStore.locale"
            :disabled="creating || Boolean(createAttempt || confirmedDevice)"
          />
        </n-form-item>
        <n-form-item :label="$t('device_template.equipmentConfig')" path="device_config_id">
          <n-select
            :value="selectedTemplateValue"
            :placeholder="$t('custom.devicePage.selectDeviceConfig')"
            :options="templateOptions"
            :loading="marketLoading"
            :disabled="installLoading || Boolean(createAttempt || confirmedDevice)"
            filterable
            @update:value="handleTemplateChange"
          />
        </n-form-item>
        <template v-if="modbusKind === 'standalone'">
          <n-form-item label="IP 地址" required>
            <n-input
              v-model:value="host"
              placeholder="如 192.168.1.100"
              :disabled="creating || Boolean(createAttempt || confirmedDevice)"
            />
          </n-form-item>
          <div class="grid grid-cols-2 gap-3">
            <n-form-item label="端口" required>
              <n-input-number
                v-model:value="port"
                :min="1"
                :max="65535"
                :precision="0"
                :disabled="creating || Boolean(createAttempt || confirmedDevice)"
              />
            </n-form-item>
            <n-form-item label="从站地址" required>
              <n-input-number
                v-model:value="address"
                :min="1"
                :max="247"
                :precision="0"
                :disabled="creating || Boolean(createAttempt || confirmedDevice)"
              />
            </n-form-item>
          </div>
          <p class="mb-4 text-sm text-gray-500">
            插件将主动连接设备。请确认设备地址和端口已获授权，且插件所在网络可访问。
          </p>
        </template>
        <n-form-item v-if="modbusKind === 'gateway'" label="网关注册包" required>
          <n-input
            v-model:value="registration"
            type="password"
            autocomplete="new-password"
            placeholder="输入网关连接时发送的注册包"
            :disabled="creating || Boolean(createAttempt || confirmedDevice)"
          />
        </n-form-item>
        <template v-if="modbusKind === 'subdevice'">
          <n-form-item label="所属网关" required>
            <n-select
              v-model:value="gateway"
              filterable
              :loading="fetchingGateways"
              :options="gateways"
              placeholder="选择 Modbus TCP 网关"
              :disabled="creating || Boolean(createAttempt || confirmedDevice)"
            />
          </n-form-item>
          <p v-if="!fetchingGateways && !gateways.length" class="mb-4">请先创建并启用 Modbus TCP 网关。</p>
          <n-form-item label="从站号" required>
            <n-input-number
              v-model:value="address"
              :min="1"
              :max="247"
              :precision="0"
              :disabled="creating || Boolean(createAttempt || confirmedDevice)"
            />
          </n-form-item>
        </template>
        <p v-if="!selectedTemplateValue" class="mb-4 text-sm text-gray-500">
          不选模板时，设备默认通过 MQTT 直连，创建后自动生成 MQTT 用户名，密码留空。
        </p>
        <n-form-item>
          <n-button
            type="primary"
            attr-type="button"
            :loading="installLoading || creating"
            :disabled="installLoading || creating"
            @click="handleValidateClick"
          >
            {{ createOutcomeUnknown ? '用原内容重试登记' : confirmedDevice ? '继续查看登记结果' : '创建设备' }}
          </n-button>
        </n-form-item>
      </n-form>
    </n-card>
    <MarketLoginModal ref="marketLoginRef" @login-success="onMarketLoginSuccess" />
  </div>
</template>

<style scoped></style>
