export function parseAccessConfig(text: string): Record<string, unknown> {
  let parsed
  try {
    parsed = JSON.parse(text.replace(/^\uFEFF/, ''), (key, value) => {
      if (key === '__proto__' || key === 'prototype' || key === 'constructor') throw new Error()
      if (
        typeof value === 'number' &&
        (!Number.isFinite(value) || (Number.isInteger(value) && !Number.isSafeInteger(value)))
      ) {
        throw new Error()
      }
      return value
    })
  } catch {
    throw new Error('请检查 JSON 格式，超大整数请用字符串表示')
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || !Object.keys(parsed).length) {
    throw new Error('请导入非空的接入配置对象')
  }
  if ('source_id' in parsed && (typeof parsed.source_id !== 'string' || !parsed.source_id.trim())) {
    throw new Error('接入点唯一编号不能为空')
  }
  return parsed
}

// Only expose common non-secret settings. Opaque/nested credentials never enter the preview.
export function previewAccessConfig(config: Record<string, unknown>) {
  return Object.entries(config).map(([name, value]) => {
    let display = '••••••'
    if (Array.isArray(value)) display = value.length + ' 项'
    else if (value && typeof value === 'object') display = '嵌套配置'
    else if (
      /^(source_id|host|protocol|transport|bridge_host|mode)$/.test(name) &&
      typeof value === 'string' &&
      /^[\w.:-]{1,100}$/.test(value)
    )
      display = value
    else if (
      /^(port|bridge_port|timeout_ms|timeout_seconds|unit|network|local_node|remote_node|rack|slot|connection_type|unit_id|base_address|max_registers|max_age_seconds)$/.test(
        name
      ) &&
      typeof value === 'number'
    )
      display = String(value)
    return { name, display }
  })
}
