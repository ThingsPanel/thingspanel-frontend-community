import { defineComponent, h } from 'vue'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { NAlert, NButton, NForm, NFormItem, NInput } from 'naive-ui'
import { afterEach, describe, expect, it, vi } from 'vitest'
import NativeModelDefinition from '@tp/device-foundation/model-editor/NativeModelDefinition.vue'
import type { ModelField } from '@/service/api/thingmodel-native-transport'

vi.mock('@/locales', () => ({ $t: (key: string) => key }))
vi.mock('naive-ui', async original => {
  const actual = await original<typeof import('naive-ui')>()
  const { defineComponent, h } = await import('vue')
  return { ...actual,
    NTabs: { name: 'NTabs', template: '<div><slot /></div>' },
    NTabPane: { template: '<div><slot /></div>' },
    NDataTable: defineComponent({ props: ['columns', 'data'], setup: props => () =>
      h('div', props.data.map((row: ModelField) => props.columns.at(-1).render(row))) }),
    NSelect: { name: 'NSelect', template: '<div />' },
    NInputNumber: { name: 'NInputNumber', template: '<div />' },
    NPopconfirm: { template: '<div />' }
  }
})
enableAutoUnmount(afterEach)

const telemetry: ModelField = {
  fieldID: 'f1',
  kind: 'TELEMETRY',
  identifier: 'shuzhi',
  nameI18n: { default: '数值', locales: { 'en-US': 'Value' } },
  valueType: { kind: 'STRING' },
  access: { read: true, write: false, observe: true }
}

function renderEditor(fields: ModelField[] = []) {
  const wrapper = mount(NativeModelDefinition, {
    props: { model: { name: '测试模型', fields } },
    global: {
      components: { NAlert, NButton, NForm, NFormItem, NInput },
      stubs: {
        ModelModal: { props: ['show'], template: '<div v-if="show"><slot /><slot name="footer" /></div>' },
        NTabs: { name: 'NTabs', template: '<div><slot /></div>' },
        NTabPane: { template: '<div><slot /></div>' },
        NDataTable: defineComponent({
          props: ['columns', 'data'],
          setup: props => () =>
            h(
              'div',
              props.data.map((row: ModelField) => props.columns.at(-1).render(row))
            )
        }),
        NSelect: { name: 'NSelect', template: '<div />' },
        NInputNumber: { name: 'NInputNumber', template: '<div />' },
        NPopconfirm: true
      }
    }
  })
  async function click(text: string) {
    const button = wrapper.findAll('button').find(item => item.text() === text)
    if (!button) throw new Error(`找不到按钮 ${text}`)
    await button.trigger('click')
    await flushPromises()
  }
  const input = (label: string) => wrapper.get(`input[aria-label="${label}"]`)
  const errors = () => wrapper.findAll('.n-form-item-feedback--error').map(item => item.text())
  return { wrapper, click, input, errors }
}

describe('物模型字段编辑', () => {
  it('回填遥测名称，清空时在输入框下提示，补全后保留标识符和多语言信息', async () => {
    const { wrapper, click, input, errors } = renderEditor([telemetry])
    await click('编辑')
    expect((input('名称').element as HTMLInputElement).value).toBe('数值')
    await input('名称').setValue('')
    await click('保存字段')
    expect(wrapper.emitted('save')).toBeUndefined()
    expect(wrapper.text()).not.toContain('Cannot map')
    expect(errors()).toEqual(['请输入名称'])
    expect((input('标识符').element as HTMLInputElement).value).toBe('shuzhi')
    await input('名称').setValue('测量值')
    await flushPromises()
    expect(errors()).toEqual([])
    await click('保存字段')
    expect(wrapper.emitted('save')?.[0][0]).toEqual({
      name: '测试模型',
      fields: [{ ...telemetry, nameI18n: { ...telemetry.nameI18n, default: '测量值' } }]
    })
  })

  it('新增时拒绝纯空白名称和标识符，取消后重新打开不残留提示', async () => {
    const { wrapper, click, input, errors } = renderEditor()
    await click('新增遥测')
    await input('名称').setValue('  ')
    await input('标识符').setValue('　')
    await click('保存字段')
    expect(wrapper.emitted('save')).toBeUndefined()
    expect(errors()).toEqual(['请输入名称', '请输入标识符'])
    await click('取消')
    await click('新增遥测')
    expect(errors()).toEqual([])
  })

  it('提示命令参数的必填项，补全后允许保存', async () => {
    const { wrapper, click, input, errors } = renderEditor()
    wrapper.getComponent({ name: 'NTabs' }).vm.$emit('update:value', 'COMMAND')
    await click('新增命令')
    await input('名称').setValue('设置')
    await input('标识符').setValue('set')
    await click('添加参数')
    await click('保存字段')
    expect(wrapper.emitted('save')).toBeUndefined()
    expect(errors()).toEqual(['请输入参数名称', '请输入参数标识符'])
    await input('参数名称').setValue('模式')
    await input('参数标识符').setValue('mode')
    await click('保存字段')
    expect(wrapper.emitted('save')).toHaveLength(1)
  })

  it('枚举缺项和数值范围错误只展示可操作的中文提示', async () => {
    const { wrapper, click } = renderEditor([telemetry])
    await click('编辑')
    const type = wrapper.getComponent({ name: 'NSelect' })
    type.vm.$emit('update:value', 'Enum')
    await click('保存字段')
    expect(wrapper.get('.error').text()).toBe('请至少添加一个枚举值')
    type.vm.$emit('update:value', 'Number')
    await flushPromises()
    const [min, max] = wrapper.findAllComponents({ name: 'NInputNumber' })
    min.vm.$emit('update:value', 2)
    max.vm.$emit('update:value', 1)
    await click('保存字段')
    expect(wrapper.get('.error').text()).toBe('最小值不能大于最大值')
    expect(wrapper.emitted('save')).toBeUndefined()
  })
})
