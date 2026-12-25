import { describe, it, expect } from 'vitest'
import { themes, widgets } from '@/components/thingsvis/gallery/catalog'
import { buildGalleryDashboard } from '@/components/thingsvis/gallery/dashboard'

const media = { park: 'park', gate: 'gate', model: 'model' }
const examples = Object.values(widgets).map(w => w.id)

describe('ThingsVis gallery template', () => {
  it.each(['fixed', 'grid'] as const)('%s includes each editable example once', mode => {
    const { nodes, canvasConfig } = buildGalleryDashboard(mode, 'violet', media)
    const cards = nodes.filter(n => n.baseStyle.card.enabled)
    expect(canvasConfig.mode).toBe(mode)
    expect(cards).toHaveLength(50)
    expect(cards.map(n => n.type).sort()).toEqual([...examples].sort())
    expect(new Set(nodes.map(n => n.id)).size).toBe(nodes.length)
    for (const n of nodes) {
      expect(n.position.x + n.size.width).toBeLessThanOrEqual(canvasConfig.width)
      expect(n.position.y + n.size.height).toBeLessThanOrEqual(canvasConfig.height)
      expect(!!n.grid).toBe(mode === 'grid')
    }
    expect(cards.find(n => n.type === 'chart/realtime-history-curve')?.props).toMatchObject({
      config: { data: { timeRange: 'last_1h' } }
    })
  })
  it.each(['desktop', 'tablet', 'mobile'] as const)('%s reflows without collisions', device => {
    const { nodes } = buildGalleryDashboard('grid', 'violet', media)
    const cells = nodes.map(n => (device === 'desktop' ? n.grid! : n.grid!.layouts[device]))
    cells.forEach((a, index) => {
      expect(a.x + a.w).toBeLessThanOrEqual(24)
      if (device === 'mobile') expect(a.w).toBe(24)
      expect(
        cells.slice(index + 1).some(b => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h)
      ).toBe(false)
    })
  })
  it('stores the chosen theme at canvas level', () => {
    for (const { id } of themes) expect(buildGalleryDashboard('grid', id, media).canvasConfig.theme).toBe(id)
  })
})
