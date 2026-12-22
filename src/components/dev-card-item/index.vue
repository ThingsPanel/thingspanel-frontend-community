<script setup lang="ts">
import { computed, getCurrentInstance } from 'vue'

interface Props {
  /** 卡片主标题 */
  title: string
  /** 卡片副标题，可选，支持两行显示 */
  subtitle?: string
  /** 状态点是否激活，undefined时不显示状态点 */
  statusActive?: boolean
  isStatus?: boolean
  /** 状态点类型，影响激活时的颜色 */
  statusType?: 'success' | 'warning' | 'error' | 'info' | 'default'
  statusLabel?: string
  statusBlink?: boolean
  /** 底部右侧显示的文本，可以是时间戳或其他文本 */
  footerText?: string
  /** 是否显示边框 */
  bordered?: boolean
  /** 是否支持悬停效果 */
  hoverable?: boolean
  /** 告警状态，用于右上角图标 */
  warnStatus?: string
  /** 设备ID，用于跳转 */
  deviceId?: string
  /** 设备配置ID，用于副标题跳转 */
  deviceConfigId?: string
  hideFooterLeft?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  statusType: 'default',
  bordered: true,
  hoverable: false,
  isStatus: true
})

// 定义组件事件
const emit = defineEmits<{
  /** 点击整个卡片时触发 */
  'click-card': []
  /** 点击标题区域时触发 */
  'click-title': []
  /** 点击副标题区域时触发 */
  'click-subtitle': []
  /** 点击告警图标时触发 */
  'click-warning': []
  /** 点击右上角图标时触发 */
  'click-top-right-icon': []
}>()

// 计算状态点颜色
const statusColor = computed(() => {
  if (props.statusActive === undefined) return undefined

  // 根据状态类型和激活状态返回对应颜色
  const colorMap = {
    success: props.statusActive ? '#52c41a' : '#d9d9d9',
    warning: props.statusActive ? '#faad14' : '#d9d9d9',
    error: props.statusActive ? '#ff4d4f' : '#d9d9d9',
    info: props.statusActive ? '#1890ff' : '#d9d9d9',
    default: props.statusActive ? '#52c41a' : '#d9d9d9'
  }

  return colorMap[props.statusType]
})

// 检查是否有监听器的工具函数
const hasListener = (eventName: string) => {
  const listeners = getCurrentInstance()?.vnode.props
  return listeners && `on${eventName.charAt(0).toUpperCase() + eventName.slice(1)}` in listeners
}

// 检查是否应该处理标题点击
const shouldHandleTitleClick = computed(() => {
  return hasListener('click-title') || props.deviceId
})

// 检查是否应该处理副标题点击
const shouldHandleSubtitleClick = computed(() => {
  return hasListener('click-subtitle') || props.deviceConfigId
})

// 检查是否应该处理右上角图标点击
const shouldHandleTopRightIconClick = computed(() => {
  return hasListener('click-top-right-icon') || props.warnStatus
})

// 点击事件处理函数
const handleCardClick = () => {
  emit('click-card')
}

const handleTitleClick = () => {
  // 只有在需要处理点击时才阻止冒泡
  if (shouldHandleTitleClick.value) {
    emit('click-title')
  }
}

const handleSubtitleClick = () => {
  // 只有在需要处理点击时才阻止冒泡
  if (shouldHandleSubtitleClick.value) {
    emit('click-subtitle')
  }
}

const handleTopRightIconClick = () => {
  // 只有在需要处理点击时才阻止冒泡
  if (shouldHandleTopRightIconClick.value) {
    emit('click-top-right-icon')
  }
}
</script>

<template>
  <NCard
    content-style="padding: 0px;margin: 0px;"
    :bordered="bordered"
    :hoverable="hoverable"
    class="item-card"
    @click="handleCardClick"
  >
    <!-- 卡片内容容器 -->
    <div class="card-container">
      <div v-if="$slots.leading" class="card-leading"><slot name="leading" /></div>
      <!-- 卡片头部：包含标题、副标题和右侧指示器 -->
      <div class="card-header">
        <!-- 左侧标题区域 -->
        <div class="title-section">
          <!-- 主标题行 -->
          <div class="title-row" :class="{ clickable: shouldHandleTitleClick }" @click="handleTitleClick">
            <div class="title-content">
              <!-- 主标题，支持单行省略 -->
              <NEllipsis :tooltip="true">
                <template #tooltip>{{ title }}</template>
                <span class="card-title">{{ title }}</span>
              </NEllipsis>
            </div>
          </div>

          <!-- 副标题行：图标 + 副标题文本 -->
          <div
            v-if="subtitle || $slots['subtitle-icon']"
            class="subtitle-row"
            :class="{ clickable: shouldHandleSubtitleClick }"
            @click="handleSubtitleClick"
          >
            <!-- 副标题图标插槽，顶部对齐 -->
            <div v-if="$slots['subtitle-icon']" class="subtitle-icon-container">
              <slot name="subtitle-icon" />
            </div>
            <!-- 副标题文本，支持两行省略 -->
            <div v-if="subtitle" class="subtitle-text-container">
              {{ subtitle }}
            </div>
          </div>
        </div>

        <!-- 右上角图标区域 - 支持插槽自定义 -->
        <div class="indicator-section">
          <!-- 在线状态点固定在卡片右上角，避免干扰设备名称阅读 -->
          <div
            v-if="isStatus"
            class="status-dot"
            :class="{ 'status-dot--alarm': statusBlink }"
            :style="{ backgroundColor: statusColor, color: statusColor }"
            :title="statusLabel"
            :aria-label="statusLabel"
            role="img"
            :tabindex="statusLabel ? 0 : undefined"
          />
          <div
            v-if="$slots['top-right-icon'] || shouldHandleTopRightIconClick"
            class="top-right-icon-container"
            :class="{ clickable: shouldHandleTopRightIconClick }"
            @click="handleTopRightIconClick"
          >
            <!-- 右上角图标插槽 -->
            <slot name="top-right-icon"></slot>
          </div>
        </div>
      </div>

      <!-- 卡片内容区域：设备卡片可以使用专用预览区，其他卡片继续使用文本内容区 -->
      <div v-if="$slots['card-preview']" class="card-preview">
        <slot name="card-preview" />
      </div>
      <div v-else class="card-content">
        <NEllipsis v-if="$slots.default" :line-clamp="2" :tooltip="true">
          <slot />
        </NEllipsis>
      </div>

      <!-- 卡片底部 - 固定在底部 -->
      <div v-if="footerText || $slots['footer-icon'] || $slots.footer" class="card-footer">
        <!-- 底部左侧：图标 + 自定义内容 -->
        <div v-if="!props.hideFooterLeft" class="footer-left">
          <div class="footer-icon-container">
            <!-- 如果没有提供footer-icon插槽，显示默认设备图标 -->
            <slot name="footer-icon">
              <!-- 默认设备图标 SVG -->
              <svg width="18" height="18" viewBox="0 0 24 24" fill="#666" class="default-device-icon">
                <path d="M4 6h16v2H4zm0 5h16v2H4zm0 5h16v2H4z" />
              </svg>
            </slot>
          </div>
        </div>
        <div class="footer-right"><slot name="footer" /></div>
        <!-- 底部右侧：文本内容（可以是时间戳或其他文本） -->
        <div v-if="footerText" class="footer-right">
          <NEllipsis class="footer-text" :tooltip="false">
            {{ footerText }}
          </NEllipsis>
        </div>
      </div>
    </div>
  </NCard>
</template>

<style scoped lang="scss">
.item-card {
  width: 100%;
  height: 160px;
  border-radius: var(--tp-panel-radius);
  border: 1px solid var(--tp-edge);
  box-shadow: var(--tp-shadow);
  cursor: pointer;
  position: relative;
  transition: all 0.3s ease;
}

/* 悬停效果 - 调整为与用户提供的HTML示例一致 (无特定transform, box-shadow, border-color变化) */
.item-card:hover {
  border-color: var(--tp-accent);
}

/* 点击时的动画 - kept subtle, can be removed if not desired */
.item-card:active {
  transform: translateY(2px) translateX(2px);
  transition: all 0.1s ease;
}

/* 卡片内容容器，使用flexbox布局 */
.card-container {
  padding: 20px 20px 10px;
  height: 100%;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
}

.card-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  /* margin-bottom: 16px; */
  flex-shrink: 0;
}

.title-section {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  justify-content: center;
}

.title-row {
  margin-bottom: 8px;
  transition: transform 0.2s ease;
}

/* 只有可点击的标题才显示指针和悬停效果 */
.title-row.clickable {
  cursor: pointer;
}

.title-row.clickable:hover {
  transform: translateX(2px);
}

.title-row.clickable:hover .card-title {
  color: var(--tp-accent);
  transition: color 0.2s ease;
}

.title-content {
  display: flex;
  align-items: center;
  gap: 8px;
}

.card-title {
  color: var(--tp-title);
  font-size: 16px;
  font-weight: 600;
  line-height: 1.2;
  min-width: 0;
  transition: color 0.2s ease;
}

.status-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex-shrink: 0;
  transition: background-color 0.3s ease;
}

.status-dot--alarm {
  animation: alarm-pulse 1.5s ease-in-out infinite;
}

@keyframes alarm-pulse {
  0%,
  100% {
    opacity: 1;
    box-shadow: 0 0 0 3px currentColor;
  }
  50% {
    opacity: 0.45;
    box-shadow: 0 0 0 0 transparent;
  }
}

@media (prefers-reduced-motion: reduce) {
  .status-dot--alarm {
    animation: none;
    box-shadow: 0 0 0 2px currentColor;
  }
}

.subtitle-row {
  display: flex;
  align-items: center;
  gap: 4px;
  /* margin-bottom: 8px; */
  transition: transform 0.2s ease;
}

/* 只有可点击的副标题才显示指针和悬停效果 */
.subtitle-row.clickable {
  cursor: pointer;
}

.subtitle-row.clickable:hover {
  transform: translateX(2px);
}

.subtitle-row.clickable:hover .subtitle-text {
  color: var(--tp-accent);
  transition: color 0.2s ease;
}

.subtitle-icon-container {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  font-size: 14px;
  flex-shrink: 0;

  /** 设备图标 */
  .device-icon {
    width: 28px;
    height: 28px;
  }
}

.subtitle-text-container {
  flex: 1;
  min-width: 0;
}

.subtitle-text {
  font-size: 12px;
  color: var(--tp-secondary);
  transition: color 0.2s ease;
}

.indicator-section {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
  margin-left: 16px;
}

.top-right-icon-container {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  width: auto;
  min-width: 24px;
  flex-shrink: 0;
  white-space: nowrap;
  flex-wrap: nowrap;
  height: 24px;
  border-radius: var(--tp-control-radius);
  transition:
    transform 0.2s ease,
    background-color 0.2s ease;
}

/* 只有可点击的右上角图标才显示指针和悬停效果 */
.top-right-icon-container.clickable {
  cursor: pointer;
}

.top-right-icon-container.clickable:hover {
  transform: scale(1.2);
}

.card-content {
  flex: 1;
}

.card-preview {
  flex: 1;
  min-height: 0;
}

.card-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-shrink: 0;
}

.footer-left {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: 1;
  min-width: 0;
}

.footer-icon-container {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 35.5px;
  border-radius: var(--tp-panel-radius);
  flex-shrink: 0;
}

.default-device-icon {
  width: 18px;
  height: 18px;
  fill: var(--tp-secondary);
  opacity: 0.8;
}

.footer-right {
  flex-shrink: 0;

  flex: 1;
  box-sizing: border-box;
}

.footer-text {
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  color: var(--tp-secondary);
  max-width: 150px;
}
</style>
