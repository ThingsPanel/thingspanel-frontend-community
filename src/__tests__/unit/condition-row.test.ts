import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { NCascader, NFormItem } from 'naive-ui'
import ConditionRow from '@/views/automation/modules/condition-row.vue'
vi.mock('@/locales', () => ({ $t: (key: string) => key }))

describe('condition row', () => {
  it('keeps scene form paths and passes the complete metric path', () => {
    const row = mount(ConditionRow, {
      props: { path: 'ifGroups[0][1]', operator: 'between', metrics: [], operators: [], choices: [], compare: true }
    })
    expect(row.findAllComponents(NFormItem).map(i => i.props('path'))).toEqual(
      ['trigger_param', 'trigger_operator', 'minValue', 'maxValue'].map(k => 'ifGroups[0][1].' + k)
    )
    const nodes = [{ value: 'attributes' }, { key: 'power' }]
    row.getComponent(NCascader).vm.$emit('update:value', 'power', nodes[1], nodes)
    expect(row.emitted('select')).toEqual([[nodes]])
    row.unmount()
  })
})
