<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { NButton, NFlex, NSelect, NRadioGroup, NRadioButton, NCard, NForm } from 'naive-ui'
import type { RuleDefinition } from '@/service/api/automation-rules'
import { deviceNative } from '@/service/api/device-native'
import { templateNative } from '@/service/api/template-native'
import { thingModelNative } from '@/service/api/thingmodel-native'
import type { ModelField } from '@/service/api/thingmodel-native-transport'
import { newAlarmTrigger, reverseAlarmThreshold } from '@/utils/automation/device-alarm'
import RuleNotification from '@/views/notification-live/RuleNotification.vue'
import AutomationFields from './automation-fields.vue'
import AlarmTriggerFields from './alarm-trigger-fields.vue'
const definition = defineModel<RuleDefinition>({ required: true })
const name = defineModel<string>('name', { required: true })
const props = defineProps<{ locked: boolean; editing: boolean }>()
const alarm = computed(() => definition.value.alarm!)
const recoverySuggestion = computed(() => reverseAlarmThreshold(definition.value.trigger))
function addReverseRecovery() {
  if (definition.value.recovery) return
  const recovery = reverseAlarmThreshold(definition.value.trigger)
  if (recovery) definition.value.recovery = recovery
}
const detector = computed(() => alarm.value.sources.includes('detector'))
const scope = computed(() => definition.value.trigger_scope)
const devices = computed(() => scope.value?.device_ids ?? [])
const templates = computed(() => scope.value?.device_config_ids ?? [])
const names = ref<Record<string, string>>({})
const fields = ref<ModelField[]>([])
const metadataError = ref('')
const changedScope = ref(false)
const scopeKind = ref<'device' | 'template'>('device')
const searchOptions = ref<{ label: string; value: string }[]>([])
let searchGeneration = 0
async function search(input = '') {
  const generation = ++searchGeneration
  try {
    const params = { page: 1, pageSize: 40, search: input }
    const { items } = scopeKind.value === 'device' ? await deviceNative.list(params) : await templateNative.list(params)
    if (generation === searchGeneration)
      searchOptions.value = items.map(item => ({
        value: item.id,
        label: item.name + ('deviceNumber' in item ? ' · ' + item.deviceNumber : '')
      }))
  } catch {
    if (generation === searchGeneration) searchOptions.value = []
  }
}
function changeScope(id: string) {
  definition.value.trigger_scope = scopeKind.value === 'device' ? { device_ids: [id] } : { device_config_ids: [id] }
  definition.value.targets = { ...definition.value.trigger_scope, max_targets: scopeKind.value === 'device' ? 1 : 200 }
  changedScope.value = true
}
const specificDevices = computed(() => [
  ...new Set(
    [...(definition.value.trigger.groups ?? []), ...(definition.value.recovery?.groups ?? [])].flatMap(g =>
      g.conditions.map(c => c.device_id).filter((id): id is string => !!id)
    )
  )
])
const scopeText = computed(
  () =>
    [...devices.value, ...templates.value].map(id => names.value[id] || '名称读取中').join('、') ||
    (specificDevices.value.length
      ? specificDevices.value.map(id => names.value[id] || '指定设备').join('、')
      : '按规则条件匹配')
)
watch(
  // Editing groups or generating recovery must not reset an unchanged metric menu.
  () => JSON.stringify([devices.value, templates.value, specificDevices.value]),
  async (_, __, cleanup) => {
    let current = true
    cleanup(() => {
      current = false
    })
    fields.value = []
    metadataError.value = ''
    const found: Record<string, string> = {}
    try {
      const bindings = await Promise.all([
        ...[...new Set([...devices.value, ...specificDevices.value])].map(async id => {
          const { device } = await deviceNative.get(id)
          found[id] = device.name
          return device.modelBinding
        }),
        ...templates.value.map(async id => {
          const { template } = await templateNative.get(id)
          found[id] = template.name
          return template.configuration.model
        })
      ])
      const unique = new Map(bindings.filter(b => b?.modelId).map(b => [b!.modelId + ':' + b!.publishedRevision, b!]))
      const snapshots = await Promise.all(
        [...unique.values()].map(b => thingModelNative.version(b.modelId, b.publishedRevision))
      )
      if (current) {
        fields.value =
          snapshots[0]?.model.fields.filter(
            f =>
              (f.kind === 'EVENT' ? f.access.observe : f.access.read) &&
              snapshots.every(s =>
                s.model.fields.some(
                  other =>
                    other.kind === f.kind &&
                    other.identifier === f.identifier &&
                    other.unit === f.unit &&
                    other.valueType?.kind === f.valueType?.kind
                )
              )
          ) ?? []
        if (!fields.value.length && bindings.length) metadataError.value = '未找到可选的已发布指标'
      }
    } catch {
      if (current) metadataError.value = '设备或物模型读取失败'
    } finally {
      if (current)
        names.value = Object.fromEntries(
          [...new Set([...devices.value, ...templates.value, ...specificDevices.value])].map(id => [
            id,
            found[id] || '名称不可用'
          ])
        )
    }
  },
  { immediate: true }
)
const notification = computed({
  get: () =>
    alarm.value.notify_alias_id
      ? 'needs-selection'
      : alarm.value.notify_use_default
        ? ''
        : alarm.value.notify_policy_id || 'record-only',
  set: (id: string | null) => {
    delete alarm.value.notify_alias_id
    delete alarm.value.notify_policy_id
    delete alarm.value.notify_revision
    alarm.value.notify_use_default = id === ''
    if (id && id !== 'record-only') alarm.value.notify_policy_id = id
  }
})
function validation() {
  delete alarm.value.notify_revision
  if (!name.value.trim()) return '请填写规则名称'
  if (detector.value && !props.editing && !devices.value.length && !templates.value.length)
    return '请选择适用设备或模板'
  for (const [label, t] of [
    ['触发', definition.value.trigger],
    ['恢复', definition.value.recovery]
  ] as const) {
    for (const [groupIndex, g] of (t?.groups ?? []).entries())
      for (const [index, c] of g.conditions.entries()) {
        const location = label + '条件（第' + (groupIndex + 1) + '组，第' + (index + 1) + '项）'
        if (!c.key) return location + '请选择指标或事件'
        if (!c.value?.trim() && c.operator !== 'exists') return location + '请填写比较值或选择状态'
        if (
          changedScope.value &&
          c.signal !== 'status' &&
          !fields.value.some(f => f.identifier === c.key && f.kind.toLowerCase() === c.signal)
        )
          return '适用范围已变更，请重新选择匹配的指标'
      }
  }
  return ''
}
defineExpose({ validation, names })
</script>
<template>
  <NForm class="alarm-editor" label-placement="left" label-width="80" size="small" :submit-on-enter="false">
    <AutomationFields
      v-model:name="name"
      v-model:description="definition.description"
      placeholder="例如：温室高温告警"
      :hide-conditions="!detector"
    >
      <template #conditions>
        <NFlex vertical class="mt-1 w-100%">
          <NFlex v-if="!locked && !editing" align="center" :wrap="false">
            <span class="shrink-0">适用范围</span>
            <NSelect
              v-model:value="scopeKind"
              style="width: 100px; flex: none"
              :options="[
                { label: '设备', value: 'device' },
                { label: '模板', value: 'template' }
              ]"
              @update:value="
                () => {
                  definition.trigger_scope = {}
                  definition.targets = {}
                  changedScope = true
                  searchOptions = []
                  search()
                }
              "
            />
            <NSelect
              :value="(scopeKind === 'device' ? devices : templates)[0] ?? null"
              remote
              filterable
              :options="searchOptions"
              :fallback-option="(id: string) => ({ value: id, label: names[id] || '已选择' })"
              placeholder="按名称搜索"
              @search="search"
              @update:show="v => v && search()"
              @update:value="changeScope"
            />
          </NFlex>
          <p v-if="metadataError">{{ metadataError }}</p>
          <AlarmTriggerFields
            :trigger="definition.trigger"
            :fields="fields"
            title="触发"
            :device-names="names"
            :scope-text="scopeText"
            :template-scope="!!templates.length"
          />
          <strong v-if="definition.recovery">恢复条件</strong>
          <AlarmTriggerFields
            v-if="definition.recovery"
            :trigger="definition.recovery"
            :fields="fields"
            title="恢复"
            :device-names="names"
            :scope-text="scopeText"
            :template-scope="!!templates.length"
          />
          <template v-if="!definition.recovery">
            <p class="recovery-warning">未设置恢复条件，告警不会自动恢复。如需自动恢复，请添加恢复条件。</p>
            <NFlex align="center">
              <NButton
                size="small"
                type="primary"
                secondary
                :disabled="!recoverySuggestion"
                @click="addReverseRecovery"
              >
                按触发条件反向生成恢复条件
              </NButton>
              <NButton text size="small" @click="definition.recovery = newAlarmTrigger()">＋ 添加恢复条件</NButton>
            </NFlex>
            <p v-if="recoverySuggestion">
              将生成 {{ recoverySuggestion.groups[0].conditions[0].key }}
              {{ recoverySuggestion.groups[0].conditions[0].operator }}
              {{ recoverySuggestion.groups[0].conditions[0].value }}，满足时立即恢复。生成后可调整。
            </p>
            <p v-else>填写单个遥测或属性阈值后可反向生成，例如高于 5 米触发、不高于 5 米恢复。其他条件请手动添加。</p>
          </template>
          <template v-else>
            <p>恢复阈值和持续时间可单独调整。修改触发条件后，请核对恢复条件。</p>
            <NButton text size="small" @click="delete definition.recovery">移除自定义恢复条件</NButton>
          </template>
        </NFlex>
      </template>
      <NCard class="mt-1 w-[calc(100%-78px)]" size="small">
        <NFlex vertical>
          <p v-if="!detector">
            {{
              alarm.allowed_sources?.includes('automation')
                ? '由场景联动触发，条件在联动的“如果”中设置。'
                : '由事件触发'
            }}
          </p>
          <NFlex align="center">
            <strong>触发告警</strong>
            告警级别
            <NRadioGroup v-model:value="alarm.level">
              <NRadioButton value="L">低</NRadioButton>
              <NRadioButton value="M">中</NRadioButton>
              <NRadioButton value="H">高</NRadioButton>
            </NRadioGroup>
          </NFlex>
          <strong>通知</strong>
          <RuleNotification v-model:policy="notification" />
        </NFlex>
      </NCard>
    </AutomationFields>
  </NForm>
</template>
<style scoped>
.alarm-editor .recovery-warning {
  color: var(--n-warning-color, #a4540b);
}
.alarm-editor p {
  font-size: 13px;
}
</style>
