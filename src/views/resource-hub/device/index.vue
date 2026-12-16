<script setup lang="ts">
import { useRoute, useRouter } from 'vue-router'
import ResourceHubNav from '@/components/ResourceHubNav.vue'
import LocalTemplates from '@/views/device/config/index.vue'
import MarketTemplateList from '@/views/device/config/modules/market-template-list.vue'
const route = useRoute()
const router = useRouter()
</script>

<template>
  <div class="resource-hub-page">
    <ResourceHubNav />
    <LocalTemplates
      v-if="route.query.tab === 'local' && router.hasRoute('device_config')"
      :hub-view="route.query.view === 'grid' ? 'card' : 'list'"
    />
    <MarketTemplateList v-else :hub-view="route.query.view === 'grid' ? 'card' : 'list'" />
  </div>
</template>
