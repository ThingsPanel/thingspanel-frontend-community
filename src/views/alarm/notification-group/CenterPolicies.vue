<script setup lang="ts">
import QuickSetup from '@/views/notification-live/QuickSetup.vue'
import { ref } from 'vue'
import NotificationGroups from './NotificationGroups.vue'
import NotificationDefaultPolicy from './NotificationDefaultPolicy.vue'
const refresh = ref(0)
</script>

<template>
  <div>
    <QuickSetup center @published="refresh++" />
    <NotificationDefaultPolicy :key="refresh" />
    <NotificationGroups :key="'groups-' + refresh" @published="refresh++" />
  </div>
</template>
