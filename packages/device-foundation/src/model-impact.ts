export type ModelVersion = { modelId: string; publishedRevision: number } | null
export type ModelImpact = {
  templateName: string
  before: ModelVersion
  after: ModelVersion
  deviceCount: number
  devices: { id: string; displayName: string }[]
}

export function modelBindingChanged(before: ModelVersion, after: ModelVersion): boolean {
  return before?.modelId !== after?.modelId || before?.publishedRevision !== after?.publishedRevision
}

/** The references endpoint reports currently bound devices, not runtime application. */
export async function readModelImpact(
  templateName: string,
  before: ModelVersion,
  after: ModelVersion,
  read: () => Promise<{ total: number; items: { kind: string; id: string; displayName: string }[] }>
): Promise<ModelImpact> {
  const page = await read()
  if (!Number.isSafeInteger(page.total) || page.total < 0 || page.items.some(item => item.kind !== 'device')) {
    throw new Error('无法确认模板绑定设备范围，请重新读取后再保存。')
  }
  return { templateName, before, after, deviceCount: page.total, devices: page.items }
}
