<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch, computed } from 'vue'
import { debounce } from 'lodash'
import { router } from '@/router'
import { useWebsocketUtil } from '@/utils/websocketUtil'
import { fetchHomeData } from '@/service/api'
import { getThingsVisHomeDashboard, type ThingsVisHomeDashboard } from '@/service/api/thingsvis'
import type { ICardRender, ICardView } from '@/components/panel/card'
import { localStg } from '@/utils/storage'
import { $t } from '@/locales'
import ThingsVisAppFrame from '@/components/thingsvis/ThingsVisAppFrame.vue'
import { useAuthStore } from '@/store/modules/auth'
import { clearThingsVisHomeCache, readThingsVisHomeCache, writeThingsVisHomeCache } from '@/utils/thingsvis/home-cache'
import { isSysAdminUser } from '@/utils/thingsvis/space'

const layoutFetched = ref(false)
const layout = ref<ICardView[]>([])
const theme = ref('')
const isError = ref<boolean>(false)
const active = ref<boolean>(true)
const showSysAdminSetup = ref(false)
const token = localStg.get('token')
const cr = ref<ICardRender>()
const { updateComponentsData, closeAllSockets } = useWebsocketUtil(cr, token as string)
const authStore = useAuthStore()
const isSysAdmin = computed(() => isSysAdminUser(authStore.userInfo))

// ThingsVis 首页相关
const thingsVisHome = ref<ThingsVisHomeDashboard | null>(null)
const useThingsVis = ref(false)
const isThingsVisLoading = ref(false)
const isHomeResolving = computed(() => !layoutFetched.value || isThingsVisLoading.value)

function isCompleteThingsVisDashboard(dashboard?: ThingsVisHomeDashboard | null): dashboard is ThingsVisHomeDashboard {
  if (!dashboard || !dashboard.canvasConfig || typeof dashboard.canvasConfig !== 'object') return false
  if (!Array.isArray(dashboard.nodes)) return false
  if (!Array.isArray(dashboard.dataSources)) return false
  return true
}

function inferThingsVisCanvasMode(
  canvas: Record<string, unknown> | null | undefined,
  nodes: unknown[] = []
): 'fixed' | 'infinite' | 'grid' {
  const mode = typeof canvas?.mode === 'string' ? canvas.mode : ''
  if (mode === 'fixed' || mode === 'infinite' || mode === 'grid') {
    return mode
  }
  if (mode === 'reflow') return 'infinite'
  if (typeof canvas?.gridCols === 'number' || typeof canvas?.gridRowHeight === 'number') {
    return 'grid'
  }
  if (
    nodes.some(node => {
      const grid = (node as { grid?: { x?: number; y?: number; w?: number; h?: number } })?.grid
      return (
        grid &&
        typeof grid.x === 'number' &&
        typeof grid.y === 'number' &&
        typeof grid.w === 'number' &&
        typeof grid.h === 'number'
      )
    })
  ) {
    return 'grid'
  }
  return 'infinite'
}

/** Grid home uses content-sized iframe; fixed/infinite need a full-height viewport for ScaleScreen. */
const useThingsVisGridAutoHeight = computed(() => {
  const dashboard = thingsVisHome.value
  if (!dashboard) return false
  return inferThingsVisCanvasMode(dashboard.canvasConfig, dashboard.nodes) === 'grid'
})

// ThingsVis 请求失败时的重试状态（针对超管首次登录场景）
const thingsVisRetryCount = ref(0)
const MAX_THINGSVIS_RETRY = 5 // 增加到 5 次重试

const loadLegacyHome = async () => {
  const { data, error } = await fetchHomeData({})

  isError.value = (error || !(data && data.config)) as boolean
  if (isError.value) {
    layoutFetched.value = true
    return
  }

  if (data) {
    const configJson = JSON.parse(data.config)
    if (Array.isArray(configJson)) {
      updateConfigData(configJson)
      layout.value = [...configJson, ...layout.value]
      layoutFetched.value = true
    } else if (typeof configJson === 'object') {
      if (configJson.layout) {
        updateConfigData(configJson.layout)
        layout.value = configJson.layout
        layoutFetched.value = true
      }
      if (configJson.theme) {
        theme.value = configJson.theme
      }
    }
  }
}

const getLayout = async (retryCount = 0) => {
  isError.value = false
  showSysAdminSetup.value = false
  useThingsVis.value = false
  thingsVisHome.value = null
  layoutFetched.value = false
  layout.value = []
  theme.value = ''

  const cachedHome = readThingsVisHomeCache()
  if (cachedHome?.state === 'thingsvis' && isCompleteThingsVisDashboard(cachedHome.dashboard)) {
    thingsVisHome.value = cachedHome.dashboard ?? null
    useThingsVis.value = true
    layoutFetched.value = true
    return
  }
  if (cachedHome?.state === 'thingsvis') {
    clearThingsVisHomeCache()
  }

  if (cachedHome?.state === 'sysadmin-setup' && isSysAdmin.value) {
    showSysAdminSetup.value = true
    layoutFetched.value = true
    return
  }

  if (cachedHome?.state === 'classic' && !isSysAdmin.value) {
    await loadLegacyHome()
    return
  }

  // 先检查 ThingsVis 是否有首页的仪表盘
  try {
    console.log('[Home] 尝试获取 ThingsVis 首页...')
    isThingsVisLoading.value = true
    const thingsVisResult = await getThingsVisHomeDashboard()
    isThingsVisLoading.value = false
    const homeNotConfigured =
      !thingsVisResult.data?.data && (!thingsVisResult.error || thingsVisResult.error.status === 404)
    console.log('[Home] ThingsVis 响应:', thingsVisResult)
    if (!thingsVisResult.error && thingsVisResult.data?.data) {
      console.log('[Home] 使用 ThingsVis 首页:', thingsVisResult.data.data)
      thingsVisHome.value = thingsVisResult.data.data
      useThingsVis.value = true
      layoutFetched.value = true
      thingsVisRetryCount.value = 0
      writeThingsVisHomeCache('thingsvis', thingsVisResult.data.data)
      return
    }

    // ThingsVis 请求成功但没有数据，可能是首次登录看板尚未创建
    // 等待一下再重试
    if (homeNotConfigured && isSysAdmin.value && retryCount < MAX_THINGSVIS_RETRY) {
      thingsVisRetryCount.value = retryCount + 1
      console.log(
        `[Home] 超管首页未配置，等待 ${500 * (retryCount + 1)}ms 后重试... (${retryCount + 1}/${MAX_THINGSVIS_RETRY})`
      )
      await new Promise(resolve => setTimeout(resolve, 500 * (retryCount + 1)))
      return getLayout(retryCount + 1)
    }

    if (isSysAdmin.value) {
      if (!homeNotConfigured && thingsVisResult.error) {
        isError.value = true
        layoutFetched.value = true
        return
      }

      console.log('[Home] 超管空间暂无首页，显示超管首页配置引导')
      showSysAdminSetup.value = true
      layoutFetched.value = true
      thingsVisRetryCount.value = 0
      writeThingsVisHomeCache('sysadmin-setup')
      return
    }

    console.log('[Home] ThingsVis 没有设置首页，使用原看板')
    if (homeNotConfigured) {
      writeThingsVisHomeCache('classic')
    }
  } catch (e) {
    // ThingsVis 服务不可用，继续使用原来的看板
    console.log('[Home] ThingsVis 服务错误，使用原看板:', e)
    isThingsVisLoading.value = false
    if (isSysAdmin.value) {
      isError.value = true
      layoutFetched.value = true
      return
    }
  }

  // 使用原来的看板首页
  await loadLegacyHome()
}

onMounted(getLayout)

onUnmounted(() => {
  closeAllSockets()
})

const throttledWatcher = debounce(() => {
  updateComponentsData(layout)
}, 300)

watch(
  () => layout,
  _newLayout => {
    throttledWatcher()
  },
  { deep: true }
)

/**
 * Todo: Once all config data in server are updated to use unique number as "i" attribute, we can remove this function.
 * Convert a string to a unique number.
 *
 * @param str
 * @returns
 */
function stringToUniqueNumber(str) {
  let hash = 0
  for (let i = 0; i < str.length; i += 1) {
    hash = hash * 31 + str.charCodeAt(i)
  }
  return hash
}

/**
 * Todo: Once all config data in server are updated to use unique number as "i" attribute, we can remove this function.
 * The attribute "i" of each config data may be a string instead of a number, so we need to convert it to a unique
 * number to avoid Vue's warning.
 *
 * @param configJson
 */
function updateConfigData(configJson: ICardView[]) {
  for (const item of configJson) {
    if (typeof item.i === 'string') {
      item.i = stringToUniqueNumber(item.i)
    }
  }
}

;(_newBreakpoint: any, newLayout: any) => {
  setTimeout(() => {
    layout.value = newLayout
  }, 300)
}
</script>

<template>
  <div v-if="isHomeResolving" class="h-full w-full flex-center px-16px">
    <div class="h-full w-full"></div>
  </div>

  <div v-else-if="isError && !useThingsVis" class="home-state h-full w-full flex-center">
    <n-result status="418" :title="$t('custom.home.title')" :description="$t('custom.home.description')">
      <template #footer>
        <n-button
          type="primary"
          :disabled="active"
          @click="
            () => {
              router.go(0)
            }
          "
        >
          <n-countdown
            v-if="active"
            :duration="60000"
            :render="props => props.seconds + 's'"
            :active="active"
            @finish="active = false"
          />
          {{ active ? '' : $t('custom.home.refresh') }}
        </n-button>
      </template>
    </n-result>
  </div>

  <div v-else-if="showSysAdminSetup" class="home-state h-full w-full flex-center">
    <n-result
      status="info"
      title="请先配置超管首页看板"
      description="当前账号使用独立的超管看板空间。进入可视化项目，创建并将一个 ThingsVis 仪表盘设为首页后，这里会直接展示该超管看板。"
    >
      <template #footer>
        <div class="flex items-center gap-3">
          <n-button
            type="primary"
            @click="
              () => {
                router.push('/visualization/thingsvis')
              }
            "
          >
            前往可视化项目
          </n-button>
          <n-button
            @click="
              () => {
                router.go(0)
              }
            "
          >
            重新加载
          </n-button>
        </div>
      </template>
    </n-result>
  </div>

  <!-- Grid: content-sized iframe + outer scroll. Fixed/infinite: fill viewport for ScaleScreen. -->
  <div
    v-else-if="useThingsVis && thingsVisHome"
    class="thingsvis-home-embed"
    :class="useThingsVisGridAutoHeight ? 'thingsvis-home-embed--grid' : 'thingsvis-home-embed--fixed h-full'"
  >
    <ThingsVisAppFrame
      :id="thingsVisHome.id"
      :schema="thingsVisHome"
      mode="viewer"
      :auto-height="useThingsVisGridAutoHeight"
      :class="useThingsVisGridAutoHeight ? 'w-full' : 'h-full w-full'"
    />
  </div>
</template>

<style scoped>
.home-state :deep(.n-result) {
  max-width: 600px;
  padding: 24px;
  color: var(--tp-body);
}

.home-state :deep(.n-result-header__title) {
  color: var(--tp-title);
  font-weight: 600;
}

.home-state :deep(.n-result-header__description) {
  color: var(--tp-secondary);
  line-height: 1.7;
}

.home-state :deep(.n-button) {
  border-radius: var(--tp-control-radius);
}

.thingsvis-home-embed {
  width: 100%;
  max-width: 100%;
  padding: 0 !important;
  margin: 0;
}

.thingsvis-home-embed--grid {
  overflow: visible;
}

.thingsvis-home-embed--grid :deep(.thingsvis-frame-container) {
  min-height: 0;
  height: auto;
  overflow: visible;
}

.thingsvis-home-embed--grid :deep(.thingsvis-frame) {
  display: block;
  width: 100%;
  min-height: 0;
  border: 0;
  overflow: hidden;
  vertical-align: top;
}

.thingsvis-home-embed--fixed {
  overflow: hidden;
}

.thingsvis-home-embed--fixed :deep(.thingsvis-frame-container),
.thingsvis-home-embed--fixed :deep(.thingsvis-frame) {
  height: 100%;
  min-height: 0;
}

.home-panel {
  overflow-y: auto;
  overflow-x: hidden;
  scrollbar-width: thin;
  scrollbar-color: rgba(0, 0, 0, 0.5) transparent;
}
</style>
