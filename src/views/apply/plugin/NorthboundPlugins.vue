<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { NAlert, NButton, NCard, NEmpty, NSpin, NTag } from 'naive-ui'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { fetchConnectors } from '@/service/api/northbound'
import ConnectionPanel from '@/views/data-service/northbound/modules/connection-panel.vue'

const router = useRouter()
const { locale, t } = useI18n()
const tx = (zh: string, en: string) => (locale.value.startsWith('zh') ? zh : en)
const panel = ref<InstanceType<typeof ConnectionPanel>>()
const connectors = ref<Northbound.Connector[]>([])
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
        v-else-if="!loading && !connectors.length"
        :description="tx('暂无 HTTP 或 MQTT 北向连接器', 'No HTTP or MQTT connectors available')"
      />
      <div class="connector-grid">
        <NCard v-for="item in connectors" :key="item.id" size="small" :title="item.displayName">
          <template #header-extra>
            <NTag size="small" :type="item.state === 'ready' ? 'success' : 'warning'">
              {{
                item.state === 'ready'
                  ? t('page.northbound.connectorReady')
                  : item.state === 'revoked'
                    ? t('page.northbound.connectorRevoked')
                    : t('page.northbound.connectorUnreachable')
              }}
            </NTag>
          </template>
          <p>{{ item.description }}</p>
          <div class="mt-16px flex items-center justify-between">
            <span class="text-gray-500">{{ tx('版本', 'Version') }} {{ item.version }}</span>
            <NButton
              type="primary"
              size="small"
              :disabled="failed || item.state !== 'ready'"
              @click="panel?.createForConnector(item.id)"
            >
              {{ tx('配置连接', 'Configure connection') }}
            </NButton>
          </div>
        </NCard>
      </div>
      <ConnectionPanel v-if="connectors.length" ref="panel" :connectors="connectors" @changed="load" />
      <div>
        <NButton text type="primary" @click="router.push({ name: 'data-service_northbound' })">
          {{ tx('管理转发任务与投递记录', 'Manage forwarding tasks and deliveries') }} →
        </NButton>
      </div>
    </div>
  </NSpin>
</template>

<style scoped>
.connector-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 320px), 1fr));
  gap: 16px;
}
</style>
