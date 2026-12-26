<script setup lang="ts">
import { computed } from 'vue'
import { NButton, NSpace } from 'naive-ui'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/store/modules/auth'

const router = useRouter()
const auth = useAuthStore()
const { locale } = useI18n()
const chinese = computed(() => locale.value.startsWith('zh'))
const visible = computed(() => {
  const user = auth.userInfo
  return (
    import.meta.env.VITE_RESOURCE_PACKAGES_ENABLED === 'Y' &&
    user.authority === 'TENANT_ADMIN' &&
    Boolean(user.tenant_id || user.tenantId) &&
    router.hasRoute('resource-hub_dashboard')
  )
})

function openTemplates(tab: 'resources' | 'local') {
  void router.push({ name: 'resource-hub_dashboard', query: { tab } })
}
</script>

<template>
  <NSpace v-if="visible" class="hub-actions">
    <NButton type="primary" @click="openTemplates('resources')">
      {{ chinese ? '下载看板及依赖模板' : 'Download dashboard and dependencies' }}
    </NButton>
    <NButton v-if="router.hasRoute('visualization_thingsvis-editor')" @click="openTemplates('local')">
      {{ chinese ? '绑定设备并创建看板' : 'Bind devices and create dashboard' }}
    </NButton>
  </NSpace>
  <slot />
</template>

<style scoped>
.hub-actions {
  margin: 10px 14px;
}
</style>
