<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { NButton, NCard, NEmpty, NModal, NPopconfirm, NSpin, NTag, useMessage } from 'naive-ui'
import { useAuthStore } from '@/store/modules/auth'
import ResourceHubNav from '@/components/ResourceHubNav.vue'
import { type Algorithm, installAlgorithm, listAlgorithms, uninstallAlgorithm } from '@/service/api/algorithm'

const auth = useAuthStore()
const needsTenant = computed(() => auth.userInfo.authority === 'SYS_ADMIN' && !auth.userInfo.tenant_id?.trim())
const route = useRoute()
const router = useRouter()
const { locale } = useI18n()
const message = useMessage()
const zh = computed(() => locale.value.startsWith('zh'))
const label = (cn: string, en: string) => (zh.value ? cn : en)
const keyword = ref('')
const catalog = ref<Algorithm[]>([])
const loading = ref(true)
const failed = ref(false)
const pending = ref('')
const local = computed(() => route.query.tab === 'local')
const details = computed(() => catalog.value.find(item => item.id === route.query.algorithm))
const names: Record<string, string> = {
  'moving-average': 'Moving average',
  trend: 'Linear trend forecast',
  anomaly: 'Anomaly detection',
  'predictive-maintenance': 'Predictive maintenance'
}
const summaries: Record<string, string> = {
  'moving-average': 'Smooth noisy readings by averaging the latest samples.',
  trend: 'Fit a straight line to recent readings and predict the next sample.',
  anomaly: 'Flag unusual readings with the three-sigma rule. Output is 1 for an anomaly and 0 otherwise.',
  'predictive-maintenance': 'Assess equipment failure risk and plan maintenance.'
}
const title = (item: Algorithm) => label(item.name, names[item.id] || item.name)
const description = (item: Algorithm) => label(item.description, summaries[item.id] || item.description)
const visible = computed(() =>
  catalog.value.filter(
    item =>
      (!local.value || item.installed) &&
      [title(item), item.id, description(item)].join(' ').toLowerCase().includes(keyword.value.trim().toLowerCase())
  )
)
function select(algorithm?: string) {
  void router.replace({ query: { ...route.query, algorithm } })
}
function marketLink(id: string) {
  try {
    const url = new URL(import.meta.env.VITE_MARKET_URL || 'https://r.thingspanel.cn')
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return
    url.pathname = url.pathname.replace(/\/+$/, '') + '/marketplace/algorithms/' + encodeURIComponent(id)
    url.search = url.hash = ''
    const platform = new URL(import.meta.env.BASE_URL || '/', window.location.origin)
    if (platform.origin === window.location.origin)
      url.searchParams.set('platform_origin', platform.origin + platform.pathname)
    return url.href
  } catch {
    return
  }
}
async function load() {
  if (needsTenant.value) {
    loading.value = false
    return
  }
  loading.value = true
  failed.value = false
  try {
    const { data, error } = await listAlgorithms()
    if (error || !Array.isArray(data)) throw new Error()
    catalog.value = data
  } catch {
    failed.value = true
    catalog.value = []
  } finally {
    loading.value = false
  }
}
function configure(id: string) {
  void router.push(
    router.hasRoute('device_config') ? { name: 'device_config', query: { algorithm: id } } : { name: 'device_manage' }
  )
}
async function change(item: Algorithm) {
  if (item.enterprise || pending.value || loading.value) return
  pending.value = item.id
  try {
    const { error } = await (item.installed ? uninstallAlgorithm : installAlgorithm)(item.id)
    if (error) throw new Error()
    await load()
    const current = catalog.value.find(entry => entry.id === item.id)
    if (!current || current.installed === item.installed) {
      message.warning(label('无法确认安装状态，请刷新列表。', 'Please refresh to verify installation status.'))
      return
    }
    message.success(
      item.installed
        ? label('已卸载', 'Uninstalled')
        : label('已安装，请到设备模板或设备详情中配置算法', 'Installed. Configure it on a device template or device.')
    )
    if (item.installed) select()
  } catch {
    message.error(
      item.installed
        ? label(
            '卸载失败，请检查模板或设备是否仍在使用此算法',
            'Could not uninstall. Check for template or device bindings.'
          )
        : label('安装失败，请重试', 'Installation failed. Try again.')
    )
  } finally {
    pending.value = ''
  }
}
onMounted(load)
</script>
<template>
  <div class="resource-hub-page">
    <ResourceHubNav :keyword="keyword" @search="keyword = $event" @reset="keyword = ''" />
    <NSpin :show="loading">
      <section class="catalog" :class="{ gridView: route.query.view === 'grid' }">
        <NEmpty
          v-if="needsTenant"
          :description="
            label(
              '算法按租户管理。请在租户管理中点击「进入」，再查看该租户的算法。',
              'Enter a tenant from Tenant management to view its algorithms.'
            )
          "
        >
          <template #extra>
            <NButton type="primary" @click="router.push('/management/user')">
              {{ label('前往租户管理', 'Go to tenant management') }}
            </NButton>
          </template>
        </NEmpty>
        <NEmpty
          v-else-if="failed"
          :description="
            label(
              '无法加载算法，请检查租户管理员权限或稍后重试。',
              'Check tenant administrator access or try again later.'
            )
          "
        >
          <template #extra>
            <NButton @click="load">{{ label('重试', 'Retry') }}</NButton>
          </template>
        </NEmpty>
        <NEmpty
          v-else-if="!loading && !visible.length"
          :description="
            local && !keyword
              ? label('尚未安装算法', 'No algorithms installed')
              : label('未找到算法', 'No algorithms found')
          "
        >
          <template v-if="local && !keyword" #extra>
            <NButton @click="router.push({ query: { ...route.query, tab: 'resources' } })">
              {{ label('浏览全部算法', 'Browse all algorithms') }}
            </NButton>
          </template>
        </NEmpty>
        <NCard v-for="item in visible" :key="item.id">
          <div class="row">
            <div class="body">
              <div class="heading">
                <NButton text type="primary" @click="select(item.id)">{{ title(item) }}</NButton>
                <NTag size="small" :type="item.enterprise ? 'warning' : 'info'">
                  {{ item.enterprise ? label('收费', 'Paid') : label('免费', 'Free') }}
                </NTag>
                <small v-if="item.version && !item.enterprise">{{ item.version }}</small>
              </div>
              <p>{{ description(item) }}</p>
            </div>
            <div class="actions">
              <NButton v-if="item.installed" type="primary" @click="configure(item.id)">
                {{ label('去配置', 'Configure') }}
              </NButton>
              <NButton @click="select(item.id)">{{ label('详情', 'Details') }}</NButton>

              <NButton
                v-if="!item.enterprise && !item.installed"
                type="primary"
                :loading="pending === item.id"
                :disabled="!!pending"
                @click="change(item)"
              >
                {{ label('一键安装', 'Install') }}
              </NButton>
              <NPopconfirm v-else-if="local && !item.enterprise" @positive-click="change(item)">
                <template #trigger>
                  <NButton :loading="pending === item.id" :disabled="!!pending">
                    {{ label('卸载', 'Uninstall') }}
                  </NButton>
                </template>
                {{ label('确认从本地卸载此算法？', 'Uninstall this algorithm?') }}
              </NPopconfirm>
              <NTag v-else-if="item.installed" type="success">{{ label('已安装', 'Installed') }}</NTag>
            </div>
          </div>
        </NCard>
      </section>
    </NSpin>
    <NModal
      v-if="details"
      :show="true"
      preset="card"
      :title="title(details)"
      style="width: min(540px, 94vw)"
      @close="select()"
      @update:show="!$event && select()"
    >
      <p>{{ description(details) }}</p>
      <p v-if="details.enterprise">
        {{ label('此算法为收费资源，暂不支持在线安装。', 'Paid algorithm. Online installation is unavailable.') }}
      </p>
      <template v-else>
        <p>
          {{
            label(
              '输入为 3 至 100 个数值型遥测采样点，结果写入以 algo_ 开头的遥测字段。',
              'Use 3–100 numeric telemetry samples. Results are written to a telemetry key starting with algo_.'
            )
          }}
        </p>
        <p>
          {{
            label(
              '安装后，在设备模板中配置默认算法，或在设备详情中单独配置。',
              'After installation, set defaults in a device template or configure an individual device.'
            )
          }}
        </p>
      </template>
      <template #footer>
        <div class="actions">
          <NButton
            v-if="!details.enterprise && names[details.id] && marketLink(details.id)"
            tag="a"
            :href="marketLink(details.id)"
            target="_blank"
            rel="noopener noreferrer"
          >
            {{ label('查看资源主页', 'Resource page') }}
          </NButton>
          <NButton v-if="details.installed" type="primary" @click="configure(details.id)">
            {{ label('去配置', 'Configure') }}
          </NButton>
          <NTag v-if="details.installed" type="success">{{ label('已安装', 'Installed') }}</NTag>
          <NButton
            v-else-if="!details.enterprise"
            type="primary"
            :loading="pending === details.id"
            :disabled="!!pending"
            @click="change(details)"
          >
            {{ label('一键安装', 'Install') }}
          </NButton>
        </div>
      </template>
    </NModal>
  </div>
</template>
<style scoped>
.catalog {
  display: grid;
  gap: 12px;
  padding: 16px;
}
.gridView {
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 340px), 1fr));
}
.catalog :deep(.n-empty) {
  grid-column: 1/-1;
  padding: 40px 0;
}
.row,
.heading,
.actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
}
.row {
  height: 100%;
  gap: 18px;
}
.body {
  flex: 1 1 260px;
}
.heading :deep(.n-button) {
  font-size: 16px;
  font-weight: 600;
}
p {
  margin: 10px 0 0;
  line-height: 1.65;
}
.gridView .row {
  flex-direction: column;
  align-items: stretch;
}
.gridView .body {
  flex-basis: auto;
}
.actions {
  justify-content: flex-end;
}
</style>
