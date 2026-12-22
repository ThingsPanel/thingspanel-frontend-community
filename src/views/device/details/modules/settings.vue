<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { deleteDevice, deviceDetail, deviceUpdateConfig, getDeviceConfigList } from '@/service/api'
import NativeDeviceGroups from './native-device-groups.vue'
import { useDeviceDataStore } from '@/store/modules/device'
import { useTabStore } from '@/store/modules/tab'
import { getTabIdByRoute } from '@/store/modules/tab/shared'
import { $t } from '@/locales'

const props = defineProps<{
  id: string
}>()
const device_coding = ref<string>('')
const emit = defineEmits(['change'])
const sOptions = ref<any[]>([{ label: $t('generate.unbind'), value: '' }])
const route = useRoute()
const { query } = route
const { removeTab } = useTabStore()
const currentTabId = getTabIdByRoute(route)
const deviceConfigList = async name => {
  const { data, error } = await getDeviceConfigList({
    page: 1,
    page_size: 99,
    name
  })
  if (!error && data) {
    const tempSOptions = data?.list?.map(item => {
      return { label: item.name, value: item.id }
    })
    sOptions.value = sOptions.value.concat(tempSOptions)
  }
}

const deviceDataStore = useDeviceDataStore()
const selectedValues = ref('')

const initData = async () => {
  const result = await deviceDetail(query.d_id as string)
  device_coding.value = result?.data?.device_number
  selectedValues.value = result?.data?.device_config_id || ''
}

onMounted(() => {
  //  is_online.value = String(props.online)
  initData()
  deviceConfigList('')
})

const selectConfig = async v => {
  selectedValues.value = v
  await deviceUpdateConfig({ device_id: props.id, device_config_id: v })
  await deviceDataStore.fetchData(props.id)
  await initData()
  emit('change')
}

const handleDeleteDevice = () => {
  // 二次确认删除
  window.$dialog?.warning({
    title: $t('common.delete'),
    content: $t('common.confirmDelete'),
    positiveText: $t('common.confirm'),
    negativeText: $t('common.cancel'),
    onPositiveClick: () => {
      deleteD(props.id)
    }
  })
}

const deleteD = async (id: string) => {
  try {
    await deleteDevice({ id })
    window.$message?.success($t('common.deleteSuccess'))
    // 关闭当前标签页
    removeTab(currentTabId)
  } catch (error) {
    console.error('删除设备失败:', error)
  }
}
</script>

<template>
  <div class="flex-col gap-16px p-t-10px">
    <div class="flex items-center">
      <div>{{ $t('card.configTemplate') }}：</div>
      <NSelect
        v-model:value="selectedValues"
        filterable
        class="w-200px"
        :options="sOptions"
        @update:value="selectConfig"
        @search="deviceConfigList"
      />
    </div>
    <div class="flex items-center gap-13px">
      <span>{{ $t('generate.deviceCode') }}</span>
      <span>{{ device_coding }}</span>
    </div>

    <div class="flex items-center">
      {{ $t('generate.device-firmware') }}
      <span class="ml-4">{{ deviceDataStore?.deviceData?.current_version || '--' }}</span>
    </div>

    <div class="flex items-center">
      <n-button type="error" size="small" @click="handleDeleteDevice">
        {{ $t('common.delete') }}
      </n-button>
    </div>

    <NativeDeviceGroups :id="props.id" :disabled="false" />
  </div>
</template>

<style scoped></style>
