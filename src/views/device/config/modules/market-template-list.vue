<script setup lang="ts">
import { useRouter } from 'vue-router'
import { useNativeMarketLinks } from '@/views/resource-hub/device/native-market-links'
import ResourceHubNav from '@/components/ResourceHubNav.vue'
import { ref, reactive, onMounted, watch } from 'vue'
import { useDebounceFn } from '@vueuse/core'
import { NSelect, NTable, NButton, NSpin, NEmpty, NPagination, useMessage } from 'naive-ui'
import { GridOutline, ListOutline } from '@vicons/ionicons5'
import { $t } from '@/locales'
import AdvancedListLayout from '@/components/list-page/index.vue'
import CardGrid from '@/components/card-grid/index.vue'
import EdgeGatewayTemplates from '@/views/resource-hub/device/EdgeGatewayTemplates.vue'
import MarketFilterBar from '@/views/device/market/MarketFilterBar.vue'
import { getMarketTemplates, getMarketTemplateDetail, installFromMarket } from '@/service/api/market'
import { marketTemplateCompatibility } from '../market-template-compatibility'
import { useMarketAuth } from '../composables/use-market-auth'
import MarketTemplateCard from './market-template-card.vue'
import MarketTemplateDrawer from './market-template-drawer.vue'
import MarketLoginModal from './market-login-modal.vue'

const props = defineProps<{ hubView?: string }>()
const emit = defineEmits(['installed'])
const message = useMessage()
const router = useRouter()
const { localTemplate } = useNativeMarketLinks()

const { isLoggedIn, requireMarketToken, clearToken } = useMarketAuth()

const loading = ref(false)
const installingId = ref('')
const templateList = ref<any[]>([])
const total = ref(0)
const availableViews = [
  { key: 'card', icon: GridOutline, label: 'market.viewGrid' },
  { key: 'list', icon: ListOutline, label: 'market.viewList' }
]

const searchParams = reactive({
  keyword: '',
  category: null as string | null,
  sort_by: 'latest',
  page: 1,
  page_size: 12
})

const categoryOptions = [
  { label: 'IoT', value: 'IoT' },
  { label: '工业', value: '工业' },
  { label: '农业', value: '农业' },
  { label: '智慧城市', value: '智慧城市' },
  { label: '其他', value: '其他' }
]

const sortOptions = [
  { label: $t('market.sortLatest'), value: 'latest' },
  { label: $t('market.sortHottest'), value: 'hottest' }
]

// Drawer
const drawerVisible = ref(false)
const selectedTemplateId = ref('')
const edgeInstallerRef = ref<InstanceType<typeof EdgeGatewayTemplates>>()
const edgeCatalogVersion = ref(0)

// Login modal
const marketLoginRef = ref<InstanceType<typeof MarketLoginModal>>()
const pendingInstallId = ref('')
const pendingInstallVersion = ref('')

let requestId = 0
const fetchMarketTemplates = async () => {
  const current = ++requestId
  loading.value = true
  try {
    const params: any = {
      page: searchParams.page,
      page_size: searchParams.page_size,
      sort_by: searchParams.sort_by
    }
    if (searchParams.keyword) params.keyword = searchParams.keyword
    if (searchParams.category) params.category = searchParams.category

    const res: any = await getMarketTemplates(params)
    if (current !== requestId) return
    if (!res.error) {
      templateList.value = res.data?.list || (Array.isArray(res.data) ? res.data : [])
      total.value = res.data?.total ?? 0
    }
  } catch (e) {
    console.error(e)
  } finally {
    if (current === requestId) loading.value = false
  }
}

const handleSearch = () => {
  searchParams.page = 1
  fetchMarketTemplates()
}

const updateCategory = (value: string | null) => {
  searchParams.category = value
  handleSearch()
}

const updateSort = (value: string) => {
  searchParams.sort_by = value
  handleSearch()
}

const clearFilters = () => {
  searchParams.keyword = ''
  searchParams.category = null
  searchParams.sort_by = 'latest'
  handleSearch()
}

const debouncedSearch = useDebounceFn(() => {
  handleSearch()
}, 500)

watch(
  () => searchParams.keyword,
  () => {
    if (!props.hubView) debouncedSearch()
  }
)

const handleViewDetail = (id: string) => {
  selectedTemplateId.value = id
  drawerVisible.value = true
}

const isGatewayTemplate = (item: { id?: string; model?: string }) => {
  void edgeCatalogVersion.value
  return Boolean(edgeInstallerRef.value?.matchesMarketTemplate({ id: item.id, model: item.model }))
}

const resolveInstallVersion = (id: string) => {
  const template = templateList.value.find(item => item.id === id)
  return String(template?.latest_version || template?.version || '')
}

const startInstall = async (id: string, selectedVersion = resolveInstallVersion(id)) => {
  if (!selectedVersion) {
    window.$message?.error($t('market.browse.versionUnavailable'))
    return
  }
  if (!isLoggedIn()) {
    pendingInstallId.value = id
    pendingInstallVersion.value = selectedVersion
    marketLoginRef.value?.open()
    return
  }
  await doInstall(id, selectedVersion)
}

const handleInstall = (id: string, version?: string) => {
  if (installingId.value) return

  const selectedVersion = version || resolveInstallVersion(id)
  if (!selectedVersion) {
    window.$message?.error($t('market.browse.versionUnavailable'))
    return
  }
  const templateName = templateList.value.find(item => item.id === id)?.name || '该模板'
  const dialog = window.$dialog
  if (!dialog) {
    startInstall(id, selectedVersion)
    return
  }

  dialog.warning({
    title: $t('market.browse.downloadConfirmTitle'),
    content: $t('market.browse.downloadConfirmMessage', { name: templateName }),
    positiveText: $t('market.browse.confirmDownload'),
    negativeText: $t('common.cancel'),
    onPositiveClick: () => startInstall(id, selectedVersion)
  })
}

const actionLabel = (item: { id: string; latest_version?: string; version?: string }) => {
  if (localTemplate(item.id, item.latest_version || item.version)) return '查看本地模板'
  return isGatewayTemplate(item) ? '安装到网关' : undefined
}

const handleTemplateInstall = (id: string, version?: string) => {
  const localId = localTemplate(id, version || resolveInstallVersion(id))
  if (localId) {
    drawerVisible.value = false
    void router.push({ path: '/device/template/detail', query: { id: localId } })
    return
  }
  const template = templateList.value.find(item => String(item.id) === String(id))
  if (template && edgeInstallerRef.value?.openForMarketTemplate({ id: template.id, model: template.model })) return
  handleInstall(id, version)
}

const doInstall = async (id: string, version: string) => {
  const token = await requireMarketToken()
  if (!token) {
    pendingInstallId.value = id
    pendingInstallVersion.value = version
    marketLoginRef.value?.open()
    return
  }
  if (installingId.value) return

  installingId.value = id
  try {
    const detailRes: any = await getMarketTemplateDetail(id)
    const compatibility = detailRes.error ? 'unavailable' : marketTemplateCompatibility(detailRes.data, version)
    if (compatibility !== 'native') {
      throw new Error(
        $t(compatibility === 'legacy' ? 'market.compatibility.legacy' : 'market.compatibility.unavailable')
      )
    }
    const res: any = await installFromMarket({
      market_template_id: id,
      version,
      market_token: token
    })
    if (!res.error) {
      // Check for missing plugins
      const data = res.data
      if (data?.missing_plugins && data.missing_plugins.length > 0) {
        const pluginNames = data.missing_plugins
          .map((p: any) => {
            const version = p.min_version ? ` (≥${p.min_version})` : ''
            const required = p.required ? $t('market.pluginRequired') : $t('market.pluginOptional')
            return `${p.plugin_name}${version} [${required}]`
          })
          .join('\n')
        window.$dialog?.warning({
          title: $t('market.missingPluginsTitle'),
          content: `${$t('market.missingPluginsMessage')}\n\n${pluginNames}\n\n${$t('market.contactAdmin')}`,
          positiveText: $t('common.confirm')
        })
      }
      message.success($t('market.installSuccess'))
      emit('installed')
    } else {
      const msg = res.error?.msg || ''
      if (msg.includes('已存在') || msg.includes('duplicate')) {
        message.warning($t('market.alreadyInstalled'))
      } else {
        message.error($t('market.installFailed') + ': ' + msg)
      }
    }
  } catch (e: any) {
    if (e?.response?.status === 401) {
      clearToken()
      message.error($t('market.tokenExpired'))
      pendingInstallId.value = id
      pendingInstallVersion.value = version
      marketLoginRef.value?.open()
    } else {
      message.error($t('market.installFailed') + ': ' + (e?.message || ''))
    }
  } finally {
    installingId.value = ''
  }
}

const onMarketLoginSuccess = () => {
  if (pendingInstallId.value) {
    doInstall(pendingInstallId.value, pendingInstallVersion.value)
    pendingInstallId.value = ''
    pendingInstallVersion.value = ''
  }
}

onMounted(() => {
  fetchMarketTemplates()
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
    </template>
  </ResourceHubNav>
  <EdgeGatewayTemplates v-if="hubView" ref="edgeInstallerRef" :keyword="searchParams.keyword" :category="searchParams.category" @catalog-ready="edgeCatalogVersion++" />
  <div class="h-full p-4">
    <AdvancedListLayout
      class="resource-market-layout"
      initial-view="card"
      :controlled-view="hubView"
      :available-views="availableViews"
      :inline-header="true"
      :show-add-button="false"
      :show-query-button="false"
      :show-reset-button="false"
      memory-key="resource-hub-device-view"
      :use-view-memory="!hubView"
    >
      <template v-if="!hubView" #header-title>
        <div class="resource-market-title">
          <h2 v-if="!hubView" class="text-xl font-bold">设备模板</h2>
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
          :keyword-placeholder="$t('market.searchPlaceholder')"
          :category-placeholder="$t('market.allCategories')"
          @update:keyword="searchParams.keyword = $event"
          @update:category="updateCategory"
          @update:sort-by="updateSort"
          @reset="clearFilters"
        />
      </template>

      <template #card-view>
        <NSpin
          :show="loading || Boolean(installingId)"
          :description="installingId ? '模板下载并安装中，请稍候…' : undefined"
        >
          <NEmpty v-if="!loading && !templateList.length" :description="$t('market.noTemplates')" class="py-20" />
          <CardGrid v-else variant="rich">
            <MarketTemplateCard
              v-for="item in templateList"
              :key="item.id"
              :template="item"
              mode="grid"
              :install-label="actionLabel(item)"
              @install="handleTemplateInstall"
              @view-detail="handleViewDetail"
            />
          </CardGrid>
        </NSpin>
      </template>

      <template #list-view>
        <NSpin :show="loading || Boolean(installingId)">
          <NEmpty v-if="!loading && !templateList.length" :description="$t('market.noTemplates')" class="py-20" />
          <div v-else-if="templateList.length" class="overflow-x-auto">
            <NTable size="small">
              <thead>
                <tr>
                  <th>{{ $t('route.resource-hub_device') }}</th>
                  <th>{{ $t('card.type') }}</th>
                  <th>{{ $t('card.version') }}</th>
                  <th>{{ $t('market.installCount') }}</th>
                  <th>{{ $t('common.actions') }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="item in templateList" :key="item.id">
                  <td>
                    <NButton text @click="handleViewDetail(item.id)">{{ item.name }}</NButton>
                    <div class="text-gray-500">{{ item.brand }} {{ item.model }}</div>
                  </td>
                  <td>{{ item.category || '—' }}</td>
                  <td>{{ item.latest_version || '—' }}</td>
                  <td>{{ item.install_count || 0 }}</td>
                  <td>
                    <div class="flex gap-8px">
                      <NButton size="small" @click="handleViewDetail(item.id)">{{ $t('market.viewDetail') }}</NButton>
                      <NButton size="small" type="primary" @click="handleTemplateInstall(item.id)">
                        {{ actionLabel(item) || $t('market.install') }}
                      </NButton>
                    </div>
                  </td>
                </tr>
              </tbody>
            </NTable>
          </div>
        </NSpin>
      </template>

      <template v-if="total > searchParams.page_size" #footer>
        <NPagination
          v-model:page="searchParams.page"
          :page-size="searchParams.page_size"
          :item-count="total"
          @update:page="fetchMarketTemplates"
        />
      </template>
    </AdvancedListLayout>

    <!-- 模板详情抽屉 -->
    <MarketTemplateDrawer
      v-model:visible="drawerVisible"
      :template-id="selectedTemplateId"
      :local-template="localTemplate"
      :gateway-install="isGatewayTemplate(templateList.find(item => String(item.id) === String(selectedTemplateId)) || {})"
      @install="handleTemplateInstall"
    />

    <!-- 资源中心登录弹窗 -->
    <MarketLoginModal ref="marketLoginRef" @login-success="onMarketLoginSuccess" />
  </div>
</template>

<style scoped lang="scss">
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
</style>
