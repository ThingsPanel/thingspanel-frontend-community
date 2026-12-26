<script setup lang="ts">
import { NAlert, NButton, NDrawer, NDrawerContent, NEmpty, NList, NListItem, NSpace, NSpin, NTag } from 'naive-ui'
import { computed, onMounted, ref } from 'vue'
import { request, type Context, type Entry } from './api'
import CalculationEditor from './CalculationEditor.vue'

const props = defineProps<{ modelId: string; quickName?: string }>()
const emit = defineEmits<{ close: [] }>()
const data = ref<Context>()
const error = ref('')
const open = ref(props.quickName !== undefined)
const entry = ref<Entry>()
const loading = ref(false)
async function load() {
  loading.value = true
  error.value = ''
  data.value = undefined
  try {
    data.value = await request<Context>('context?modelID=' + encodeURIComponent(props.modelId))
  } catch (e) {
    error.value = String(e)
  } finally {
    loading.value = false
  }
}
onMounted(load)
function close(saved = false) {
  open.value = false
  if (props.quickName !== undefined) emit('close')
  else if (saved) load()
}
function edit(item?: Entry) {
  entry.value = item
  open.value = true
}
const title = computed(
  () => (entry.value ? '编辑' : '新增') + '计算字段' + (props.quickName ? ' · ' + props.quickName : '')
)
</script>
<template>
  <section v-if="quickName === undefined">
    <n-space>
      <n-button type="primary" :disabled="!data" @click="edit()">新增计算字段</n-button>
      <n-button :loading="loading" @click="load">刷新</n-button>
    </n-space>
    <n-alert v-if="error" type="error">{{ error }}</n-alert>
    <n-empty v-else-if="data && !data.definitions.length" description="暂无计算字段" />
    <n-list v-else-if="data">
      <n-list-item v-for="item in data.definitions" :key="item.definition.key">
        <n-space align="center">
          <strong>{{ item.definition.name }} · {{ item.definition.key }}</strong>
          <n-tag size="small">
            {{ item.definition.output === 'ATTRIBUTE' ? '只读属性' : '遥测' }} {{ item.definition.unit }}
          </n-tag>
          <n-tag size="small" :type="item.published ? 'success' : 'default'">
            {{ item.published ? '已发布' : '草稿' }}
          </n-tag>
          <span v-if="item.activePublishedRevision">
            模型 v{{ item.activePublishedRevision }} · 发布时选中 {{ item.activeDeviceIDs.length }} 台
          </span>
        </n-space>
        <div>{{ item.definition.expression }} · {{ item.definition.inputs.map(i => i.identifier).join('，') }}</div>
        <template #suffix>
          <n-button
            v-if="!item.activePublishedRevision || item.activePublishedRevision === data.publishedRevision"
            @click="edit(item)"
          >
            编辑
          </n-button>
          <span v-else>旧版保留，请另建标识</span>
        </template>
      </n-list-item>
    </n-list>
  </section>
  <n-drawer :show="open" width="min(680px, 100vw)" :mask-closable="false" :close-on-esc="false">
    <n-drawer-content :title="title">
      <n-spin :show="loading">
        <n-alert v-if="error" type="error">
          {{ error }}
          <n-button @click="load">重试</n-button>
        </n-alert>
        <CalculationEditor v-if="open && data" :context="data" :entry="entry" @close="close" />
        <n-button v-else @click="close()">关闭</n-button>
      </n-spin>
    </n-drawer-content>
  </n-drawer>
</template>
