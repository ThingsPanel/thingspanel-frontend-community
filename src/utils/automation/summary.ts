import { createSummary } from '@tp/scene-automation/summary'

export * from '@tp/scene-automation/summary'
export const { describeStep, describeMode, describeTargets, summarizeDefinition } = createSummary({ sceneTarget: 'device_ref', showTargetLimit: false })
