<script setup lang="ts">
import { useRoute } from 'vue-router'
import MarketBrowse from '@/views/device/market/MarketBrowse.vue'
import LocalDashboardTemplates from '@/views/visualization/thingsvis-template/index.vue'
const route = useRoute()
</script>

<template>
  <div class="resource-hub-page dashboard-hub">
    <LocalDashboardTemplates v-if="route.query.tab === 'local'" :grid="route.query.view === 'grid'" />
    <MarketBrowse v-else :hub-view="route.query.view === 'grid' ? 'card' : 'list'" />
  </div>
</template>
