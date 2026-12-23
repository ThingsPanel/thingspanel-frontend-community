<script setup lang="ts">
import { computed, ref } from 'vue'
import { NButton, NModal } from 'naive-ui'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/store/modules/auth'
import InstalledBundles from '@/views/device/market/InstalledBundles.vue'
import MarketBrowse from '@/views/device/market/MarketBrowse.vue'
import LocalDashboardTemplates from '@/views/visualization/thingsvis-template/index.vue'
const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const { locale } = useI18n()
const recordsTitle = computed(() => (locale.value.startsWith('zh') ? '安装记录' : 'Installation history'))
const canReadRecords = computed(() => auth.userInfo.roles?.includes('TENANT_ADMIN') && router.hasRoute('device_config'))
const showRecords = ref(false)
</script>

<template>
  <div class="resource-hub-page dashboard-hub">
    <LocalDashboardTemplates v-if="route.query.tab === 'local'" :grid="route.query.view === 'grid'" />
    <MarketBrowse v-else :hub-view="route.query.view === 'grid' ? 'card' : 'list'">
      <template #records>
        <NButton v-if="canReadRecords" @click="showRecords = true">{{ recordsTitle }}</NButton>
      </template>
    </MarketBrowse>
    <NModal
      v-if="canReadRecords && showRecords"
      v-model:show="showRecords"
      preset="card"
      :title="recordsTitle"
      style="width: min(920px, 96vw)"
    >
      <InstalledBundles records-only />
    </NModal>
  </div>
</template>
