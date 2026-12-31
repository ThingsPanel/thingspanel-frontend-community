import { v4 as uuidv4 } from 'uuid'
export * from '@tp/device-management/thing-model'

export function createOperationKey(): string {
  const crypto = globalThis.crypto
  if (!crypto?.getRandomValues) throw new Error('Secure random number generation is unavailable')
  return uuidv4({ random: crypto.getRandomValues(new Uint8Array(16)) })
}
