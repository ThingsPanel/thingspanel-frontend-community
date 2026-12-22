<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import type { Component } from 'vue'
import { useTitle } from '@vueuse/core'
import { NEllipsis, NSpin } from 'naive-ui'
import { $t } from '@/locales'
import { useAppStore } from '@/store/modules/app'
import { useThemeStore } from '@/store/modules/theme'
import { loginModuleRecord } from '@/constants/app'
import { useSysSettingStore } from '@/store/modules/sys-setting'
import { fetchTenantSetupState } from '@/service/api/auth'
import PwdLogin from './modules/pwd-login.vue'
import CodeLogin from './modules/code-login.vue'
import Register from './modules/register.vue'
import RegisterByEmail from './modules/register-email.vue'
import RegisterSuperAdmin from './modules/register-super-admin.vue'
import ResetPwd from './modules/reset-pwd.vue'
import BindWechat from './modules/bind-wechat.vue'
import LoginWaves from './modules/login-waves.vue'
import LoginBg from './modules/login-bg.vue'

interface Props {
  /** The login module */
  module?: UnionKey.LoginModule
}

const props = withDefaults(defineProps<Props>(), {
  module: 'pwd-login'
})

const appStore = useAppStore()
const themeStore = useThemeStore()
const sysSetting = useSysSettingStore()

// 首次安装/注册状态
const setupState = ref<{
  has_admin: boolean
  entry: 'login' | 'register'
  market_base_url?: string
  market_register_url?: string
} | null>(null)
const loading = ref(true)
const setupStateError = ref(false)

interface LoginModule {
  key: UnionKey.LoginModule
  label: string
  component: Component
}

const modules: LoginModule[] = [
  { key: 'pwd-login', label: loginModuleRecord['pwd-login'], component: PwdLogin },
  { key: 'code-login', label: loginModuleRecord['code-login'], component: CodeLogin },
  { key: 'register', label: loginModuleRecord.register, component: Register },
  { key: 'register-email', label: loginModuleRecord.register, component: RegisterByEmail },
  { key: 'register-super-admin', label: loginModuleRecord.register, component: RegisterSuperAdmin },
  { key: 'reset-pwd', label: loginModuleRecord['reset-pwd'], component: ResetPwd },
  { key: 'bind-wechat', label: loginModuleRecord['bind-wechat'], component: BindWechat }
]

// 检查首次安装状态
const loadSetupState = async () => {
  loading.value = true
  setupStateError.value = false
  try {
    const { data, error } = await fetchTenantSetupState()
    if (error || !data) {
      throw error || new Error('Failed to load tenant setup state')
    }
    setupState.value = data
  } catch {
    setupState.value = null
    setupStateError.value = true
  } finally {
    loading.value = false
  }
}

// 初始检查
onMounted(() => {
  loadSetupState()
})

// 默认显示的模块
const defaultModule = computed(() => {
  return 'pwd-login'
})

// 实际使用的 module（支持 props 覆盖）
const effectiveModule = computed(() => {
  // 首次安装优先级最高，不允许 URL 中的其他登录模块覆盖超管初始化页。
  if (setupState.value && !setupState.value.has_admin) {
    return 'register-super-admin'
  }
  if (props.module && props.module !== 'pwd-login') {
    return props.module
  }
  return defaultModule.value
})

const activeModule = computed(() => {
  const findItem = modules.find(item => item.key === effectiveModule.value)
  return findItem || modules[0]
})

// 计算当前模块的标题
const moduleTitle = computed(() => {
  switch (effectiveModule.value) {
    case 'pwd-login':
      return $t('page.login.pwdLogin.title')
    case 'register-email':
      return $t('page.login.register.title')
    case 'register-super-admin':
      return '完成初始化'
    case 'reset-pwd':
      return $t('page.login.resetPwd.title')
    case 'code-login':
      return $t('page.login.codeLogin.title')
    default:
      return $t('page.login.pwdLogin.title')
  }
})

// 卡片背景色
const cardBgColor = computed(() => {
  if (themeStore.darkMode) {
    return 'rgba(31, 41, 55, 0.95)'
  }
  return sysSetting.home_background ? 'rgba(255, 255, 255, 0.95)' : 'rgba(255, 255, 255, 0.59)'
})

// 边框颜色
const borderColor = computed(() => {
  if (themeStore.darkMode) {
    return '#374151'
  }
  return 'rgba(255,255,255,.85)'
})

// 监听标题变化
watch(moduleTitle, newTitle => {
  useTitle(newTitle)
})
</script>

<template>
  <div
    class="login-page relative flex-center min-h-screen py-6"
    :style="{
      fontFamily: '-apple-system, BlinkMacSystemFont, Segoe UI, PingFang SC, Microsoft YaHei, sans-serif',
      background: sysSetting.home_background ? 'none' : 'var(--login-background)'
    }"
  >
    <!-- 使用 LoginBg 组件显示后端配置的背景图片 -->
    <LoginBg v-if="sysSetting.home_background" :themeColor="themeStore.themeColor" :sysSetting="sysSetting" />

    <LoginWaves v-else :key="themeStore.themeColor" :accent="themeStore.themeColor" />

    <!-- Loading 状态 -->
    <div v-if="loading" class="flex-center">
      <n-spin size="large" />
    </div>

    <div
      v-else-if="setupStateError"
      class="relative z-10 w-full max-w-md mx-4 p-8 login-surface backdrop-blur-xl text-center"
      :style="{
        width: '408px',
        background: cardBgColor,
        border: `1px solid ${borderColor}`
      }"
    >
      <div class="mb-5 text-base">无法获取系统初始化状态，请确认后端服务正常后重试</div>
      <NButton type="primary" round block @click="loadSetupState">重新检测</NButton>
    </div>

    <!-- 登录卡片 -->
    <div
      v-else
      class="relative z-10 w-full max-w-md mx-4 p-8 login-surface backdrop-blur-xl animate-in slide-in-from-bottom-4 duration-500"
      :style="{
        width: '408px',
        background: cardBgColor,
        border: `1px solid ${borderColor}`
      }"
    >
      <!-- 顶部控制栏 -->
      <div class="flex justify-end gap-2 mb-4">
        <button
          class="flex items-center gap-1 px-2 py-1.5 text-xs rounded-lg border transition-all duration-200 hover:scale-105"
          :style="{
            background: themeStore.darkMode ? '#374151' : '#f9fafb',
            border: `1px solid ${borderColor}`,
            color: themeStore.darkMode ? '#d1d5db' : '#6b7280'
          }"
          @click="themeStore.toggleThemeScheme"
        >
          <svg class="w-3 h-3 fill-current" viewBox="0 0 24 24">
            <path v-if="themeStore.darkMode" d="M17.293 13.293A8 8 0 016.707 2.707a8.001 8.001 0 1010.586 10.586z" />
            <path
              v-else
              d="M12 2.25a.75.75 0 01.75.75v2.25a.75.75 0 01-1.5 0V3a.75.75 0 01.75-.75zM7.5 12a4.5 4.5 0 119 0 4.5 4.5 0 01-9 0zM18.894 6.166a.75.75 0 00-1.06-1.06l-1.591 1.59a.75.75 0 101.06 1.061l1.591-1.59zM21.75 12a.75.75 0 01-.75.75h-2.25a.75.75 0 010-1.5H21a.75.75 0 01.75.75zM17.834 18.894a.75.75 0 001.06-1.06l-1.59-1.591a.75.75 0 10-1.061 1.06l1.59 1.591zM12 18a.75.75 0 01.75.75V21a.75.75 0 01-1.5 0v-2.25A.75.75 0 0112 18zM7.758 17.303a.75.75 0 00-1.061-1.06l-1.591 1.59a.75.75 0 001.06 1.061l1.591-1.59zM6 12a.75.75 0 01-.75.75H3a.75.75 0 010-1.5h2.25A.75.75 0 016 12zM6.697 7.757a.75.75 0 001.06-1.06l-1.59-1.591a.75.75 0 00-1.061 1.06l1.59 1.591z"
            />
          </svg>
        </button>
        <button
          class="flex items-center gap-1 px-2 py-1.5 text-xs rounded-lg border transition-all duration-200 hover:scale-105"
          :style="{
            background: themeStore.darkMode ? '#374151' : '#f9fafb',
            border: `1px solid ${borderColor}`,
            color: themeStore.darkMode ? '#d1d5db' : '#6b7280'
          }"
          @click="appStore.changeLocale(appStore.locale === 'zh-CN' ? 'en-US' : 'zh-CN')"
        >
          <svg class="w-3 h-3 fill-current" viewBox="0 0 24 24">
            <path
              d="M12.87 15.07l-2.54-2.51.03-.03c1.74-1.94 2.98-4.17 3.71-6.53H17V4h-7V2H8v2H1v1.99h11.17C11.5 7.92 10.44 9.75 9 11.35 8.07 10.32 7.3 9.19 6.69 8h-2c.73 1.63 1.73 3.17 2.98 4.56l-5.09 5.02L4 19l5-5 3.11 3.11.76-2.04zM18.5 10h-2L12 22h2l1.12-3h4.75L21 22h2l-4.5-12zm-2.62 7l1.62-4.33L19.12 17h-3.24z"
            />
          </svg>
          <span>{{ appStore.locale === 'zh-CN' ? '中文' : 'EN' }}</span>
        </button>
      </div>

      <!-- Logo区域 -->
      <div class="text-center mb-6">
        <div class="inline-flex items-center justify-center mb-3">
          <SystemLogo width="48" class="text-white" />
        </div>
        <div class="title-container">
          <n-ellipsis
            :line-clamp="2"
            class="text-2xl font-semibold mb-1 title-artistic"
            :style="{
              color: themeStore.darkMode ? '#f9fafb' : '#1f2937',
              lineHeight: '1.4',
              letterSpacing: '0.02em',
              textAlign: 'center'
            }"
          >
            {{ $t('system.title') }}
          </n-ellipsis>
        </div>
        <p class="text-xs tp-secondary">
          {{ $t('system.description') }}
        </p>
      </div>

      <!-- 表单区域 -->
      <div class="space-y-6">
        <!-- <h2
          class="text-lg font-medium text-center"
          :style="{ color: themeStore.darkMode ? '#f9fafb' : '#1f2937' }"
        >
          {{ $t(activeModule.label as any) }}
        </h2> -->

        <div class="transition-all duration-300">
          <Transition :name="themeStore.page.animateMode" mode="out-in" appear>
            <component :is="activeModule.component" />
          </Transition>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.flex-center {
  display: flex;
  justify-content: center;
  align-items: center;
}

.login-page {
  --login-background:
    radial-gradient(ellipse at 0% 72%, color-mix(in srgb, var(--tp-accent) 31%, #97e6ff), transparent 48%),
    radial-gradient(ellipse at 100% 47%, color-mix(in srgb, var(--tp-accent) 56%, white), transparent 52%),
    linear-gradient(135deg, #f6faff, color-mix(in srgb, var(--tp-accent) 23%, white) 53%, #f7f8ff);
}

:global(html.dark .login-page) {
  --login-background: linear-gradient(135deg, #091b40, #163765, #211d53);
}

:global(html.dark .login-page canvas) {
  opacity: 0.38;
}

/* 进入动画 */
@keyframes slide-in-from-bottom {
  from {
    opacity: 0;
    transform: translateY(30px);
  }

  to {
    opacity: 1;
    transform: translateY(0);
  }
}

.animate-in {
  animation: slide-in-from-bottom 0.5s ease-out;
}

/* 标题容器样式 */
.title-container {
  position: relative;
  margin: 0 auto;
  text-align: center;
  max-width: 90%;
}

/* 移除了横线装饰
.title-container::before,
.title-container::after {
  content: '';
  position: absolute;
  top: 50%;
  width: 15%;
  height: 1px;
  background: currentColor;
  opacity: 0.3;
}

.title-container::before {
  left: 0;
  transform: translateX(-50%);
}

.title-container::after {
  right: 0;
  transform: translateX(50%);
}
*/

/* 标题艺术化样式 */
.title-artistic {
  word-break: break-word;
  hyphens: auto;
  display: block;
  padding: 0 1em;
  text-align: center;
  line-height: 1.4;
  letter-spacing: 0.02em;
}

/* 响应式适配 */
@media (max-width: 640px) {
  .login-page {
    padding: 1rem;
  }

  .title-container {
    max-width: 95%;
  }

  .title-container::before,
  .title-container::after {
    width: 10%;
  }

  .title-artistic {
    font-size: 1rem;
    padding: 0 0.5em;
  }
}

/* 过渡动画 */
.fade-enter-active,
.fade-leave-active {
  transition: all 0.3s ease;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
  transform: translateY(10px);
}

.slide-enter-active,
.slide-leave-active {
  transition: all 0.3s ease;
}

.slide-enter-from {
  opacity: 0;
  transform: translateX(20px);
}

.slide-leave-to {
  opacity: 0;
  transform: translateX(-20px);
}

.login-surface {
  border-radius: 20px;
  box-shadow:
    inset 0 1px 0 #ffffff52,
    0 24px 80px rgb(56 73 129 / 19%),
    var(--tp-shadow);
}
</style>
