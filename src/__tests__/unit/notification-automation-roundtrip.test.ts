import { expect, it } from 'vitest'
import { definitionToForm, emptyForm, emptyStep, formToDefinition } from '@/utils/automation/form'

it('preserves direct notification content and the selected policy revision inside a branch', () => {
  const form = emptyForm()
  const step = {
    ...emptyStep('notify'),
    notification_policy_id: 'policy-A',
    notification_revision: 7,
    value: '北站巡查'
  }
  form.steps = [{ ...emptyStep('branch'), then: [step], else: [] }]
  const saved = formToDefinition(form)
  expect(saved.steps?.[0].then?.[0]).toMatchObject({
    kind: 'notify',
    notification_policy_id: 'policy-A',
    notification_revision: 7,
    value: '北站巡查'
  })
  expect(formToDefinition(definitionToForm(saved)).steps).toEqual(saved.steps)
})
