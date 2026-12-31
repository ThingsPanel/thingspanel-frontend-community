<script setup lang="ts">
import { rememberSystemFunctions } from '~/packages/platform-management-ui/src/management'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { editFunction, getFunction } from '@/service/api/setting'

interface Display {
  module: string
  group_key: string
  group_title: string
  group_title_en?: string
  title: string
  title_en?: string
  help_text?: string
  help_text_en?: string
  sort_order: number
  visible: boolean
  editable: boolean
}
interface Flag {
  display?: Display
  id: string
  name: string
  enable_flag: 'enable' | 'disable'
}

const { locale } = useI18n()
const tx = (zh: string, en: string) => (locale.value.toLowerCase().startsWith('zh') ? zh : en)
const flags = ref<Flag[]>([])
const pending = ref('')
const error = ref('')
// Only used with pre-migration backends or missing built-in metadata.
const legacy = computed(() => [
  {
    name: 'enable_reg',
    key: 'registration',
    order: 10,
    group: tx('注册设置', 'Registration'),
    label: tx('允许用户自助注册租户', 'Allow tenant self-registration'),
    help: tx(
      '访客验证邮箱并填写手机号后，可创建独立租户并成为管理员。',
      'Visitors can verify their email and provide a phone number to create and administer a new tenant.'
    )
  },
  {
    name: 'shared_account',
    key: 'session',
    order: 20,
    group: tx('登录策略', 'Sign-in policy'),
    label: tx('允许同一账号多端同时登录', 'Allow concurrent sessions'),
    help: tx(
      '关闭后，同一账号再次登录时会替换上一次单端登录会话。',
      'When disabled, signing in replaces the previous single-device session.'
    )
  },
  {
    name: 'frontend_res',
    key: 'advanced',
    order: 90,
    group: tx('高级设置', 'Advanced'),
    label: tx('密码传输加密（RSA）', 'Encrypt passwords before submission (RSA)'),
    help: tx(
      '浏览器在提交前加密密码。开启前请确认登录和注册客户端均支持 RSA，否则用户可能无法登录或注册。',
      'The browser encrypts passwords before submission. Verify RSA support in all sign-in and registration clients first to avoid locking users out.'
    )
  }
])

function policy(flag: Flag) {
  const d = flag.display
  if (flag.name === 'use_captcha') return
  if (!d) {
    const fallback = legacy.value.find(item => item.name === flag.name)
    if (fallback) return { ...fallback, editable: true, flag }
    return
  }
  if (d.module !== 'authentication' || !d.visible || !d.group_key || !d.title?.trim()) return
  const text = (zh: string, en?: string) => tx(zh, en || zh)
  return {
    name: flag.name,
    key: d.group_key,
    order: d.sort_order,
    group: text(d.group_title || d.group_key, d.group_title_en),
    label: text(d.title, d.title_en),
    help: text(d.help_text || '', d.help_text_en),
    editable: d.editable === true,
    flag
  }
}
type Policy = NonNullable<ReturnType<typeof policy>>
const groups = computed(() => {
  const ordered = flags.value
    .map(policy)
    .filter((row): row is Policy => !!row)
    .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name))
  const result = new Map<string, Policy[]>()
  for (const row of ordered) {
    const existing = result.get(row.key)
    if (existing) existing.push(row)
    else result.set(row.key, [row])
  }
  return Array.from(result, ([key, items]) => ({ key, title: items[0].group, items }))
})
const regular = computed(() => groups.value.filter(g => g.key !== 'advanced'))
const advanced = computed(() => groups.value.filter(g => g.key === 'advanced'))

async function refresh(change?: Flag) {
  if (pending.value || (change?.display && !change.display.editable)) return
  pending.value = change?.id ?? 'loading'
  error.value = ''
  try {
    // The API toggles rather than accepting a desired value. Never retry a write.
    if (change) {
      try {
        const result = await editFunction({ function_id: change.id })
        if (result.error) throw result.error
      } catch {
        error.value = tx(
          '未能确认保存结果，已重新读取当前状态。',
          'Could not confirm the update. Current settings reloaded.'
        )
      }
    }
    const { data, error: failure } = await getFunction('authentication')
    if (failure || !Array.isArray(data)) throw new Error()
    flags.value = data
    rememberSystemFunctions(localStorage, data)
    if (
      change &&
      !error.value &&
      flags.value.find(f => f.id === change.id)?.enable_flag !==
        (change.enable_flag === 'enable' ? 'disable' : 'enable')
    ) {
      error.value = tx('设置未按预期更新，请核对当前状态。', 'Unexpected result. Check the current setting.')
    }
  } catch {
    flags.value = []
    error.value = tx('无法读取登录设置，请刷新后重试。', 'Could not load sign-in settings. Refresh to retry.')
  } finally {
    pending.value = ''
  }
}
onMounted(() => refresh())
defineExpose({ refresh: () => refresh() })
</script>

<template>
  <NAlert v-if="error" type="error" class="mb-16px">{{ error }}</NAlert>
  <template v-for="(sections, index) in [regular, advanced]" :key="index">
    <slot v-if="index === 1" />
    <section v-for="section in sections" :key="section.key" class="policy">
      <h3>{{ section.title }}</h3>
      <div v-for="item in section.items" :key="item.flag.id" class="policy-row">
        <div>
          <strong>{{ item.label }}</strong>
          <p v-if="item.help">{{ item.help }}</p>
          <small v-if="!item.editable">{{ tx('只读', 'Read only') }}</small>
        </div>
        <NSwitch
          :aria-label="item.label"
          :aria-disabled="!!pending || !item.editable"
          :value="item.flag.enable_flag === 'enable'"
          :disabled="!!pending || !item.editable"
          :loading="pending === item.flag.id"
          @update:value="refresh(item.flag)"
        />
      </div>
    </section>
  </template>
</template>

<style scoped>
.policy {
  margin: 0 0 24px;
}
h3 {
  margin: 0;
  font-size: 16px;
  font-weight: 600;
}
.policy-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  padding: 14px 0;
  border-bottom: 1px solid var(--tp-edge);
}
strong {
  font-weight: 500;
}
p {
  margin: 4px 0 0;
  font-size: 13px;
  color: var(--tp-secondary);
  line-height: 1.6;
}
</style>
