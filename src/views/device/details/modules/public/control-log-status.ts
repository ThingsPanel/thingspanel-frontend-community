import { $t } from '@/locales'

const statusKeys = {
  '0': 'page.expect.pending',
  '1': 'generate.sendingSuccess',
  '2': 'generate.sendingFail',
  '3': 'generate.returnSuccess',
  '4': 'generate.returnFail'
} as const

export function controlLogStatus(status: string | number | null | undefined, deliveryState?: string) {
  if (deliveryState === 'broker_acknowledged') return $t('generate.sentAwaitingDeviceResponse')
  if (deliveryState === 'acknowledgement_timeout') return $t('generate.deviceResponseTimeout')
  if (deliveryState === 'unknown') return $t('generate.sendOutcomeUnknown')
  const key = statusKeys[String(status) as keyof typeof statusKeys]
  return key ? $t(key) : '--'
}
