// 场景和联动编辑器共用有序动作列表。设备值和命令参数直接对应 step.value。
// 目标范围无法由当前表单无损表示时，返回具体错误并阻止保存。
import type { Condition, ConditionGroup, RuleDefinition, Step, TimeWindow } from './automation-rules'

export interface MappingIssue {
  field: string
  code: string
  message: string
}

export interface MappingResult<T> {
  value: T
  issues: MappingIssue[]
}

export const FormActionType = {
  singleDevice: '10',
  deviceConfig: '11',
  activateScene: '20',
  raiseAlarm: '30',
  notify: 'notify',
  service: '40'
} as const

export const FormConditionType = {
  singleDevice: '10',
  deviceConfig: '11',
  timeRange: '22'
} as const

export interface FormAction {
  action_type: string
  action_target: string
  action_param_type?: string | null
  action_param?: string | null
  actionValue?: string | null
  remark?: string | null
  continue_on_failure?: boolean
}

interface ActionGroup {
  actionType: string
  actionInstructList?: FormAction[]
  action_target?: string
  actionValue?: string | null
  continue_on_failure?: boolean
}

export function collectActionGroups(groups: ActionGroup[]): FormAction[] {
  return groups.flatMap(group => {
    if (group.actionType === '1') return (group.actionInstructList ?? []).map(item => ({ ...item }))
    const { actionType, action_target, actionValue, continue_on_failure } = group
    return [{ action_type: actionType, action_target: action_target ?? '', actionValue, continue_on_failure }]
  })
}

// Combine only adjacent device instructions so notifications and scene actions keep their position.
export function groupActions(actions: FormAction[], prepare?: (action: FormAction) => void): ActionGroup[] {
  const groups: ActionGroup[] = []
  for (const action of actions) {
    if (action.action_type === FormActionType.singleDevice || action.action_type === FormActionType.deviceConfig) {
      const item = { ...action, actionParamOptions: [] }
      prepare?.(item)
      const previous = groups.at(-1)
      if (previous?.actionType === '1') previous.actionInstructList!.push(item)
      else groups.push({ actionType: '1', actionInstructList: [item] })
    } else {
      groups.push({ ...action, actionType: action.action_type })
    }
  }
  return groups
}

export interface FormCondition {
  trigger_conditions_type: string
  trigger_source: string
  trigger_param_type: string
  trigger_param: string
  trigger_operator?: string | null
  trigger_value?: string | null
}

/** 场景编辑页的表单。 */
export interface SceneForm {
  notification_device_ids?: string[]
  version?: number
  id?: string
  name: string | null
  description?: string | null
  actions: FormAction[]
}

/** 联动编辑页的表单。 */
export interface LinkageForm {
  recoveryValue?: string
  unsupportedRecovery?: boolean
  version?: number
  id?: string
  name: string | null
  description?: string | null
  /** 表单开关取值 Y 或 N。 */
  enabled?: string | null
  trigger_condition_groups: FormCondition[][]
  actions: FormAction[]
}

// ---------------------------------------------------------------------------
// 小工具
// ---------------------------------------------------------------------------

/** 规则默认新鲜度窗口。 */
const FRESHNESS = { max_age: '10m', max_gap: '10m' }

function issue(field: string, code: string, message: string): MappingIssue {
  return { field, code, message }
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : value === null || value === undefined ? '' : String(value).trim()
}

// A minus sign may belong to either bound or its exponent.
const numberPattern = /[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/.source
const betweenPattern = new RegExp(`^\\s*(${numberPattern})\\s*-\\s*(${numberPattern})\\s*$`)

export function splitBetweenBounds(value: string): string[] {
  return betweenPattern.exec(value)?.slice(1) ?? []
}

function uniqueSorted(ids: Iterable<string>): string[] {
  return Array.from(new Set(Array.from(ids).filter(Boolean))).sort()
}

export function normaliseActionKind(raw: unknown): 'telemetry' | 'attribute' | 'command' | null {
  switch (text(raw).toLowerCase()) {
    case 'telemetry':
    case 'c_telemetry':
      return 'telemetry'
    case 'attribute':
    case 'attributes':
    case 'c_attribute':
      return 'attribute'
    case 'command':
    case 'c_command':
      return 'command'
    default:
      return null
  }
}

// 场景：只有动作，没有触发条件
// ---------------------------------------------------------------------------

/** 场景动作里代表「这一整类设备」的写法：新引擎用目标集展开，不写死 id。 */
const CONFIG_FANOUT_REF = 'target'

/**
 * 场景表单 → 规则定义。
 *
 * 场景在旧控制台里是一个按钮，所以新模型里没有触发组（trigger 为空），
 * 由「手动执行」入口跑。顺序就是用户排的顺序，不做排序。
 */
export function sceneFormToDefinition(form: SceneForm): MappingResult<RuleDefinition> {
  const { steps, deviceIDs, configIDs, issues } = buildSteps(form.actions)

  if (!deviceIDs.length && !configIDs.length && steps.some(step => step.kind === 'notify')) {
    deviceIDs.push(...(form.notification_device_ids ?? []))
  }
  const uniqueDevices = uniqueSorted(deviceIDs)
  const uniqueConfigs = uniqueSorted(configIDs)

  if (steps.length === 0) {
    issues.push(issue('actions', 'empty_steps', '场景至少要有一个动作'))
  }
  if (uniqueDevices.length === 0 && uniqueConfigs.length === 0) {
    issues.push(issue('actions', 'no_targets', '场景里没有任何动作指向设备'))
  }
  // 「整类设备」在新模型里就是整条规则的目标集，所以它不能和单台设备混在一起：
  // 混在一起时，属于整类设备的那个动作会连单台设备一起下发。
  if (uniqueConfigs.length > 0 && (uniqueDevices.length > 0 || uniqueConfigs.length > 1)) {
    issues.push(
      issue(
        'actions',
        'mixed_device_and_config_actions',
        '这个场景同时用了「单个设备」和「单类设备」的动作。新模型里一条场景只能有一种目标，请拆成两个场景'
      )
    )
  }

  return {
    value: {
      kind: 'scene',
      mode: 'single',
      scope: 'rule',
      ...(text(form.description) ? { description: text(form.description) } : {}),
      trigger: { groups: [], for: '0s' },
      freshness: { ...FRESHNESS },
      targets: uniqueConfigs.length > 0 ? { device_config_ids: uniqueConfigs } : { device_ids: uniqueDevices },
      steps
    } as RuleDefinition,
    issues
  }
}

function formActionTarget(definition: RuleDefinition, step: Step) {
  const ref = text(step.device_ref)
  if (ref && ref !== CONFIG_FANOUT_REF && ref !== 'self') {
    return { action_type: FormActionType.singleDevice, action_target: ref }
  }
  const { device_ids: devices = [], device_config_ids: configs = [] } = definition.targets ?? {}
  if (configs.length === 1 && !devices.length) {
    return { action_type: FormActionType.deviceConfig, action_target: configs[0] }
  }
  return {
    action_type: FormActionType.singleDevice,
    action_target: devices.length === 1 && !configs.length ? devices[0] : ''
  }
}

function notificationAction(step: Step): FormAction {
  return {
    action_type: FormActionType.notify,
    action_target: text(step.notification_policy_id),
    actionValue: step.value ?? '',
    continue_on_failure: step.continue_on_failure
  }
}

function actionsFromDefinition(definition: RuleDefinition) {
  const actions: FormAction[] = []

  ;(definition.steps ?? []).forEach(step => {
    if (step.kind === 'action') {
      const action: FormAction = {
        ...formActionTarget(definition, step),
        action_param_type: step.action ?? 'telemetry',
        action_param: step.identifier ?? '',
        actionValue: step.value ?? ''
      }
      if (step.continue_on_failure) action.continue_on_failure = true
      actions.push(action)
      return
    }
    if (step.kind === 'notify') {
      actions.push(notificationAction(step))
      return
    }
    if (step.kind === 'activate_scene') {
      actions.push({
        action_type: FormActionType.activateScene,
        action_target: text(step.value),
        action_param_type: null,
        action_param: null,
        actionValue: null
      })
      return
    }
    if (step.kind === 'alarm') {
      actions.push({
        action_type: FormActionType.raiseAlarm,
        action_target: text(step.alarm_policy_id),
        action_param_type: null,
        action_param: null,
        actionValue: null
      })
      return
    }
    // 新模型里比场景多的步骤（等待、通知、分支）在编辑器里没有位置。
    // 打开这类场景时页面会提示「这条场景含有页面不支持编辑的步骤」，而不是
    // 悄悄把步骤丢掉再保存 —— 丢一次就等于删掉用户配的东西。
  })

  return actions
}

/** 规则定义 → 场景表单，用于编辑页回显。 */
export function definitionToSceneForm(definition: RuleDefinition, name: string, id = ''): SceneForm {
  const actions = actionsFromDefinition(definition)

  return {
    id,
    name,
    description: definition.description ?? '',
    ...(actions.some(action => action.action_type === FormActionType.notify) &&
    !actions.some(
      action => action.action_type === FormActionType.singleDevice || action.action_type === FormActionType.deviceConfig
    )
      ? { notification_device_ids: definition.targets?.device_ids ?? [] }
      : {}),
    actions
  }
}

/** 这条规则里是否有场景表单表达不了的步骤。 */
export function sceneStepsBeyondForm(definition: RuleDefinition): string[] {
  const extra: string[] = []
  ;(definition.steps ?? []).forEach((step, index) => {
    if (
      step.kind === 'action' ||
      step.kind === 'activate_scene' ||
      step.kind === 'alarm' ||
      (step.kind === 'notify' && !step.guard)
    )
      return
    extra.push(`第 ${index + 1} 步（${step.kind}）`)
  })
  return extra
}

// ---------------------------------------------------------------------------
// 联动：触发条件组 + 动作
// ---------------------------------------------------------------------------

function conditionSignal(paramType: unknown): Condition['signal'] | null {
  switch (text(paramType).toLowerCase()) {
    case 'telemetry':
      return 'telemetry'
    case 'attribute':
    case 'attributes':
      return 'attribute'
    case 'event':
    case 'evt':
      return 'event'
    case 'status':
      return 'status'
    default:
      return null
  }
}

function parseWindow(value: string): TimeWindow | null {
  const [days, start, end, ...rest] = value.split('|')
  const clock = /^([01]\d|2[0-3]):([0-5]\d):([0-5]\d)([+-])(\d{2}):([0-5]\d)$/
  const a = clock.exec(start)
  const b = clock.exec(end)
  if (rest.length || !/^[1-7]+$/.test(days) || !a || !b || start.slice(8) !== end.slice(8)) return null
  const seconds = (m: RegExpExecArray) => Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3])
  const offset = (Number(a[5]) * 60 + Number(a[6])) * (a[4] === '-' ? -1 : 1)
  if (Math.abs(offset) > 840 || seconds(a) === seconds(b)) return null
  return {
    weekdays: [...days].map(Number),
    start_second: seconds(a),
    end_second: seconds(b),
    utc_offset_minutes: offset
  }
}

function windowCondition(window: TimeWindow): FormCondition {
  const pad = (n: number) => String(Math.floor(n)).padStart(2, '0')
  const minutes = Math.abs(window.utc_offset_minutes)
  const offset = (window.utc_offset_minutes < 0 ? '-' : '+') + pad(minutes / 60) + ':' + pad(minutes % 60)
  const clock = (s: number) => [s / 3600, (s / 60) % 60, s % 60].map(pad).join(':') + offset
  return {
    trigger_conditions_type: FormConditionType.timeRange,
    trigger_source: '',
    trigger_param: '',
    trigger_param_type: '',
    trigger_value: [window.weekdays.join(''), clock(window.start_second), clock(window.end_second)].join('|')
  }
}

function buildCondition(
  raw: FormCondition,
  index: number,
  groupIndex: number
): { condition?: Condition; issue?: MappingIssue } {
  const field = `trigger_condition_groups[${groupIndex}][${index}]`
  const type = text(raw.trigger_conditions_type)

  if (type !== FormConditionType.singleDevice && type !== FormConditionType.deviceConfig) {
    return { issue: issue(field, 'unknown_condition_type', `触发条件类型 ${type} 无法识别`) }
  }

  const source = text(raw.trigger_source)
  if (!source) {
    return { issue: issue(field, 'condition_source_missing', '触发条件没有选择设备或设备类型') }
  }

  const signal = conditionSignal(raw.trigger_param_type)
  if (!signal) {
    return { issue: issue(field, 'condition_signal_unknown', '触发条件的参数类型无法识别') }
  }

  const base: Condition = {
    source: type === FormConditionType.singleDevice ? 'device' : 'self',
    signal,
    key: '',
    operator: '',
    value: ''
  }
  if (base.source === 'device') base.device_id = source

  if (signal === 'status') {
    const state = text(raw.trigger_param).toUpperCase()
    if (state === 'ON-LINE' || state === 'ONLINE') {
      base.key = 'online'
      base.operator = '='
      base.value = '1'
      return { condition: base }
    }
    if (state === 'OFF-LINE' || state === 'OFFLINE') {
      base.key = 'online'
      base.operator = '='
      base.value = '0'
      return { condition: base }
    }
    return {
      issue: issue(
        field,
        'status_any_transition_unsupported',
        '状态条件用的是「全部」，也就是任意上下线都算；新模型没有这个条件，请改成明确的「在线」或「离线」'
      )
    }
  }

  if (signal === 'event') {
    const value = text(raw.trigger_value)
    if (!text(raw.trigger_param)) {
      return { issue: issue(field, 'condition_param_missing', '事件条件没有选择事件') }
    }
    base.key = text(raw.trigger_param)
    base.operator = raw.trigger_operator || '='
    base.value = value
    if (value.startsWith('{')) {
      try {
        const spec = JSON.parse(value)
        if (spec.match_mode !== 'field' || !Array.isArray(spec.conditions)) throw new Error()
        const fields = spec.conditions.map((item: { field: string; operator: string; value: unknown }) => {
          const path = text(item.field)
          const operator = item.operator
          if (!path || !['=', '!=', '>', '<', '>=', '<=', 'between', 'in', 'exists'].includes(operator))
            throw new Error()
          let expected = text(item.value)
          if (operator === 'between') {
            if (
              !Array.isArray(item.value) ||
              item.value.length !== 2 ||
              item.value.some(bound => !text(bound) || !Number.isFinite(Number(bound))) ||
              !splitBetweenBounds(item.value.join('-')).length ||
              Number(item.value[0]) > Number(item.value[1])
            )
              throw new Error()
            expected = item.value.join('-')
          } else if (operator === 'in') {
            if (!Array.isArray(item.value) || !item.value.length) throw new Error()
            expected = item.value.join(',')
          } else if (operator === 'exists' && !['true', 'false'].includes(expected)) throw new Error()
          return { path, operator, value: expected }
        })
        base.operator = 'exists'
        base.value = 'true'
        if (fields.length) base.event_match = { fields }
      } catch {
        return { issue: issue(field, 'invalid_event_match', '请检查事件字段、比较符和比较值') }
      }
    }
    return { condition: base }
  }

  if (!text(raw.trigger_param)) {
    return { issue: issue(field, 'condition_param_missing', '触发条件没有选择数据/属性') }
  }
  const operator = text(raw.trigger_operator) || '='
  if (!['=', '!=', '>', '<', '>=', '<=', 'between', 'in', 'exists'].includes(operator)) {
    return { issue: issue(field, 'operator_unsupported', `比较符「${operator}」新模型不支持`) }
  }
  base.key = text(raw.trigger_param)
  base.operator = operator
  base.value = text(raw.trigger_value)
  return { condition: base }
}

function buildSteps(actions: FormAction[]) {
  const issues: MappingIssue[] = []
  const steps: Step[] = []
  const deviceIDs: string[] = []
  const configIDs: string[] = []

  actions.forEach((action, index) => {
    const field = `actions[${index}]`
    const target = text(action.action_target)

    switch (text(action.action_type)) {
      case FormActionType.singleDevice:
      case FormActionType.deviceConfig: {
        const kind = normaliseActionKind(action.action_param_type)
        if (!target) {
          issues.push(issue(field, 'action_target_missing', `第 ${index + 1} 个动作没有选择设备`))
          return
        }
        if (!text(action.action_param)) {
          issues.push(issue(field, 'action_param_missing', `第 ${index + 1} 个动作没有选择要下发的数据/命令`))
          return
        }
        if (!kind) {
          issues.push(issue(field, 'action_param_type_unknown', `第 ${index + 1} 个动作的类型无法识别，请重新选择`))
          return
        }
        const isConfig = text(action.action_type) === FormActionType.deviceConfig
        if (isConfig) {
          configIDs.push(target)
        } else {
          deviceIDs.push(target)
        }
        steps.push({
          kind: 'action',
          // 单台设备写死自己的 id：一个场景里「A 开阀、B 启泵」是常态，
          // 不写死就会把两条命令发给两台设备。
          device_ref: isConfig ? CONFIG_FANOUT_REF : target,
          action: kind,
          identifier: text(action.action_param),
          value: String(action.actionValue ?? ''),
          ...(action.continue_on_failure ? { continue_on_failure: true } : {})
        })
        return
      }

      case FormActionType.activateScene: {
        if (!target) {
          issues.push(issue(field, 'activate_scene_missing', `第 ${index + 1} 个动作没有选择要激活的场景`))
          return
        }
        steps.push({ kind: 'activate_scene', value: target })
        return
      }

      case FormActionType.notify:
        if (!target) issues.push(issue(field, 'notification_policy_missing', '请选择通知策略'))
        else
          steps.push({
            kind: 'notify',
            notification_policy_id: target,
            value: action.actionValue ?? '',
            ...(action.continue_on_failure ? { continue_on_failure: true } : {})
          })
        return
      case FormActionType.raiseAlarm: {
        if (!target) {
          issues.push(issue(field, 'alarm_policy_missing', `第 ${index + 1} 个动作没有选择要触发的告警`))
          return
        }
        steps.push({ kind: 'alarm', alarm_policy_id: target, device_ref: 'target', value: 'qualified' })
        return
      }

      case FormActionType.service:
        issues.push(
          issue(
            field,
            'service_action_unsupported',
            `第 ${index + 1} 个动作是「服务」（调用外部接口），本次没有承接方；请改用通知策略或外部执行器`
          )
        )
        return

      default:
        issues.push(issue(field, 'action_type_unknown', `第 ${index + 1} 个动作的类型无法识别`))
    }
  })

  return { steps, deviceIDs, configIDs, issues }
}

/**
 * 联动表单 → 规则定义。
 *
 * 目标集的推导是整个翻译里唯一「不能猜」的地方，规则和后端 applyTargets 一致：
 *
 * - 触发条件全是「单类设备」：目标集就是这个设备类型，条件作用在「自己」身上，
 *   运行按设备隔离。这是旧控制台里「整类设备」的原意。
 * - 触发条件全是「单个设备」：目标集是所有被点名的设备（触发里的 + 动作里的），
 *   条件写死设备 id，动作写死各自的目标。
 * - 两者混用、或多个设备类型：新模型一条规则只能有一个目标集，报错让用户拆。
 */
const inverse = new Map([
  ['>', '<='],
  ['>=', '<'],
  ['<', '>='],
  ['<=', '>']
])
export const recoveryHint = '自动恢复仅支持单个设备的一个数值阈值（>、≥、<、≤），且只能有一个触发告警动作。'
function numeric(value: unknown) {
  return /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(String(value).trim()) && Number.isFinite(Number(value))
}

export function recoveryOperator(groups: FormCondition[][], actions: FormAction[]) {
  const row = groups[0]?.[0]
  if (
    groups.length !== 1 ||
    groups[0].length !== 1 ||
    actions.length !== 1 ||
    actions[0].action_type !== '30' ||
    row.trigger_conditions_type !== '10' ||
    !row.trigger_source ||
    !row.trigger_param ||
    !['telemetry', 'attributes'].includes(row.trigger_param_type) ||
    !numeric(row.trigger_value)
  )
    return ''
  return inverse.get(row.trigger_operator || '') || ''
}

export function recoveryError(form: LinkageForm) {
  if (form.unsupportedRecovery) return '已有恢复条件超出本页支持范围，无法安全保存。'
  if (form.recoveryValue === undefined) return ''
  const op = recoveryOperator(form.trigger_condition_groups, form.actions)
  if (!op) return recoveryHint
  if (!numeric(form.recoveryValue)) return '请输入有效的恢复阈值'
  const threshold = Number(form.trigger_condition_groups[0][0].trigger_value)
  const value = Number(form.recoveryValue)
  if (op.startsWith('<') ? value > threshold : value < threshold) return '恢复条件与触发条件重叠，请调整恢复阈值'
  return ''
}

export function linkageFormToDefinition(form: LinkageForm): MappingResult<RuleDefinition> {
  const issues: MappingIssue[] = []
  const groups: ConditionGroup[] = []
  const conditionDevices: string[] = []
  const conditionConfigs: string[] = []

  form.trigger_condition_groups.forEach((group, groupIndex) => {
    const conditions: Condition[] = []
    const windows: TimeWindow[] = []
    group.forEach((raw, index) => {
      if (raw.trigger_conditions_type === FormConditionType.timeRange) {
        const window = parseWindow(text(raw.trigger_value))
        if (window) windows.push(window)
        else
          issues.push(
            issue(
              `trigger_condition_groups[${groupIndex}][${index}]`,
              'invalid_time_window',
              '请选择星期和不同的起止时间'
            )
          )
        return
      }
      const built = buildCondition(raw, index, groupIndex)
      if (built.issue) {
        issues.push(built.issue)
        return
      }
      if (!built.condition) return
      conditions.push(built.condition)
      const type = text(raw.trigger_conditions_type)
      if (type === FormConditionType.deviceConfig) conditionConfigs.push(text(raw.trigger_source))
      else conditionDevices.push(text(raw.trigger_source))
    })
    // 整组都转不了就不留空组：空组会被当成「无条件通过」。
    if (conditions.length > 0) groups.push({ conditions, ...(windows.length ? { time_windows: windows } : {}) })
    else if (windows.length)
      issues.push(issue(`trigger_condition_groups[${groupIndex}]`, 'window_without_signal', '时间范围需要同组设备条件'))
  })

  if (groups.length === 0 && issues.length === 0) {
    issues.push(issue('trigger_condition_groups', 'empty_trigger', '联动至少要有一个触发条件'))
  }

  const actionPart = buildSteps(form.actions)
  issues.push(...actionPart.issues)
  if (actionPart.steps.length === 0) {
    issues.push(issue('actions', 'empty_steps', '联动至少要有一个动作'))
  }

  const uniqueCondDevices = uniqueSorted(conditionDevices)
  const uniqueCondConfigs = uniqueSorted(conditionConfigs)
  const uniqueActionDevices = uniqueSorted(actionPart.deviceIDs)
  const uniqueActionConfigs = uniqueSorted(actionPart.configIDs)

  let targets: RuleDefinition['targets'] = {}
  let scope: RuleDefinition['scope'] = 'device'

  if (uniqueCondConfigs.length === 1 && uniqueCondDevices.length) {
    for (const group of groups) {
      group.trigger_scope = group.conditions.some(c => c.source === 'self')
        ? { device_config_ids: uniqueCondConfigs }
        : { device_ids: uniqueSorted(group.conditions.map(c => text(c.device_id))) }
    }
  }
  if (uniqueCondConfigs.length > 1) {
    issues.push(
      issue(
        'trigger_condition_groups',
        'multiple_config_triggers',
        `触发条件引用了 ${uniqueCondConfigs.length} 个设备类型，一条联动只能有一个目标集`
      )
    )
  } else if (uniqueCondConfigs.length === 1) {
    const only = uniqueCondConfigs[0]
    const mismatched = uniqueActionConfigs.filter(id => id !== only)
    if (mismatched.length > 0) {
      issues.push(
        issue(
          'actions',
          'action_config_differs_from_trigger',
          '动作作用的设备类型和触发条件的设备类型不是同一个；新模型里「整类设备动作」就是这条联动的目标集，两者必须一致'
        )
      )
    }
    if (uniqueActionDevices.length && uniqueActionConfigs.length) {
      issues.push(
        issue('actions', 'mixed_device_and_config_actions', '同一条联动不能混合模板广播和点名设备动作，请拆成两条联动')
      )
    }
    targets = uniqueActionDevices.length ? { device_ids: uniqueActionDevices } : { device_config_ids: [only] }
    // 整类设备触发：一条规则，每台设备各自判定、各自执行。
    scope = 'device'
  } else {
    if (uniqueActionConfigs.length > 0) {
      issues.push(
        issue(
          'actions',
          'action_config_needs_config_trigger',
          '动作作用在整类设备上，但触发条件是单个设备。新模型里整类设备动作需要一个目标集，请改用设备类型触发'
        )
      )
    }
    targets = { device_ids: uniqueActionDevices.length ? uniqueActionDevices : uniqueCondDevices }
    // 条件点名了具体设备：整条联动只跑一次，不按设备拆。
    scope = 'rule'
  }

  const error = recoveryError(form)
  if (error) issues.push(issue('recovery', 'invalid_recovery', error))
  const recovery =
    !error && form.recoveryValue !== undefined && groups[0]?.conditions[0]
      ? {
          for: '0s',
          groups: [
            {
              conditions: [
                {
                  ...groups[0].conditions[0],
                  operator: recoveryOperator(form.trigger_condition_groups, form.actions),
                  value: form.recoveryValue.trim()
                }
              ]
            }
          ]
        }
      : undefined

  return {
    value: {
      // saveEditedRule iterates own keys. Explicit undefined clears prior recovery and is omitted by JSON.
      recovery,
      kind: 'automation',
      trigger_scope: uniqueCondConfigs.length
        ? {
            device_config_ids: uniqueCondConfigs,
            ...(uniqueCondDevices.length ? { device_ids: uniqueCondDevices } : {})
          }
        : { device_ids: uniqueCondDevices },
      mode: 'single',
      scope,
      ...(text(form.description) ? { description: text(form.description) } : {}),
      trigger: { groups, for: '0s' },
      freshness: { ...FRESHNESS },
      targets,
      steps: actionPart.steps
    } as RuleDefinition,
    issues
  }
}

/** 规则定义 → 联动表单，用于编辑页回显。 */
export function definitionToLinkageForm(
  definition: RuleDefinition,
  name: string,
  enabled: boolean,
  id = ''
): LinkageForm {
  const configID = definition.targets?.device_config_ids?.[0] ?? ''
  const subject = definition.trigger_scope
  const triggerConfigID = subject ? subject.device_config_ids?.[0] : configID
  const triggerDeviceID = subject?.device_ids?.length === 1 ? subject.device_ids[0] : ''
  const groups: FormCondition[][] = (definition.trigger?.groups ?? []).map(group =>
    (group.conditions ?? [])
      .map(condition => {
        const raw: FormCondition = {
          trigger_conditions_type:
            condition.source === 'self' && triggerConfigID
              ? FormConditionType.deviceConfig
              : FormConditionType.singleDevice,
          trigger_source: condition.source === 'self' ? triggerConfigID || triggerDeviceID : text(condition.device_id),
          trigger_param_type: condition.signal,
          trigger_param: condition.key,
          trigger_operator: condition.operator,
          trigger_value: condition.value
        }
        if (condition.signal === 'event' && condition.event_match) {
          raw.trigger_value = JSON.stringify({
            match_mode: 'field',
            conditions: condition.event_match.fields.map(({ path, operator, value }) => ({
              field: path,
              operator,
              value:
                operator === 'between'
                  ? splitBetweenBounds(value)
                  : operator === 'in'
                    ? value.split(',')
                    : operator === 'exists'
                      ? value === 'true' || value === '1'
                      : value
            }))
          })
        }
        if (condition.signal === 'status') {
          raw.trigger_param = condition.value === '1' ? 'ON-LINE' : 'OFF-LINE'
          raw.trigger_param_type = 'status'
          raw.trigger_operator = null
          raw.trigger_value = null
        }
        return raw
      })
      .concat((group.time_windows ?? []).map(windowCondition))
  )

  const actions = actionsFromDefinition(definition)
  const recovery = definition.recovery
  const condition = recovery?.groups?.[0]?.conditions?.[0]
  const trigger = definition.trigger?.groups?.[0]?.conditions?.[0]
  const unsupportedRecovery =
    !!recovery &&
    (!condition ||
      !trigger ||
      recovery.groups.length !== 1 ||
      recovery.groups[0].conditions.length !== 1 ||
      !!recovery.groups[0].time_windows?.length ||
      !!recovery.groups[0].trigger_scope ||
      !['', '0', '0s'].includes(recovery.for ?? '') ||
      condition.source !== trigger.source ||
      condition.device_id !== trigger.device_id ||
      condition.signal !== trigger.signal ||
      condition.key !== trigger.key ||
      condition.operator !== recoveryOperator(groups, actions) ||
      definition.steps.length !== 1)
  return {
    id,
    name,
    description: definition.description ?? '',
    enabled: enabled ? 'Y' : 'N',
    ...(recovery ? { recoveryValue: condition?.value ?? '', unsupportedRecovery } : {}),
    trigger_condition_groups: groups,
    actions
  }
}

/** 这条联动里是否有编辑器表达不了的步骤或条件。 */
export function linkageBeyondForm(definition: RuleDefinition): string[] {
  const extra: string[] = []
  ;(definition.steps ?? []).forEach((step, index) => {
    if (
      step.kind === 'action' ||
      step.kind === 'activate_scene' ||
      step.kind === 'alarm' ||
      (step.kind === 'notify' && !step.guard)
    )
      return
    extra.push(`第 ${index + 1} 步（${step.kind}）`)
  })
  if (definition.recovery) extra.push('恢复条件')
  if ((definition.trigger?.for ?? '') !== '' && definition.trigger.for !== '0s') {
    extra.push(`持续时间（${definition.trigger.for}）`)
  }
  return extra
}
