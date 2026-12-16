<script setup lang="ts">
import { HardwareChipOutline, NotificationsOutline, GitNetworkOutline } from '@vicons/ionicons5'
import { NIcon } from 'naive-ui'
const icons = { device: HardwareChipOutline, notification: NotificationsOutline, northbound: GitNetworkOutline }
defineProps<{ kind: keyof typeof icons }>()
</script>
<template>
  <article class="plugin-tile" :class="kind">
    <header>
      <NIcon size="20"><component :is="icons[kind]" /></NIcon>
      <strong><slot name="title" /></strong>
      <slot name="status" />
    </header>
    <section><slot /></section>
    <footer v-if="$slots.actions"><slot name="actions" /></footer>
  </article>
</template>
<style scoped>
.plugin-tile {
  --accent: #5364db;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid var(--n-border-color, #e1e6ef);
  border-radius: 12px;
  background: var(--n-color, #fff);
  box-shadow: 0 2px 5px rgb(30 50 90 / 5%);
  transition:
    box-shadow 0.18s,
    border-color 0.18s;
}
.notification {
  --accent: #a058c0;
}
.northbound {
  --accent: #008e87;
}
.plugin-tile:hover {
  border-color: color-mix(in srgb, var(--accent) 50%, transparent);
  box-shadow: 0 5px 14px rgb(30 50 90 / 10%);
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
  border-radius: 10px;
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
  border-top: 1px solid var(--n-border-color, #e1e6ef);
  justify-content: flex-end;
  flex-wrap: wrap;
  padding-block: 12px;
}
</style>
