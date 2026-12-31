import type { CreateDeviceCredential } from '@/service/api/device-credentials-native'
import { createNativeCredentialAttempt as createAttempt, type NativeCredentialCreateAttempt as Attempt } from '@tp/device-management/credential-flow'
export * from '@tp/device-management/credential-flow'
export type NativeCredentialCreateAttempt = Attempt<CreateDeviceCredential>
export const createNativeCredentialAttempt = createAttempt<CreateDeviceCredential>
