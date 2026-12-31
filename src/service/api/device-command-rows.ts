import type { CommandReceipt } from './device-command-native-transport'
import type { CommandSubmitter as Submitter, CommandSubmitterDeps as Deps } from '@tp/device-management/command-rows'

export * from '@tp/device-management/command-rows'
export type CommandSubmitter = Submitter<CommandReceipt>
export type CommandSubmitterDeps = Deps<CommandReceipt>
