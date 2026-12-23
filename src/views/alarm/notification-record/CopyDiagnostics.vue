<script setup lang="ts">
import { ref } from 'vue'
import { NButton } from 'naive-ui'
import { ChevronDownOutline, CopyOutline } from '@vicons/ionicons5'
import { useTimeoutFn } from '@vueuse/core'
import { useRecordText } from './record'

const props = defineProps<{ text: string; identifiers: { label: string; value: string }[]; pageOnly?: boolean }>()
const expanded = ref(false)
const withIds = ref(false)
const { tx } = useRecordText()
const result = ref<'copied' | 'failed'>()
const { start } = useTimeoutFn(() => (result.value = undefined), 2200, { immediate: false })

// The HTTP test site may not have access to navigator.clipboard.
function copyOnHttp(text: string) {
  const write = (event: ClipboardEvent) => {
    event.preventDefault()
    event.clipboardData?.setData('text/plain', text)
  }
  document.addEventListener('copy', write, { once: true })
  try {
    if (!document.execCommand('copy')) throw Error()
  } finally {
    document.removeEventListener('copy', write)
  }
}

async function copy(includeIds = false) {
  withIds.value = includeIds
  const text = includeIds
    ? [props.text, '', ...props.identifiers.map(({ label, value }) => label + ' = ' + value)].join('\n')
    : props.text
  try {
    if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(text)
    else copyOnHttp(text)
    result.value = 'copied'
  } catch {
    result.value = 'failed'
  }
  start()
}
</script>

<template>
  <div class="diagnostics" :class="{ expanded }">
    <div class="actions">
      <NButton text type="primary" size="small" class="copy-diagnostics" @click="copy()">
        <template #icon><CopyOutline /></template>
        <span aria-live="polite">
          <template v-if="!withIds && result === 'copied'">{{ tx('已复制', 'Copied') }}</template>
          <template v-else-if="!withIds && result === 'failed'">
            {{ tx('复制失败，点击重试', 'Copy failed. Try again') }}
          </template>
          <template v-else>
            {{ pageOnly ? tx('复制本页摘要', 'Copy page summary') : tx('复制摘要', 'Copy summary') }}
          </template>
        </span>
      </NButton>
      <NButton
        v-if="identifiers.length"
        text
        size="small"
        class="toggle-ids"
        :aria-expanded="expanded"
        @click="expanded = !expanded"
      >
        {{ expanded ? tx('收起编号', 'Hide IDs') : tx('查看编号', 'Show IDs') }}
        <ChevronDownOutline class="chevron" aria-hidden="true" />
      </NButton>
    </div>
    <div v-if="expanded" class="identifiers">
      <dl>
        <template v-for="{ label, value } in identifiers" :key="label">
          <dt>{{ label }}</dt>
          <dd>{{ value }}</dd>
        </template>
      </dl>
      <NButton text type="primary" size="small" class="copy-with-ids" @click="copy(true)">
        <template #icon><CopyOutline /></template>
        <span aria-live="polite">
          <template v-if="withIds && result === 'copied'">{{ tx('已复制', 'Copied') }}</template>
          <template v-else-if="withIds && result === 'failed'">
            {{ tx('复制失败，点击重试', 'Copy failed. Try again') }}
          </template>
          <template v-else>{{ tx('复制摘要及编号', 'Copy summary with IDs') }}</template>
        </span>
      </NButton>
    </div>
  </div>
</template>

<style scoped>
.diagnostics {
  min-width: 0;
}
.expanded {
  width: 100%;
}
.actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 22px;
}
.chevron {
  width: 14px;
  margin-left: 4px;
}
.expanded .chevron {
  transform: rotate(180deg);
}
.identifiers {
  margin-top: 12px;
  background: var(--tp-subtle);
  padding: 14px 16px;
  border-radius: var(--tp-panel-radius);
}
dl {
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr);
  gap: 8px 16px;
  font-size: 13px;
  margin: 0 0 12px;
}
dt {
  color: var(--tp-secondary);
}
dd {
  margin: 0;
  overflow-wrap: anywhere;
  user-select: all;
}
@media (max-width: 520px) {
  dl {
    grid-template-columns: minmax(0, 1fr);
    gap: 2px;
  }
  dd {
    margin-bottom: 6px;
  }
}
</style>
