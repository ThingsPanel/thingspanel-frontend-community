<script setup lang="ts">
import ResourceAccess from "@/features/native-install/ResourceAccess.vue"
import { useRoute, useRouter } from 'vue-router'
import LocalTemplates from '@/views/device/config/index.vue'
import MarketTemplateList from '@/views/device/config/modules/market-template-list.vue'
const route = useRoute()
const router = useRouter()
</script>

<template>
<ResourceAccess>
  <div class="resource-hub-page">
    <LocalTemplates
      v-if="route.query.tab === 'local' && router.hasRoute('device_config')"
      :hub-view="route.query.view === 'grid' ? 'card' : 'list'"
    />
    <MarketTemplateList v-else :hub-view="route.query.view === 'grid' ? 'card' : 'list'" />
  </div>
</ResourceAccess>
</template>
