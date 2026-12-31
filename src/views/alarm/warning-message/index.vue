<script setup lang="tsx">
import { useRoute } from 'vue-router'
import { $t } from '@/locales'
import AlarmConfiguration from './components/alarm-configuration.vue'
import AlarmCenter from '@tp/alarm-notification/AlarmCenter.vue'
import AlarmRuleHost from './components/alarm-rule-host.vue'
import NewInformation from './components/new-information.vue'

const route = useRoute()
</script>

<template>
  <AlarmCenter
    :title="$t('generate.alarm-center')"
    :history-label="$t('generate.alarmInfo')"
    :config-label="$t('generate.alarmConfig')"
    :initial-tab="route.query.tab === 'config' ? 'config' : 'history'"
  >
    <template #history><AlarmConfiguration /></template>
    <template #config><NewInformation /></template>
    <template #linked><AlarmRuleHost /></template>
  </AlarmCenter>
</template>
