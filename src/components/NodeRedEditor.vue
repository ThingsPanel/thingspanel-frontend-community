<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRouteStore } from '@/store/modules/route'
import { useAppStore } from '@/store/modules/app'
import { canLaunch } from '@/store/modules/route/node-red'

const routes = useRouteStore()
const app = useAppStore()
const zh = computed(() => app.locale === 'zh-CN')
const src = ref('')
const loading = ref(false)
const attempt = ref(0)

watch(
  [() => canLaunch(routes.nodeRed), attempt],
  async ([allowed], _, cleanup) => {
    let active = true
    cleanup(() => {
      active = false
    })
    src.value = ''
    loading.value = allowed
    if (!allowed) return
    try {
      const url = await routes.nodeRedSession()
      if (active) src.value = url
    } catch {
      if (active) src.value = ''
    } finally {
      if (active) loading.value = false
    }
  },
  { immediate: true }
)

function retry() {
  if (canLaunch(routes.nodeRed)) attempt.value++
  else void routes.syncNodeRed()
}
</script>

<template>
  <section class="relative flex flex-1 items-center justify-center">
    <iframe
      v-if="src"
      title="Node-RED"
      :src="src"
      class="absolute inset-0 h-full w-full border-0"
      sandbox="allow-scripts allow-same-origin allow-forms allow-modals allow-downloads"
      referrerpolicy="no-referrer"
    />
    <NSpin v-else-if="loading || routes.updatingNodeRed" />
    <NSpace v-else align="center">
      {{ zh ? '无法打开 Node-RED，请检查启用状态和访问权限。' : 'Check that Node-RED is enabled and you have access.' }}
      <NButton @click="retry">{{ zh ? '重试' : 'Retry' }}</NButton>
    </NSpace>
  </section>
</template>
