import { onMounted, ref } from 'vue'
import { localStg } from '@/utils/storage'

type NativeLink = {
  marketId: string
  marketVersion: string
  templateId: string
  bundleKey: string
  bundleVersion: string
  dashboardId?: string
}

/** The isolated station verifies the current tenant and live bindings. Never infer a match by display name. */
export function useNativeMarketLinks() {
  const links = ref<NativeLink[]>([])
  onMounted(async () => {
    if (import.meta.env.VITE_EDGE_ENABLED !== 'Y') return
    try {
      const result = await fetch('/api/edge/v1/local-links', {
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'x-token': localStg.get('token') || '' }
      })
      if (result.ok) links.value = (await result.json()).items || []
    } catch {
      // Standard market operations remain available when this optional integration is absent.
    }
  })
  function localTemplate(id?: string, version?: string) {
    return links.value.find(link => link.marketId === id && link.marketVersion === version)?.templateId
  }
  function localDashboard(key?: string, version?: string) {
    return links.value.find(link => link.bundleKey === key && link.bundleVersion === version)?.dashboardId
  }
  return { localTemplate, localDashboard }
}
