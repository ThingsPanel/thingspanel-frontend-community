<script setup lang="ts">
import { matchesResourceName } from '@/views/apply/plugin/hub-query'
import CardGrid from '@/components/card-grid/index.vue'
import { computed, onMounted, ref } from 'vue'
import { NAlert, NButton, NCard, NEmpty, NSpin, NTable, NTag } from 'naive-ui'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { fetchConnectors } from '@/service/api/northbound'
import PluginTile from '@/components/PluginTile.vue'

const props = defineProps<{ grid?: boolean; keyword?: string }>()
function stateLabel(state: Northbound.Connector['state']) {
  if (state === 'ready') return t('page.northbound.connectorReady')
  return state === 'revoked' ? t('page.northbound.connectorRevoked') : t('page.northbound.connectorUnreachable')
}
const router = useRouter()
const { locale, t } = useI18n()
const tx = (zh: string, en: string) => (locale.value.startsWith('zh') ? zh : en)
function configure(id: string) {
  void router.push({ name: 'data-service_northbound', query: { tab: 'connections', connector: id } })
}
const connectors = ref<Northbound.Connector[]>([])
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
    connectors.value = data.connectors.filter(item =>
      ['io.thingspanel.sink.http', 'io.thingspanel.sink.mqtt'].includes(item.id)
    )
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
    <div class="flex-col gap-16px">
      <NAlert v-if="failed" type="warning">
        {{ tx('无法读取北向连接器。', 'Unable to load northbound connectors.') }}
        <NButton text @click="load">{{ tx('重试', 'Retry') }}</NButton>
      </NAlert>
      <NEmpty
        v-else-if="!loading && !visibleConnectors.length"
        :description="
          keyword
            ? tx('没有匹配的插件', 'No matching plugins')
            : tx('暂无 HTTP 或 MQTT 北向连接器', 'No HTTP or MQTT connectors available')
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
                    type="primary"
                    size="small"
                    :disabled="failed || item.state !== 'ready'"
                    @click="configure(item.id)"
                  >
                    {{ tx('配置连接', 'Configure connection') }}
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
                type="primary"
                size="small"
                :disabled="failed || item.state !== 'ready'"
                @click="configure(item.id)"
              >
                {{ tx('配置连接', 'Configure connection') }}
              </NButton>
            </template>
          </PluginTile>
        </CardGrid>
      </NCard>
    </div>
  </NSpin>
</template>
