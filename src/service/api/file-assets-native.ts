import { nativeHttpOptions } from '@tp/device-management/metadata-http'
import { localStg } from '@/utils/storage'
import { createFileAssetsNativeClient } from './file-assets-native-transport'

/** Native file assets; credentials continue to use the Community auth store. */
export const fileAssetsNative = createFileAssetsNativeClient(nativeHttpOptions(localStg))

export {
  createFileAssetOperationKey,
  createFileAssetsNativeClient,
  FileAssetNativeError
} from './file-assets-native-transport'
export type {
  FileAsset,
  FileAssetIdempotencyKey,
  FileAssetNativeErrorBody,
  FileAssetUpload,
  FileAssetsNativeClient,
  FileAssetsNativeOptions
} from './file-assets-native-transport'
