import { describe, expect, it } from 'vitest'
import { editorDeviceGroupFilter } from '@/utils/thingsvis/group-filter'

describe('ThingsVis tenant device selector', () => {
  it('uses list filters for all devices and ungrouped devices', () => {
    expect(editorDeviceGroupFilter('__all__')).toEqual({})
    expect(editorDeviceGroupFilter('__ungrouped__')).toEqual({ group_scope: 'ungrouped' })
  })
  it('keeps a real group scoped, including an empty group', () => {
    expect(editorDeviceGroupFilter('plant-1')).toEqual({ group_id: 'plant-1' })
  })
})
