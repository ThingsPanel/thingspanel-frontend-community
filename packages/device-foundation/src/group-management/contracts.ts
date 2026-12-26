import type { components } from './types.generated'
export type CreateDeviceGroup = components['schemas']['CreateDeviceGroup']
export type CustomFieldValues = components['schemas']['CustomFieldValues']
export type Device = components['schemas']['Device']
export type DeviceAlarmSummary = components['schemas']['DeviceAlarmSummary']
export type DeviceGroup = components['schemas']['DeviceGroup']
export type DeviceKind = components['schemas']['DeviceKind']
export type DeviceNumber = components['schemas']['DeviceNumber']
export type DevicePage = components['schemas']['DevicePage']
export type DeviceRuntimeSummary = components['schemas']['DeviceRuntimeSummary']
export type GroupMember = components['schemas']['GroupMember']
export type GroupMemberPage = components['schemas']['GroupMemberPage']
export type GroupTree = components['schemas']['GroupTree']
export type GroupTreeNode = components['schemas']['GroupTreeNode']
export type Id = components['schemas']['Id']
export type Labels = components['schemas']['Labels']
export type Location = components['schemas']['Location']
export type MoveDeviceGroup = components['schemas']['MoveDeviceGroup']
export type NativeThingModelRevision = components['schemas']['NativeThingModelRevision']
export type RuntimeRef = components['schemas']['RuntimeRef']
export type SetGroupMembers = components['schemas']['SetGroupMembers']
export type ThingModelBinding = components['schemas']['ThingModelBinding']
export type Timestamp = components['schemas']['Timestamp']
export type UpdateDeviceGroup = components['schemas']['UpdateDeviceGroup']
export type Version = components['schemas']['Version']

export interface GroupClient {
 list(query: { page: number; pageSize: number; rootOnly?: boolean; summaryOnly?: boolean; search?: string; parentId?: string }): Promise<{items: DeviceGroup[]; total: number}>
 get(id: string): Promise<{group: DeviceGroup; etag: string}>
 tree(depth?: number): Promise<GroupTree>
 create(body: CreateDeviceGroup, key: string): Promise<DeviceGroup>
 update(id: string, body: UpdateDeviceGroup, etag: string, key: string): Promise<{group: DeviceGroup; etag: string}>
 move(id: string, body: MoveDeviceGroup, key: string): Promise<DeviceGroup>
 delete(id: string, etag: string, key: string): Promise<DeviceGroup>
 members(id: string, query: {page: number; pageSize: number; includeDescendants?: boolean; search?: string}): Promise<GroupMemberPage>
 addMembers(id: string, body: SetGroupMembers, key: string): Promise<DeviceGroup>
 removeMembers(id: string, body: SetGroupMembers, key: string): Promise<DeviceGroup>
}
export function createDeviceGroupOperationKey(): string {
  const crypto = globalThis.crypto
  if (!crypto?.getRandomValues) throw new Error('Secure random number generation is unavailable')
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}
