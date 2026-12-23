<script setup lang="ts">
import { $t } from '@/locales'
import VerificationMailbox from './components/verification-mailbox.vue'
import DataClearSetting from './components/data-clear-setting.vue'
import AuthenticationSetting from './components/authentication-setting.vue'
import { useAuthStore } from '@/store/modules/auth'
import { ref } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import SystemHealth from './components/system-health.vue'
const auth = useAuthStore()
const { locale } = useI18n()
const route = useRoute()
const activeTab = ref(
  route.query.tab === 'verification-email' && auth.userInfo.authority === 'SYS_ADMIN'
    ? 'verification-email'
    : route.query.authTest || ['authentication', 'function'].includes(String(route.query.tab))
      ? 'authentication'
      : 'data-clear'
)
</script>

<template>
  <div class="overflow-y-auto">
    <NCard :bordered="false" class="min-h-full tp-panel">
      <div class="h-full flex-col">
        <NTabs v-model:value="activeTab" type="line" animated>
          <NTabPane name="data-clear" :tab="$t('page.manage.setting.dataClearSetting.title')">
            <DataClearSetting></DataClearSetting>
          </NTabPane>
          <NTabPane
            v-if="auth.userInfo.authority === 'SYS_ADMIN'"
            name="authentication"
            :tab="locale.toLowerCase().startsWith('zh') ? '登录与认证' : 'Sign-in and authentication'"
          >
            <AuthenticationSetting />
          </NTabPane>
          <NTabPane
            v-if="auth.userInfo.authority === 'SYS_ADMIN'"
            name="verification-email"
            :tab="locale.toLowerCase().startsWith('zh') ? '验证码邮箱' : 'Verification email'"
          >
            <VerificationMailbox />
          </NTabPane>
          <NTabPane
            v-if="auth.userInfo.authority === 'SYS_ADMIN'"
            name="health"
            :tab="locale.toLowerCase().startsWith('zh') ? '系统健康' : 'System health'"
          >
            <SystemHealth />
          </NTabPane>
        </NTabs>
      </div>
    </NCard>
  </div>
</template>

<style lang="scss"></style>
