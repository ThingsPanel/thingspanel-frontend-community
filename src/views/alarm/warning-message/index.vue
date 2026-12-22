<!--
 * @Descripttion:
 * @version:
 * @Author: zhaoqi
 * @Date: 2024-03-17 15:24:25
 * @LastEditors: zhaoqi
 * @LastEditTime: 2024-03-20 16:43:27
-->
<script setup lang="tsx">
import { useRoute } from 'vue-router'
import { $t } from '@/locales'
import AlarmConfiguration from './components/alarm-configuration.vue'
import NewInformation from './components/new-information.vue'

const route = useRoute()
</script>

<template>
  <div class="table-box">
    <NCard :title="$t('generate.alarm-center')">
      <n-tabs type="line" size="large" :default-value="route.query.tab === 'config' ? 'config' : 'history'">
        <n-tab-pane name="history" :tab="$t('generate.alarmInfo')">
          <AlarmConfiguration />
        </n-tab-pane>
        <n-tab-pane name="config" :tab="$t('generate.alarmConfig')">
          <NewInformation />
        </n-tab-pane>
      </n-tabs>
    </NCard>
  </div>
</template>

<style scoped></style>
