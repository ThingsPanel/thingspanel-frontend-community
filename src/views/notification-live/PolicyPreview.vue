<script setup lang="ts">
import { ref, watch, computed } from 'vue'
import { NAlert, NButton, NIcon, NInput, NSpin } from 'naive-ui'
import { EyeOutline, CreateOutline, ChevronUpOutline, MailOpenOutline, RefreshOutline } from '@vicons/ionicons5'
import { requestPolicy, type Item, type Preview } from './PolicyApi'

const props = defineProps<{ items: Item[]; source: 'alarm' | 'direct'; ready: boolean }>()
const expanded = ref(false)
const samples = ref({
  direct: { subject: '自动化通知', text: '巡检已完成' },
  alarm: { subject: '水位超限', text: 'A 站水位已超过设定值', alarmId: 'A001', alarmKind: 'info' }
})
const sample = computed(() => samples.value[props.source])
const result = ref<Preview>()
const pending = ref(false)
const error = ref('')
let timer: ReturnType<typeof setTimeout>
let active: AbortController | undefined
function cancel() {
  clearTimeout(timer)
  active?.abort()
  active = undefined
  pending.value = false
}
watch(
  [() => props.items, () => props.ready, sample],
  (_next, _old, onCleanup) => {
    result.value = undefined
    error.value = ''
    if (props.ready) {
      timer = setTimeout(refresh, 450)
      onCleanup(cancel)
    } else expanded.value = false
  },
  { deep: true, immediate: true }
)

async function refresh() {
  if (!props.ready) return
  cancel()
  const controller = new AbortController()
  active = controller
  pending.value = true
  error.value = ''
  result.value = undefined
  const { alarmId, alarmKind } = samples.value.alarm
  const event = {
    sourceType: props.source,
    subject: sample.value.subject,
    text: sample.value.text,
    variables: props.source === 'direct' ? {} : { alarmId, alarmKind }
  }
  try {
    const report = await requestPolicy<Preview>('/preview', {
      method: 'POST',
      body: { event, bindings: props.items },
      signal: controller.signal
    })
    if (controller.signal.aborted) return
    if (report.status === 'ready') result.value = report
    else {
      const reason = (report.errors?.[0] as { reason?: string } | undefined)?.reason
      error.value =
        reason === 'missing_variable'
          ? '请补全示例内容中的模板变量。'
          : reason === 'plan_limit_exceeded'
            ? '接收人数或发送项过多，请减少后重试。'
            : '无法生成预览，请检查渠道、接收组和消息模板。'
    }
  } catch {
    if (!controller.signal.aborted) error.value = '预览加载失败，请重试。'
  } finally {
    if (active === controller) {
      active = undefined
      pending.value = false
    }
  }
}
</script>
<template>
  <aside class="preview">
    <div class="heading">
      <h3>
        <NIcon :component="EyeOutline" size="19" />
        消息预览
      </h3>
      <span>不会实际发送</span>
    </div>
    <div class="message" aria-live="polite">
      <template v-if="result">
        <div class="summary">
          <span>示例消息</span>
          <span>预计发送至 {{ result.targetCount }} 个目标</span>
        </div>
        <div v-if="result.title" class="subject">{{ result.title }}</div>
        <div class="content">{{ result.text }}</div>
        <details v-if="result.targets?.length" class="hint">
          <summary>查看接收地址</summary>
          <div v-for="(target, index) in result.targets" :key="index">{{ target }}</div>
        </details>
        <div v-if="items.length > 1" class="hint">仅展示第一条消息，接收数量为全部发送项合计。</div>
      </template>
      <NAlert v-else-if="error" type="warning">{{ error }}</NAlert>
      <div v-else-if="ready" class="empty">
        <NSpin size="small" />
        正在生成预览…
      </div>
      <div v-else class="empty">
        <NIcon :component="MailOpenOutline" size="34" />
        <strong>填写发送设置后自动预览</strong>
        <span>使用示例内容展示模板效果</span>
      </div>
    </div>
    <div class="tools">
      <NButton text type="primary" :disabled="!ready" :aria-expanded="expanded" @click="expanded = !expanded">
        <template #icon><NIcon :component="expanded ? ChevronUpOutline : CreateOutline" /></template>
        {{ expanded ? '收起示例' : '编辑示例' }}
      </NButton>
      <NButton size="small" :disabled="!ready" :loading="pending" @click="refresh">
        <template #icon><NIcon :component="RefreshOutline" /></template>
        预览消息
      </NButton>
    </div>
    <div v-if="expanded" class="samples">
      <p>示例仅用于替换模板变量，不会保存到方案中。</p>
      <label>
        通知标题
        <NInput v-model:value="sample.subject" placeholder="输入示例标题" />
      </label>
      <label>
        通知正文
        <NInput v-model:value="sample.text" type="textarea" :rows="2" placeholder="输入示例正文" />
      </label>
      <div v-if="source === 'alarm'" class="alarm">
        <label>
          告警编号
          <NInput v-model:value="samples.alarm.alarmId" placeholder="输入编号" />
        </label>
        <label>
          告警类型
          <NInput v-model:value="samples.alarm.alarmKind" placeholder="输入类型" />
        </label>
      </div>
    </div>
  </aside>
</template>
<style scoped>
.preview {
  background: var(--tp-subtle);
  border-left: 1px solid var(--tp-edge);
  padding: 24px;
  overflow: auto;
  min-width: 0;
  color: var(--tp-secondary);
  font-size: 13px;
}
.heading,
h3,
.tools,
.summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
h3,
.subject {
  font-weight: 600;
  font-size: 16px;
  margin: 0;
  color: var(--tp-title);
}
.message {
  margin: 18px 0 14px;
  background: var(--tp-surface);
  border-radius: 10px;
  border: 1px solid var(--tp-edge);
  padding: 20px;
  overflow-wrap: anywhere;
}
.summary {
  border-bottom: 1px solid var(--tp-edge);
  padding-bottom: 12px;
  margin-bottom: 16px;
}
.content {
  white-space: pre-wrap;
  line-height: 1.8;
  font-size: 14px;
  color: var(--tp-body);
  margin-top: 8px;
}
summary {
  cursor: pointer;
  color: var(--tp-accent);
}
.hint {
  margin-top: 16px;
}
.empty {
  min-height: 146px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  text-align: center;
}
.empty strong {
  color: var(--tp-body);
  font-size: 14px;
  font-weight: 500;
}
.empty .n-icon {
  color: var(--tp-accent);
  margin-bottom: 6px;
}
.samples {
  display: grid;
  gap: 12px;
  margin-top: 16px;
}
.samples p {
  margin: 0;
}
.samples label {
  display: grid;
  gap: 6px;
  font-size: 14px;
  color: var(--tp-body);
  min-width: 0;
}
.alarm {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}
@media (max-width: 740px) {
  .preview {
    padding: 16px;
    border: 0;
    border-top: 1px solid var(--tp-edge);
    overflow: visible;
  }
  .message {
    padding: 14px;
    margin: 12px 0;
  }
  .empty {
    min-height: 90px;
  }
}
</style>
