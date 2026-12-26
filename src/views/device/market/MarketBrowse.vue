<script setup lang="ts">
/**
 * MarketBrowse - 资源中心解决方案包浏览页面
 *
 * 功能：
 * - 浏览资源中心中的解决方案包
 * - 搜索和筛选
 * - 查看详情
 * - 下载模板到本地模板库
 */
import ResourceHubNav from '@/components/ResourceHubNav.vue'
import { ref, reactive, computed, watch, onMounted } from 'vue'
import { useNativeMarketLinks } from '@/views/resource-hub/device/native-market-links'
import { useRouter } from 'vue-router'
import { useDebounceFn } from '@vueuse/core'
import {
  NSelect,
  NTag,
  NTable,
  NSpin,
  NEmpty,
  NPagination,
  NIcon,
  NButton,
  NCard,
  NEllipsis,
  useDialog,
  useMessage
} from 'naive-ui'
import { CloudDownloadOutline, GridOutline, ListOutline } from '@vicons/ionicons5'
import { $t } from '@/locales'
import {
  browseMarketBundles,
  getMarketBundleDetail,
  getBundlePrecheckInfo,
  type MarketBundleListItem,
  type MarketBundleDetail,
  type DashboardBindingSpec
} from '@/service/api/market-bundle'
import { downloadMarketDashboardTemplate } from '@/service/api/dashboard-template'
import { useMarketAuth } from '@/views/device/config/composables/use-market-auth'
import MarketBundleDetailDrawer from './MarketBundleDetailDrawer.vue'
import MarketLoginModal from '@/views/device/config/modules/market-login-modal.vue'
import defaultDashboardCover from '@/assets/imgs/default_dashboard_cover.png'
import AdvancedListLayout from '@/components/list-page/index.vue'
import ResourceTile from '@/components/PluginTile.vue'
import { useI18n } from 'vue-i18n'
import CardGrid from '@/components/card-grid/index.vue'
import MarketFilterBar from './MarketFilterBar.vue'

const props = withDefaults(
  defineProps<{
    hubView?: string
    embedded?: boolean
  }>(),
  {
    embedded: false
  }
)

// ========== Auth ==========

const { locale } = useI18n()
const router = useRouter()
const { localDashboard } = useNativeMarketLinks()
const dialog = useDialog()
const message = useMessage()
const { isLoggedIn, requireMarketToken, clearToken } = useMarketAuth()

// ========== State ==========

/** 加载状态 */
const loading = ref(false)

/** Bundle 列表 */
const bundleList = ref<MarketBundleListItem[]>([])

/** 总数 */
const total = ref(0)

/** 视图模式：网格 / 列表 */
const availableViews = [
  { key: 'card', icon: GridOutline, label: 'market.viewGrid' },
  { key: 'list', icon: ListOutline, label: 'market.viewList' }
]

/** 搜索参数 */
const searchParams = reactive({
  keyword: '',
  category: null as string | null,
  sort_by: 'latest' as 'latest' | 'hottest',
  page: 1,
  page_size: 12
})

/** 类别选项 */
const categoryOptions = [
  { label: $t('market.category.all'), value: '' },
  { label: () => $t('market.category.smartHome'), value: 'smart-home' },
  { label: () => $t('market.category.industrial'), value: 'industrial' },
  { label: () => $t('market.category.agriculture'), value: 'agriculture' },
  { label: () => $t('market.category.smartCity'), value: 'smart-city' },
  { label: () => $t('market.category.energy'), value: 'energy' },
  { label: () => $t('market.category.healthcare'), value: 'healthcare' },
  { label: () => $t('market.category.retail'), value: 'retail' },
  { label: () => $t('market.category.other'), value: 'other' }
]

/** 分类 value → i18n key 映射 */
const categoryLabelMap: Record<string, string> = {
  'smart-home': 'market.category.smartHome',
  industrial: 'market.category.industrial',
  agriculture: 'market.category.agriculture',
  'smart-city': 'market.category.smartCity',
  energy: 'market.category.energy',
  healthcare: 'market.category.healthcare',
  retail: 'market.category.retail',
  other: 'market.category.other'
}

/** 排序选项 */
const sortOptions = [
  { label: () => $t('market.sortLatest'), value: 'latest' },
  { label: () => $t('market.sortHottest'), value: 'hottest' }
]

/** 详情抽屉可见性 */
const detailDrawerVisible = ref(false)

/** 当前查看详情的 Bundle */
const currentDetail = ref<MarketBundleDetail | null>(null)
const currentVersion = ref('')
const currentBindings = ref<DashboardBindingSpec[]>([])
const loadingDetail = ref(false)

/** 登录弹窗 */
const marketLoginRef = ref<InstanceType<typeof MarketLoginModal>>()
const pendingDownloadBundle = ref<MarketBundleListItem | null>(null)
const downloadingBundleKey = ref('')

// ========== Computed ==========

/** 是否有更多 */
const hasMore = computed(() => total.value > searchParams.page_size)

// ========== Methods ==========

/**
 * 获取 Bundle 列表
 */
let requestId = 0
async function fetchBundleList() {
  const current = ++requestId
  loading.value = true

  try {
    const params: any = {
      page: searchParams.page,
      page_size: searchParams.page_size,
      sort_by: searchParams.sort_by
    }

    if (searchParams.keyword) {
      params.keyword = searchParams.keyword
    }

    if (searchParams.category) {
      params.category = searchParams.category
    }

    const result = await browseMarketBundles(params)

    if (current !== requestId) return
    if (result.data) {
      bundleList.value = result.data.list || []
      total.value = result.data.total || 0
    }
  } catch (err) {
    console.error('Failed to fetch bundle list:', err)
  } finally {
    if (current === requestId) loading.value = false
  }
}

/**
 * 搜索处理
 */
function handleSearch() {
  searchParams.page = 1
  void fetchBundleList()
}

function clearFilters() {
  searchParams.keyword = ''
  searchParams.category = null
  searchParams.sort_by = 'latest'
  handleSearch()
}

/**
 * 防抖搜索
 */
const debouncedSearch = useDebounceFn(() => {
  handleSearch()
}, 500)

watch(
  () => searchParams.keyword,
  () => {
    if (!props.hubView) debouncedSearch()
  }
)

/**
 * 类别变化
 */
function handleCategoryChange() {
  searchParams.page = 1
  void fetchBundleList()
}

function updateCategory(value: string | null) {
  searchParams.category = value
  handleCategoryChange()
}

/**
 * 排序变化
 */
function handleSortChange() {
  searchParams.page = 1
  void fetchBundleList()
}

function updateSort(value: string) {
  searchParams.sort_by = value as 'latest' | 'hottest'
  handleSortChange()
}

/**
 * 分页变化
 */
function handlePageChange(page: number) {
  searchParams.page = page
  void fetchBundleList()
  window.scrollTo({ top: 0, behavior: 'smooth' })
}

/**
 * 查看详情
 */
async function handleViewDetail(item: MarketBundleListItem) {
  loadingDetail.value = true
  detailDrawerVisible.value = true

  try {
    const result = await getMarketBundleDetail(item.bundleKey)

    if (result.error) {
      message.error(result.error.message)
    } else if (result.data) {
      currentDetail.value = result.data
      currentVersion.value = item.latestVersion

      // 获取预检信息以获取绑定预览
      const precheckResult = await getBundlePrecheckInfo(item.bundleKey, {
        version: item.latestVersion
      })

      if (precheckResult.data?.bindingPreview) {
        currentBindings.value = precheckResult.data.bindingPreview
      } else {
        // 从版本信息中提取绑定
        const versionInfo = result.data.versions.find(v => v.version === item.latestVersion)
        currentBindings.value =
          versionInfo?.deviceBindings.map(b => ({
            dashboardKey: '',
            dashboardName: '',
            bindings: [b]
          })) || []
      }
    }
  } catch (err) {
    console.error('Failed to fetch bundle detail:', err)
    message.error('加载商品详情失败')
  } finally {
    loadingDetail.value = false
  }
}

/**
 * 下载模板到本地模板库
 */
async function handleDownload(item: MarketBundleListItem) {
  const dashboardId = localDashboard(item.bundleKey, item.latestVersion)
  if (dashboardId) {
    detailDrawerVisible.value = false
    await router.push({ path: '/visualization/thingsvis', query: { id: dashboardId } })
    return
  }
  if (!isLoggedIn()) {
    pendingDownloadBundle.value = item
    marketLoginRef.value?.open()
    return
  }

  dialog.warning({
    title: $t('market.browse.dashboardDownloadTitle'),
    content: $t('market.browse.dashboardDownloadMessage', { name: item.name }),
    positiveText: $t('market.browse.confirmDownload'),
    negativeText: $t('common.cancel'),
    onPositiveClick: () => performDownload(item)
  })
}

/**
 * 登录成功回调
 */
function onMarketLoginSuccess() {
  if (pendingDownloadBundle.value) {
    const bundle = pendingDownloadBundle.value
    pendingDownloadBundle.value = null
    void handleDownload(bundle)
  }
}

async function performDownload(item: MarketBundleListItem) {
  const marketToken = await requireMarketToken()
  if (!marketToken) {
    pendingDownloadBundle.value = item
    marketLoginRef.value?.open()
    return
  }

  downloadingBundleKey.value = item.bundleKey
  try {
    const result = await downloadMarketDashboardTemplate({
      bundleKey: item.bundleKey,
      version: item.latestVersion,
      marketToken
    })
    if (result.error) {
      const errorDetails = result.error.details as { error?: unknown } | undefined
      const upstreamError = typeof errorDetails?.error === 'string' ? errorDetails.error : ''
      if (
        result.error.httpStatus === 401 ||
        result.error.code === '401' ||
        /(?:invalid|missing) authentication/i.test(upstreamError)
      ) {
        clearToken()
        pendingDownloadBundle.value = item
        message.warning($t('market.tokenExpired'))
        marketLoginRef.value?.open()
        return
      }
      message.error(result.error.message)
      return
    }

    detailDrawerVisible.value = false
    dialog.success({
      title: '模板下载完成',
      content: '看板模板和依赖资源已保存到本地。请在“看板模板”中选择真实设备并创建看板。',
      positiveText: '查看本地模板',
      negativeText: '继续浏览',
      onPositiveClick: () =>
        router.push({
          name: 'resource-hub_dashboard',
          query: { tab: 'local' }
        })
    })
    void fetchBundleList()
  } finally {
    downloadingBundleKey.value = ''
  }
}

/**
 * 格式化安装数量
 */
function formatInstallCount(count: number): string {
  if (count >= 1000) {
    return `${(count / 1000).toFixed(1)}k`
  }
  return count.toString()
}

/**
 * 封面：优先 thumbnail，否则默认图1
 */
function getCoverSrc(item: MarketBundleListItem): string {
  return item.thumbnail || defaultDashboardCover
}

/**
 * 分类标签文案
 */
function getCategoryLabel(category: string): string {
  const key = categoryLabelMap[category]
  return key ? $t(key) : category
}

/**
 * 分类标签文字色（对齐设备模板页颜色映射思路）
 */
function getCategoryColor(category: string): string {
  const value = (category || '').toLowerCase()
  if (value.includes('agriculture') || value.includes('农业')) return '#7c3aed'
  if (value.includes('industrial') || value.includes('工业')) return '#0d9488'
  if (value.includes('other') || value.includes('其他')) return '#ea580c'
  if (value.includes('smart-home') || value.includes('家居')) return '#dc2626'
  if (value.includes('smart-city') || value.includes('城市')) return '#2563eb'
  if (value.includes('energy') || value.includes('能源')) return '#16a34a'
  if (value.includes('healthcare') || value.includes('医疗')) return '#e11d48'
  if (value.includes('retail') || value.includes('零售')) return '#ea580c'
  return 'var(--primary-color, #6366f1)'
}

// ========== Lifecycle ==========

onMounted(() => {
  void fetchBundleList()
})
</script>

<template>
  <ResourceHubNav
    v-if="hubView"
    :keyword="searchParams.keyword"
    @search="
      value => {
        searchParams.keyword = value
        handleSearch()
      }
    "
    @reset="clearFilters"
  >
    <template #filters>
      <NSelect
        clearable
        :value="searchParams.category"
        :options="categoryOptions"
        :placeholder="$t('market.allCategories')"
        @update:value="updateCategory"
      />
      <NSelect :value="searchParams.sort_by" :options="sortOptions" @update:value="updateSort" />
      <slot name="records" />
    </template>
  </ResourceHubNav>
  <div :class="props.embedded ? 'h-full' : 'h-full p-4'">
    <AdvancedListLayout
      class="resource-market-layout"
      initial-view="card"
      :controlled-view="hubView"
      :available-views="availableViews"
      :inline-header="true"
      :show-add-button="false"
      :show-query-button="false"
      :show-reset-button="false"
      memory-key="resource-hub-dashboard-view"
      :use-view-memory="!hubView"
    >
      <template v-if="!hubView" #header-title>
        <div class="resource-market-title">
          <h2 v-if="!hubView" class="text-xl font-bold">看板模板</h2>
          <span class="tp-secondary">{{ total }} 个模板</span>
        </div>
      </template>

      <template v-if="!hubView" #search-form-content>
        <MarketFilterBar
          :keyword="searchParams.keyword"
          :category="searchParams.category"
          :sort-by="searchParams.sort_by"
          :category-options="categoryOptions"
          :sort-options="sortOptions"
          :keyword-placeholder="$t('market.browse.searchPlaceholder')"
          :category-placeholder="$t('market.browse.allCategories')"
          @update:keyword="searchParams.keyword = $event"
          @update:category="updateCategory"
          @update:sort-by="updateSort"
          @reset="clearFilters"
        />
      </template>

      <template #card-view>
        <NSpin :show="loading">
          <div v-if="!loading && bundleList.length === 0" class="empty-state">
            <NEmpty :description="$t('market.browse.noBundles')">
              <template #extra>
                <NButton type="primary" @click="clearFilters">
                  {{ $t('market.browse.clearFilters') }}
                </NButton>
              </template>
            </NEmpty>
          </div>

          <CardGrid v-else-if="hubView" variant="rich">
            <ResourceTile v-for="item in bundleList" :key="item.bundleKey" kind="dashboard" :thumbnail="item.thumbnail">
              <template #title>
                <button class="bundle-link" type="button" @click="handleViewDetail(item)">{{ item.name }}</button>
              </template>
              <template #status>
                <NTag size="small" type="info">{{ locale.startsWith('zh') ? '可安装' : 'Available' }}</NTag>
              </template>
              <p v-if="item.description">{{ item.description }}</p>
              <div class="flex justify-between gap-8px text-gray-500">
                <span>{{ item.category ? getCategoryLabel(item.category) : $t('route.resource-hub_dashboard') }}</span>
                <span v-if="item.latestVersion">{{ $t('card.version') }} {{ item.latestVersion }}</span>
              </div>
              <div class="flex justify-between gap-8px">
                <span>{{ item.author }}</span>
                <span>{{ formatInstallCount(item.installCount) }} {{ $t('market.installCount') }}</span>
              </div>
              <template #actions>
                <NButton size="small" @click="handleViewDetail(item)">{{ $t('market.viewDetail') }}</NButton>
                <NButton
                  type="primary"
                  size="small"
                  :loading="downloadingBundleKey === item.bundleKey"
                  @click="handleDownload(item)"
                >
                  {{ localDashboard(item.bundleKey, item.latestVersion) ? '查看看板' : $t('market.browse.downloadTemplate') }}
                </NButton>
              </template>
            </ResourceTile>
          </CardGrid>
          <CardGrid v-else variant="rich">
            <div v-for="item in bundleList" :key="item.bundleKey" class="min-w-0">
              <NCard
                class="bundle-card"
                hoverable
                :content-style="{
                  padding: '0',
                  display: 'flex',
                  flexDirection: 'column',
                  width: '100%',
                  minWidth: '0'
                }"
                @click="handleViewDetail(item)"
              >
                <div
                  class="card-cover"
                  role="img"
                  :aria-label="item.name"
                  :style="{ backgroundImage: `url(${getCoverSrc(item)})` }"
                >
                  <span v-if="item.category" class="category-badge" :style="{ color: getCategoryColor(item.category) }">
                    {{ getCategoryLabel(item.category) }}
                  </span>
                </div>

                <div class="card-body w-full min-w-0 box-border">
                  <div class="card-name">
                    <NEllipsis :line-clamp="1">{{ item.name }}</NEllipsis>
                  </div>

                  <div class="card-meta">
                    <span v-if="item.latestVersion" class="version-badge">v{{ item.latestVersion }}</span>
                    <span class="install-stat">
                      <NIcon size="14" class="install-icon"><CloudDownloadOutline /></NIcon>
                      {{ formatInstallCount(item.installCount) }}
                    </span>
                    <span v-if="item.author" class="author-name">{{ item.author }}</span>
                  </div>

                  <div class="card-actions" @click.stop>
                    <NButton class="action-btn" size="small" @click="handleViewDetail(item)">
                      {{ $t('market.viewDetail') }}
                    </NButton>
                    <NButton
                      class="action-btn"
                      type="primary"
                      size="small"
                      :loading="downloadingBundleKey === item.bundleKey"
                      @click="handleDownload(item)"
                    >
                      {{ localDashboard(item.bundleKey, item.latestVersion) ? '查看看板' : $t('market.browse.downloadTemplate') }}
                    </NButton>
                  </div>
                </div>
              </NCard>
            </div>
          </CardGrid>
        </NSpin>
      </template>

      <template #list-view>
        <NSpin :show="loading">
          <div v-if="!loading && bundleList.length === 0" class="empty-state">
            <NEmpty :description="$t('market.browse.noBundles')" />
          </div>
          <div v-else class="overflow-x-auto">
            <NTable size="small">
              <thead>
                <tr>
                  <th>{{ $t('route.resource-hub_dashboard') }}</th>
                  <th>{{ $t('card.type') }}</th>
                  <th>{{ $t('card.version') }}</th>
                  <th>{{ $t('market.installCount') }}</th>
                  <th>{{ $t('common.actions') }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="item in bundleList" :key="item.bundleKey">
                  <td>
                    <NButton text @click="handleViewDetail(item)">{{ item.name }}</NButton>
                  </td>
                  <td>{{ (item.category && getCategoryLabel(item.category)) || '—' }}</td>
                  <td>{{ item.latestVersion || '—' }}</td>
                  <td>{{ formatInstallCount(item.installCount) }}</td>
                  <td>
                    <div class="flex gap-8px">
                      <NButton size="small" @click="handleViewDetail(item)">{{ $t('market.viewDetail') }}</NButton>
                      <NButton
                        size="small"
                        type="primary"
                        :loading="downloadingBundleKey === item.bundleKey"
                        @click="handleDownload(item)"
                      >
                        {{ localDashboard(item.bundleKey, item.latestVersion) ? '查看看板' : $t('market.browse.downloadTemplate') }}
                      </NButton>
                    </div>
                  </td>
                </tr>
              </tbody>
            </NTable>
          </div>
        </NSpin>
      </template>

      <template v-if="hasMore" #footer>
        <NPagination
          v-model:page="searchParams.page"
          :page-size="searchParams.page_size"
          :item-count="total"
          @update:page="handlePageChange"
        />
      </template>
    </AdvancedListLayout>

    <!-- 详情抽屉 -->
    <MarketBundleDetailDrawer
      v-model:visible="detailDrawerVisible"
      v-model:version="currentVersion"
      :bundle="currentDetail"
      :local-dashboard="localDashboard(currentDetail?.bundleKey, currentVersion)"
      :bindings="currentBindings"
      :loading="loadingDetail"
      @download="handleDownload"
    />

    <!-- 登录弹窗 -->
    <MarketLoginModal ref="marketLoginRef" @login-success="onMarketLoginSuccess" />
  </div>
</template>

<style scoped lang="scss">
.bundle-link {
  color: inherit;
  background: none;
  border: 0;
  padding: 0;
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.resource-market-layout {
  :deep(.inline-search-form),
  :deep(.market-filter-area) {
    width: 100%;
    min-width: 0;
  }
}

.resource-market-title {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  gap: 12px;
  white-space: nowrap;
}

@media (max-width: 1200px) {
  .resource-market-layout :deep(.inline-search-form) {
    width: 100%;
  }
}

.empty-state {
  padding: 80px 0;
  text-align: center;
}

.bundle-card {
  overflow: hidden;
  min-width: 0;
  width: 100%;
  height: 100%;
  border-radius: var(--tp-panel-radius);
  cursor: pointer;
  transition: box-shadow 0.2s;

  &:hover {
    box-shadow: 0 3px 9px rgb(30 50 90 / 7%);
  }
}

.card-cover {
  position: relative;
  flex-shrink: 0;
  width: 100%;
  aspect-ratio: 16 / 9;
  background-color: #0f172a;
  background-size: cover;
  background-position: center;
  background-repeat: no-repeat;
  overflow: hidden;
}

.category-badge {
  position: absolute;
  left: 10px;
  bottom: 10px;
  padding: 2px 10px;
  border-radius: var(--tp-control-radius);
  font-size: 12px;
  font-weight: 500;
  background: rgba(255, 255, 255, 0.88);
  backdrop-filter: blur(4px);
  line-height: 1.5;
}

.card-body {
  width: 100%;
  min-width: 0;
  box-sizing: border-box;
  padding: 12px 16px 16px;
}

.card-name {
  width: 100%;
  min-width: 0;
  font-size: 15px;
  font-weight: 600;
  margin-bottom: 8px;
  color: var(--tp-title);
}

.card-meta {
  width: 100%;
  min-width: 0;
  font-size: 12px;
  color: var(--tp-secondary);
  margin-bottom: 12px;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.author-name {
  color: var(--tp-secondary);
}

.version-badge {
  background: #ede9fe;
  color: #4f46e5;
  padding: 1px 8px;
  border-radius: var(--tp-panel-radius);
  font-size: 11px;
  font-weight: 600;
}

.install-stat {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--tp-secondary);
}

.install-icon {
  color: var(--tp-secondary);
}

.card-actions {
  display: flex;
  gap: 8px;
  width: 100%;
  min-width: 0;
}

.action-btn {
  flex: 1;
  min-width: 0;
  width: 100%;
}

/* 列表模式 */
.bundle-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.bundle-list-row {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 12px 16px;
  background: var(--tp-surface);
  border-radius: var(--tp-panel-radius);
  border: 1px solid var(--tp-edge);
  cursor: pointer;
  transition:
    box-shadow 0.2s,
    border-color 0.2s;

  &:hover {
    box-shadow: var(--tp-shadow);
    border-color: #e0e4ef;
  }
}

.list-cover {
  flex-shrink: 0;
  width: 96px;
  aspect-ratio: 16 / 9;
  border-radius: var(--tp-panel-radius);
  overflow: hidden;
  background-color: #0f172a;
  background-size: cover;
  background-position: center;
  background-repeat: no-repeat;
}

.list-main {
  flex: 1;
  min-width: 0;
}

.list-sub {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 4px;
}

.list-category {
  font-size: 12px;
  font-weight: 500;
  padding: 1px 8px;
  border-radius: 4px;
  background: rgba(255, 255, 255, 0.88);
  border: 1px solid #eee;
}

.list-right {
  display: flex;
  align-items: center;
  gap: 16px;
  flex-shrink: 0;
}

.list-actions {
  display: flex;
  gap: 8px;
}

.pagination-wrapper {
  display: flex;
  justify-content: flex-end;
  margin-top: 16px;
}
</style>
