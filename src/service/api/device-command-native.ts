import { nativeHttpOptions } from '@tp/device-management/metadata-http'
import { localStg } from '@/utils/storage'
import { createDeviceCommandNativeClient } from './device-command-native-transport'

/** Native Encore device command submissions and receipts. */
export const deviceCommandNative = createDeviceCommandNativeClient(nativeHttpOptions(localStg))

export { DeviceCommandNativeError } from './device-command-native-transport'
export type { CommandReceipt, CommandReceiptPage, CommandSubmitBody } from './device-command-native-transport'
