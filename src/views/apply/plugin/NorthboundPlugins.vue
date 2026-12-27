<script setup lang="ts">
import { useAuthStore } from '@/store/modules/auth'
import { matchesResourceName } from '@/views/apply/plugin/hub-query'
import CardGrid from '@/components/card-grid/index.vue'
import { computed, onMounted, ref } from 'vue'
import { NAlert, NButton, NCard, NEmpty, NSpin, NTable, NTag } from 'naive-ui'
import { useI18n } from 'vue-i18n'
import ConnectionPanel from '@/views/data-service/northbound/modules/connection-panel.vue'
import PipelinePanel from '@/views/data-service/northbound/modules/pipeline-panel.vue'
import DeliveryPanel from '@/views/data-service/northbound/modules/delivery-panel.vue'
import { fetchConnectors } from '@/service/api/northbound'
import PluginTile from '@/components/PluginTile.vue'
import { buildPluginMarketUrl } from '@/views/resource-hub/dashboard/external-market'

const props = defineProps<{ configId?: string; grid?: boolean; keyword?: string }>()
function stateLabel(state: Northbound.Connector['state']) {
  if (state === 'ready') return t('page.northbound.connectorReady')
  return state === 'revoked' ? t('page.northbound.connectorRevoked') : t('page.northbound.connectorUnreachable')
}
const emit = defineEmits<{ configure: [id: string] }>()
const { locale, t } = useI18n()
const tx = (zh: string, en: string) => (locale.value.startsWith('zh') ? zh : en)
const marketUrl = (pluginId: string) =>
  buildPluginMarketUrl(
    'northbound',
    pluginId,
    import.meta.env.VITE_MARKET_URL,
    window.location.origin,
    import.meta.env.VITE_BASE_URL
  )
const auth = useAuthStore()
const hasTenant = computed(() => Boolean(auth.userInfo.tenant_id))
const connectors = ref<Northbound.Connector[]>([])
const selected = computed(() => connectors.value.find(c => c.id === props.configId && c.state === 'ready'))
const parameterNames = computed(() =>
  Object.entries(selected.value?.configSchema?.properties ?? {})
    .map(([key, value]) => (value as { title?: string } | null)?.title || key)
    .join('、')
)
const visibleConnectors = computed(() =>
  connectors.value.filter(item => matchesResourceName(props.keyword, item.displayName))
)
const loading = ref(false)
const failed = ref(false)
async function load() {
  loading.value = true
  try {
    const { data, error } = await fetchConnectors()
    if (error || !Array.isArray(data?.connectors)) throw new Error()
    connectors.value = data.connectors
    failed.value = false
  } catch {
    failed.value = true
  } finally {
    loading.value = false
  }
}
onMounted(load)
</script>

<template>
  <NSpin :show="loading">
    <NCard
      v-if="configId"
      :bordered="false"
      :title="
        selected
          ? selected.displayName +
            ' · ' +
            (hasTenant ? tx('插件配置', 'Plugin settings') : tx('连接参数', 'Connection parameters'))
          : ''
      "
    >
      <div v-if="selected && !hasTenant">
        <NAlert type="info" class="mb-4">
          {{
            tx(
              '请使用租户管理员账号进入「数据转发」配置目标连接和转发任务。',
              'Sign in as a tenant administrator to configure connections and tasks under Data forwarding.'
            )
          }}
        </NAlert>
        <NDescriptions :column="1" bordered>
          <NDescriptionsItem :label="tx('插件名称', 'Plugin')">{{ selected.displayName }}</NDescriptionsItem>
          <NDescriptionsItem :label="tx('版本', 'Version')">{{ selected.version }}</NDescriptionsItem>
          <NDescriptionsItem :label="tx('状态', 'Status')">{{ stateLabel(selected.state) }}</NDescriptionsItem>
          <NDescriptionsItem :label="tx('连接参数', 'Connection parameters')">
            {{ parameterNames }}
          </NDescriptionsItem>
        </NDescriptions>
      </div>
      <NTabs v-else-if="selected" :key="selected.id" type="line">
        <NTabPane name="connections" :tab="t('page.northbound.tabConnections')">
          <ConnectionPanel :connectors="[selected]" :connector-id="selected.id" />
        </NTabPane>
        <NTabPane name="tasks" :tab="t('page.northbound.tabPipelines')">
          <PipelinePanel :connector-id="selected.id" />
        </NTabPane>
        <NTabPane name="deliveries" :tab="t('page.northbound.tabDeliveries')">
          <DeliveryPanel :connector-id="selected.id" />
        </NTabPane>
      </NTabs>
      <NEmpty v-else-if="!loading" :description="tx('连接器不可用', 'Connector unavailable')" />
    </NCard>
    <div v-else class="flex-col gap-16px">
      <NAlert v-if="failed" type="warning">
        {{ tx('无法读取北向连接器。', 'Unable to load northbound connectors.') }}
        <NButton text @click="load">{{ tx('重试', 'Retry') }}</NButton>
      </NAlert>
      <NEmpty
        v-else-if="!loading && !visibleConnectors.length"
        :description="
          keyword
            ? tx('没有匹配的插件', 'No matching plugins')
            : tx('暂无北向连接器', 'No northbound connectors available')
        "
      />
      <NCard v-if="visibleConnectors.length" :bordered="false">
        <div v-if="!grid" class="overflow-x-auto">
          <NTable size="small">
            <thead>
              <tr>
                <th>{{ tx('插件名称', 'Plugin') }}</th>
                <th>{{ tx('描述', 'Description') }}</th>
                <th>{{ tx('版本', 'Version') }}</th>
                <th>{{ tx('状态', 'Status') }}</th>
                <th>{{ tx('操作', 'Actions') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="item in visibleConnectors" :key="item.id">
                <td>{{ item.displayName }}</td>
                <td>{{ item.description }}</td>
                <td>{{ item.version }}</td>
                <td>
                  <NTag size="small" :type="item.state === 'ready' ? 'success' : 'warning'">
                    {{ stateLabel(item.state) }}
                  </NTag>
                </td>
                <td>
                  <NButton
                    v-if="marketUrl(item.id)"
                    tag="a"
                    :href="marketUrl(item.id) || undefined"
                    target="_blank"
                    rel="noopener noreferrer"
                    text
                    size="small"
                    class="mr-2"
                  >
                    {{ tx('查看详情', 'Details') }} ↗
                  </NButton>
                  <NButton
                    type="primary"
                    size="small"
                    :disabled="failed || item.state !== 'ready'"
                    @click="emit('configure', item.id)"
                  >
                    {{ hasTenant ? tx('配置', 'Configure') : tx('查看参数', 'View parameters') }}
                  </NButton>
                </td>
              </tr>
            </tbody>
          </NTable>
        </div>
        <CardGrid v-else variant="rich">
          <PluginTile v-for="item in visibleConnectors" :key="item.id" kind="northbound">
            <template #title>{{ item.displayName }}</template>
            <template #status>
              <NTag size="small" :type="item.state === 'ready' ? 'success' : 'warning'">
                {{ stateLabel(item.state) }}
              </NTag>
            </template>
            <p>{{ item.description }}</p>
            <span>{{ tx('版本', 'Version') }} {{ item.version }}</span>
            <template #actions>
              <NButton
                v-if="marketUrl(item.id)"
                tag="a"
                :href="marketUrl(item.id) || undefined"
                target="_blank"
                rel="noopener noreferrer"
                size="small"
              >
                {{ tx('查看详情', 'Details') }} ↗
              </NButton>
              <NButton
                type="primary"
                size="small"
                :disabled="failed || item.state !== 'ready'"
                @click="emit('configure', item.id)"
              >
                {{ hasTenant ? tx('配置', 'Configure') : tx('查看参数', 'View parameters') }}
              </NButton>
            </template>
          </PluginTile>
        </CardGrid>
      </NCard>
    </div>
  </NSpin>
</template>
