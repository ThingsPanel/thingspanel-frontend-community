import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import AutomationFooter from '@/views/automation/modules/automation-footer.vue'

describe('新建和编辑的保存操作', () => {
  function render(editing = false, saving = false) {
    const events: (boolean | string)[] = []
    const wrapper = mount(AutomationFooter, {
      props: {
        enabled: false, subject: '规则', saveLabel: '保存修改', editing, saving,
        onEnabled: (value: boolean) => events.push(value),
        onSave: () => events.push('save')
      }
    })
    return { events, buttons: wrapper.findAll('button') }
  }
  it('新建时先选择启停，再提交', async () => {
    const { buttons, events } = render()
    expect(buttons.map(b => b.text())).toEqual(['保存为停用', '保存并启用'])
    for (const b of buttons) await b.trigger('click')
    expect(events).toEqual([false, 'save', true, 'save'])
  })
  it('编辑不改变启停状态', async () => {
    const { buttons, events } = render(true)
    expect(buttons).toHaveLength(1)
    await buttons[0].trigger('click')
    expect(events).toEqual(['save'])
  })
  it('保存中禁止重复提交', async () => {
    const { buttons, events } = render(false, true)
    for (const b of buttons) await b.trigger('click')
    expect(events).toEqual([])
  })
})
