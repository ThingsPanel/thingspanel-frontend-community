<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'

const route = useRoute()
const { locale } = useI18n()
const isZh = computed(() => locale.value.toLowerCase().startsWith('zh'))
const resource = computed(() => {
  const path = route.path
  if (
    path === '/apply/plugin' ||
    path === '/device/plugin-install' ||
    path === '/resource-hub/plugins' ||
    path === '/plugin-management'
  )
    return isZh.value ? '插件' : 'plugin'
  if (path === '/resource-hub/algorithms' || path.startsWith('/resource-hub/algorithms/'))
    return isZh.value ? '算法' : 'algorithm'
  return ''
})
</script>

<template>
  <div v-if="resource" class="install-guide">
    <h1>{{ isZh ? `${resource}安装入口不可用` : `${resource} installation link is unavailable` }}</h1>
    <p v-if="isZh">当前账号可能没有访问权限，或此版本未提供该入口。请联系管理员确认授权、入口地址和兼容版本。</p>
    <p v-else>
      This installation link may have changed, or the resource may not support this system version. Contact your
      administrator to check access, the link, and version compatibility.
    </p>
    <RouterLink to="/">
      <NButton type="primary">{{ isZh ? '返回首页' : 'Back to home' }}</NButton>
    </RouterLink>
  </div>
  <ExceptionBase v-else type="404" />
</template>

<style scoped>
.install-guide {
  min-height: 520px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 16px;
  padding: 24px;
  text-align: center;
}
.install-guide p {
  max-width: 620px;
  line-height: 1.7;
}
</style>
