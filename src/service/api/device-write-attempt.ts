import { nanoid } from '@sa/utils'
export * from '@tp/device-management/write-attempt'

export function newIdempotencyKey(random: () => string = nanoid): string {
  return `dev-${random()}`
}
