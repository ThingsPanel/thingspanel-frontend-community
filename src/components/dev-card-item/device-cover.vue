<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import {
  FlashOutline,
  HardwareChipOutline,
  SpeedometerOutline,
  ThermometerOutline,
  WaterOutline,
  WifiOutline
} from '@vicons/ionicons5'
import { fileAssetsNative } from '@/service/api/file-assets-native'

const props = defineProps<{ assetId?: string | null; name?: string; templateName?: string; kind?: string }>()
const fallback = computed(() => {
  if (props.kind === 'gateway') return WifiOutline
  const label = props.templateName ?? ''
  if (/温度|温湿度|temperature/i.test(label)) return ThermometerOutline
  if (/电表|power meter/i.test(label)) return FlashOutline
  if (/水泵|液位|water/i.test(label)) return WaterOutline
  if (/压力|pressure/i.test(label)) return SpeedometerOutline
  return HardwareChipOutline
})
const url = ref('')
watch(
  () => props.assetId,
  async (assetId, _old, onCleanup) => {
    let active = true
    onCleanup(() => {
      active = false
    })
    url.value = ''
    if (!assetId) return
    try {
      const { asset } = await fileAssetsNative.get(assetId)
      if (active) url.value = asset.downloadUrl || ''
    } catch {
      // Unavailable covers must not prevent device browsing.
    }
  },
  { immediate: true }
)
</script>

<template>
  <div class="device-cover">
    <img v-if="url" :src="url" :alt="name || ''" @error="url = ''" />
    <component :is="fallback" v-else class="device-cover-fallback" aria-hidden="true" />
  </div>
</template>

<style scoped>
.device-cover {
  width: 56px;
  height: 56px;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  border-radius: var(--tp-panel-radius);
}
.device-cover:has(img) {
  border: 1px solid var(--tp-edge);
}
.device-cover:not(:has(img)) {
  color: var(--tp-accent);
  background: var(--tp-tint);
}
.device-cover img {
  width: 100%;
  height: 100%;
  object-fit: contain;
}
.device-cover-fallback {
  width: 26px;
  height: 26px;
}
</style>
