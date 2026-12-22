<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import type { MentionOption, MenuProps } from 'naive-ui'
import { SimpleScrollbar } from '@sa/materials'
import type { RouteKey } from '@elegant-router/types'
import { useAppStore } from '@/store/modules/app'
import { useThemeStore } from '@/store/modules/theme'
import { useRouteStore } from '@/store/modules/route'
import { useRouterPush } from '@/hooks/common/router'

defineOptions({
  name: 'BaseMenu'
})

interface Props {
  darkTheme?: boolean
  mode?: MenuProps['mode']
  menus: App.Global.Menu[]
  /** Force the menu to stay expanded, such as inside the mobile drawer */
  collapsed?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  mode: 'vertical',
  collapsed: undefined
})

const route = useRoute()
const appStore = useAppStore()
const themeStore = useThemeStore()
const routeStore = useRouteStore()
const { routerPushByKey } = useRouterPush()
const emit = defineEmits<{
  select: [key: RouteKey]
}>()

const naiveMenus = computed(() => props.menus as unknown as MentionOption[])

const isHorizontal = computed(() => props.mode === 'horizontal')

const siderCollapse = computed(
  () => props.collapsed ?? (themeStore.layout.mode === 'vertical' && appStore.siderCollapse)
)

const headerHeight = computed(() => `${themeStore.header.height}px`)

const selectedKey = computed(() => {
  const { hideInMenu, activeMenu } = route.meta
  const name = route.name as string

  const routeName = (hideInMenu ? activeMenu : name) || name

  return routeName
})

const expandedKeys = ref<string[]>([])

function updateExpandedKeys() {
  if (isHorizontal.value || siderCollapse.value || !selectedKey.value) {
    expandedKeys.value = []
    return
  }
  if (selectedKey.value) {
    const newKeys = routeStore.getSelectedMenuKeyPath(selectedKey.value)
    if (newKeys && newKeys.length > 0) {
      expandedKeys.value = newKeys
    }
  }
}

function handleClickMenu(key: RouteKey) {
  emit('select', key)
  // const { query } = routeStore.getSelectedMenuMetaByKey(key) || {};
  if (!routeStore.handleNodeRed(key)) routerPushByKey(key)
}

const renderMenuLabel = op => {
  return op.label as string
}

watch(
  () => route.name,
  () => {
    updateExpandedKeys()
  },
  { immediate: true }
)
</script>

<template>
  <SimpleScrollbar>
    <NMenu
      v-model:expanded-keys="expandedKeys"
      :class="{ 'collapsed-sidebar-menu': siderCollapse && !isHorizontal }"
      :mode="mode"
      :value="selectedKey"
      :collapsed="siderCollapse"
      :collapsed-width="themeStore.sider.collapsedWidth"
      :collapsed-icon-size="22"
      :options="naiveMenus"
      :render-label="renderMenuLabel"
      :inverted="darkTheme"
      :indent="18"
      responsive
      @update:value="handleClickMenu"
    />
  </SimpleScrollbar>
</template>

<style scoped>
:deep(.n-menu--horizontal) {
  --n-item-height: v-bind(headerHeight) !important;
}

:deep(.collapsed-sidebar-menu) {
  padding-block: 6px 12px;
}

:deep(.collapsed-sidebar-menu .n-menu-item) {
  height: 44px;
  margin-top: 6px;
}

:deep(.collapsed-sidebar-menu .n-menu-item-content::before) {
  left: 10px;
  right: 10px;
  border-radius: var(--tp-panel-radius);
}

:deep(.collapsed-sidebar-menu .n-menu-item-content--child-active::before) {
  background-color: var(--n-item-color-active-collapsed);
}

:deep(.collapsed-sidebar-menu .n-menu-item-content--child-active .n-menu-item-content__icon) {
  color: var(--n-item-icon-color-child-active);
}

:deep(.collapsed-sidebar-menu .n-menu-item-content--selected .n-menu-item-content__icon) {
  color: var(--n-item-icon-color-active);
}
</style>
