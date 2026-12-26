<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount, watch } from 'vue'
import { gatewayLink, installations } from '@/views/resource-hub/device/edge-install'
import DashboardViewer from '../thingsvis-menu-dashboard/index.vue'
import { useRoute } from 'vue-router'
import {
  NButton,
  NCard,
  NInput,
  NModal,
  NForm,
  NFormItem,
  NEmpty,
  NSpin,
  NSwitch,
  NSelect,
  NTag,
  NInputNumber,
  NDropdown,
  NPagination,
  useMessage
} from 'naive-ui'
import { useRouterPush } from '@/hooks/common/router'
import { $t } from '@/locales'
import {
  getThingsVisDashboards,
  getThingsVisHomeDashboard,
  createThingsVisDashboard,
  updateThingsVisDashboard,
  duplicateThingsVisDashboard,
  applySuperAdminHomeTemplate,
  deleteThingsVisDashboard,
  setHomeThingsVisDashboard,
  getThingsVisDashboardThumbnail,
  type DashboardListItem
} from '@/service/api/thingsvis'
import {
  deleteDashboardMenuConfig,
  fetchDashboardMenuConfig,
  saveDashboardMenuConfig,
  type DashboardMenuConfig
} from '@/service/api/dashboard-menu'
import { clearThingsVisHomeCache } from '@/utils/thingsvis/home-cache'
import { refreshAuthRoutes } from '@/utils/router/refresh-auth-routes'
import MarketPublishEntry from '@/views/device/config/MarketPublishEntry.vue'
import CardGrid from '@/components/card-grid/index.vue'
import { THINGSVIS_GRID_DEFAULTS } from '@/utils/thingsvis/chart-config-normalizer'

import { themes } from '@/components/thingsvis/gallery/catalog'
import { buildGalleryDashboard } from '@/components/thingsvis/gallery/dashboard'

const galleryTheme = ref('violet')
const themeOptions = themes.map(t => ({ label: t.name, value: t.id }))
const useGallery = ref(false)
const creating = ref(false)
const pending = ref<{ id: string; version: number } | null>(null)
const route = useRoute()
const { routerPushByKey } = useRouterPush()
const message = useMessage()

// 发布向导 ref
const publishEntryRef = ref<InstanceType<typeof MarketPublishEntry> | null>(null)

// Legacy project URLs intentionally show the same tenant-wide list.

// 状态
const loading = ref(false)
const deletingId = ref<string | null>(null)
const allDashboards = ref<DashboardListItem[]>([])
const showModal = ref(false)
const searchKeyword = ref('')
const page = ref(1)
const pageSize = 20
const total = ref(0)
const loadError = ref('')
let listRequest = 0
let searchTimer: ReturnType<typeof setTimeout> | undefined
let disposed = false
const menuConfigs = ref<Record<string, DashboardMenuConfig | null>>({})
const menuConfigLoadSeq = ref(0)
const showMenuModal = ref(false)
const menuSaving = ref(false)
const deleteConfirmModal = ref(false)
const pendingDeleteDashboard = ref<{ id: string; name: string } | null>(null)
const menuForm = ref({
  dashboardId: '',
  dashboardName: '',
  enabled: false,
  menuName: '',
  menuSort: 1
})

// 表单数据
const formData = ref({
  name: '',
  canvasMode: 'grid' as 'fixed' | 'grid' | 'infinite',
  canvasWidth: 1920,
  canvasHeight: 1080
})

const resetSearch = () => {
  searchKeyword.value = ''
}

/** Query all dashboards in the current tenant; never filter by a legacy project URL. */
const fetchDashboards = async () => {
  const request = ++listRequest
  clearTimeout(searchTimer)
  loading.value = true
  loadError.value = ''
  try {
    const { data, error } = await getThingsVisDashboards({
      keyword: searchKeyword.value.trim() || undefined,
      page: page.value,
      limit: pageSize
    })
    if (disposed || request !== listRequest) return
    if (error || !data) throw new Error(error?.message || '加载看板失败')

    total.value = data.meta.total
    const lastPage = Math.max(1, data.meta.totalPages)
    if (page.value > lastPage) {
      page.value = lastPage
      await fetchDashboards()
      return
    }
    allDashboards.value = data.data
    void loadThumbnails(data.data, request)
    void loadMenuConfigs(data.data)
  } catch (error) {
    if (disposed || request !== listRequest) return
    allDashboards.value = []
    loadError.value = error instanceof Error ? error.message : '加载看板失败'
  } finally {
    if (!disposed && request === listRequest) loading.value = false
  }
}

watch(searchKeyword, () => {
  ++listRequest
  clearTimeout(searchTimer)
  page.value = 1
  loading.value = true
  allDashboards.value = []
  searchTimer = setTimeout(() => void fetchDashboards(), 300)
})

const changePage = (value: number) => {
  page.value = value
  void fetchDashboards()
}

/** 加载每个看板的系统菜单配置 */
const loadMenuConfigs = async (list: DashboardListItem[]) => {
  const loadSeq = menuConfigLoadSeq.value + 1
  menuConfigLoadSeq.value = loadSeq
  const entries = await Promise.all(
    list.map(async item => {
      const { data, error } = await fetchDashboardMenuConfig(item.id)
      return [item.id, error ? (menuConfigs.value[item.id] ?? null) : (data ?? null)] as const
    })
  )

  if (loadSeq !== menuConfigLoadSeq.value) return

  menuConfigs.value = {
    ...menuConfigs.value,
    ...Object.fromEntries(entries)
  }
}

/** 懒加载缩略图 */
const loadThumbnails = async (list: DashboardListItem[], request: number) => {
  // 并发控制，每次请求 5 个
  const CONCURRENCY = 5
  const queue = [...list]

  const processQueue = async () => {
    while (queue.length > 0 && !disposed && request === listRequest) {
      const batch = queue.splice(0, CONCURRENCY)
      await Promise.all(
        batch.map(async item => {
          // 检查是否已有有效的缩略图（处理 null、undefined、空字符串）
          const hasValidThumbnail = item.thumbnail && item.thumbnail.trim().startsWith('data:')
          if (hasValidThumbnail) return

          try {
            const result = await getThingsVisDashboardThumbnail(item.id)
            // 处理可能的嵌套数据结构
            const resultData = result.data as { thumbnail?: string | null; data?: { thumbnail?: string | null } } | null
            const thumbnail = resultData?.thumbnail || resultData?.data?.thumbnail
            if (thumbnail && !disposed && request === listRequest) {
              // 更新响应式数据
              const target = allDashboards.value.find(d => d.id === item.id)
              if (target) {
                target.thumbnail = thumbnail
              }
            }
          } catch (e) {
            console.error(`[loadThumbnails] 加载缩略图失败 ${item.id}:`, e)
          }
        })
      )
    }
  }

  await processQueue()
}

watch([useGallery, () => formData.value.canvasMode], ([enabled, mode]) => {
  if (!formData.value.name || /^组件样式总览 · (网格|固定)布局$/.test(formData.value.name)) {
    formData.value.name = enabled ? '组件样式总览 · ' + (mode === 'grid' ? '网格' : '固定') + '布局' : ''
  }
  if (enabled && mode === 'infinite') formData.value.canvasMode = 'grid'
})

async function createGallery() {
  const { name, canvasMode } = formData.value
  if (canvasMode === 'infinite') return
  const { loadGalleryMedia } = await import('@/components/thingsvis/gallery/media')
  const board = buildGalleryDashboard(canvasMode, galleryTheme.value, await loadGalleryMedia())
  if (!pending.value) {
    const { data, error } = await createThingsVisDashboard({ name: name.trim(), canvasConfig: board.canvasConfig })
    if (error || !data?.id) throw Error('看板创建失败')
    pending.value = { id: data.id, version: data.version }
  }
  const { id, version } = pending.value
  const result = await updateThingsVisDashboard(id, { ...board, expectedVersion: version })
  if (result.error) throw Error('写入失败')
  pending.value = null
  showModal.value = false
  page.value = 1
  searchKeyword.value = ''
  message.success($t('generate.createSuccess'))
  void fetchDashboards()
  openEditor(id)
}

/** 打开新建弹窗 */
const openCreateModal = () => {
  pending.value = null
  useGallery.value = false
  galleryTheme.value = 'violet'
  formData.value = {
    name: '',
    canvasMode: 'grid',
    canvasWidth: 1920,
    canvasHeight: 1080
  }
  showModal.value = true
}

/** 创建 Dashboard */
const handleCreateDashboard = async () => {
  if (!formData.value.name.trim()) {
    message.error('请输入看板名称')
    return
  }

  if (creating.value) return
  creating.value = true
  try {
    if (useGallery.value) {
      await createGallery()
      return
    }
    const { error } = await createThingsVisDashboard({
      name: formData.value.name,
      canvasConfig: {
        mode: formData.value.canvasMode,
        width: formData.value.canvasWidth,
        height: formData.value.canvasHeight,
        background: {
          color: 'transparent'
        },
        ...(formData.value.canvasMode === 'grid'
          ? {
              gridCols: THINGSVIS_GRID_DEFAULTS.cols,
              gridRowHeight: THINGSVIS_GRID_DEFAULTS.rowHeight,
              gridGap: THINGSVIS_GRID_DEFAULTS.gap,
              padding: THINGSVIS_GRID_DEFAULTS.padding
            }
          : {})
      }
    })

    if (!error) {
      message.success($t('generate.createSuccess'))
      showModal.value = false
      formData.value = {
        name: '',
        canvasMode: 'grid',
        canvasWidth: 1920,
        canvasHeight: 1080
      }
      page.value = 1
      searchKeyword.value = ''
      await fetchDashboards()
    } else {
      message.error($t('generate.createFailed'))
    }
  } catch (e) {
    message.error(pending.value ? '看板已创建，组件写入失败。可重试写入同一看板。' : $t('generate.createFailed'))
    console.error(e)
  } finally {
    creating.value = false
  }
}

/** 删除 Dashboard */
const openDeleteConfirm = (id: string, name: string) => {
  pendingDeleteDashboard.value = { id, name }
  deleteConfirmModal.value = true
}

const handleDeleteDashboard = async () => {
  if (!pendingDeleteDashboard.value || deletingId.value) return
  deletingId.value = pendingDeleteDashboard.value.id
  try {
    const { id } = pendingDeleteDashboard.value
    const { error: menuError } = await deleteDashboardMenuConfig(id)
    if (menuError) {
      message.error('删除失败：无法清理关联菜单')
      return
    }

    const { error } = await deleteThingsVisDashboard(id)
    if (!error) {
      deleteConfirmModal.value = false
      pendingDeleteDashboard.value = null
      await refreshAuthRoutes(route.fullPath)
      clearThingsVisHomeCache()
      await fetchDashboards()
    } else {
      console.warn(`[handleDeleteDashboard] 菜单 ${id} 已删除，但 ThingsVis 看板删除失败`)
      message.error('删除失败')
    }
  } catch (e) {
    message.error('删除失败')
    console.error(e)
  } finally {
    deletingId.value = null
  }
}

/** 设为首页 */
const handleSetAsHomepage = async (dashboard: DashboardListItem) => {
  try {
    const { error } = await setHomeThingsVisDashboard(dashboard.id)
    if (!error) {
      clearThingsVisHomeCache()
      message.success(`已将"${dashboard.name}"设为首页`)
      await fetchDashboards()
    } else {
      message.error('设置首页失败')
    }
  } catch (e) {
    message.error('设置首页失败')
    console.error(e)
  }
}

/** 打开系统菜单配置 */
const openMenuConfig = (dashboard: DashboardListItem) => {
  const config = menuConfigs.value[dashboard.id]
  menuForm.value = {
    dashboardId: dashboard.id,
    dashboardName: dashboard.name,
    enabled: Boolean(config?.enabled),
    menuName: config?.menu_name || dashboard.name,
    menuSort: config?.sort || 1
  }
  showMenuModal.value = true
}

/** 保存系统菜单配置 */
const handleSaveMenuConfig = async () => {
  if (!menuForm.value.dashboardId) return

  if (menuForm.value.enabled && !menuForm.value.menuName.trim()) {
    message.error('请输入菜单名称')
    return
  }

  menuConfigLoadSeq.value += 1
  menuSaving.value = true
  try {
    let resultError: string | null = null

    if (menuForm.value.enabled) {
      // 启用菜单：先保存当前看板的菜单配置
      const { data, error } = await saveDashboardMenuConfig(menuForm.value.dashboardId, {
        menu_name: menuForm.value.menuName.trim(),
        dashboard_name: menuForm.value.dashboardName,
        sort: menuForm.value.menuSort,
        enabled: true
      })
      resultError = error?.message || null
      if (!resultError) {
        menuConfigs.value = {
          ...menuConfigs.value,
          [menuForm.value.dashboardId]: data
        }
      } else {
        message.error(`菜单配置保存失败: ${resultError}`)
        return
      }

      // 检查这是否是第一个加入菜单的看板
      // 第一个加入时，自动把首页看板也追加到菜单里（避免 home 节点变成展开式）
      const currentMenuEntries = Object.entries(menuConfigs.value).filter(([, cfg]) => cfg?.enabled)
      if (currentMenuEntries.length === 1) {
        // 第一个加入时，从 API 查首页看板（可能不在 allDashboards 里，因为可能属于其他项目）
        const { data: homeResult } = await getThingsVisHomeDashboard()
        const homeDashboard = homeResult?.data
        if (homeDashboard && homeDashboard.id !== menuForm.value.dashboardId) {
          // 首页看板存在且不是当前正要保存的这个，才追加
          const alreadyInMenu = Object.keys(menuConfigs.value).some(
            id => id === homeDashboard.id && menuConfigs.value[id]?.enabled
          )
          if (!alreadyInMenu) {
            const { error: homeError } = await saveDashboardMenuConfig(homeDashboard.id, {
              menu_name: homeDashboard.name,
              dashboard_name: homeDashboard.name,
              sort: (menuForm.value.menuSort || 1) - 1,
              enabled: true
            })
            if (!homeError) {
              message.success(`已将首页看板"${homeDashboard.name}"也添加到菜单`)
            }
          }
        }
      }

      await refreshAuthRoutes(route.fullPath)
      showMenuModal.value = false
      message.success('菜单配置已保存')
    } else {
      // 禁用菜单
      const { error } = await deleteDashboardMenuConfig(menuForm.value.dashboardId)
      resultError = error?.message || null
      if (!resultError) {
        menuConfigs.value = {
          ...menuConfigs.value,
          [menuForm.value.dashboardId]: null
        }
        await refreshAuthRoutes(route.fullPath)
        showMenuModal.value = false
        message.success('菜单配置已保存')
      } else {
        message.error(`菜单配置保存失败: ${resultError}`)
      }
    }
  } finally {
    menuSaving.value = false
  }
}

/** 处理缩略图 URL，确保 base64 格式正确 */
const getThumbnailUrl = (thumbnail: string | null | undefined): string | null => {
  if (!thumbnail) return null
  // 如果已经是完整的 data URI，直接返回
  if (thumbnail.startsWith('data:')) return thumbnail
  // 如果已经是 http/https URL，直接返回
  if (thumbnail.startsWith('http')) return thumbnail
  // 否则添加 base64 前缀（默认按 png 处理）
  return `data:image/png;base64,${thumbnail}`
}

/** 浏览页地址 */
const installedIds = ref(new Set<string>())
const viewerRoute = (id: string) => installedIds.value.has(id)
  ? gatewayLink('dashboard', id)
  : { path: '/visualization/thingsvis', query: { id } }
onMounted(async () => {
  const records = await installations().catch(() => [])
  installedIds.value = new Set(records.map(record => record.dashboard_id).filter(Boolean))
})
watch(() => route.query.id, id => { if (!id) void fetchDashboards() })


/** 打开编辑器 */
const openEditor = (dashboardId: string) => {
  routerPushByKey('visualization_thingsvis-editor', {
    query: {
      id: dashboardId
    }
  })
}

const handleDuplicate = async (dashboard: DashboardListItem) => {
  const { error } = await duplicateThingsVisDashboard(dashboard.id)
  if (error) {
    message.error(`复制看板失败: ${error.message}`)
    return
  }
  message.success(`已复制 ${dashboard.name}`)
  await fetchDashboards()
}

const handleApplySuperAdminTemplate = async (dashboard: DashboardListItem) => {
  const { error } = await applySuperAdminHomeTemplate(dashboard.id)
  if (error) {
    message.error(`应用超管首页模板失败: ${error.message}`)
    return
  }
  message.success('超管首页布局已应用')
  await fetchDashboards()
}

// 发布到市场
const handlePublishToMarket = (dashboardId: string) => {
  publishEntryRef.value?.openPublish({ dashboardIds: [dashboardId] })
}

// 发布成功处理
const handlePublishSuccess = async () => {
  await fetchDashboards()
}

// 发布失败处理
const handlePublishError = (error: string) => {
  message.error(error)
}

// 登录成功后打开发布向导

onMounted(() => void fetchDashboards())
onBeforeUnmount(() => {
  disposed = true
  ++listRequest
  ++menuConfigLoadSeq.value
  clearTimeout(searchTimer)
})

function dashboardActions(dashboard: DashboardListItem) {
  return [
    { label: '复制看板', key: 'copy' },
    { label: '发布到市场', key: 'publish' },
    ...(dashboard.name === '超管首页v2' ? [{ label: '应用超管首页布局', key: 'apply' }] : []),
    { label: menuConfigs.value[dashboard.id]?.enabled ? '编辑系统菜单' : '设为系统菜单', key: 'menu' },
    { label: dashboard.homeFlag ? '当前首页' : '设为首页', key: 'home', disabled: Boolean(dashboard.homeFlag) },
    { type: 'divider' as const, key: 'divider' },
    { label: '删除看板', key: 'delete' }
  ]
}

function selectAction(key: string, dashboard: DashboardListItem) {
  if (key === 'copy') handleDuplicate(dashboard)
  if (key === 'publish') handlePublishToMarket(dashboard.id)
  if (key === 'apply' && dashboard.name === '超管首页v2') handleApplySuperAdminTemplate(dashboard)
  if (key === 'menu') openMenuConfig(dashboard)
  if (key === 'delete') openDeleteConfirm(dashboard.id, dashboard.name)
  if (key === 'home' && !dashboard.homeFlag) {
    window.$dialog?.warning({
      title: '设为首页',
      content: '设为首页后，其他看板的首页标记将被取消',
      positiveText: $t('common.confirm'),
      negativeText: $t('common.cancel'),
      onPositiveClick: () => handleSetAsHomepage(dashboard)
    })
  }
}
</script>

<template>
  <DashboardViewer v-if="route.query.id" :key="String(route.query.id)" />
  <div v-else class="h-full">
    <NCard>
      <!-- 头部工具栏 -->
      <div class="visualization-page-header mb-5">
        <div class="visualization-page-heading flex items-center gap-3">
          <h2 class="text-xl font-bold">看板</h2>
          <span class="tp-secondary">{{ total }} 个看板</span>
        </div>

        <div class="visualization-filter-toolbar">
          <div class="visualization-toolbar-leading">
            <NButton class="visualization-filter-button" type="primary" @click="openCreateModal">新建看板</NButton>
          </div>
          <div class="visualization-toolbar-actions">
            <!-- 搜索框 -->
            <NInput
              v-model:value="searchKeyword"
              clearable
              placeholder="搜索看板名称..."
              class="visualization-filter-control visualization-filter-control--search"
            >
              <template #prefix>
                <icon-mdi:magnify />
              </template>
            </NInput>
            <NButton quaternary class="visualization-filter-button" @click="resetSearch">重置</NButton>
          </div>
        </div>
      </div>

      <!-- 加载状态 -->
      <NSpin :show="loading">
        <NEmpty v-if="loadError && !loading" :description="loadError" class="py-20">
          <template #extra><NButton @click="fetchDashboards">重试</NButton></template>
        </NEmpty>
        <!-- 空状态 -->
        <NEmpty
          v-else-if="!loading && allDashboards.length === 0"
          :description="searchKeyword.trim() ? '没有匹配的看板' : '暂无看板，点击新建看板开始'"
          class="py-20"
        >
          <template #icon>
            <icon-mdi:chart-box-outline class="text-50px text-gray-300" />
          </template>
        </NEmpty>

        <!-- Dashboard 网格 -->
        <CardGrid v-else variant="rich">
          <div v-for="dashboard in allDashboards" :key="dashboard.id">
            <!-- Dashboard 卡片 -->
            <div class="group relative overflow-hidden tp-panel border transition-all hover:border-primary">
              <RouterLink
                class="block cursor-pointer no-underline"
                :to="viewerRoute(dashboard.id)"
              >
                <!-- 缩略图区域 -->
                <div
                  class="relative h-40 bg-gradient-to-br from-primary/20 to-primary/5 flex items-center justify-center overflow-hidden"
                >
                  <img
                    v-if="dashboard.thumbnail"
                    :src="getThumbnailUrl(dashboard.thumbnail) || undefined"
                    class="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    alt="thumbnail"
                  />
                  <icon-mdi:chart-box v-else class="text-64px text-primary/40" />

                  <span
                    v-if="dashboard.homeFlag"
                    class="absolute top-3 left-3 rounded-md bg-white/90 px-2 py-1 text-xs text-primary"
                  >
                    当前首页
                  </span>
                </div>

                <!-- 卡片内容 -->
                <div class="p-4">
                  <!-- 看板名称和状态 -->
                  <div class="mb-2 flex items-start justify-between gap-1">
                    <h3 class="flex-1 truncate font-semibold tp-title">
                      {{ dashboard.name }}
                    </h3>
                    <NTag v-if="dashboard.isPublished" size="small" type="success">已发布</NTag>
                    <NTag v-if="menuConfigs[dashboard.id]?.enabled" size="small" type="info">系统菜单</NTag>
                  </div>

                  <!-- 底部信息 -->
                  <div class="flex items-center justify-between text-xs tp-secondary">
                    <div class="flex items-center gap-1">
                      <icon-mdi:tag-outline />
                      <span>v{{ dashboard.version }}</span>
                    </div>
                    <div class="flex items-center gap-1">
                      <icon-mdi:clock-outline />
                      <span>{{ new Date(dashboard.updatedAt).toLocaleDateString() }}</span>
                    </div>
                  </div>
                </div>
              </RouterLink>

              <div class="mx-4 flex items-center justify-between border-t tp-divider py-2">
                <NButton size="small" quaternary @click="openEditor(dashboard.id)">
                  <template #icon><icon-mdi:pencil-outline /></template>
                  编辑
                </NButton>
                <NDropdown
                  trigger="click"
                  placement="bottom-end"
                  :options="dashboardActions(dashboard)"
                  @select="selectAction($event, dashboard)"
                >
                  <NButton size="small" quaternary :aria-label="dashboard.name + '更多操作'">
                    <template #icon><icon-mdi:dots-horizontal /></template>
                  </NButton>
                </NDropdown>
              </div>
            </div>
          </div>
        </CardGrid>
      </NSpin>
      <div v-if="total > pageSize && !loadError" class="mt-6 flex justify-center">
        <NPagination
          :page="page"
          :page-size="pageSize"
          :item-count="total"
          :disabled="loading"
          @update:page="changePage"
        />
      </div>
    </NCard>

    <!-- 新建弹窗 -->
    <NModal
      v-model:show="showModal"
      preset="card"
      title="新建看板"
      :closable="!creating"
      :mask-closable="!creating"
      :close-on-esc="!creating"
      style="width: min(500px, calc(100vw - 24px)); max-height: 92dvh; overflow: auto"
    >
      <NForm :model="formData" :disabled="creating || !!pending">
        <NFormItem label="创建方式">
          <div class="flex flex-wrap items-center gap-2">
            <NButton
              :disabled="creating || !!pending"
              :type="useGallery ? 'default' : 'primary'"
              @click="useGallery = false"
            >
              空白看板
            </NButton>
            <NButton
              :disabled="creating || !!pending"
              :type="useGallery ? 'primary' : 'default'"
              @click="useGallery = true"
            >
              组件样式总览
            </NButton>
          </div>
        </NFormItem>
        <NFormItem label="看板名称" path="name">
          <NInput v-model:value="formData.name" placeholder="请输入看板名称" maxlength="50" show-count />
        </NFormItem>

        <NFormItem label="画布模式">
          <div class="flex gap-2">
            <NButton
              :disabled="creating || !!pending"
              :type="formData.canvasMode === 'grid' ? 'primary' : 'default'"
              @click="formData.canvasMode = 'grid'"
            >
              网格布局
            </NButton>
            <NButton
              :disabled="creating || !!pending"
              :type="formData.canvasMode === 'fixed' ? 'primary' : 'default'"
              @click="formData.canvasMode = 'fixed'"
            >
              {{ useGallery ? '固定布局' : '固定尺寸' }}
            </NButton>
            <NButton
              v-if="!useGallery"
              :disabled="creating || !!pending"
              :type="formData.canvasMode === 'infinite' ? 'primary' : 'default'"
              @click="formData.canvasMode = 'infinite'"
            >
              无限画布
            </NButton>
          </div>
        </NFormItem>

        <NFormItem v-if="useGallery" label="看板主题">
          <NSelect v-model:value="galleryTheme" :options="themeOptions" />
        </NFormItem>
        <p v-if="useGallery" class="text-13px opacity-75">
          7 组 50 个组件，使用示例数据。{{
            formData.canvasMode === 'grid' ? '手机上按列重排。' : '按原图比例缩放，纵向滚动。'
          }}
        </p>
        <NFormItem v-if="!useGallery && formData.canvasMode === 'fixed'" label="画布尺寸">
          <div class="flex items-center gap-2">
            <NInputNumber
              v-model:value="formData.canvasWidth"
              placeholder="宽度"
              style="width: 120px"
              :show-button="false"
            />
            <span>×</span>
            <NInputNumber
              v-model:value="formData.canvasHeight"
              placeholder="高度"
              style="width: 120px"
              :show-button="false"
            />
            <span class="text-sm tp-secondary">px</span>
          </div>
          <div class="mt-2 text-xs tp-secondary">常用尺寸: 1920×1080(大屏) / 1366×768(普通显示器)</div>
        </NFormItem>
      </NForm>

      <template #footer>
        <div class="flex justify-end gap-2">
          <NButton :disabled="creating" @click="showModal = false">取消</NButton>
          <NButton type="primary" :loading="creating" @click="handleCreateDashboard">
            {{ pending ? '重试写入' : $t('generate.create') }}
          </NButton>
        </div>
      </template>
    </NModal>

    <!-- 系统菜单配置 -->
    <NModal v-model:show="showMenuModal" preset="card" title="系统菜单配置" class="w-500px">
      <NForm :model="menuForm">
        <NFormItem label="看板">
          <NInput :value="menuForm.dashboardName" disabled />
        </NFormItem>

        <NFormItem label="设为系统菜单">
          <NSwitch
            v-model:value="menuForm.enabled"
            @update:value="
              value => {
                if (value && !menuForm.menuName) menuForm.menuName = menuForm.dashboardName
              }
            "
          />
        </NFormItem>

        <NFormItem v-if="menuForm.enabled" label="菜单名称">
          <NInput v-model:value="menuForm.menuName" placeholder="请输入菜单名称" maxlength="50" show-count />
        </NFormItem>

        <NFormItem v-if="menuForm.enabled" label="菜单排序">
          <NInputNumber
            v-model:value="menuForm.menuSort"
            :min="1"
            :precision="0"
            placeholder="排序值"
            style="width: 160px"
          />
        </NFormItem>
      </NForm>

      <template #footer>
        <div class="flex justify-end gap-2">
          <NButton @click="showMenuModal = false">取消</NButton>
          <NButton type="primary" :loading="menuSaving" @click="handleSaveMenuConfig">保存菜单</NButton>
        </div>
      </template>
    </NModal>

    <!-- 删除看板确认弹窗 -->
    <NModal
      v-model:show="deleteConfirmModal"
      preset="dialog"
      type="warning"
      title="确认删除"
      :action-style="{ gap: '8px' }"
    >
      <template #icon>
        <icon-mdi:alert-circle class="text-24px text-orange-400" />
      </template>
      <template #default>确定删除看板"{{ pendingDeleteDashboard?.name }}"吗？该操作不可恢复。</template>
      <template #action>
        <NButton :disabled="!!deletingId" @click="deleteConfirmModal = false">取消</NButton>
        <NButton type="error" :loading="!!deletingId" @click="handleDeleteDashboard">确认删除</NButton>
      </template>
    </NModal>

    <MarketPublishEntry
      ref="publishEntryRef"
      style="display: none"
      @published="handlePublishSuccess"
      @publish-error="handlePublishError"
    />
  </div>
</template>

<style scoped lang="scss">
.visualization-page-header {
  display: block;
}

.visualization-filter-toolbar {
  display: flex;
  width: 100%;
  flex-wrap: wrap;
  gap: 10px;
  align-items: center;
  justify-content: space-between;
  margin-top: 12px;
}

.visualization-toolbar-leading,
.visualization-toolbar-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}

.visualization-toolbar-actions {
  justify-content: flex-end;
  flex-wrap: nowrap;
}

.visualization-filter-control {
  min-width: 0;

  &--search {
    width: 280px;
    min-width: 220px;
  }
}

.visualization-filter-toolbar :deep(.n-input),
.visualization-filter-toolbar :deep(.n-button) {
  height: 36px;
  border-radius: 8px;
}

.visualization-filter-toolbar :deep(.n-input) {
  min-height: 36px;
}

@media (max-width: 1024px) {
  .visualization-page-header {
    display: block;
  }

  .visualization-filter-toolbar {
    width: 100%;
    min-width: 0;
  }
}

@media (max-width: 768px) {
  .visualization-toolbar-leading,
  .visualization-toolbar-actions {
    width: 100%;
  }

  .visualization-filter-control--search {
    min-width: 0;
    flex: 1;
  }

  .visualization-toolbar-leading {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .visualization-filter-toolbar :deep(.n-button) {
    width: 100%;
  }
}
</style>
