import type { NativeModelProfile, ResourcesDocument } from './types'

export const EMPTY_NATIVE_PROFILE: NativeModelProfile = {
  author: '',
  tags: [],
  cover: '',
  version: '',
  brand: '',
  modelNumber: ''
}

export const EMPTY_NATIVE_RESOURCES: ResourcesDocument = {
  profile: { ...EMPTY_NATIVE_PROFILE, tags: [] },
  webChartConfig: null,
  appChartConfig: null
}

/** Compare JSON payloads independently of object-key order while preserving array order. */
export function stableFingerprint(value: unknown): string {
  const sortObjectKeys = (current: unknown): unknown => {
    if (Array.isArray(current)) return current.map(sortObjectKeys)
    if (current !== null && typeof current === 'object') {
      return Object.fromEntries(
        Object.keys(current).sort().map(key => [key, sortObjectKeys((current as Record<string, unknown>)[key])])
      )
    }
    return current
  }

  return JSON.stringify(sortObjectKeys(value)) ?? 'undefined'
}

export function normalizeNativeProfile(value: Partial<NativeModelProfile> | null | undefined): NativeModelProfile {
  return {
    author: typeof value?.author === 'string' ? value.author : '',
    tags: Array.isArray(value?.tags) ? value.tags.filter((tag): tag is string => typeof tag === 'string') : [],
    cover: typeof value?.cover === 'string' ? value.cover : '',
    version: typeof value?.version === 'string' ? value.version : '',
    brand: typeof value?.brand === 'string' ? value.brand : '',
    modelNumber: typeof value?.modelNumber === 'string' ? value.modelNumber : ''
  }
}

export function normalizeResourcesDocument(value: Partial<ResourcesDocument> | null | undefined): ResourcesDocument {
  const asConfig = (config: unknown): Record<string, unknown> | null =>
    config && typeof config === 'object' && !Array.isArray(config) ? config as Record<string, unknown> : null
  return {
    profile: normalizeNativeProfile(value?.profile),
    webChartConfig: asConfig(value?.webChartConfig),
    appChartConfig: asConfig(value?.appChartConfig)
  }
}
