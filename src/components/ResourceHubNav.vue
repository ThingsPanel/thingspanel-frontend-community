<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { NTabs, NTab, useThemeVars } from 'naive-ui'
import { pluginQuery } from '@/views/apply/plugin/hub-query'
import HubViewSwitch from './HubViewSwitch.vue'
import './resource-hub.scss'
import { hubPages } from '@/router/resource-hub'

const theme = useThemeVars()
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
    <NTabs :value="String(route.name)" type="line" size="large" @update:value="go">
      <NTab v-for="page in pages" :key="page" :name="page">{{ t('route.' + page) }}</NTab>
    </NTabs>
    <div class="hub-filters">
      <div v-if="$slots.category" class="hub-filter">
        <span class="hub-label">{{ zh ? '插件分类' : 'Category' }}</span>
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
          {{ zh ? '可安装' : 'Available' }}
        </button>
      </div>
    </div>
    <HubViewSwitch
      :grid="route.query.view === 'grid'"
      @change="router.push({ query: { ...route.query, view: $event ? 'grid' : undefined } })"
    />
  </div>
</template>
<style scoped>
.hub-nav {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 12px;
  padding: 0 16px;
}
.hub-nav > .n-tabs {
  flex-basis: 100%;
}
.hub-filters {
  display: grid;
  gap: 6px;
  flex: 1;
  min-width: min(100%, 340px);
}
.hub-filter {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 20px;
  min-height: 30px;
}
.hub-label {
  width: 5em;
  color: var(--n-text-color-3, #7c8698);
}
.hub-filter :deep(button) {
  color: inherit;
  background: transparent;
  border: 0;
  font: inherit;
  text-align: left;
  min-width: 4em;
  padding: 4px 0;
  cursor: pointer;
}
.hub-filter :deep(button[aria-pressed='true']),
.hub-filter :deep(button:hover) {
  color: v-bind('theme.primaryColor');
  font-weight: 600;
}
@media (max-width: 560px) {
  .hub-filter {
    gap: 6px 12px;
  }
  .hub-label {
    width: 4.5em;
  }
}
</style>
