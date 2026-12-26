<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { NAlert, NButton, NModal, NSpace } from 'naive-ui'
import type { ModelImpact, ModelVersion } from './model-impact'
const props = withDefaults(defineProps<{ locale?: string }>(), { locale: 'zh-CN' })
const english = computed(() => props.locale.toLowerCase().startsWith('en'))
const visible = ref(false)
const impact = ref<ModelImpact | null>(null)
let resolve: ((confirmed: boolean) => void) | undefined
function finish(confirmed: boolean) {
  visible.value = false
  resolve?.(confirmed)
  resolve = undefined
}
function confirm(value: ModelImpact): Promise<boolean> {
  finish(false)
  impact.value = value
  visible.value = true
  return new Promise(done => { resolve = done })
}
function label(value: ModelVersion) {
  return value ? `${value.modelId} · v${value.publishedRevision}` : english.value ? 'No model binding' : '未绑定物模型'
}
onBeforeUnmount(() => finish(false))
defineExpose({ confirm })
</script>

<template>
  <NModal :show="visible" preset="card" :title="english ? 'Confirm model version change' : '确认变更物模型版本'" style="width: 620px; max-width: 95vw" :mask-closable="false" @close="finish(false)" @update:show="value => { if (!value) finish(false) }">
    <template v-if="impact">
      <p>{{ english ? 'Update 1 template: ' : '本次修改 1 个模板：' }}{{ impact.templateName }}</p>
      <p>{{ english ? 'Current version: ' : '原版本：' }}{{ label(impact.before) }}</p>
      <p>{{ english ? 'Target version: ' : '目标版本：' }}{{ label(impact.after) }}</p>
      <p>{{ english ? 'Currently bound devices: ' : '当前绑定设备：' }}{{ impact.deviceCount }}{{ english ? '' : ' 台' }}</p>
      <ul v-if="impact.devices.length">
        <li v-for="device in impact.devices" :key="device.id">{{ device.displayName }}（{{ device.id }}）</li>
      </ul>
      <p v-if="impact.deviceCount > impact.devices.length">{{ english ? `Showing first ${impact.devices.length} of ${impact.deviceCount} devices.` : `仅展示前 ${impact.devices.length} 台，合计 ${impact.deviceCount} 台。` }}</p>
      <NAlert type="warning">{{ english ? 'This count reflects bindings at query time. Devices added or removed before saving may change the scope. Saving a template does not confirm runtime application; check device details and runtime results. Other templates keep their selected versions. Publishing a new version does not upgrade existing templates automatically.' : '设备数为本次查询时的绑定范围，保存前新增或移出的设备可能改变范围。模板保存成功不代表设备运行时已应用新版本，请核对设备详情和运行结果。其他模板保持原版本；发布新版不会自动升级旧模板。' }}</NAlert>
    </template>
    <template #footer>
      <NSpace justify="end">
        <NButton @click="finish(false)">{{ english ? 'Cancel' : '取消' }}</NButton>
        <NButton type="primary" @click="finish(true)">{{ english ? 'Confirm change and save' : '确认变更并保存' }}</NButton>
      </NSpace>
    </template>
  </NModal>
</template>
