<script setup lang="ts">
import { computed } from 'vue'
import { NButton, NModal, NPopconfirm } from 'naive-ui'
import { buildNodeRedMarketUrl } from './dashboard/external-market'

const detail = buildNodeRedMarketUrl(import.meta.env.VITE_MARKET_URL, window.location.origin, import.meta.env.BASE_URL)
import { useRouteStore } from '@/store/modules/route'
import { useAppStore } from '@/store/modules/app'

const routes = useRouteStore()
const app = useAppStore()
const zh = computed(() => app.locale === 'zh-CN')
const state = computed(() => routes.nodeRed?.state)
const managed = computed(() => routes.nodeRed?.managed)
const labels = computed(() =>
  managed.value
    ? zh.value
      ? { uninstalled: '未安装', enabled: '已启用', disabled: '已停用', failed: '运行异常' }
      : { uninstalled: 'Not installed', enabled: 'Enabled', disabled: 'Disabled', failed: 'Error' }
    : zh.value
      ? { uninstalled: '未配置', enabled: '入口已启用', disabled: '入口已停用', failed: '配置异常' }
      : { uninstalled: 'Unconfigured', enabled: 'Enabled', disabled: 'Disabled', failed: 'Configuration error' }
)
</script>

<template>
  <NModal
    v-model:show="routes.managingNodeRed"
    preset="card"
    style="width: min(480px, 94vw)"
    :title="zh ? '本地管理' : 'Local management'"
  >
    <p v-if="routes.nodeRedInstall === 'installing'" role="status">
      {{
        zh
          ? '正在安装 Node-RED，首次加载镜像可能需要几分钟。系统会自动检查安装状态。'
          : 'Installing Node-RED. Loading the image may take several minutes. Status updates automatically.'
      }}
    </p>
    <div v-else-if="routes.nodeRedInstall === 'unknown'" role="status">
      <p class="mb-4">
        {{
          zh
            ? '暂时无法确认安装结果，请刷新状态后再操作。'
            : 'Installation could not be confirmed. Refresh the status before continuing.'
        }}
      </p>
      <NButton :loading="routes.updatingNodeRed" @click="routes.syncNodeRed()">
        {{ zh ? '刷新状态' : 'Refresh status' }}
      </NButton>
    </div>
    <p v-else-if="routes.updatingNodeRed" role="status">
      {{ zh ? '正在检查 Node-RED 状态和管理权限…' : 'Checking Node-RED status and access…' }}
    </p>
    <div v-else-if="!state || !routes.nodeRed?.canManage">
      <p v-if="!state" role="alert">
        {{
          zh
            ? '无法读取 Node-RED 状态。请检查网络和登录状态后重试。若仍然失败，请联系平台管理员检查服务和版本。'
            : 'Cannot load Node-RED status. Check your connection and sign-in, then retry. If this persists, ask your administrator to check the service and version.'
        }}
      </p>
      <p v-else role="alert">
        {{
          zh
            ? '当前账号或租户没有 Node-RED 管理权限。请用平台指定租户的管理员账号直接登录。若已使用该账号，请联系平台管理员确认该租户已开通 Node-RED。'
            : 'This account or tenant cannot manage Node-RED. Sign in directly as the designated tenant administrator or ask the platform administrator to check tenant access.'
        }}
      </p>
      <NButton class="mt-4" @click="routes.syncNodeRed()">{{ zh ? '重新检查' : 'Check again' }}</NButton>
    </div>
    <div v-else>
      <strong>Node-RED · {{ labels[state] }}</strong>
      <span v-if="routes.nodeRed.version" class="ml-2">v{{ routes.nodeRed.version }}</span>
      <a v-if="detail" :href="detail" class="ml-3 text-primary" target="_blank" rel="noopener noreferrer">
        {{ zh ? '查看详情' : 'View details' }}
      </a>
      <p v-if="managed" class="my-4">
        {{
          zh
            ? '启用后，从「自动化 → Node-RED」打开 Node-RED，无需再次登录。停用会中断正在运行的流程。'
            : 'Open Automation → Node-RED without signing in again. Disabling Node-RED interrupts running flows.'
        }}
      </p>
      <p v-else class="my-4">
        {{
          zh
            ? '开关仅控制「自动化 → Node-RED」入口。Node-RED 需独立登录，停用入口不会停止服务或撤销已有会话。'
            : 'This controls only Automation → Node-RED. Node-RED requires a separate login. Disabling the link leaves the service and sessions running.'
        }}
      </p>
      <NButton
        v-if="managed && state === 'uninstalled'"
        type="primary"
        :loading="routes.updatingNodeRed"
        @click="routes.syncNodeRed('install')"
      >
        {{ zh ? '一键安装' : 'Install Node-RED' }}
      </NButton>
      <NButton
        v-else-if="state === 'enabled' || state === 'disabled'"
        :loading="routes.updatingNodeRed"
        @click="routes.syncNodeRed(state !== 'enabled')"
      >
        {{
          managed
            ? state === 'enabled'
              ? zh
                ? '停用'
                : 'Disable'
              : zh
                ? '启用'
                : 'Enable'
            : state === 'enabled'
              ? zh
                ? '停用入口'
                : 'Disable link'
              : zh
                ? '启用入口'
                : 'Enable link'
        }}
      </NButton>
      <p v-else-if="managed">
        {{ zh ? '请联系运维人员检查 Node-RED 服务。' : 'Ask your operator to check the Node-RED service.' }}
      </p>
      <p v-else>
        {{
          zh
            ? '此平台未提供一键安装。请联系平台管理员配置 Node-RED 实例或启用安装代理。'
            : 'Ask your administrator to configure the Node-RED instance or enable the installation agent.'
        }}
      </p>
      <template v-if="managed && state !== 'uninstalled'">
        <NPopconfirm v-if="state !== 'failed'" @positive-click="routes.syncNodeRed('upgrade')">
          <template #trigger>
            <NButton class="ml-2" :disabled="routes.updatingNodeRed">{{ zh ? '升级' : 'Upgrade' }}</NButton>
          </template>
          {{
            zh
              ? '使用主机上的集成包升级。备份期间流程会暂停，确认继续？'
              : 'Upgrade from the host package? Flows pause during backup.'
          }}
        </NPopconfirm>
        <NPopconfirm @positive-click="routes.syncNodeRed('uninstall')">
          <template #trigger>
            <NButton class="ml-2" type="error" secondary :disabled="routes.updatingNodeRed">
              {{ zh ? '卸载' : 'Uninstall' }}
            </NButton>
          </template>
          {{
            zh
              ? '卸载将停止所有流程，保留流程和配置供重装使用。确认卸载？'
              : 'Stop all flows and uninstall? Flows and settings will be kept.'
          }}
        </NPopconfirm>
      </template>
    </div>
  </NModal>
</template>
