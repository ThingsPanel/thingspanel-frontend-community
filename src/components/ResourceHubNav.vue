<script setup lang="ts">
import { computed, ref, onBeforeUnmount, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { AddOutline, SearchOutline } from '@vicons/ionicons5'
import { NButton, NInput, NIcon, useThemeVars } from 'naive-ui'
import { pluginQuery } from '@/views/apply/plugin/hub-query'
import HubViewSwitch from './HubViewSwitch.vue'
import './resource-hub.scss'
import { useRouteStore } from '@/store/modules/route'
import { hubPages } from '@/router/resource-hub'

const props = defineProps<{ keyword: string; addLabel?: string; hideSearch?: boolean }>()
const emit = defineEmits<{ search: [value: string]; reset: []; add: [] }>()
const draft = ref(props.keyword)
let timer: ReturnType<typeof setTimeout> | undefined
function cancel() {
  clearTimeout(timer)
}
function submit() {
  cancel()
  if (draft.value.trim() !== props.keyword) emit('search', draft.value.trim())
}
function input(value: string) {
  draft.value = value
  cancel()
  if (!value) submit()
  else timer = setTimeout(submit, 300)
}
function reset() {
  cancel()
  draft.value = ''
  emit('reset')
}
watch(
  () => props.keyword,
  value => {
    draft.value = value
  }
)
onBeforeUnmount(cancel)
const theme = useThemeVars()
const routes = useRouteStore()
const route = useRoute()
const router = useRouter()
const { t, locale } = useI18n()
const zh = computed(() => locale.value.startsWith('zh'))
const pages = hubPages.filter(name => router.hasRoute(name))
const localDevice = router.hasRoute('device_config')
const plugin = computed(() => route.name === 'apply_plugin')
const local = computed(() =>
  plugin.value
    ? !['install', 'resources'].includes(String(route.query.tab))
    : route.query.tab === 'local' && (route.name !== 'resource-hub_device' || localDevice)
)
function go(name: string, localView = true) {
  if (name === 'apply_plugin' && plugin.value) {
    void router.push({ name, query: pluginQuery(route.query, { available: !localView }) })
    return
  }
  const path = name === 'apply_plugin' ? '/resource-hub/plugins' : router.resolve({ name }).path
  const tab =
    name === 'apply_plugin'
      ? localView
        ? undefined
        : 'install'
      : localView && (name !== 'resource-hub_device' || localDevice)
        ? 'local'
        : 'resources'
  void router.push({ path, query: { tab, view: route.query.view === 'grid' ? 'grid' : undefined } })
}
</script>

<template>
  <div class="hub-nav">
    <header>
      <h1>{{ t('route.resource-hub') }}</h1>
      <NButton v-if="addLabel" type="primary" class="ml-auto" @click="emit('add')">
        <template #icon>
          <NIcon><AddOutline /></NIcon>
        </template>
        {{ addLabel }}
      </NButton>
      <NButton
        v-if="routes.nodeRed?.canManage"
        :class="{ 'ml-auto': !addLabel }"
        @click="routes.handleNodeRed('resource-hub_node-red')"
      >
        {{ zh ? '管理 Node-RED' : 'Manage Node-RED' }}
      </NButton>
      <HubViewSwitch
        :grid="route.query.view === 'grid'"
        @change="router.push({ query: { ...route.query, view: $event ? 'grid' : undefined } })"
      />
    </header>
    <div class="hub-filters">
      <div class="hub-filter">
        <span class="hub-label">{{ zh ? '资源分类' : 'Resource type' }}</span>
        <button
          v-for="page in pages"
          :key="page"
          type="button"
          :aria-pressed="route.name === page"
          @click="route.name !== page && go(page, page !== 'resource-hub_algorithms')"
        >
          {{ t('route.' + page) }}
        </button>
      </div>
      <div v-if="$slots.category" class="hub-filter">
        <span class="hub-label">{{ zh ? '插件分类' : 'Plugin type' }}</span>
        <slot name="category" />
      </div>
      <div class="hub-filter">
        <span class="hub-label">{{ zh ? '安装状态' : 'Installation' }}</span>
        <button
          v-if="route.name !== 'resource-hub_device' || localDevice"
          type="button"
          :aria-pressed="local"
          @click="go(String(route.name), true)"
        >
          {{ zh ? '本地' : 'Local' }}
        </button>
        <button type="button" :aria-pressed="!local" @click="go(String(route.name), false)">
          {{
            route.name === 'resource-hub_algorithms'
              ? zh
                ? '全部算法'
                : 'All algorithms'
              : zh
                ? '可安装'
                : 'Available'
          }}
        </button>
      </div>
      <div v-if="$slots.access" class="hub-filter">
        <span class="hub-label">{{ zh ? '接入类型' : 'Access type' }}</span>
        <slot name="access" />
      </div>
      <div v-if="!hideSearch" class="hub-tools">
        <NInput
          :value="draft"
          clearable
          :placeholder="zh ? '搜索资源名称' : 'Search by name'"
          :aria-label="zh ? '搜索资源名称' : 'Search by name'"
          @update:value="input"
          @keydown.enter="submit"
        >
          <template #prefix>
            <NIcon><SearchOutline /></NIcon>
          </template>
        </NInput>
        <slot name="filters" />
        <NButton v-if="draft || $slots.filters" quaternary @click="reset">{{ zh ? '重置' : 'Reset' }}</NButton>
      </div>
    </div>
  </div>
</template>
<style scoped>
.hub-nav {
  margin: 16px 16px 0;
  background: var(--tp-surface);
  border: 1px solid var(--tp-edge);
  border-radius: var(--tp-panel-radius);
  padding: 0 24px;
}
header :deep(.n-button + .n-button-group) {
  margin-left: 16px;
}
.hub-tools {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  padding-top: 6px;
}
.hub-tools :deep(.n-input) {
  width: min(100%, 320px);
}
.hub-tools :deep(.n-select) {
  width: 160px;
}
@media (max-width: 650px) {
  .hub-tools :deep(.n-input) {
    width: 100%;
  }
  .hub-tools :deep(.n-select) {
    flex: 1;
    min-width: 110px;
  }
}
header {
  display: flex;
  align-items: center;
  min-height: 60px;
  border-bottom: 1px solid var(--tp-divider);
}
h1 {
  margin: 0;
  font-size: 20px;
  font-weight: 600;
  line-height: 1.4;
}
.hub-filters {
  display: grid;
  gap: 6px;
  padding: 12px 0;
}
.hub-filter {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 16px;
  min-height: 30px;
}
.hub-label {
  width: v-bind("zh ? '5em' : '8em'");
  color: var(--tp-secondary);
  flex-shrink: 0;
}
.hub-filter :deep(button) {
  color: inherit;
  background: transparent;
  border: 0;
  font: inherit;
  text-align: left;
  min-width: 0;
  white-space: nowrap;
  padding: 4px 0;
  cursor: pointer;
}
.hub-filter :deep(button[aria-pressed='true']),
.hub-filter :deep(button:hover) {
  color: v-bind('theme.primaryColor');
  font-weight: 500;
}
.hub-filter :deep(button:focus-visible) {
  outline: 2px solid var(--tp-accent);
  outline-offset: 2px;
  border-radius: var(--tp-control-radius);
}
@media (max-width: 560px) {
  .hub-nav {
    padding: 0 12px;
  }
  .hub-filter {
    gap: 6px 10px;
  }
  .hub-label {
    width: 4em;
  }
}
</style>
