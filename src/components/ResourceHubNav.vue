<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { NTabs, NTab, NRadioGroup, NRadioButton } from 'naive-ui'
import { pluginQuery } from '@/views/apply/plugin/hub-query'
import HubViewSwitch from './HubViewSwitch.vue'
import './resource-hub.scss'
import { hubPages } from '@/router/resource-hub'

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
    <div class="hub-switch">
      <NRadioGroup :value="local ? 'local' : 'resources'" @update:value="go(String(route.name), $event === 'local')">
        <NRadioButton v-if="route.name !== 'resource-hub_device' || localDevice" value="local">
          {{ zh ? '本地' : 'Local' }}
        </NRadioButton>
        <NRadioButton value="resources">{{ zh ? '可安装' : 'Available' }}</NRadioButton>
      </NRadioGroup>
      <HubViewSwitch
        :grid="route.query.view === 'grid'"
        @change="router.push({ query: { ...route.query, view: $event ? 'grid' : undefined } })"
      />
    </div>
    <div v-if="$slots.category" class="hub-category"><slot name="category" /></div>
  </div>
</template>

<style scoped>
.hub-nav {
  background: var(--card-color, var(--n-color));
  padding: 0 16px;
}
.hub-category {
  margin-top: 12px;
}
.hub-switch {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 16px;
  padding-top: 16px;
}
</style>
