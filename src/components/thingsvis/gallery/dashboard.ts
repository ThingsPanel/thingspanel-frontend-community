import { fixedFrames } from './fixed'
import { parts, widgets, themes } from './catalog'
import { sampleProps, type GalleryMedia } from './samples'

export type GalleryLayout = 'grid' | 'fixed'
type Rect = { x: number; y: number; w: number; h: number }
interface Node {
  id: string
  name: string
  type: string
  props: Record<string, unknown>
  position: { x: number; y: number }
  size: { width: number; height: number }
  baseStyle: {
    opacity: number
    stylePreset: 'standard'
    card: { enabled: boolean; appearance: 'auto'; title?: string; titleFontSize: number; showSubtitle: boolean }
  }
  grid?: Rect & { layouts: { mobile: Rect; tablet: Rect } }
}

// The fixed artboard and responsive grid share row order but persist different coordinates.
export const galleryWidth = 1744
const padding = 38
const order = [
  14, 16, 15, 17, 6, 18, 8, 9, 10, 19, 20, 21, 23, 22, 24, 5, 34, 35, 36, 37, 38, 39, 40, 42, 25, 26, 27, 28, 29, 12, 7,
  13, 1, 2, 4, 30, 31, 32, 33, 3, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52
]
const gap = 14
const pitch = 24
const cols = 24
const cell = (galleryWidth - 2 * padding + gap) / cols

export function buildGalleryDashboard(mode: GalleryLayout, theme: string, media: GalleryMedia) {
  const nodes: Node[] = []
  let y = 0,
    mobileY = 0,
    tabletY = 0,
    section = 0
  const themeNames = Object.fromEntries(themes.map(t => [t.id, t.name]))
  function add(
    name: string,
    type: string,
    props: Record<string, unknown>,
    r: Rect,
    tablet: Rect,
    frame: string,
    cardTitle?: string
  ) {
    const node: Node = {
      id: 'gallery-' + mode + '-' + String(nodes.length + 1).padStart(2, '0'),
      name,
      type,
      props,
      position: { x: padding + Math.round(r.x * cell), y: padding + r.y * pitch },
      size: { width: Math.round((r.x + r.w) * cell) - Math.round(r.x * cell) - gap, height: r.h * pitch - gap },
      baseStyle: {
        opacity: 1,
        stylePreset: 'standard',
        card: { enabled: !!cardTitle, appearance: 'auto', title: cardTitle, titleFontSize: 16, showSubtitle: false }
      }
    }
    if (mode === 'fixed') {
      const [x, y, width, height] = fixedFrames[frame]
      node.position = { x, y }
      node.size = { width, height }
    } else {
      const mobileH =
        frame === 'palette'
          ? 5
          : r.h + (['basic/table', 'basic/paged-table', 'interaction/quick-entry-list'].includes(type) ? 1 : 0)
      node.grid = { ...r, layouts: { mobile: { x: 0, y: mobileY, w: cols, h: mobileH }, tablet } }
      mobileY += mobileH
    }
    nodes.push(node)
  }
  function caption(frame: string, name: string, h: number, annotation: Record<string, unknown>, fontSize = 20) {
    add(
      name,
      'basic/text',
      {
        text: name,
        fontSize,
        resizeMode: 'fixed',
        textAlign: 'left',
        verticalAlign: 'middle',
        fitWidth: true,
        fontWeight: '600',
        annotation
      },
      { x: 0, y, w: cols, h },
      { x: 0, y: tabletY, w: cols, h },
      frame
    )
    y += h
    tabletY += h
  }
  function heading(count: number) {
    const name = parts[section++]
    caption('section' + section, name, 2, {
      kind: 'section',
      prefix: String(section).padStart(2, '0'),
      suffix: count + ' 项'
    })
  }
  // The optional columns describe items spanning two desktop rows.
  function row(keys: number[], widths: number[], height: number, offset = 0, span: number[] = []) {
    let x = offset
    keys.forEach((key, i) => {
      const widget = widgets[key]
      const w = widths[i],
        h = span.includes(key) ? height * 2 : height
      const pairHeight = span.includes(keys[i - (i % 2)]) || span.includes(keys[i - (i % 2) + 1]) ? height * 2 : height
      const tablet = { x: (i % 2) * 12, y: tabletY, w: i === keys.length - 1 && i % 2 === 0 ? 24 : 12, h: pairHeight }
      const props = { ...sampleProps(key, media), cardIndex: String(order.indexOf(key) + 1).padStart(2, '0') }
      add(widget.name, widget.id, props, { x, y, w, h }, tablet, String(key), widget.name)
      x += w
      if (i % 2 || i === keys.length - 1) tabletY += pairHeight
    })
    y += height
  }
  caption(
    'headline',
    '组件样式总览',
    3,
    { kind: 'headline', prefix: 'ThingsVis', suffix: 'Home Assistant 辅助色 · 送审　／　50 个组件', themeNames },
    26
  )
  caption(
    'palette',
    '主题配色',
    4,
    {
      kind: 'palette',
      swatches: [
        ['主色', 'primary'],
        ['画布', 'bg'],
        ['卡片', 'surface'],
        ['正文', 'text-primary'],
        ['系列一', 'series-1'],
        ['在线', 'status-online'],
        ['离线', 'status-offline'],
        ['维护', 'status-maintenance'],
        ['告警', 'status-warning'],
        ['严重', 'status-critical']
      ]
    },
    14
  )
  heading(6)
  row([14, 16, 15, 17, 6, 18], [4, 6, 4, 4, 4, 2], 10)
  heading(4)
  row([8, 9, 10, 19], [5, 6, 7, 6], 15)
  heading(6)
  row([20, 21, 23], [7, 7, 10], 13)
  row([22, 24, 5], [8, 7, 9], 12)
  heading(8)
  row([34, 35, 36, 37, 42], [3, 4, 4, 7, 6], 7, 0, [42])
  row([38, 39, 40], [6, 6, 6], 7)
  heading(5)
  row([25, 26, 27, 28, 29], [4, 5, 5, 5, 5], 12)
  heading(11)
  row([12, 7, 13, 1, 2, 4], [5, 4, 3, 4, 4, 4], 8)
  row([30, 31, 32, 33, 3], [5, 5, 5, 5, 4], 7)
  heading(10)
  row([43, 44, 45, 46, 47, 52], [6, 3, 3, 3, 3, 6], 8, 0, [43, 52])
  row([48, 49, 50, 51], [3, 3, 3, 3], 8, 6)
  caption(
    'lower',
    'ThingsVis　 /　50 个组件　 ·　示例数据',
    2,
    { kind: 'footer', suffix: '主题效果为设计预览　 ·　历史曲线可选时间范围' },
    13
  )
  const height = mode === 'fixed' ? 3139 : y * pitch - gap + padding * 2
  return {
    canvasConfig: {
      mode,
      width: galleryWidth,
      height,
      theme,
      background: { color: 'transparent' },
      previewAlignY: 'top',
      ...(mode === 'grid'
        ? {
            gridCols: cols,
            gridRowHeight: pitch - gap,
            gridGap: gap,
            padding,
            responsive: true,
            fullWidthPreview: true
          }
        : { scaleMode: 'fit-width' })
    },
    nodes,
    dataSources: [],
    variables: []
  }
}
