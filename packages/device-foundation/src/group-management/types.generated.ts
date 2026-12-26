export interface components {
  schemas: {
    CreateDeviceGroup: {
      name: string
      description?: string | null
      parentId?: components['schemas']['Id'] | null
      /** @default 0 */
      sortOrder: number
    }
    /** @description 层级变更必须使用 move，禁止经PATCH修改parentId。 */
    CustomFieldValues: {
      [key: string]: string | number | boolean | null
    }
    /** @description 无模板的正式接入配置和外部身份；实例在access.serviceInstanceId，逐设备参数在上层deviceParameters。provider/instance/namespace/externalId唯一性由正式runtime与metadata一致验证。 */
    Device: {
      id: components['schemas']['Id']
      tenantId: components['schemas']['Id']
      createdAt: components['schemas']['Timestamp']
      updatedAt: components['schemas']['Timestamp']
      createdBy: string
      updatedBy: string
      resourceVersion: components['schemas']['Version']
      name: string
      deviceNumber: components['schemas']['DeviceNumber']
      deviceKind: components['schemas']['DeviceKind']
      productId: components['schemas']['Id'] | null
      description: string | null
      labels: components['schemas']['Labels']
      location: components['schemas']['Location'] | null
      templateId: components['schemas']['Id'] | null
      modelBinding: components['schemas']['ThingModelBinding'] | null
      /** @enum {string} */
      administrativeState: 'enabled' | 'disabled'
      /** @enum {string} */
      activationState: 'inactive' | 'active'
      activatedAt: components['schemas']['Timestamp'] | null
      gatewayId: components['schemas']['Id'] | null
      runtimeRef: components['schemas']['RuntimeRef'] | null
      runtimeSummary?: components['schemas']['DeviceRuntimeSummary']
      alarmSummary?: components['schemas']['DeviceAlarmSummary']
      tags: string[]
      customFields: components['schemas']['CustomFieldValues']
      batchNumber: string | null
    }
    /** @description 登记设备；deviceNumber省略时由服务端使用新设备ID，用户提供的合法编号原样保留；产品、模板和模型可空，产品默认模板仅建议，客户端须显式选择templateId。缺省管理状态enabled，首次激活尚未确认时inactive；UI标准创建流程需完成provider要求的凭据和激活用例后才展示已可接入。合法未绑定子设备/网关可登记；若提供gatewayId则subdeviceAddress必须同时提供，同租户且无环。存量激活状态迁移保留。 templateId与directAccess不能同时非null；无模板且未配置接入可保存为未激活；initialGroupIds显式数组优先，[]表示不归组；省略时本tenant恰好一个根组且主体有成员写权限则默认加入，否则无组。改变该默认行为才需D-PRODUCT-004批准。 */
    DeviceAlarmSummary: {
      /** @enum {string} */
      state: 'active' | 'none' | 'unknown'
      activeCount: number | null
      observedAt: components['schemas']['Timestamp'] | null
      available: boolean
    }
    /** @description 无 online 或 telemetry 写字段。templateId指向模板当前配置；模型和网关关系用专门用例维护；modelBinding只读且固定ThingModel版本，不能与模板事实重复写。 */
    DeviceGroup: {
      id: components['schemas']['Id']
      tenantId: components['schemas']['Id']
      createdAt: components['schemas']['Timestamp']
      updatedAt: components['schemas']['Timestamp']
      createdBy: string
      updatedBy: string
      resourceVersion: components['schemas']['Version']
      name: string
      description: string | null
      parentId: components['schemas']['Id'] | null
      sortOrder: number
      directDeviceCount: number
      descendantDeviceCount: number
      /** @description 本组与全部后代组的设备ID去重数量，与includeDescendants=true的设备列表使用同一授权范围。 */
      subtreeDeviceCount: number
      path: {
        id: components['schemas']['Id']
        name: string
      }[]
      pathComplete: boolean
      activeAlarmCount: number | null
      alarmsObservedAt: components['schemas']['Timestamp'] | null
    }
    /** @description 根分组 parentId=null；同父级名称唯一。 */
    DeviceKind: 'standalone' | 'gateway' | 'subdevice'
    /** @enum {string} */
    DeviceNumber: string
    /** @description 模板当前配置中的值；每个期望配置generation携带当次使用的配置快照。runtime按priority及id稳定排序执行，禁止越租户topic目标。dataIdentifier引用同版本模型，缺失时规则失败而非绑定latest。 dataKind/dataIdentifier必须同时null或同时非null；字段引用键=(kind,identifier)，同名异kind不得混淆。 */
    DevicePage: {
      items: components['schemas']['Device'][]
      page: number
      pageSize: number
      total: number
    }
    DeviceRuntimeSummary: {
      /** @enum {string} */
      connectivity: 'online' | 'offline' | 'unknown'
      observedAt: components['schemas']['Timestamp'] | null
      /** @description Authoritative server telemetry reception time, not device update time. */
      lastTelemetryAt: components['schemas']['Timestamp'] | null
      available: boolean
    }
    /** @description List and subdevice reads only; unavailable alarms are not none. */
    GroupMember: {
      device: components['schemas']['Device']
      directMembership: boolean
      matchedGroupIds: components['schemas']['Id'][]
    }
    /** @description 所有成员须逐一通过同租户及资源权限；批内一个失败则全部拒绝。重复添加无重复行；不存在的移除仍保持最终无成员。 */
    GroupMemberPage: {
      items: components['schemas']['GroupMember'][]
      page: number
      pageSize: number
      total: number
    }
    GroupTree: {
      nodes: components['schemas']['GroupTreeNode'][]
      truncated: boolean
    }
    /** @description 导入前重新授权并复核源文件与校验结果没有变化；提交只接受无错误的校验作业。 */
    GroupTreeNode: {
      group: components['schemas']['DeviceGroup']
      children: components['schemas']['GroupTreeNode'][]
      hasMoreChildren: boolean
    }
    /** @description maxDepth不足时显式 truncated/hasMoreChildren，不静默丢节点。真实最大深度32。 */
    Id: string
    /**
     * Format: date-time
     * @description RFC 3339 时间；响应统一 UTC Z，毫秒精度。
     */
    Labels: {
      [key: string]: string
    }
    /** @description 坐标同时存在或同时null；允许仅地址文字，保存旧位置文字不伪造经纬度。 */
    Location: {
      latitude: number | null
      longitude: number | null
      address: string | null
    }
    /** @description 同一tenant/model/published revision/snapshot；语义snapshotDigest与resourcesDigest分别验证。资源摘要来自既有thingmodel publication，不在metadata重新计算影子模型。 */
    MoveDeviceGroup: {
      parentId: components['schemas']['Id'] | null
      expectedResourceVersion: components['schemas']['Version']
    }
    /** @description 同一设备只出现一次；matchedGroupIds仅当前主体可见组；直接/子树成员标识与includeDescendants一致。 */
    NativeThingModelRevision: number
    /** @description 资源 revision；初始未修改资源是 0，0 与缺少 expectedRevision 不同。 */
    RuntimeRef: {
      providerId: components['schemas']['Id']
      namespace: string
      externalId: string
      serviceInstanceId: string | null
    }
    SetGroupMembers: {
      deviceIds: components['schemas']['Id'][]
      expectedGroupVersion: components['schemas']['Version']
    }
    ThingModelBinding: {
      modelId: components['schemas']['Id']
      snapshotId: components['schemas']['Id']
      publishedRevision: components['schemas']['NativeThingModelRevision']
      /** @description 物模型语义checksum，不包含Web/App资源。 */
      snapshotDigest: string
      resourcesDigest: string
    }
    /** @description 写入选择器；服务端读回快照并验证，生成完整 ThingModelBinding。 */
    Timestamp: string
    UpdateDeviceGroup: {
      name?: string
      description?: string | null
      sortOrder?: number
    }
    Version: number

  }
}
