import { mount } from '@vue/test-utils'
import { reactive, nextTick } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import { NCascader, NInput, NSelect, NFormItem } from 'naive-ui'
import AutomationFields from '@/views/automation/modules/automation-fields.vue'
import AlarmFields from '@/views/automation/modules/alarm-trigger-fields.vue'
import ConditionRow from '@/views/automation/modules/condition-row.vue'
import { newAlarmTrigger } from '@/utils/automation/device-alarm'
vi.mock('@/locales', () => ({ $t: (key: string) => key }))

describe('condition row', () => {
  it.each(['触发', '恢复'])('preserves alarm format for %s', async (title) => {
    const trigger = reactive(newAlarmTrigger())
    const c = trigger.groups[0].conditions[0]
    const wrapper = mount(AlarmFields, { props: { trigger, title, deviceNames: {}, fields: [] } })
    const row = wrapper.getComponent(ConditionRow)
    row.getComponent(NSelect).vm.$emit('update:value', 'between')
    await nextTick()
    const inputs = row.findAllComponents(NInput)
    inputs.at(-2)!.vm.$emit('update:value', '20')
    await nextTick()
    inputs.at(-1)!.vm.$emit('update:value', '35')
    expect(c.value).toBe('20-35')
    row.getComponent(NCascader).vm.$emit('update:value', 'status/online')
    await nextTick()
    expect(c).toMatchObject({ signal: 'status', key: 'online', operator: '=', value: 'true' })
    expect(row.findAllComponents(NSelect)).toHaveLength(2)
    wrapper.unmount()
  })
  it.each([
    ['-10', '-2'],
    ['1e-3', '2e+2']
  ])('round trips %s to %s', async (min, max) => {
    const trigger = reactive(newAlarmTrigger())
    const c = trigger.groups[0].conditions[0]
    Object.assign(c, { operator: 'between', value: min + '-' + max })
    const wrapper = mount(AlarmFields, { props: { trigger, title: '恢复', deviceNames: {}, fields: [] } })
    const inputs = wrapper.getComponent(ConditionRow).findAllComponents(NInput).slice(-2)
    expect(inputs.map((i) => i.props('value'))).toEqual([min, max])
    expect(c.value).toBe(min + '-' + max)
    inputs[0].vm.$emit('update:value', '-7')
    await nextTick()
    expect(c.value).toBe('-7-' + max)
    inputs[0].vm.$emit('update:value', min)
    inputs[1].vm.$emit('update:value', '8')
    expect(c.value).toBe(min + '-8')
    wrapper.unmount()
  })
  it('keeps scene form paths and passes the complete metric path', () => {
    const row = mount(ConditionRow, {
      props: { path: 'ifGroups[0][1]', operator: 'between', metrics: [], operators: [], choices: [], compare: true }
    })
    expect(row.findAllComponents(NFormItem).map((i) => i.props('path'))).toEqual(
      ['trigger_param', 'trigger_operator', 'minValue', 'maxValue'].map((k) => 'ifGroups[0][1].' + k)
    )
    const nodes = [{ value: 'attributes' }, { key: 'power' }]
    row.getComponent(NCascader).vm.$emit('update:value', 'power', nodes[1], nodes)
    expect(row.emitted('select')).toEqual([[nodes]])
    row.unmount()
  })
})

describe('shared automation form', () => {
  it('omits the condition editor for an action owned by a scene', () => {
    const wrapper = mount(AutomationFields, {
      props: { placeholder: '规则名称', hideConditions: true },
      slots: { conditions: 'conditions', default: 'actions' }
    })
    expect(wrapper.text()).not.toContain('conditions')
    expect(wrapper.text()).toContain('actions')
    wrapper.unmount()
  })

  it.each(['触发', '恢复'])(
    'adds and removes independent %s conditions and groups with a locked source',
    async (title) => {
      const trigger = reactive(newAlarmTrigger())
      const wrapper = mount(AlarmFields, {
        props: { trigger, title, deviceNames: {}, fields: [], scopeText: '水文站模板', templateScope: true }
      })
      const click = (key: string) =>
        wrapper
          .findAll('button')
          .find((b) => b.text() === 'generate.' + key)!
          .trigger('click')
      await click('add-condition')
      await click('add-group')
      expect(trigger.groups.map((g) => g.conditions.length)).toEqual([2, 1])
      expect(wrapper.findAll('.source').filter((i) => i.text() === '水文站模板')).toHaveLength(3)
      expect(wrapper.text().includes('满足以下任意一组条件即可恢复')).toBe(title === '恢复')
      await click('delete-condition')
      await click('delete-group')
      expect(trigger).toEqual(newAlarmTrigger())
      wrapper.unmount()
    }
  )
})
