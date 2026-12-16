<script setup lang="ts">
import { useRoute, useRouter } from 'vue-router'
import ResourceHubNav from '@/components/ResourceHubNav.vue'
import LocalTemplates from '@/views/device/config/index.vue'
import MarketTemplateList from '@/views/device/config/modules/market-template-list.vue'
const route = useRoute()
const router = useRouter()
</script>

<template>
  <div>
    <ResourceHubNav />
    <LocalTemplates v-if="route.query.tab === 'local' && router.hasRoute('device_config')" />
    <MarketTemplateList v-else />
  </div>
</template>
