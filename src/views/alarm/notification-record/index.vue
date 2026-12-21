<script setup lang="ts">
import { useRoute } from 'vue-router'
import RequestTrace from './RequestTrace.vue'
import NotificationDeliveries from './NotificationDeliveries.vue'

const route = useRoute()
</script>

<template>
  <NCard v-if="typeof route.query.requestId === 'string' && route.query.requestId" title="本次发送明细">
    <NButton @click="$router.back()">返回上一页</NButton>
    <RouterLink class="ml-4" to="/notification-center/records">全部发送记录</RouterLink>
    <RequestTrace :id="route.query.requestId" />
  </NCard>
  <NotificationDeliveries v-else />
</template>
