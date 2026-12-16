<script setup lang="ts">
import { useRoute } from 'vue-router'
import ResourceHubNav from '@/components/ResourceHubNav.vue'
import MarketBrowse from '@/views/device/market/MarketBrowse.vue'
import LocalDashboardTemplates from '@/views/visualization/thingsvis-template/index.vue'
const route = useRoute()
</script>

<template>
  <div>
    <ResourceHubNav />
    <LocalDashboardTemplates v-if="route.query.tab === 'local'" />
    <MarketBrowse v-else />
  </div>
</template>
