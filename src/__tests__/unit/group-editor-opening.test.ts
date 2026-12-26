import { defineComponent, h, nextTick, ref } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import GroupEditor from '@tp/device-foundation/group-management/GroupEditor.vue'
import { provideGroupManagement, type GroupManagementHost } from '@tp/device-foundation/group-management/context'

// Control the end of the enter transition and the tree response independently.
const modal = defineComponent({
  name: 'TestModal',
  props: ['show'],
  emits: ['after-enter', 'update:show'],
  template: '<section v-if="show"><slot /></section>'
})
const slot = { template: '<div><slot /></div>' }
const input = {
  props: ['value', 'disabled'],
  template: '<input :value="value" :disabled="disabled" @input="$emit(\'update:value\', $event.target.value)" />'
}

function renderEditor(parent = '', edit = false) {
  let finishTree!: () => void
  const tree = vi.fn(
    () =>
      new Promise(resolve => {
        finishTree = () => resolve({ nodes: [] })
      })
  )
  const create = vi.fn().mockResolvedValue({})
  const get = vi.fn().mockResolvedValue({ group: { id: 'g', name: '已有分组', parentId: null }, etag: '1' })
  const host = {
    useAuthStore: () => ({ userInfo: { roles: ['TENANT_ADMIN'] } }),
    deviceGroupNative: { tree, get, create },
    createDeviceGroupOperationKey: () => 'key',
    $t: (key: string) => key
  } as unknown as GroupManagementHost
  const editor = ref<{ showModal: boolean }>()
  const root = defineComponent({
    setup() {
      provideGroupManagement(host)
      return () =>
        h(GroupEditor, {
          ref: editor,
          isEdit: edit,
          refreshData: vi.fn(),
          editData: { id: 'g', parent_id: parent, name: '', description: '' }
        })
    }
  })
  const wrapper = mount(root, {
    global: {
      mocks: { getPlatform: () => false },
      stubs: {
        Modal: modal,
        Card: slot,
        Form: { ...slot, methods: { validate: vi.fn() } },
        FormItem: slot,
        TreeSelect: true,
        Input: input,
        Button: { template: '<button><slot /></button>' }
      }
    }
  })
  return {
    wrapper,
    create,
    tree,
    open: async () => {
      editor.value!.showModal = true
      await nextTick()
    },
    entered: async () => {
      wrapper.getComponent(modal).vm.$emit('after-enter')
      await nextTick()
    },
    loaded: async () => {
      finishTree()
      await flushPromises()
    }
  }
}

describe('opening the group editor', () => {
  it.each(['', 'parent-1'])('keeps fast input through transition and tree load, parent %s', async parent => {
    const { wrapper, create, tree, open, entered, loaded } = renderEditor(parent)
    try {
      await open()
      const [name, description] = wrapper.findAll('input')
      expect(name.element.disabled).toBe(false)
      await name.setValue('一车间')
      await description.setValue('北侧')
      await entered()
      await loaded()
      expect(tree).toHaveBeenCalledTimes(1)
      expect(name.element.value).toBe('一车间')
      expect(description.element.value).toBe('北侧')
      await wrapper.findAll('button')[1].trigger('click')
      await flushPromises()
      expect(create).toHaveBeenCalledWith(
        { name: '一车间', description: '北侧', parentId: parent || null, sortOrder: 0 },
        'key'
      )
    } finally {
      wrapper.unmount()
    }
  })

  it('starts with a clean draft when the dialog is dismissed and reopened', async () => {
    const { wrapper, open, entered, loaded } = renderEditor()
    try {
      await open()
      await entered()
      await loaded()
      await wrapper.get('input').setValue('不保存')
      wrapper.getComponent(modal).vm.$emit('update:show', false)
      await nextTick()
      await open()
      expect(wrapper.get('input').element.value).toBe('')
    } finally {
      wrapper.unmount()
    }
  })

  it('prevents edits until the current version is loaded', async () => {
    const { wrapper, open, entered, loaded } = renderEditor('', true)
    try {
      await open()
      expect(wrapper.get('input').element.disabled).toBe(true)
      await entered()
      await loaded()
      expect(wrapper.get('input').element.value).toBe('已有分组')
      expect(wrapper.get('input').element.disabled).toBe(false)
    } finally {
      wrapper.unmount()
    }
  })
})
