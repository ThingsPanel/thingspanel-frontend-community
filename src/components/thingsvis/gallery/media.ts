import park from './assets/park.webp?inline'
import gate from './assets/gate.webp?inline'
import model from './assets/model.webp?inline'
import type { GalleryMedia } from './samples'

// Embed small WebP covers so a board copied to another host remains usable.
async function embed(url: string): Promise<string> {
  if (url.startsWith('data:')) return url
  const response = await fetch(url)
  if (!response.ok) throw new Error('示例封面加载失败')
  const blob = await response.blob()
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}
export async function loadGalleryMedia(): Promise<GalleryMedia> {
  const [parkCover, gateCover, modelCover] = await Promise.all([park, gate, model].map(embed))
  return { park: parkCover, gate: gateCover, model: modelCover }
}
