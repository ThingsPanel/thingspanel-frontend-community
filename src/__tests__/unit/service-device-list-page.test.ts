import { flushPromises, mount } from '@vue/test-utils'
import naive from 'naive-ui'
import { describe, expect, it, vi } from 'vitest'
import ServiceDeviceList from '@/views/device/manage/modules/service-device-list.vue'

const { list, push } = vi.hoisted(() => ({ list: vi.fn(), push: vi.fn() }))
vi.mock('@/service/api/device', () => ({ deviceList: list }))
vi.mock('vue-router', () => ({ useRouter: () => ({ push }) }))

describe('service devices in device management', () => {
  it('requests only the requested access point and opens the regular details route from the device name', async () => {
    list.mockResolvedValue({
      data: { total: 1, list: [{ id: 'id-1', access_way: 'B', name: 'Meter', device_number: 'dev-1', is_online: 1 }] }
    })
    const page = mount(ServiceDeviceList, {
      props: { accessId: 'installation-1', accessName: 'North' },
      global: { plugins: [naive] }
    })
    await flushPromises()
    expect(list).toHaveBeenCalledWith({ access_way: 'B', page: 1, page_size: 20, service_access_id: 'installation-1' })
    await page.get('[data-testid="service-device-name"]').trigger('click')
    expect(push).toHaveBeenCalledWith({
      path: '/device/details',
      query: { source: 'service', d_id: 'id-1', tab: 'telemetry' }
    })
    await page.setProps({ accessId: '', accessName: '' })
    await flushPromises()
    expect(list).toHaveBeenLastCalledWith({ access_way: 'B', page: 1, page_size: 20 })
    await page.get('input[placeholder="搜索设备名称或编号"]').setValue('meter')
    await page.get('input[placeholder="搜索设备名称或编号"]').trigger('keyup.enter')
    expect(list).toHaveBeenLastCalledWith({ access_way: 'B', page: 1, page_size: 20, search: 'meter' })
    page.unmount()
  })
})
