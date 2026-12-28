<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'

const route = useRoute()
const { locale } = useI18n()
const guide = computed(() => route.query.installGuide === 'plugin' || route.query.installGuide === 'algorithm')
const resource = computed(() =>
  route.query.installGuide === 'algorithm'
    ? locale.value.toLowerCase().startsWith('zh')
      ? '算法'
      : 'algorithm'
    : locale.value.toLowerCase().startsWith('zh')
      ? '插件'
      : 'plugin'
)
const isZh = computed(() => locale.value.toLowerCase().startsWith('zh'))
</script>

<template>
  <div v-if="guide" class="install-guide">
    <h1>{{ isZh ? `${resource}安装权限不足` : `${resource} installation is unavailable` }}</h1>
    <p v-if="isZh">当前账号无权打开此页面。请切换到有权限的账号，或联系平台管理员授权或代为安装。</p>
    <p v-else>Sign in with an authorized account or ask your platform administrator for access or installation.</p>
    <RouterLink to="/">
      <NButton type="primary">{{ isZh ? '返回首页' : 'Back to home' }}</NButton>
    </RouterLink>
  </div>
  <ExceptionBase v-else type="403" />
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
