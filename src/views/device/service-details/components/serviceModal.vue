<script setup lang="ts">
import { computed, ref } from 'vue'
import { buildServiceDeviceImportItem } from '@/utils/service-device-import'
import { parseAccessConfig, previewAccessConfig } from '@/utils/service-access-json'
// import { useMessage } from "naive-ui";
import {
  batchAddServiceMenuList,
  createServiceDrop,
  getServiceAccessForm,
  putServiceDrop,
  getServiceListDrop
} from '@/service/api/plugin'
import { $t } from '@/locales'
import FormInput from './form.vue'

// const message = useMessage();
const isEdit = ref<any>(false)
const emit = defineEmits(['getList', 'isEdit'])
const serviceModals = ref<any>(false)
const formRef = ref<any>(null)
const fileInput = ref<HTMLInputElement>()
const imported = ref<Record<string, unknown> | null>(null)
const importedName = ref('')
const importError = ref('')
const reading = ref(false)
const preview = computed(() => previewAccessConfig(imported.value || {}))
function clearImport() {
  imported.value = null
  importedName.value = ''
  importError.value = ''
}
function importText(text: string, name: string) {
  clearImport()
  try {
    imported.value = parseAccessConfig(text)
    importedName.value = name
  } catch (error: any) {
    importError.value = error.message
  }
}
async function onFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  input.value = ''
  reading.value = true
  clearImport()
  try {
    if (file.size > 1048576) {
      importError.value = '配置文件应小于 1 MB'
      return
    }
    const text = await file.text()
    if (serviceModals.value) importText(text, file.name)
  } catch {
    importError.value = '文件读取失败，请重新选择'
  } finally {
    reading.value = false
  }
}
function onPaste(event: ClipboardEvent) {
  importText(event.clipboardData?.getData('text/plain') || '', '剪贴板')
}
const saving = ref(false)

const service_plugin_id = ref<any>('')
const formElements = ref<any>([])
const defaultForm = {
  name: '',
  service_plugin_id: '',
  voucher: {},
  vouchers: {},
  auth_type: 'manual' // 添加模式字段，默认为手动
}
const form = ref<any>({ ...defaultForm })
const rules = ref<any>({
  name: {
    required: true,
    trigger: ['blur', 'input'],
    message: '请输入接入点名称'
  },
  auth_type: {
    required: true,
    trigger: ['change'],
    message: '请选择模式'
  }
})
const openModal: (id: any, row?: any) => void = async (id, row) => {
  clearImport()
  if (row) {
    // 编辑模式：设置 isEdit 为 true 并填充表单数据
    isEdit.value = true
    Object.assign(form.value, row)
    const voucherData = JSON.parse(row.voucher)
    form.value.vouchers = { ...voucherData }
    if (voucherData.source_id) importText(row.voucher, '已保存的配置')
    // 从 voucher 解析的数据中回显 auth_type 到选择模式字段
    if (voucherData.auth_type) {
      form.value.auth_type = voucherData.auth_type
    }
  } else {
    // 新增模式：重置 isEdit 为 false
    isEdit.value = false
  }
  service_plugin_id.value = id
  form.value.service_plugin_id = id
  const data = await getServiceAccessForm({
    service_plugin_id: service_plugin_id.value
  })
  if (data.data) {
    formElements.value = data.data
    serviceModals.value = true
  }
}
const close: () => void = () => {
  serviceModals.value = false
  form.value = { ...defaultForm }
  form.value.vouchers = {}
  clearImport()
  // 重置编辑状态
  isEdit.value = false
}

const submitSevice: () => void = async () => {
  formRef.value?.validate(async errors => {
    if (errors || saving.value || reading.value || importError.value) return
    saving.value = true

    try {
      const config = imported.value || form.value.vouchers
      form.value.voucher = JSON.stringify({ ...config, auth_type: form.value.auth_type })
      const data: any = isEdit.value ? await putServiceDrop(form.value) : await createServiceDrop(form.value)
      if (!data || data.error) return
      const id = isEdit.value ? form.value.id : data?.data?.id

      if (!id) throw new Error('未返回接入点 ID，请先检查接入点列表')
      if (form.value.auth_type === 'auto') {
        // If discovery fails after creation, retry against this same access point.
        form.value.id = id
        isEdit.value = true
        const pageSize = 100
        const candidates: any[] = []
        let page = 1
        let total = Number.POSITIVE_INFINITY
        while (candidates.length < total) {
          const response: any = await getServiceListDrop({
            voucher: form.value.voucher,
            service_type: '',
            page,
            page_size: pageSize
          })
          if (response?.error || !response?.data) return
          const result = response.data
          const items = Array.isArray(result.list) ? result.list : []
          total =
            result.total != null && Number.isFinite(Number(result.total))
              ? Number(result.total)
              : Number.POSITIVE_INFINITY
          if (items.length === 0) break
          candidates.push(...items)
          if (items.length < pageSize && !Number.isFinite(total)) break
          page += 1
        }

        const chunkSize = 100
        let imported = 0
        for (let offset = 0; offset < candidates.length; offset += chunkSize) {
          const deviceList = candidates.slice(offset, offset + chunkSize).map(item =>
            buildServiceDeviceImportItem(item.device_number, {
              ...item,
              device_name: item.device_name || item.device_number
            })
          )
          const batch: any = await batchAddServiceMenuList({ service_access_id: id, device_list: deviceList })
          if (!batch || batch.error) return
          imported += Array.isArray(batch?.data) ? batch.data.length : 0
        }

        window.$message?.success(
          candidates.length === 0
            ? '接入点已保存，未发现可同步的设备'
            : `同步完成：发现 ${candidates.length} 项，本次新增 ${imported} 项，其余已存在`
        )
        serviceModals.value = false
        emit('getList')
      } else {
        serviceModals.value = false
        emit('isEdit', form.value.voucher, id, isEdit.value)
      }

      // 重置表单
      form.value = { ...defaultForm }
      form.value.vouchers = {}
    } catch (error: any) {
      window.$message?.error(error?.response?.data?.message || error?.message || '设备同步失败，请检查接入配置后重试')
    } finally {
      saving.value = false
    }
  })
}

defineExpose({ openModal })
</script>

<template>
  <n-modal
    v-model:show="serviceModals"
    preset="dialog"
    :title="$t('card.addNewAccessPoint')"
    class="w"
    @after-leave="close"
  >
    <n-form
      ref="formRef"
      :model="form"
      :rules="rules"
      label-placement="left"
      label-width="auto"
      require-mark-placement="right-hanging"
    >
      <n-form-item :label="$t('card.accessPointName')" path="name">
        <n-input v-model:value="form.name" placeholder="请输入接入点名称" />
      </n-form-item>
      <n-form-item :label="$t('common.selectionMode')" path="auth_type">
        <n-radio-group v-model:value="form.auth_type">
          <n-radio value="manual">{{ $t('common.manual') }}</n-radio>
          <n-radio value="auto">{{ $t('common.automatic') }}</n-radio>
        </n-radio-group>
      </n-form-item>
    </n-form>
    <div class="import-bar">
      <input
        ref="fileInput"
        data-testid="access-json-file"
        type="file"
        accept=".json,application/json"
        hidden
        @change="onFile"
      />
      <NButton :disabled="reading || saving" @click="fileInput?.click()">导入 JSON 配置</NButton>
      <input
        class="paste"
        aria-label="粘贴 JSON 配置"
        placeholder="或在此粘贴 JSON 配置"
        readonly
        :disabled="reading || saving"
        @paste.prevent="onPaste"
      />
      <NButton v-if="imported || importError" text type="primary" @click="clearImport">返回表单填写</NButton>
    </div>
    <NAlert v-if="importError" type="error" class="mb-12px">{{ importError }}</NAlert>
    <div v-else-if="imported" data-testid="access-json-preview" class="preview">
      <strong>{{ importedName }} · {{ preview.length }} 个字段</strong>
      <div class="preview-grid">
        <span v-for="field in preview" :key="field.name">
          {{ field.name }}
          <b>{{ field.display }}</b>
        </span>
      </div>
      <small>仅展示常用参数，保存时使用完整配置。接入模式以上方选择为准。</small>
    </div>
    <div v-else class="box">
      <FormInput v-model:protocol-config="form.vouchers" :form-elements="formElements"></FormInput>
    </div>
    <div class="footer">
      <NButton
        type="primary"
        class="btn"
        :loading="saving"
        :disabled="saving || reading || !!importError"
        @click="submitSevice"
      >
        {{ $t('card.saveNext') }}
      </NButton>
      <NButton @click="close">{{ $t('common.cancel') }}</NButton>
    </div>
  </n-modal>
</template>

<style lang="scss" scoped>
.import-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  margin-bottom: 16px;
}
.paste {
  color: inherit;
  background: transparent;
  padding: 6px 12px;
  border-radius: 4px;
  border: 1px solid #8885;
}
.preview {
  padding: 16px;
  border-radius: 6px;
  background: #7890b00e;
  margin-bottom: 16px;
  overflow-wrap: anywhere;
}
.preview-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 10px;
  margin: 12px 0;
}
.preview-grid b {
  margin-left: 6px;
}
.selectType {
  width: 100%;
}
.footer {
  display: flex;
  flex-direction: row-reverse;
  .btn {
    margin-left: 10px;
  }
}
.box {
  width: 100%;
  height: 100%;
}
</style>

<style lang="scss">
.w {
  width: 70% !important;
  margin-top: 15vh;
  height: max-content !important;
  max-height: 800px !important;
  overflow: auto;
}
</style>
