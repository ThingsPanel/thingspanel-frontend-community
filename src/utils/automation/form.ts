import { createForm } from '@tp/scene-automation/form'

export * from '@tp/scene-automation/form'
export const { emptyStep, emptyForm, definitionToForm, formToDefinition, mergeDefinition, validateForm, issuesToFieldMap } = createForm({
  defaultAction: 'attribute',
  sceneTarget: 'device_ref',
  limitPerBatch: true
})
