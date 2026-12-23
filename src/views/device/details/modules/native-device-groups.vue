<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useAuthStore } from '@/store/modules/auth'
import { deviceGroupNative, type DeviceGroup, type GroupTreeNode } from '@/service/api/device-group-native'
import { canManageDeviceGroups } from '@/service/api/device-group-editor-state'
import { loadPickerGroups } from '@/service/api/device-picker'
import {
  createOrReuseDeviceGroupMembershipIntent,
  type DeviceGroupMembershipAction,
  type DeviceGroupMembershipIntent
} from '@/service/api/device-group-membership-state'

const props = defineProps<{ id: string; disabled: boolean }>()
const auth = useAuthStore()
const canManage = computed(() => canManageDeviceGroups(auth.userInfo.roles))
const groups = ref<DeviceGroup[]>([])
const choices = ref<{ label: string; value: string; group: DeviceGroup }[]>([])
const selected = ref<string | null>(null)
const busy = ref(false)
const failure = ref('')
const disabled = computed(() => props.disabled || busy.value || !canManage.value)
let generation = 0
let intent: DeviceGroupMembershipIntent | null = null

function options(nodes: GroupTreeNode[], excluded: Set<string>, prefix = ''): typeof choices.value {
  return nodes.flatMap(({ group, children }) => {
    const label = prefix + group.name
    const current = excluded.has(group.id) ? [] : [{ label, value: group.id, group }]
    return current.concat(options(children || [], excluded, label + ' / '))
  })
}

async function load() {
  const request = ++generation
  busy.value = true
  failure.value = ''
  selected.value = null
  choices.value = []
  groups.value = []
  try {
    const [memberships, tree] = await Promise.all([
      deviceGroupNative.groupsForDevice(props.id),
      canManage.value ? loadPickerGroups() : []
    ])
    if (request !== generation) return
    groups.value = memberships
    choices.value = options(tree, new Set(memberships.map(group => group.id)))
  } catch (error) {
    if (request === generation) failure.value = error instanceof Error ? error.message : '设备分组读取失败'
  } finally {
    if (request === generation) busy.value = false
  }
}

async function change(action: DeviceGroupMembershipAction, group?: DeviceGroup) {
  if (disabled.value || !group) return
  const request = generation
  busy.value = true
  try {
    intent = createOrReuseDeviceGroupMembershipIntent(intent, action, group.id, group.resourceVersion, [props.id])
    const mutate = action === 'add' ? deviceGroupNative.addMembers : deviceGroupNative.removeMembers
    await mutate(intent.groupId, intent.body, intent.key)
    if (request !== generation) return
    intent = null
  } catch (error) {
    if (request !== generation) return
    window.$message?.error(error instanceof Error ? error.message : '分组变更失败，请核对最新分组')
  }
  await load()
}

function add() {
  void change('add', choices.value.find(item => item.value === selected.value)?.group)
}

watch(
  [
    () => props.id,
    () => auth.userInfo.id || auth.userInfo.userId,
    () => auth.userInfo.tenantId || auth.userInfo.tenant_id,
    canManage
  ],
  () => {
    intent = null
    void load()
  },
  { immediate: true }
)
onBeforeUnmount(() => {
  generation++
})
</script>

<template>
  <NCard title="设备分组" size="small">
    <template #header-extra>
      <NButton size="small" :disabled="busy" @click="load">刷新</NButton>
    </template>
    <NAlert v-if="failure" type="error">{{ failure }}</NAlert>
    <NSpin v-else :show="busy">
      <div class="flex flex-wrap items-center gap-2">
        <span v-if="!groups.length && !busy">尚未加入分组</span>
        <NTag v-for="group in groups" :key="group.id">
          {{ group.name }}
          <NPopconfirm v-if="canManage" @positive-click="change('remove', group)">
            <template #trigger>
              <NButton text size="tiny" class="ml-2" :disabled="disabled">移出</NButton>
            </template>
            确认将此设备移出「{{ group.name }}」？
          </NPopconfirm>
        </NTag>
      </div>
      <div v-if="canManage" class="mt-3 flex items-center gap-3">
        <NSelect
          v-model:value="selected"
          filterable
          clearable
          placeholder="选择分组"
          :options="choices"
          :disabled="disabled"
          style="max-width: 340px"
        />
        <NButton type="primary" :disabled="disabled || !selected" @click="add">加入分组</NButton>
      </div>
    </NSpin>
  </NCard>
</template>
