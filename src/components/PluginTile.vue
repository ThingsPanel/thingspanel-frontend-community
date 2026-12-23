<script setup lang="ts">
import { HardwareChipOutline, NotificationsOutline, GitNetworkOutline, GridOutline } from '@vicons/ionicons5'
import { NIcon, useThemeVars } from 'naive-ui'
const theme = useThemeVars()
function hideThumbnail(event: Event) {
  if (event.target instanceof HTMLImageElement) event.target.hidden = true
}
const icons = {
  dashboard: GridOutline,
  device: HardwareChipOutline,
  notification: NotificationsOutline,
  northbound: GitNetworkOutline
}
defineProps<{ kind: keyof typeof icons; thumbnail?: string }>()
</script>
<template>
  <article class="plugin-tile" :data-kind="kind">
    <header>
      <NIcon size="20"><component :is="icons[kind]" /></NIcon>
      <strong><slot name="title" /></strong>
      <slot name="status" />
    </header>
    <section>
      <img v-if="thumbnail" :src="thumbnail" alt="" loading="lazy" @error="hideThumbnail" />
      <slot />
    </section>
    <footer v-if="$slots.actions"><slot name="actions" /></footer>
  </article>
</template>
<style scoped>
.plugin-tile {
  --accent: #5364db;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid var(--tp-edge);
  border-radius: var(--tp-panel-radius);
  background: v-bind('theme.cardColor');
  box-shadow: var(--tp-shadow);
  transition:
    box-shadow 0.18s,
    border-color 0.18s;
}
section img {
  width: 100%;
  height: 126px;
  object-fit: cover;
  border-radius: var(--tp-control-radius);
}
[data-kind='dashboard'] {
  --accent: #326ccc;
}
[data-kind='notification'] {
  --accent: #a058c0;
}
[data-kind='northbound'] {
  --accent: #008e87;
}
.plugin-tile:hover {
  border-color: color-mix(in srgb, var(--accent) 50%, transparent);
  box-shadow: 0 3px 9px rgb(30 50 90 / 7%);
}
header,
footer {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 16px;
}
header {
  background: linear-gradient(110deg, color-mix(in srgb, var(--accent) 7%, transparent), transparent);
}
header .n-icon {
  color: var(--accent);
  background: color-mix(in srgb, var(--accent) 12%, transparent);
  padding: 8px;
  box-sizing: content-box;
  border-radius: var(--tp-panel-radius);
}
strong {
  font-size: 16px;
  flex: 1;
  overflow-wrap: anywhere;
}
section {
  display: grid;
  gap: 8px;
  align-content: start;
  flex: 1;
  min-height: 76px;
  padding: 12px 16px 16px;
  overflow-wrap: anywhere;
}
section :deep(p) {
  margin: 0;
  line-height: 1.6;
}
footer {
  border-top: 1px solid var(--tp-edge);
  justify-content: flex-end;
  flex-wrap: wrap;
  padding-block: 12px;
}
</style>
