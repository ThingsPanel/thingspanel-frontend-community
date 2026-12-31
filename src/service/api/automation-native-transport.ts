import { createAutomationNativeClient as createClient, type AutomationNativeOptions } from '@tp/scene-automation/transport'

export * from '@tp/scene-automation/transport'

export function createAutomationNativeClient(options: AutomationNativeOptions) {
  return createClient(options, { retrySessionUnavailable: true, requireAlarmTotal: true })
}
