<script setup lang="ts">
import { useRoute } from 'vue-router'
import { computed, ref, onMounted } from 'vue'
import {
  NAlert,
  NButton,
  NCard,
  NEmpty,
  NFlex,
  NFormItem,
  NInput,
  NInputNumber,
  NModal,
  NPopconfirm,
  NSelect,
  NSpin,
  NSwitch,
  NTag
} from 'naive-ui'
import {
  listAlgorithms,
  listAlgorithmBindings,
  listAlgorithmLogs,
  saveAlgorithmBinding,
  removeAlgorithmBinding,
  type Algorithm,
  type AlgorithmBinding,
  type AlgorithmLog
} from '@/service/api/algorithm'
import { algorithmText } from './algorithm-labels'
import { validBinding, bindingPayload } from './algorithm-form'

defineOptions({ inheritAttrs: false })
const props = withDefaults(defineProps<{ id: string; scope?: 'device' | 'template' }>(), { scope: 'device' })
const target = { scope: props.scope, scope_id: props.id }
const template = props.scope === 'template'
const t = computed(algorithmText)
const catalog = ref<Algorithm[]>([])
const rows = ref<AlgorithmBinding[]>([])
const logs = ref<AlgorithmLog[]>([])
const loading = ref(false)
const saving = ref(false)
const failed = ref(false)
const logError = ref(false)
const draft = ref<AlgorithmBinding>()
const editing = ref(false)
const available = computed(() =>
  catalog.value.filter(a => a.installed && !a.enterprise && !rows.value.some(r => r.algorithm_id === a.id))
)
const nameOf = (id: string) => catalog.value.find(a => a.id === id)?.name || id

async function reload() {
  if (!props.id || loading.value) return
  loading.value = true
  try {
    const [items, bindings] = await Promise.all([listAlgorithms(), listAlgorithmBindings(target)])
    if (items.error || bindings.error) throw new Error()
    catalog.value = items.data || []
    rows.value = bindings.data || []
    failed.value = false
  } catch {
    failed.value = true
  }
  if (!template) {
    try {
      const res = await listAlgorithmLogs(props.id)
      logError.value = !!res.error
      logs.value = res.data || []
    } catch {
      logError.value = true
    }
  }
  loading.value = false
}
const route = useRoute()
onMounted(async () => {
  await reload()
  const requested = route.query.algorithm
  if (template && typeof requested === 'string' && available.value.some(a => a.id === requested)) {
    open()
    choose(requested)
  }
})

function open(row?: AlgorithmBinding) {
  editing.value = !!row
  draft.value = row
    ? bindingPayload(row)
    : { algorithm_id: '', input_key: '', output_key: '', window: 10, enabled: true }
}
function choose(id: string) {
  if (!draft.value) return
  draft.value.algorithm_id = id
  draft.value.output_key = 'algo_' + id.replace(/-/g, '_')
}
async function change(row: AlgorithmBinding, remove = false) {
  if (saving.value || loading.value) return
  saving.value = true
  try {
    const res = remove
      ? await removeAlgorithmBinding({ ...target, algorithm_id: row.algorithm_id })
      : await saveAlgorithmBinding({ ...target, ...bindingPayload(row) })
    if (res.error) throw new Error()
    draft.value = undefined
    window.$message?.success(t.value.saved)
    await reload()
  } catch {
    window.$message?.error(t.value.failed)
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <NSpin :show="loading">
    <NFlex vertical :size="16">
      <NFlex align="center" justify="space-between">
        <span class="text-secondary">{{ template ? t.templateHint : t.deviceHint }}</span>
        <NFlex align="center">
          <NButton text type="primary" @click="$router.push('/resource-hub/algorithms?tab=resources')">
            {{ t.install }}
          </NButton>
          <NButton :disabled="saving" @click="reload">{{ t.refresh }}</NButton>
          <NButton v-if="!failed && available.length" type="primary" :disabled="saving" @click="open()">
            {{ t.add }}
          </NButton>
        </NFlex>
      </NFlex>
      <NAlert v-if="failed" type="error">{{ t.loadError }}</NAlert>
      <template v-else>
        <NEmpty v-if="!rows.length && !loading" :description="available.length ? t.empty : t.allUsed" />
        <NCard v-for="row in rows" :key="row.algorithm_id" size="small">
          <NFlex align="center" justify="space-between">
            <NFlex vertical>
              <NFlex align="center">
                <strong>{{ nameOf(row.algorithm_id) }}</strong>
                <NTag size="small">
                  {{ template ? t.template : row.inherited ? t.inherited : row.has_template ? t.override : t.custom }}
                </NTag>
                <NTag size="small" :type="row.enabled ? 'success' : 'default'">{{ row.enabled ? t.on : t.off }}</NTag>
              </NFlex>
              <span class="break-all">
                {{ row.input_key }} → {{ row.output_key }} · {{ t.window }} {{ row.window }}
              </span>
            </NFlex>
            <NFlex>
              <NButton size="small" :disabled="saving" @click="open(row)">
                {{ row.inherited ? t.customize : t.edit }}
              </NButton>
              <NButton size="small" :disabled="saving" @click="change({ ...row, enabled: !row.enabled })">
                {{ row.enabled ? t.disable : t.enable }}
              </NButton>
              <NPopconfirm v-if="!row.inherited" @positive-click="change(row, true)">
                <template #trigger>
                  <NButton size="small" :disabled="saving">
                    {{ !template && row.has_template ? t.restore : t.remove }}
                  </NButton>
                </template>
                {{ template ? t.templateRemove : row.has_template ? t.revert : t.confirm }}
              </NPopconfirm>
            </NFlex>
          </NFlex>
        </NCard>
      </template>
      <template v-if="!template">
        <strong>{{ t.logs }}</strong>
        <NAlert v-if="logError" type="error">{{ t.loadError }}</NAlert>
        <NEmpty v-else-if="!logs.length && !loading" :description="t.noLogs" />
        <NFlex v-for="(log, index) in logs" v-else :key="index" class="break-all">
          <span>{{ new Date(log.created_at).toLocaleString() }}</span>
          <strong>{{ nameOf(log.algorithm_id) }}</strong>
          <span v-if="log.error" class="text-error">{{ log.error }}</span>
          <span v-else>{{ log.output_key }} = {{ log.value ?? '—' }}</span>
        </NFlex>
      </template>
    </NFlex>
    <NModal
      :show="!!draft"
      preset="card"
      :title="editing ? t.edit : t.add"
      style="width: min(520px, 95vw)"
      :closable="!saving"
      :mask-closable="false"
      :close-on-esc="!saving"
      @update:show="draft = undefined"
    >
      <template v-if="draft">
        <NFormItem :label="t.select">
          <strong v-if="editing">{{ nameOf(draft.algorithm_id) }}</strong>
          <NSelect
            v-else
            :value="draft.algorithm_id || null"
            :options="available.map(a => ({ label: a.name, value: a.id }))"
            @update:value="choose"
          />
        </NFormItem>
        <NFormItem :label="t.input"><NInput v-model:value="draft.input_key" placeholder="temperature" /></NFormItem>
        <NFormItem :label="t.output">
          <NInput v-model:value="draft.output_key" placeholder="algo_temperature" />
        </NFormItem>
        <NFlex>
          <NFormItem :label="t.window">
            <NInputNumber v-model:value="draft.window" :min="3" :max="100" :precision="0" />
          </NFormItem>
          <NFormItem :label="t.enabled"><NSwitch v-model:value="draft.enabled" /></NFormItem>
        </NFlex>
        <NAlert type="info">{{ t.hint }}</NAlert>
        <NFlex justify="end" class="mt-4">
          <NButton :disabled="saving" @click="draft = undefined">{{ t.cancel }}</NButton>
          <NButton type="primary" :loading="saving" :disabled="!validBinding(draft)" @click="change(draft)">
            {{ t.save }}
          </NButton>
        </NFlex>
      </template>
    </NModal>
  </NSpin>
</template>
