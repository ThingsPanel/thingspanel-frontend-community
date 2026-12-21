<script setup lang="ts">
import { defineAsyncComponent, ref } from 'vue'
import { NTabs, NTabPane } from 'naive-ui'
import { $t } from '@/locales'
import NotificationGroups from './NotificationGroups.vue'
import NotificationDefaultPolicy from './NotificationDefaultPolicy.vue'
const People = defineAsyncComponent(() => import('@/views/notification-live/People.vue'))
const Templates = defineAsyncComponent(() => import('@/views/notification-live/Templates.vue'))
const refresh = ref(0)
</script>

<template>
  <NTabs type="line" class="px-12px">
    <NTabPane name="policies" :tab="$t('route.notification-center_policies')">
      <NotificationDefaultPolicy :key="refresh" />
      <NotificationGroups :key="'groups-' + refresh" @published="refresh++" />
    </NTabPane>
    <NTabPane name="people" :tab="$t('route.notification-center_people')" display-directive="if"><People /></NTabPane>
    <NTabPane name="templates" :tab="$t('route.notification-center_templates')" display-directive="if">
      <Templates />
    </NTabPane>
  </NTabs>
</template>
