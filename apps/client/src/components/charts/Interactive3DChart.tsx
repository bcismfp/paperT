import { useEffect, useRef, useState } from 'react'
import Taro from '@tarojs/taro'
import { Button, Canvas, Text, View } from '@tarojs/components'
import { clamp, domain, initialCamera, normalize, projector, surfaceGrid, type Camera, type SpatialPoint, type Vec3 } from './geometry3d'
import './interactive3d.scss'
import { colorAt } from './colorDesign'

type Props = {
  data: SpatialPoint[]
  colors: string[]
  kind: 'scatter' | 'bar' | 'surface' | 'mesh'
  showGrid?: boolean
  showLabels?: boolean
  colorStops?: string[]
}
type Hit = { x: number; y: number; index: number }
let sequence = 0
const number = (value: number) => Number(value.toPrecision(4)).toString()

export function Interactive3DChart({ data, colors, kind, showGrid = true, showLabels = true, colorStops = colors }: Props) {
  const [id] = useState(() => `spatial-chart-${++sequence}`)
  const [camera, setCamera] = useState<Camera>(initialCamera)
  const [size, setSize] = useState({ width: 0, height: 360 })
  const [selected, setSelected] = useState<number | null>(null)
  const [seriesFilter, setSeriesFilter] = useState<string | null>(null)
  const [drawError, setDrawError] = useState('')
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null)
  const hits = useRef<Hit[]>([])
  const frame = useRef<ReturnType<typeof setTimeout> | null>(null)
  const isSurface = kind === 'surface' || kind === 'mesh'
  const names = [...new Set(data.map(point => point.series ?? '数据'))]
  const visibleData = isSurface && seriesFilter ? data.filter(point => (point.series ?? '数据') === seriesFilter) : data
  const grid = isSurface ? surfaceGrid(visibleData) : null
  const error = grid?.error || (kind === 'scatter' && visibleData.some(point => !Number.isFinite(point.x) || !Number.isFinite(point.z)) ? '请选择三个有效的数值字段：X 横轴、Y 指标、Z 轴。' : '')
  const start = (x: number, y: number) => { drag.current = { x, y, moved: false } }
  const move = (x: number, y: number) => {
    const previous = drag.current
    if (!previous) return
    const dx = x - previous.x
    const dy = y - previous.y
    if (Math.abs(dx) + Math.abs(dy) < 2) return
    drag.current = { x, y, moved: true }
    setCamera(value => ({ ...value, yaw: value.yaw + dx * 0.008, pitch: clamp(value.pitch + dy * 0.008, -1.35, 1.35) }))
  }
  const selectAt = (x: number, y: number) => {
    let closest: Hit | undefined
    let distance = 22
    hits.current.forEach(hit => { const d = Math.hypot(hit.x - x, hit.y - y); if (d < distance) { distance = d; closest = hit } })
    setSelected(closest?.index ?? null)
  }
  const reset = () => { setCamera(initialCamera); setSelected(null) }

  useEffect(() => {
    const measure = () => {
      Taro.createSelectorQuery().select(`#${id}-viewport`).boundingClientRect().exec(rects => {
        const rect = rects[0]
        if (rect?.width > 0) setSize({ width: rect.width, height: rect.height })
      })
    }
    Taro.nextTick(measure)
    const element = typeof document !== 'undefined' ? document.getElementById(`${id}-viewport`) : null
    const observer = element && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(entries => {
      const rect = entries[0]?.contentRect
      if (rect?.width > 0) setSize({ width: rect.width, height: rect.height })
    }) : null
    if (observer && element) observer.observe(element)
    Taro.onWindowResize(measure)
    return () => { observer?.disconnect(); Taro.offWindowResize(measure) }
  }, [id])

  useEffect(() => {
    if (typeof document === 'undefined') return
    const element = document.getElementById(`${id}-viewport`)
    if (!element) return
    const down = (event: PointerEvent) => {
      if (event.button !== 0) return
      element.setPointerCapture(event.pointerId)
      start(event.clientX, event.clientY)
    }
    const pointerMove = (event: PointerEvent) => move(event.clientX, event.clientY)
    const up = (event: PointerEvent) => {
      if (drag.current && !drag.current.moved) { const rect = element.getBoundingClientRect(); selectAt(event.clientX - rect.left, event.clientY - rect.top) }
      drag.current = null
      if (element.hasPointerCapture(event.pointerId)) element.releasePointerCapture(event.pointerId)
    }
    const cancel = () => { drag.current = null }
    const key = (event: KeyboardEvent) => {
      if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home'].includes(event.key)) return
      event.preventDefault()
      if (event.key === 'Home') reset()
      else setCamera(value => ({ ...value, yaw: value.yaw + (event.key === 'ArrowLeft' ? -0.12 : event.key === 'ArrowRight' ? 0.12 : 0), pitch: clamp(value.pitch + (event.key === 'ArrowUp' ? -0.12 : event.key === 'ArrowDown' ? 0.12 : 0), -1.35, 1.35) }))
    }
    element.tabIndex = 0
    element.setAttribute('aria-label', '可旋转的三维图表：拖动或使用方向键旋转，Home 复位')
    element.addEventListener('pointerdown', down)
    element.addEventListener('pointermove', pointerMove)
    element.addEventListener('pointerup', up)
    element.addEventListener('pointercancel', cancel)
    element.addEventListener('lostpointercapture', cancel)
    element.addEventListener('keydown', key)
    return () => {
      element.removeEventListener('pointerdown', down); element.removeEventListener('pointermove', pointerMove)
      element.removeEventListener('pointerup', up); element.removeEventListener('pointercancel', cancel)
      element.removeEventListener('lostpointercapture', cancel); element.removeEventListener('keydown', key)
    }
  }, [id])

  useEffect(() => {
    setSelected(null)
    setSeriesFilter(null)
    setDrawError('')
  }, [data, kind])

  useEffect(() => {
    if (!size.width || error) { hits.current = []; return }
    // Coalesce drag events into a single draw; cancel on unmount or a new camera position.
    frame.current = setTimeout(() => Taro.nextTick(() => {
      try {
        const context = Taro.createCanvasContext(id)
        const { width, height } = size
        const project = projector(width, height, camera)
        const labels = [...new Set(visibleData.map(point => point.label))]
        const series = [...new Set(visibleData.map(point => point.series ?? '数据'))]
        const xDomain = domain(visibleData.map(point => point.x ?? 0))
        const yDomain = domain(visibleData.map(point => point.value), kind === 'bar')
        const zDomain = domain(visibleData.map(point => point.z ?? 0))
        const slot = (index: number, count: number) => -1 + (index + 0.5) * 2 / count
        const position = (point: SpatialPoint): Vec3 => kind === 'bar'
          ? [slot(labels.indexOf(point.label), labels.length), normalize(point.value, yDomain), slot(series.indexOf(point.series ?? '数据'), series.length)]
          : isSurface ? [normalize(point.x!, xDomain), normalize(point.z!, zDomain), normalize(point.value, yDomain)]
            : [normalize(point.x!, xDomain), normalize(point.value, yDomain), normalize(point.z!, zDomain)]
        const color = (point: SpatialPoint) => colors[Math.max(0, names.indexOf(point.series ?? '数据')) % colors.length] ?? '#2563eb'
        const line = (a: Vec3, b: Vec3, stroke: string, weight = 1) => {
          const from = project(a); const to = project(b)
          context.beginPath(); context.moveTo(from.x, from.y); context.lineTo(to.x, to.y)
          context.setStrokeStyle(stroke); context.setLineWidth(weight); context.stroke()
        }
        const text = (value: string, point: Vec3, fill: string, offset = 0) => {
          const p = project(point)
          context.setFillStyle(fill); context.setFontSize(11); context.setTextAlign('center')
          context.fillText(value, clamp(p.x, 26, width - 26), clamp(p.y + offset, 16, height - 12))
        }
        context.clearRect(0, 0, width, height)
        if (showGrid) {
          for (let tick = -1; tick <= 1; tick += 0.5) {
            line([tick, -1, -1], [tick, -1, 1], '#dce6f3')
            line([-1, -1, tick], [1, -1, tick], '#dce6f3')
            line([-1, tick, -1], [1, tick, -1], '#e8eef6')
          }
        }
        line([-1, -1, -1], [1, -1, -1], '#4c78c9', 2)
        line([-1, -1, -1], [-1, 1, -1], '#168a7d', 2)
        line([-1, -1, -1], [-1, -1, 1], '#9463c5', 2)
        type Face = { vertices: Vec3[]; fill: string; depth: number }
        const faces: Face[] = []
        const addFace = (vertices: Vec3[], fill: string) => faces.push({ vertices, fill, depth: vertices.reduce((sum, point) => sum + project(point).depth, 0) / vertices.length })
        if (kind === 'bar') {
          visibleData.forEach(point => {
            const [x, y, z] = position(point)
            const base = normalize(0, yDomain)
            const dx = 0.65 / labels.length; const dz = 0.65 / series.length
            const bottom: Vec3[] = [[x - dx, base, z - dz], [x + dx, base, z - dz], [x + dx, base, z + dz], [x - dx, base, z + dz]]
            const top = bottom.map(([a, , c]) => [a, y, c] as Vec3)
            addFace(top, color(point))
            for (let i = 0; i < 4; i++) addFace([bottom[i], bottom[(i + 1) % 4], top[(i + 1) % 4], top[i]], color(point))
          })
        } else if (grid) {
          grid.cells.forEach(cell => {
            const averageZ = cell.reduce((sum, point) => sum + point.z!, 0) / cell.length
            const ratio = (averageZ - zDomain[0]) / (zDomain[1] - zDomain[0])
            addFace(cell.map(position), colorAt(colorStops, ratio))
          })
        }
        faces.sort((a, b) => a.depth - b.depth).forEach(face => {
          const polygon = face.vertices.map(project)
          context.beginPath(); context.moveTo(polygon[0].x, polygon[0].y)
          polygon.slice(1).forEach(point => context.lineTo(point.x, point.y)); context.closePath()
          if (kind !== 'mesh') { context.setFillStyle(face.fill); context.fill() }
          context.setStrokeStyle(kind === 'mesh' ? face.fill : '#ffffff88'); context.setLineWidth(kind === 'mesh' ? 1.3 : 0.8); context.stroke()
        })
        const projected = visibleData.map((point, index) => ({ point, index, ...project(position(point)) })).sort((a, b) => a.depth - b.depth)
        hits.current = projected.map(({ x, y, index }) => ({ x, y, index }))
        projected.forEach(point => {
          if (kind !== 'scatter' && point.index !== selected) return
          context.beginPath(); context.arc(point.x, point.y, point.index === selected ? 7 : 4, 0, Math.PI * 2)
          context.setFillStyle(color(point.point)); context.fill(); context.setStrokeStyle('#ffffff'); context.setLineWidth(1.5); context.stroke()
        })
        if (showLabels) {
          text(kind === 'bar' ? '分类' : 'X', [1, -1, -1], '#3d65a9', 24)
          text(isSurface ? 'Z · 高度' : 'Y · 数值', [-1, 1, -1], '#168a7d', -16)
          text(kind === 'bar' ? '系列' : isSurface ? 'Y' : 'Z', [-1, -1, 1], '#8059a4', 24)
          const vertical = isSurface ? zDomain : yDomain
          text(number(vertical[0]), [-1, -1, -1], '#697b91', 16)
          text(number(vertical[1]), [-1, 1, -1], '#697b91', 0)
          if (kind === 'bar') labels.forEach((label, index) => { if (labels.length <= 8 || index === 0 || index === labels.length - 1) text(label.length > 8 ? `${label.slice(0, 7)}…` : label, [slot(index, labels.length), -1, 1], '#697b91', 12) })
          else {
            text(number(xDomain[1]), [1, -1, -1], '#697b91', 10)
            text(number(isSurface ? yDomain[1] : zDomain[1]), [-1, -1, 1], '#697b91', 10)
          }
        }
        context.draw()
      } catch {
        setDrawError('画布初始化失败，请切换图表后重试。')
      }
    }), 16)
    return () => { if (frame.current) clearTimeout(frame.current) }
  }, [data, size, camera, colors, colorStops, kind, showGrid, showLabels, seriesFilter, selected, error])

  const selectedPoint = selected === null ? undefined : visibleData[selected]
  const nativeTouch = (event: { touches: Array<{ x: number; y: number }> }, moving: boolean) => {
    if (Taro.getEnv() === Taro.ENV_TYPE.WEB) return
    const touch = event.touches[0]
    if (touch) (moving ? move : start)(touch.x, touch.y)
  }
  return <View className='spatial-workbench'>
    <View className='spatial-toolbar'><Text className='spatial-instruction'>拖动旋转 · 点击查看数值</Text><View className='spatial-actions'>
      <Button onClick={() => setCamera(value => ({ ...value, zoom: clamp(value.zoom - 0.15, 0.5, 2) }))} disabled={camera.zoom <= 0.5 || undefined}>缩小</Button>
      <Button onClick={() => setCamera(value => ({ ...value, zoom: clamp(value.zoom + 0.15, 0.5, 2) }))} disabled={camera.zoom >= 2 || undefined}>放大</Button>
      <Button onClick={() => setCamera({ yaw: 0, pitch: 0, zoom: 1 })}>正视</Button><Button onClick={reset}>复位</Button>
    </View></View>
    {isSurface && names.length > 1 && <View className='spatial-series-tabs'><Text>曲面系列</Text><Button onClick={() => setSeriesFilter(null)}>全部</Button>{names.map(name => <Button className={name === seriesFilter ? 'active' : ''} key={name} onClick={() => setSeriesFilter(name)}>{name}</Button>)}</View>}
    <View id={`${id}-viewport`} className='spatial-viewport'>
      <Canvas key={`${id}-${size.width}-${size.height}`} id={id} canvasId={id} width={`${Math.round(size.width)}`} height={`${Math.round(size.height)}`} className='spatial-canvas' style={{ width: `${size.width}px`, height: `${size.height}px` }} disableScroll
        onTouchStart={event => nativeTouch(event, false)} onTouchMove={event => nativeTouch(event, true)}
        onTouchEnd={() => { if (Taro.getEnv() !== Taro.ENV_TYPE.WEB) { const last = drag.current; if (last && !last.moved) selectAt(last.x, last.y); drag.current = null } }}
        onTouchCancel={() => { drag.current = null }} />
      {(error || drawError) && <View className='spatial-message'><Text>{error || drawError}</Text></View>}
    </View>
    <View className='spatial-status'><Text>缩放 {Math.round(camera.zoom * 100)}%</Text><Text>水平 {Math.round(camera.yaw * 180 / Math.PI)}° · 俯仰 {Math.round(camera.pitch * 180 / Math.PI)}°</Text></View>
    {isSurface ? <View className='palette-value-legend'><Text>低 Z</Text><View className='palette-value-ramp' style={{background: `linear-gradient(90deg, ${colorStops.join(',')})`}}/><Text>高 Z</Text></View> : <View className='spatial-legend'>{names.map((name, index) => <View key={name}><View className='spatial-swatch' style={{ background: colors[index % colors.length] }} /><Text>{name}</Text></View>)}</View>}
    <View className='spatial-readout'>{selectedPoint ? <Text>{selectedPoint.label} {selectedPoint.series ? `· ${selectedPoint.series}` : ''} · {kind === 'bar' ? `数值 ${number(selectedPoint.value)}` : `X ${number(selectedPoint.x!)} · Y ${number(selectedPoint.value)} · Z ${number(selectedPoint.z!)}`}</Text> : <Text>{isSurface ? '曲面连接真实 X、Y 网格，Z 为高度。' : kind === 'bar' ? '每个分类保留所有系列，柱高对应数值，负值位于零线下方。' : 'X、Y、Z 分别对应所选数值字段，颜色区分系列。'}</Text>}</View>
  </View>
}
