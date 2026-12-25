<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { themes } from '@/components/thingsvis/gallery/catalog'
import ThingsVisAppFrame from '@/components/thingsvis/ThingsVisAppFrame.vue'
import ThingsVisSharedFrame from '@/components/thingsvis/ThingsVisSharedFrame.vue'
import { getThingsVisDashboard, type ThingsVisDashboard } from '@/service/api/thingsvis'

const route = useRoute()

const dashboardSchema = ref<ThingsVisDashboard | null>(null)

const phone = ref(false)
const previewTheme = ref('')
const isGallery = computed(() =>
  dashboardSchema.value?.nodes?.some(
    node =>
      typeof node === 'object' && node !== null && 'id' in node && /^gallery-(fixed|grid)-01$/.test(String(node.id))
  )
)
const viewerSchema = computed(() => {
  const board = dashboardSchema.value
  if (!board || !isGallery.value || !previewTheme.value) return board
  return { ...board, canvasConfig: { ...board.canvasConfig, theme: previewTheme.value } }
})

const shareToken = computed(() => {
  const queryValue = route.query.shareToken
  return typeof queryValue === 'string' ? queryValue.trim() : ''
})

const dashboardId = computed(() => {
  const queryValue = route.query.id
  if (typeof queryValue === 'string' && queryValue.trim()) {
    return queryValue.trim()
  }

  const paramValue = route.params.dashboardId
  if (typeof paramValue === 'string' && paramValue.trim()) {
    return paramValue.trim()
  }

  return ''
})

async function loadDashboard() {
  if (shareToken.value) {
    dashboardSchema.value = null
    return
  }

  if (!dashboardId.value) {
    dashboardSchema.value = null
    return
  }

  try {
    const { data } = await getThingsVisDashboard(dashboardId.value)
    if (data && data.id !== dashboardId.value) return
    dashboardSchema.value = data
    phone.value = false
    previewTheme.value = data?.canvasConfig?.theme || 'violet'
    document.title = `${data?.name || '仪表盘'} - 浏览`
  } catch (error) {
    console.warn('加载预览仪表盘失败', error)
    dashboardSchema.value = null
  }
}

watch(
  [dashboardId, shareToken],
  () => {
    void loadDashboard()
  },
  { immediate: true }
)
</script>

<template>
  <div class="h-full w-full bg-white">
    <div v-if="dashboardId" class="viewer">
      <div v-if="isGallery && !shareToken" class="gallery-toolbar">
        <strong>{{ dashboardSchema?.canvasConfig.mode === 'grid' ? '网格布局' : '固定布局' }}</strong>
        <select v-model="previewTheme" aria-label="预览主题">
          <option v-for="theme in themes" :key="theme.id" :value="theme.id">{{ theme.name }}</option>
        </select>
        <button class="phone-toggle" type="button" :aria-pressed="phone" @click="phone = !phone">
          {{ phone ? '恢复全宽' : '手机预览' }}
        </button>
      </div>
      <ThingsVisSharedFrame v-if="shareToken" :id="dashboardId" :share-token="shareToken" class="h-full w-full" />
      <div v-else class="frame-wrap" :class="{ phone: isGallery && phone }">
        <ThingsVisAppFrame
          :id="dashboardId"
          :key="isGallery ? previewTheme : ''"
          :schema="viewerSchema"
          mode="viewer"
          class="h-full w-full"
        />
      </div>
    </div>
    <div v-else class="flex h-full items-center justify-center tp-secondary">
      <div class="text-center">
        <p class="text-lg">无法加载仪表盘</p>
        <p class="text-sm mt-2 opacity-70">ID: {{ dashboardId }}</p>
      </div>
    </div>
  </div>
</template>

<style scoped>
.viewer {
  display: flex;
  flex-direction: column;
  height: 100%;
  overflow: hidden;
  background: white;
}
.frame-wrap {
  flex: 1;
  min-height: 0;
  width: 100%;
  margin: auto;
}
.frame-wrap.phone {
  max-width: 390px;
  max-height: 844px;
  box-shadow:
    0 0 0 1px #dedfe5,
    0 6px 28px #19234514;
}
.gallery-toolbar {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  padding: 8px 12px;
  font-size: 14px;
  color: #1c2024;
  border-bottom: 1px solid #e0e1e6;
}
.gallery-toolbar select,
.phone-toggle {
  height: 34px;
  padding: 0 10px;
  border: 1px solid #d8d9e2;
  border-radius: 4px;
  background: #fff;
  cursor: pointer;
}
.phone-toggle[aria-pressed='true'] {
  background: #efefff;
  color: #514ac6;
}
@media (max-width: 480px) {
  .phone-toggle {
    display: none;
  }
  .frame-wrap.phone {
    max-width: none;
    max-height: none;
  }
}

/* 确保容器占满全屏 */
:global(body),
:global(#app) {
  height: 100vh;
  margin: 0;
  padding: 0;
  overflow: hidden;
}
</style>
