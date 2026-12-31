import {
  AutomationApiError,
  getRule,
  getRun,
  listRules,
  listRuns,
  runRule,
  setRuleEnabled,
  updateRule,
  previewRuleChange
} from './automation-rules'
import type { Rule } from './automation-rules'
import {
  definitionToLinkageForm,
  definitionToSceneForm,
  linkageFormToDefinition,
  sceneFormToDefinition
} from '@tp/scene-automation/form-mapping'
import type { LinkageForm, MappingIssue, SceneForm } from '@tp/scene-automation/form-mapping'

// 设备/设备配置的下拉数据仍然由设备模块提供，不在这里重写。
export {
  configMetricsConditionMenu,
  deviceConfigAll,
  deviceConfigMetricsMenu,
  deviceMetricsConditionMenu,
  deviceMetricsMenu
} from './automation'

/**
 * 与 `@sa/axios` 的 flat request 相同的返回形状。
 *
 * `data` 故意是 `any`：这一层的调用方是四个几千行的老页面，它们把返回值直接
 * 塞进 `ref([])` 再逐字段渲染，本来就没有类型。在这里标成 `T | null` 只会让
 * 每个页面多出一堆断言，换不来任何保护。翻译本身的类型在 mapping 模块里。
 */
import { createNativeForms, ok, paging, toRow, issuesToError, type FlatResult } from '@tp/scene-automation/native-forms'
import * as rules from './automation-rules'
import * as mapping from '@tp/scene-automation/form-mapping'
export type { FlatResult } from '@tp/scene-automation/native-forms'

export const {
  sceneInfo, sceneAdd, sceneDel, sceneAutomationsInfo, sceneAutomationsAdd,
  sceneAutomationsDel, sceneAutomationsSwitch, alarmPolicyOptions, sceneOptions
} = createNativeForms<SceneForm, LinkageForm>(rules, mapping, failed)

function failed<T = any>(error: unknown): FlatResult {
  const err = error instanceof Error ? error : new Error(String(error))
  // 旧封装会把后端消息直接弹出来，页面本身没有展示错误的位置。这里保持同样
  // 的行为，但把「这条规则哪里填错了」拼进消息里，否则用户只看到「请求失败」。
  const detail = describe(err)
  window.$message?.error(detail)
  return { data: null, error: new Error(detail), response: null }
}

function describe(error: Error): string {
  if (error instanceof AutomationApiError) {
    const fields = error.fields.map(item => item.message).filter(Boolean)
    if (fields.length > 0) return Array.from(new Set(fields)).join('；')
    if (error.message) return error.message
  }
  return error.message || '请求失败'
}

/**
 * 执行记录：把一次运行折成旧日志表的一行。
 *
 * 旧日志是「什么时候、做了什么、成功还是失败」。新的运行记录更细（每一步、
 * 每台设备都有状态），这里取最能回答那三个问题的部分：起止时间、目标台数、
 * 失败原因。点进规则编辑器还能看到逐步详情。
 */
function toLogRow(run: {
  id: string
  status: string
  reason?: string
  reason_code?: string
  started_at: string
  finished_at?: string
  targets?: { selected: boolean }[]
  steps?: { kind: string; status: string }[]
}) {
  const total = run.targets?.length ?? 0
  const selected = run.targets?.filter(item => item.selected).length ?? 0
  const steps = run.steps ?? []
  const handedOff = steps.filter(step => step.kind === 'notify' && step.status === 'handed_off').length
  const done = steps.filter(step => step.status === 'succeeded' || step.status === 'accepted').length + handedOff
  const parts = [`${done}/${steps.length} 步完成`]
  if (handedOff) parts.push(`${handedOff} 条通知已交给通知服务`)
  if (total > 0) parts.push(`${selected}/${total} 台设备`)
  if (run.reason) parts.push(run.reason)
  return {
    id: run.id,
    executed_at: run.started_at,
    detail: parts.join('，'),
    execution_result: run.status === 'succeeded' ? 'S' : run.status === 'failed' ? 'F' : run.status,
    execution_label:
      (
        {
          partial: '部分成功',
          accepted: '已受理',
          running: '执行中',
          queued: '排队中',
          cancelled: '已取消',
          ignored: '已忽略',
          rejected: '已拒绝'
        } as Record<string, string>
      )[run.status] || run.status,
    status: run.status,
    reason_code: run.reason_code
  }
}

function listRunsOf(ruleId: string, query: { page?: number; page_size?: number }) {
  const { limit, offset } = paging(query)
  return listRuns(ruleId, { limit, offset })
}

// ---------------------------------------------------------------------------
// 场景
// ---------------------------------------------------------------------------

/** 场景列表。 */
export async function sceneGet(params: { name?: string; page?: number; page_size?: number }) {
  try {
    const { limit, offset } = paging(params)
    const res = await listRules({ kind: 'scene', name: params?.name || undefined, limit, offset })
    return ok({ list: res.rules.map(toRow), total: res.total })
  } catch (error) {
    return failed<{ list: unknown[]; total: number }>(error)
  }
}

async function saveEditedRule(current: Rule, form: SceneForm | LinkageForm, edited: Rule['definition']) {
  if (current.version !== form.version) throw new Error('规则已更新，请重新打开后再保存')
  const original = current.definition
  const before =
    'trigger_condition_groups' in form
      ? linkageFormToDefinition(definitionToLinkageForm(original, current.name, current.enabled)).value
      : sceneFormToDefinition(definitionToSceneForm(original, current.name)).value
  const definition = { ...original }
  for (const key of Object.keys(edited) as (keyof typeof edited)[]) {
    if (JSON.stringify(before[key]) === JSON.stringify(edited[key])) continue
    if (
      key === 'steps' &&
      original.steps.some(step => !['action', 'alarm', 'activate_scene', 'notify'].includes(step.kind) || !!step.guard)
    ) {
      throw new Error('该规则含有此表单无法编辑的动作')
    }
    Object.assign(definition, { [key]: edited[key] })
  }
  if (before.description !== edited.description) definition.description = edited.description
  const preview = await previewRuleChange(current.id, definition)
  if (preview.issues?.length) throw new Error(preview.issues.map(item => item.message).join('，'))
  if (!preview.token || !preview.scope) throw new Error('无法确认规则影响范围')
  if (
    (preview.requiresConfirmation || preview.scope.deviceCount > 0 || preview.bindingIssues?.length) &&
    !window.confirm(`本次修改影响 ${preview.scope.deviceCount} 台设备，确认保存？`)
  ) {
    throw new Error('已取消保存')
  }
  return updateRule(current.id, {
    name: form.name ?? '',
    definition,
    version: current.version,
    previewToken: preview.token
  })
}

/** 修改场景。 */
export async function sceneEdit(form: SceneForm & { id: string }) {
  try {
    const mapped = sceneFormToDefinition(form)
    if (mapped.issues.length > 0) throw issuesToError(mapped.issues)
    const current = await getRule(form.id)
    const rule = await saveEditedRule(current, form, mapped.value)
    return ok(rule)
  } catch (error) {
    return failed<Rule>(error)
  }
}

/**
 * 「激活」场景 = 手动执行一次。
 *
 * 旧控制台的 `scene/active/:id` 就是这个意思：按一下按钮，动作立刻下发。新模型
 * 里对应手动运行，不是「启用规则」——场景本身没有开关。
 */
export async function sceneActive(id: string) {
  try {
    const run = await runRule(id, {}, `scene-active-${id}-${Date.now()}`)
    if (run.status === 'failed' || run.status === 'rejected') {
      return failed(new Error(run.reason || '场景未执行成功，请查看执行记录'))
    }
    return ok(run)
  } catch (error) {
    return failed<unknown>(error)
  }
}

/** 场景执行记录。 */
export async function sceneLog(query: { id: string; page?: number; page_size?: number; execution_result?: string }) {
  try {
    const res = await listRunsOf(query.id, query)
    let rows = (await Promise.all(res.runs.map(run => getRun(run.id)))).map(toLogRow)
    if (query?.execution_result) {
      rows = rows.filter(row => row.execution_result === query.execution_result)
    }
    return ok({ list: rows, total: query?.execution_result ? rows.length : res.total })
  } catch (error) {
    return failed<{ list: unknown[]; total: number }>(error)
  }
}

// ---------------------------------------------------------------------------
// 场景联动
// ---------------------------------------------------------------------------

/** 联动列表。device_id / device_config_id 用于「设备详情」「设备模板详情」里的内嵌列表。 */
export async function sceneAutomationsGet(params: {
  name?: string
  page?: number
  page_size?: number
  has_alarm_step?: boolean
  device_id?: string
  device_config_id?: string
}) {
  try {
    const { limit, offset } = paging(params)
    const res = await listRules({
      kind: 'automation',
      name: params?.name || undefined,
      has_alarm_step: params?.has_alarm_step || undefined,
      device_id: params?.device_id || undefined,
      device_config_id: params?.device_config_id || undefined,
      limit,
      offset
    })
    return ok({ list: res.rules.map(toRow), total: res.total })
  } catch (error) {
    return failed<{ list: unknown[]; total: number }>(error)
  }
}

/** 修改联动。 */
export async function sceneAutomationsEdit(form: LinkageForm & { id: string }) {
  try {
    const mapped = linkageFormToDefinition(form)
    if (mapped.issues.length > 0) throw issuesToError(mapped.issues)
    const current = await getRule(form.id)
    const rule = await saveEditedRule(current, form, mapped.value)
    // 开关单独一次请求：改定义不等于改开关，混在一起会让「保存」顺手打开一条
    // 用户特意停用的规则。
    if (rule.enabled !== (form.enabled !== 'N')) {
      const toggled = await setRuleEnabled(form.id, form.enabled !== 'N', rule.version)
      return ok(toggled)
    }
    return ok(rule)
  } catch (error) {
    return failed<Rule>(error)
  }
}

/** 联动执行记录。 */
export async function sceneAutomationsLog(query: {
  scene_automation_id: string
  page?: number
  page_size?: number
  execution_result?: string
}) {
  try {
    const res = await listRunsOf(query.scene_automation_id, query)
    let rows = (await Promise.all(res.runs.map(run => getRun(run.id)))).map(toLogRow)
    if (query?.execution_result) {
      rows = rows.filter(row => row.execution_result === query.execution_result)
    }
    return ok({ list: rows, total: query?.execution_result ? rows.length : res.total })
  } catch (error) {
    return failed<{ list: unknown[]; total: number }>(error)
  }
}

// ---------------------------------------------------------------------------
// 给「动作/告警」下拉用的新数据源
// ---------------------------------------------------------------------------

export type { LinkageForm, MappingIssue, SceneForm }
