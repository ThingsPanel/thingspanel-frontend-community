<script setup lang="ts">
import { useRoute } from 'vue-router'
import { useRecordText } from './record'
import RequestTrace from './RequestTrace.vue'
import NotificationDeliveries from './NotificationDeliveries.vue'

const route = useRoute()
const { tx } = useRecordText()
</script>

<template>
  <div v-if="typeof route.query.requestId === 'string' && route.query.requestId" class="record-page">
    <header>
      <NButton text @click="$router.back()">← {{ tx('返回', 'Back') }}</NButton>
      <RouterLink to="/notification-center/records">{{ tx('全部通知记录', 'All notifications') }}</RouterLink>
    </header>
    <NCard :title="tx('发送详情', 'Notification details')">
      <RequestTrace :id="route.query.requestId" />
    </NCard>
  </div>
  <NotificationDeliveries v-else />
</template>

<style scoped>
.record-page {
  width: min(100%, 820px);
  margin: 0 auto;
}
header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin: 0 0 16px;
}
a {
  color: var(--tp-accent);
}
</style>
