<script setup lang="ts">
import SvgIcon from '@/components/custom/svg-icon.vue'
import ChildDeviceDetail from '@tp/device-management/ChildDeviceDetail.vue'
import type { ChildDeviceHost } from '@tp/device-management/child-device'
import { useRoute } from 'vue-router'
import { useLoading } from '@sa/hooks'
import { useDeviceDataStore } from '@/store/modules/device'
import Telemetry from '@/views/device/details/modules/telemetry/telemetry.vue'
import Join from '@/views/device/details/modules/join.vue'
import DeviceAnalysis from '@/views/device/details/modules/device-analysis.vue'
import Message from '@/views/device/details/modules/message.vue'
import Stats from '@/views/device/details/modules/stats.vue'
import EventReport from '@/views/device/details/modules/event-report.vue'
import CommandDelivery from '@/views/device/details/modules/command-delivery.vue'
import Automate from '@/views/device/details/modules/automate.vue'
import GiveAnAlarm from '@/views/device/details/modules/give-an-alarm.vue'
import User from '@/views/device/details/modules/user.vue'
import Settings from '@/views/device/details/modules/settings.vue'
import { $t } from '@/locales'
import { deviceDetail, deviceUpdate } from '@/service/api/device'
import { useRouterPush } from '@/hooks/common/router'
import { message } from '@/utils/common/discrete'

const { query } = useRoute()
const d_id = typeof query.d_id === 'string' ? query.d_id.trim() : ''
const { loading, startLoading, endLoading } = useLoading()
const deviceDataStore = useDeviceDataStore()
const { routerPushByKey } = useRouterPush()
const clickConfig = () => {
  routerPushByKey('device_config-detail', {
    query: {
      id: deviceDataStore?.deviceData?.device_config_id
    }
  })
}

const host: ChildDeviceHost = {
  get device() { return deviceDataStore.deviceData },
  panels: { Telemetry, Join, DeviceAnalysis, Message, Stats, EventReport, CommandDelivery, Automate, GiveAnAlarm, User, Settings },
  icon: SvgIcon,
  requireId: true,
  canEdit: () => true,
  openConfig: clickConfig,
  t: key => $t(key as Parameters<typeof $t>[0]),
  error: text => message.error(text),
  read: id => deviceDetail(id),
  update: body => deviceUpdate(body),
  refresh: id => deviceDataStore.fetchData(id),
  loading, startLoading, endLoading
}
</script>

<template>
  <ChildDeviceDetail :id="d_id as string" :host="host" />
</template>
