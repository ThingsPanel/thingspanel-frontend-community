import { describe, expect, it } from 'vitest'
import { emptyForm, emptyStep, formToDefinition, validateForm, definitionToForm } from '@/utils/automation/form'
import { summarizeDefinition } from '@/utils/automation/summary'

describe('自动化设备动作', () => {
  it('默认写属性，摘要区分模板范围与执行上限', () => {
    const form = emptyForm()
    form.deviceConfigIDs = ['template']
    const definition = formToDefinition(form)
    expect(definition.targets?.max_targets).toBe(200)
    expect(summarizeDefinition(definition)).toBe('手动执行时，写属性，作用于1 个设备模板。')
  })

  it('旧分支中的遥测动作必须重新选择', () => {
    const form = emptyForm()
    const branch = emptyStep('branch')
    branch.then = [{ ...emptyStep(), action: 'telemetry', identifier: 'temperature' }]
    form.steps = [branch]
    const loaded = definitionToForm(formToDefinition(form))
    expect(validateForm(loaded).some(issue => issue.field === 'definition.steps[0].then[0].action')).toBe(true)
  })

  it.each([0, 1, 1000, 1001, 1.5])('校验每批设备数 %s', maxTargets => {
    const issues = validateForm({ ...emptyForm(), maxTargets })
    expect(issues.some(issue => issue.field.endsWith('max_targets'))).toBe(![1, 1000].includes(maxTargets))
  })
})
