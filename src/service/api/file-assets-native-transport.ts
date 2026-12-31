import type { components, operations } from './generated/device-metadata/types'
import { createMetadataNativeRequester, type MetadataNativeHttpOptions } from './metadata-native-http'
import { createFileAssetsClient, type FileAssetsNativeClient } from '@tp/device-management/file-assets'

export { FileAssetNativeError, createFileAssetOperationKey } from '@tp/device-management/file-assets'
export type { FileAssetsNativeClient, FileAssetNativeErrorBody } from '@tp/device-management/file-assets'
export type FileAsset = components['schemas']['FileAsset']
export type FileAssetUpload = components['schemas']['FileAssetUpload']
export type FileAssetIdempotencyKey = operations['createFileAsset']['parameters']['header']['Idempotency-Key']
export type FileAssetsNativeOptions = MetadataNativeHttpOptions

export function createFileAssetsNativeClient(options: FileAssetsNativeOptions): FileAssetsNativeClient {
  return createFileAssetsClient(createMetadataNativeRequester({ ...options, resourceName: 'File asset' }))
}
