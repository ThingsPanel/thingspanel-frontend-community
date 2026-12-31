import type { components } from './generated/device-metadata/types'
import { deviceListRow as toRow } from '@tp/device-management/rows'

export * from '@tp/device-management/rows'
export const deviceListRow = toRow<components['schemas']['Device']>
