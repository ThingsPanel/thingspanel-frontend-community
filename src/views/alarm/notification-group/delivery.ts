import type { Channel, ContentBinding, Recipient } from '@/service/api/notification-v2.types'

export type MappingRow = { name: string; source: string }
export type TextBinding = Extract<ContentBinding, { kind: 'text' }>
export type TemplateBinding = Extract<ContentBinding, { kind: 'template' }>

export function messageVariables(tx: (zh: string, en: string) => string) {
  return [
    { label: tx('消息标题', 'Message title'), value: 'subject', example: tx('水温告警', 'Temperature alert') },
    { label: tx('消息正文', 'Message body'), value: 'text', example: tx('水温达到 31 °C', 'Water reached 31 °C') },
    { label: tx('告警编号', 'Alarm number'), value: 'alarmId', example: 'A-001' },
    { label: tx('告警类型', 'Alarm type'), value: 'alarmKind', example: 'history' }
  ]
}

export function displayTokens(value: string, variables: ReturnType<typeof messageVariables>) {
  return value.replace(/\{\{([^{}]+)\}\}/g, (token, key) => {
    const variable = variables.find(v => v.value === key)
    return variable ? '{{' + variable.label + '}}' : token
  })
}

export function originalMessage(): TextBinding {
  return { kind: 'text', title: '{{subject}}', text: '{{text}}' }
}

export function isOriginal(content: ContentBinding) {
  return content.kind === 'text' && content.title === '{{subject}}' && content.text === '{{text}}'
}

export function newTemplate(codes: string[] | undefined, legacy: boolean): TemplateBinding {
  return {
    kind: 'template',
    templateId: codes?.length === 1 ? codes[0] : '',
    locale: legacy ? '' : 'zh-CN',
    paramsMapping: {}
  }
}

export function addressKind(channel: Channel): Recipient['kind'] {
  if (channel === 'email') return 'email'
  if (channel === 'webhook') return 'webhook'
  if (channel === 'im') return 'chat_id'
  return 'phone'
}

export function mappingRows(content: TemplateBinding): MappingRow[] {
  return Object.entries(content.paramsMapping).map(([name, source]) => ({ name, source }))
}

export function mappingError(rows: MappingRow[]) {
  const names = new Set<string>()
  for (const row of rows) {
    const name = row.name.trim()
    if (!name || !row.source.trim()) return 'incomplete'
    if (names.has(name)) return 'duplicate'
    names.add(name)
  }
}

export function mappingPayload(rows: MappingRow[]) {
  return Object.fromEntries(rows.map(row => [row.name.trim(), row.source]))
}

// The provider grants template codes, but does not send the SMS body.
// A pasted sample is local to the editor and never becomes notification text.
export const placeholderPattern = /\$\{\s*([^{}]+?)\s*\}|\{\{\s*([^{}]+?)\s*\}\}/g
export function readPlaceholders(sample: string) {
  const matches = sample.matchAll(placeholderPattern)
  return [...new Set(Array.from(matches, m => (m[1] || m[2]).trim()).filter(Boolean))]
}
