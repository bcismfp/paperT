import { clamp, domain, initialCamera, normalize, projector, surfaceGrid, type Camera, type SpatialPoint, type Vec3 } from './geometry3d'
import { colorAt } from './colorDesign'

export type SpatialKind = 'scatter' | 'bar' | 'surface' | 'mesh'
export type SpatialStyle = { showGrid?: boolean; showLabels?: boolean }
export type SpatialShape =
  | { type: 'line'; x1: number; y1: number; x2: number; y2: number; color: string; weight: number }
  | { type: 'polygon'; points: Array<[number, number]>; fill: string; stroke: string; weight: number }
  | { type: 'circle'; x: number; y: number; r: number; fill: string; stroke: string; weight: number }
  | { type: 'text'; text: string; x: number; y: number; color: string; size: number; align: 'left' | 'center' | 'right' }
  | { type: 'rect'; x: number; y: number; width: number; height: number; fill: string }
  | { type: 'gradient'; x: number; y: number; width: number; height: number; colors: string[] }
export type SpatialScene = { shapes: SpatialShape[]; hits: Array<{ x: number; y: number; index: number }>; error: string; names: string[]; isSurface: boolean }
export type SpatialFigure = { width: number; height: number; error: string; shapes: SpatialShape[] }
export type SpatialCanvasContext = {
  beginPath: () => void
  moveTo: (x: number, y: number) => void
  lineTo: (x: number, y: number) => void
  closePath: () => void
  arc: (x: number, y: number, r: number, start: number, end: number) => void
  setStrokeStyle: (color: string) => void
  setFillStyle: (color: string) => void
  setLineWidth: (weight: number) => void
  setFontSize: (size: number) => void
  setTextAlign: (align: 'left' | 'center' | 'right') => void
  stroke: () => void
  fill: () => void
  fillText: (text: string, x: number, y: number) => void
  fillRect: (x: number, y: number, width: number, height: number) => void
}

export let spatialStandardViews = [
  { id: 'front', label: '正视', camera: { yaw: 0, pitch: 0, zoom: 1 } },
  { id: 'side', label: '侧视', camera: { yaw: -Math.PI / 2, pitch: 0, zoom: 1 } },
  { id: 'oblique', label: '斜视', camera: { ...initialCamera } },
]

let formatTick = (value: number) => Number(value.toPrecision(4)).toString()
let cachedSurfaceGrid: { data: SpatialPoint[]; seriesFilter: string | null; grid: ReturnType<typeof surfaceGrid> } | null = null

export function cameraCaption(camera: Camera) {
  return `水平 ${Math.round(camera.yaw * 180 / Math.PI)}° · 俯仰 ${Math.round(camera.pitch * 180 / Math.PI)}° · 缩放 ${Math.round(camera.zoom * 100)}%`
}

export function spatialKindOf(chartType: string, dimension?: string): SpatialKind | null {
  if (chartType === '3d-scatter') return 'scatter'
  if (chartType === '3d-surface') return 'surface'
  if (chartType === '3d-mesh') return 'mesh'
  if (chartType === 'bar' && dimension === '3d') return 'bar'
  return null
}

// 把当前相机下的三维图投影成二维图形。
export function buildSpatialScene(
  kind: SpatialKind,
  data: SpatialPoint[],
  width: number,
  height: number,
  camera: Camera,
  colors: string[],
  colorStops: string[],
  style: SpatialStyle,
  seriesFilter: string | null = null,
  selected: number | null = null,
  fontSize = 11,
) {
  let showGrid = style.showGrid !== false
  let showLabels = style.showLabels !== false
  let isSurface = kind === 'surface' || kind === 'mesh'
  let names = [...new Set(data.map(point => point.series ?? '数据'))]
  let visibleData = isSurface && seriesFilter ? data.filter(point => (point.series ?? '数据') === seriesFilter) : data
  let grid = null as ReturnType<typeof surfaceGrid> | null
  if (isSurface) {
    if (cachedSurfaceGrid && cachedSurfaceGrid.data === data && cachedSurfaceGrid.seriesFilter === seriesFilter) grid = cachedSurfaceGrid.grid
    else {
      grid = surfaceGrid(visibleData)
      cachedSurfaceGrid = { data, seriesFilter, grid }
    }
  }
  let error = grid?.error || (kind === 'scatter' && visibleData.some(point => !Number.isFinite(point.x) || !Number.isFinite(point.z)) ? '请选择三个有效的数值字段：X 横轴、Y 指标、Z 轴。' : '')
  let scene: SpatialScene = { shapes: [], hits: [], error, names, isSurface }
  if (!width || !height || error) return scene
  let project = projector(width, height, camera)
  let labels = [...new Set(visibleData.map(point => point.label))]
  let series = [...new Set(visibleData.map(point => point.series ?? '数据'))]
  let xDomain = domain(visibleData.map(point => point.x ?? 0))
  let yDomain = domain(visibleData.map(point => point.value), kind === 'bar')
  let zDomain = domain(visibleData.map(point => point.z ?? 0))
  let slot = (index: number, count: number) => -1 + (index + 0.5) * 2 / Math.max(count, 1)
  let position = (point: SpatialPoint): Vec3 => kind === 'bar'
    ? [slot(labels.indexOf(point.label), labels.length), normalize(point.value, yDomain), slot(series.indexOf(point.series ?? '数据'), series.length)]
    : isSurface ? [normalize(point.x!, xDomain), normalize(point.z!, zDomain), normalize(point.value, yDomain)]
      : [normalize(point.x!, xDomain), normalize(point.value, yDomain), normalize(point.z!, zDomain)]
  let color = (point: SpatialPoint) => colors[Math.max(0, names.indexOf(point.series ?? '数据')) % colors.length] ?? '#2563eb'
  let addLine = (a: Vec3, b: Vec3, stroke: string, weight = 1) => {
    let from = project(a)
    let to = project(b)
    scene.shapes.push({ type: 'line', x1: from.x, y1: from.y, x2: to.x, y2: to.y, color: stroke, weight })
  }
  let addText = (value: string, point: Vec3, fill: string, offset = 0) => {
    let p = project(point)
    scene.shapes.push({ type: 'text', text: value, x: clamp(p.x, 26, width - 26), y: clamp(p.y + offset, 16, height - 12), color: fill, size: fontSize, align: 'center' })
  }
  if (showGrid) {
    for (let tick = -1; tick <= 1; tick += 0.5) {
      addLine([tick, -1, -1], [tick, -1, 1], '#dce6f3')
      addLine([-1, -1, tick], [1, -1, tick], '#dce6f3')
      addLine([-1, tick, -1], [1, tick, -1], '#e8eef6')
    }
  }
  addLine([-1, -1, -1], [1, -1, -1], '#4c78c9', 2)
  addLine([-1, -1, -1], [-1, 1, -1], '#168a7d', 2)
  addLine([-1, -1, -1], [-1, -1, 1], '#9463c5', 2)
  type Face = { vertices: Vec3[]; fill: string; depth: number }
  let faces: Face[] = []
  let addFace = (vertices: Vec3[], fill: string) => faces.push({ vertices, fill, depth: vertices.reduce((sum, point) => sum + project(point).depth, 0) / vertices.length })
  if (kind === 'bar') {
    visibleData.forEach(point => {
      let [x, y, z] = position(point)
      let base = normalize(0, yDomain)
      let dx = 0.65 / Math.max(labels.length, 1)
      let dz = 0.65 / Math.max(series.length, 1)
      let bottom: Vec3[] = [[x - dx, base, z - dz], [x + dx, base, z - dz], [x + dx, base, z + dz], [x - dx, base, z + dz]]
      let top = bottom.map(([a, , c]) => [a, y, c] as Vec3)
      addFace(top, color(point))
      for (let i = 0; i < 4; i++) addFace([bottom[i], bottom[(i + 1) % 4], top[(i + 1) % 4], top[i]], color(point))
    })
  } else if (grid) {
    grid.cells.forEach(cell => {
      let averageZ = cell.reduce((sum, point) => sum + point.z!, 0) / cell.length
      let ratio = (averageZ - zDomain[0]) / Math.max(zDomain[1] - zDomain[0], 1e-8)
      addFace(cell.map(position), colorAt(colorStops, ratio))
    })
  }
  faces.sort((a, b) => a.depth - b.depth).forEach(face => {
    scene.shapes.push({
      type: 'polygon',
      points: face.vertices.map(point => {
        let p = project(point)
        return [p.x, p.y]
      }),
      fill: kind === 'mesh' ? '' : face.fill,
      stroke: kind === 'mesh' ? face.fill : '#ffffff88',
      weight: kind === 'mesh' ? 1.3 : 0.8,
    })
  })
  let projected = visibleData.map((point, index) => ({ point, index, ...project(position(point)) })).sort((a, b) => a.depth - b.depth)
  scene.hits = projected.map(({ x, y, index }) => ({ x, y, index }))
  projected.forEach(point => {
    if (kind !== 'scatter' && point.index !== selected) return
    scene.shapes.push({
      type: 'circle',
      x: point.x,
      y: point.y,
      r: point.index === selected ? 7 : 4,
      fill: color(point.point),
      stroke: '#ffffff',
      weight: 1.5,
    })
  })
  if (showLabels) {
    addText(kind === 'bar' ? '分类' : 'X', [1, -1, -1], '#3d65a9', 24)
    addText(isSurface ? 'Z · 高度' : 'Y · 数值', [-1, 1, -1], '#168a7d', -16)
    addText(kind === 'bar' ? '系列' : isSurface ? 'Y' : 'Z', [-1, -1, 1], '#8059a4', 24)
    let vertical = isSurface ? zDomain : yDomain
    addText(formatTick(vertical[0]), [-1, -1, -1], '#697b91', 16)
    addText(formatTick(vertical[1]), [-1, 1, -1], '#697b91', 0)
    if (kind === 'bar') labels.forEach((label, index) => { if (labels.length <= 8 || index === 0 || index === labels.length - 1) addText(label.length > 8 ? `${label.slice(0, 7)}…` : label, [slot(index, labels.length), -1, 1], '#697b91', 12) })
    else {
      addText(formatTick(xDomain[1]), [1, -1, -1], '#697b91', 10)
      addText(formatTick(isSurface ? yDomain[1] : zDomain[1]), [-1, -1, 1], '#697b91', 10)
    }
  }
  return scene
}

function shiftShapes(shapes: SpatialShape[], dx: number, dy: number) {
  return shapes.map(shape => {
    if (shape.type === 'line') return { ...shape, x1: shape.x1 + dx, y1: shape.y1 + dy, x2: shape.x2 + dx, y2: shape.y2 + dy }
    if (shape.type === 'polygon') return { ...shape, points: shape.points.map(([x, y]) => [x + dx, y + dy] as [number, number]) }
    if (shape.type === 'circle' || shape.type === 'text') return { ...shape, x: shape.x + dx, y: shape.y + dy }
    return { ...shape, x: shape.x + dx, y: shape.y + dy }
  })
}

function legendShapes(scene: SpatialScene, colorStops: string[], x: number, y: number, width: number) {
  let shapes: SpatialShape[] = []
  if (scene.isSurface) {
    shapes.push({ type: 'text', text: '低 Z', x, y: y + 18, color: '#46617e', size: 14, align: 'left' })
    shapes.push({ type: 'gradient', x: x + 48, y: y + 6, width: Math.min(220, width - 120), height: 14, colors: colorStops })
    shapes.push({ type: 'text', text: '高 Z', x: x + 56 + Math.min(220, width - 120), y: y + 18, color: '#46617e', size: 14, align: 'left' })
    return shapes
  }
  scene.names.forEach((name, index) => {
    let left = x + (index % 5) * 220
    let top = y + Math.floor(index / 5) * 24
    shapes.push({ type: 'rect', x: left, y: top + 4, width: 10, height: 10, fill: colorStops[index % colorStops.length] || '#2563eb' })
    shapes.push({ type: 'text', text: name, x: left + 18, y: top + 14, color: '#46617e', size: 13, align: 'left' })
  })
  return shapes
}

function composeFigure(kind: SpatialKind, data: SpatialPoint[], cameras: Array<{ camera: Camera; label: string }>, colors: string[], colorStops: string[], style: SpatialStyle, seriesFilter: string | null, caption: string, layout?: { panelWidth?: number; panelHeight?: number }) {
  let columns = cameras.length
  let panelWidth = layout?.panelWidth ?? (columns === 1 ? 1200 : 600)
  let panelHeight = layout?.panelHeight ?? (columns === 1 ? 640 : 520)
  let header = 44
  let probe = buildSpatialScene(kind, data, panelWidth, panelHeight, cameras[0].camera, colors, colorStops, style, seriesFilter, null, columns === 1 ? 16 : 13)
  let legendHeight = probe.isSurface ? 48 : Math.min(120, 28 + Math.ceil(probe.names.length / 5) * 24)
  let width = panelWidth * columns
  let height = header + panelHeight + legendHeight + 16
  let figure: SpatialFigure = { width, height, error: probe.error, shapes: [{ type: 'rect', x: 0, y: 0, width, height, fill: '#ffffff' }] }
  if (probe.error) return figure
  cameras.forEach((item, index) => {
    let scene = buildSpatialScene(kind, data, panelWidth, panelHeight, item.camera, colors, colorStops, style, seriesFilter, null, columns === 1 ? 16 : 13)
    let dx = index * panelWidth
    figure.shapes.push({ type: 'text', text: item.label, x: dx + panelWidth / 2, y: 28, color: '#172033', size: 16, align: 'center' })
    figure.shapes.push(...shiftShapes(scene.shapes, dx, header))
  })
  figure.shapes.push({ type: 'text', text: caption, x: 24, y: header + panelHeight + 8, color: '#7589a3', size: 12, align: 'left' })
  figure.shapes.push(...legendShapes(probe, colors.length && !probe.isSurface ? colors : colorStops, 24, header + panelHeight + 18, width - 48))
  return figure
}

// 当前视角的论文插图：白底、坐标轴、图例。
export function composeSpatialFigure(kind: SpatialKind, data: SpatialPoint[], camera: Camera, colors: string[], colorStops: string[], style: SpatialStyle, seriesFilter: string | null = null, layout?: { panelWidth?: number; panelHeight?: number }) {
  return composeFigure(kind, data, [{ camera, label: '当前视角' }], colors, colorStops, style, seriesFilter, cameraCaption(camera), layout)
}

// 正视、侧视、斜视拼成一张，便于对比遮挡面。
export function composeSpatialTripleFigure(kind: SpatialKind, data: SpatialPoint[], colors: string[], colorStops: string[], style: SpatialStyle, seriesFilter: string | null = null, layout?: { panelWidth?: number; panelHeight?: number }) {
  return composeFigure(kind, data, spatialStandardViews.map(view => ({ camera: view.camera, label: view.label })), colors, colorStops, style, seriesFilter, '正视 / 侧视 / 斜视', layout)
}

function escapeXml(text: string) {
  return text.replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[character] ?? character)
}

export function spatialFigureToSvg(figure: SpatialFigure) {
  let defs = figure.shapes.map((shape, index) => {
    if (shape.type !== 'gradient') return ''
    let stops = shape.colors.map((color, stopIndex) => `<stop offset="${(stopIndex / Math.max(shape.colors.length - 1, 1)) * 100}%" stop-color="${color}"/>`).join('')
    return `<linearGradient id="spatial-ramp-${index}" x1="0" y1="0" x2="1" y2="0">${stops}</linearGradient>`
  }).filter(Boolean).join('')
  let body = figure.shapes.map((shape, index) => {
    if (shape.type === 'rect') return `<rect x="${shape.x}" y="${shape.y}" width="${shape.width}" height="${shape.height}" fill="${shape.fill}"/>`
    if (shape.type === 'gradient') return `<rect x="${shape.x}" y="${shape.y}" width="${shape.width}" height="${shape.height}" rx="7" fill="url(#spatial-ramp-${index})"/>`
    if (shape.type === 'line') return `<line x1="${shape.x1}" y1="${shape.y1}" x2="${shape.x2}" y2="${shape.y2}" stroke="${shape.color}" stroke-width="${shape.weight}" stroke-linecap="round"/>`
    if (shape.type === 'polygon') {
      let points = shape.points.map(([x, y]) => `${x},${y}`).join(' ')
      return `<polygon points="${points}" fill="${shape.fill || 'none'}" stroke="${shape.stroke}" stroke-width="${shape.weight}" stroke-linejoin="round"/>`
    }
    if (shape.type === 'circle') return `<circle cx="${shape.x}" cy="${shape.y}" r="${shape.r}" fill="${shape.fill}" stroke="${shape.stroke}" stroke-width="${shape.weight}"/>`
    let anchor = shape.align === 'left' ? 'start' : shape.align === 'right' ? 'end' : 'middle'
    return `<text x="${shape.x}" y="${shape.y}" fill="${shape.color}" font-size="${shape.size}" text-anchor="${anchor}">${escapeXml(shape.text)}</text>`
  }).join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${figure.width}" height="${figure.height}" viewBox="0 0 ${figure.width} ${figure.height}" font-family="Segoe UI, PingFang SC, Microsoft YaHei, sans-serif">${defs ? `<defs>${defs}</defs>` : ''}${body}</svg>`
}

export function paintSpatialShapes(context: SpatialCanvasContext, shapes: SpatialShape[]) {
  let i = 0
  while (i < shapes.length) {
    let shape = shapes[i]
    if (shape.type === 'line') {
      let color = shape.color
      let weight = shape.weight
      context.beginPath()
      context.setStrokeStyle(color)
      context.setLineWidth(weight)
      while (i < shapes.length) {
        let next = shapes[i]
        if (next.type !== 'line' || next.color !== color || next.weight !== weight) break
        context.moveTo(next.x1, next.y1)
        context.lineTo(next.x2, next.y2)
        i++
      }
      context.stroke()
      continue
    }
    i++
    if (shape.type === 'rect') {
      context.setFillStyle(shape.fill)
      context.fillRect(shape.x, shape.y, shape.width, shape.height)
      continue
    }
    if (shape.type === 'gradient') {
      let count = Math.max(shape.colors.length, 12)
      for (let n = 0; n < count; n++) {
        context.setFillStyle(colorAt(shape.colors, count === 1 ? 0 : n / (count - 1)))
        context.fillRect(shape.x + (shape.width / count) * n, shape.y, shape.width / count + 0.5, shape.height)
      }
      continue
    }
    if (shape.type === 'polygon') {
      context.beginPath()
      context.moveTo(shape.points[0][0], shape.points[0][1])
      shape.points.slice(1).forEach(([x, y]) => context.lineTo(x, y))
      context.closePath()
      if (shape.fill) {
        context.setFillStyle(shape.fill)
        context.fill()
      }
      context.setStrokeStyle(shape.stroke)
      context.setLineWidth(shape.weight)
      context.stroke()
      continue
    }
    if (shape.type === 'circle') {
      context.beginPath()
      context.arc(shape.x, shape.y, shape.r, 0, Math.PI * 2)
      context.setFillStyle(shape.fill)
      context.fill()
      context.setStrokeStyle(shape.stroke)
      context.setLineWidth(shape.weight)
      context.stroke()
      continue
    }
    context.setFillStyle(shape.color)
    context.setFontSize(shape.size)
    context.setTextAlign(shape.align)
    context.fillText(shape.text, shape.x, shape.y)
  }
}
