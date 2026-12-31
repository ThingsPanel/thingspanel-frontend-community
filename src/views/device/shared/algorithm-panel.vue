<script setup lang="ts">
import { useRouter, useRoute } from 'vue-router'
import { i18n } from '@/locales'
import * as api from '@/service/api/algorithm'
import AlgorithmPanel from '@tp/device-management/AlgorithmPanel.vue'
import type { AlgorithmHost } from '@tp/device-management/algorithm'

defineOptions({ inheritAttrs: false })
defineProps<{ id: string; scope?: 'device' | 'template' }>()
const router = useRouter()
const route = useRoute()
const host: AlgorithmHost = {
  listAlgorithms: api.listAlgorithms,
  listAlgorithmBindings: api.listAlgorithmBindings,
  listAlgorithmLogs: api.listAlgorithmLogs,
  saveAlgorithmBinding: api.saveAlgorithmBinding,
  removeAlgorithmBinding: api.removeAlgorithmBinding,
  requested: () => route.query.algorithm,
  openCatalog: () => { void router.push('/resource-hub/algorithms?tab=resources') },
  locale: () => i18n.global.locale.value,
  success: message => window.$message?.success(message),
  error: message => window.$message?.error(message)
}
</script>

<template>
  <AlgorithmPanel :id="id" :scope="scope" :host="host" />
</template>
