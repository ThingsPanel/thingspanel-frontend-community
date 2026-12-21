<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useDialog } from 'naive-ui'
import { useAuthStore } from '@/store/modules/auth'
import { canManageMcp } from '@/service/api/mcp-access'
import { getMcpStatus, installMcp, uninstallMcp, type McpStatus } from '@/service/api/mcp'

const auth = useAuthStore()
const dialog = useDialog()
const status = ref<McpStatus | null>(null)
const loading = ref(false)
const actionLoading = ref(false)
const errorText = ref('')
const isSuperAdmin = computed(() => canManageMcp(auth.userInfo))
const endpoint = `${window.location.origin}/api/v1/mcp`

async function refresh() {
  loading.value = true
  errorText.value = ''
  try {
    const result = await getMcpStatus()
    if (result.error || !result.data) throw new Error('无法读取 MCP 状态')
    status.value = result.data
  } catch (error) {
    status.value = null
    errorText.value = error instanceof Error ? error.message : '无法读取 MCP 状态'
  } finally {
    loading.value = false
  }
}

async function install() {
  actionLoading.value = true
  errorText.value = ''
  try {
    const result = await installMcp()
    if (result.error || !result.data?.installed) throw new Error('安装失败，请检查 MCP 服务和镜像版本')
    status.value = result.data
    window.$message?.success('MCP 安装请求已完成')
    await refresh()
  } catch (error) {
    errorText.value = error instanceof Error ? error.message : 'MCP 安装失败'
  } finally {
    actionLoading.value = false
  }
}

function confirmUninstall() {
  dialog.warning({
    title: '卸载 MCP',
    content: '卸载后 MCP 客户端将无法连接。确定继续吗？',
    positiveText: '卸载',
    negativeText: '取消',
    onPositiveClick: async () => {
      actionLoading.value = true
      errorText.value = ''
      try {
        const result = await uninstallMcp()
        if (result.error || result.data?.installed !== false) throw new Error('卸载失败，请刷新状态后重试')
        status.value = result.data
        window.$message?.success('MCP 卸载请求已完成')
        await refresh()
      } catch (error) {
        errorText.value = error instanceof Error ? error.message : 'MCP 卸载失败'
      } finally {
        actionLoading.value = false
      }
    }
  })
}

onMounted(() => {
  if (isSuperAdmin.value) void refresh()
})
</script>

<template>
  <section class="mcp-management">
    <template v-if="isSuperAdmin">
      <div class="mcp-header">
        <div>
          <h3>ThingsPanel MCP</h3>
          <p>安装 MCP 服务后，可通过兼容 MCP 的客户端使用 ThingsPanel 能力。</p>
        </div>
        <NButton :loading="loading" @click="refresh">刷新状态</NButton>
      </div>

      <NAlert v-if="errorText" type="error" class="mb-4">{{ errorText }}</NAlert>
      <NCard title="安装状态" size="small" class="mb-4">
        <NSpin :show="loading">
          <div class="mcp-status">
            <NTag v-if="status?.installed && status.available" type="success">已安装</NTag>
            <NTag v-else-if="status?.installed" type="warning">已安装，服务不可用</NTag>
            <NTag v-else-if="status && !status.available" type="warning">当前版本不可用</NTag>
            <NTag v-else-if="status" type="default">未安装</NTag>
            <span v-if="status?.version">版本 {{ status.version }}</span>
          </div>
          <div class="mcp-actions">
            <NButton
              v-if="!status?.installed"
              type="primary"
              :disabled="!status?.available"
              :loading="actionLoading"
              @click="install"
            >
              安装 MCP
            </NButton>
            <NButton v-else type="error" secondary :loading="actionLoading" @click="confirmUninstall">卸载 MCP</NButton>
          </div>
        </NSpin>
      </NCard>

      <NCard title="客户端接入" size="small">
        <p>
          将下面地址配置为 Streamable HTTP MCP 服务。请求使用当前社区实例签发的 JWT Bearer
          token；请在客户端的安全凭据存储中保存 token。
        </p>
        <NDescriptions bordered size="small" :column="1">
          <NDescriptionsItem label="传输方式">Streamable HTTP</NDescriptionsItem>
          <NDescriptionsItem label="服务地址">
            <code>{{ endpoint }}</code>
          </NDescriptionsItem>
          <NDescriptionsItem label="认证头"><code>Authorization: Bearer &lt;社区 JWT&gt;</code></NDescriptionsItem>
        </NDescriptions>
        <NAlert class="mt-4" type="info" :show-icon="false">
          超管和租户管理员可以连接；普通用户会被拒绝。每次调用仍受服务端租户范围和权限检查，写入操作会按 MCP
          服务规则要求确认。
        </NAlert>
      </NCard>
    </template>
    <NEmpty v-else description="此管理入口仅对超管开放" />
  </section>
</template>

<style scoped>
.mcp-management {
  padding: 20px;
}
.mcp-header,
.mcp-status,
.mcp-actions {
  display: flex;
  align-items: center;
  gap: 12px;
}
.mcp-header {
  justify-content: space-between;
  margin-bottom: 16px;
}
.mcp-header h3 {
  margin: 0 0 6px;
  font-size: 18px;
}
.mcp-header p {
  margin: 0;
  color: var(--text-color-3);
}
.mcp-status {
  margin-bottom: 16px;
}
.mcp-actions {
  justify-content: flex-end;
}
</style>
