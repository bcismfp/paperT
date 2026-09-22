import { useEffect, useRef, useState } from 'react'
import Taro from '@tarojs/taro'
import { Canvas, Slider, Text, View } from '@tarojs/components'
import { clamp, initialCamera, surfaceGrid, type Camera, type SpatialPoint } from './geometry3d'
import { buildSpatialScene, paintSpatialShapes, type SpatialCanvasContext } from './spatialScene'
import './interactive3d.scss'

type Props = {
  data: SpatialPoint[]
  colors: string[]
  kind: 'scatter' | 'bar' | 'surface' | 'mesh'
  showGrid?: boolean
  showLabels?: boolean
  colorStops?: string[]
  initialView?: { camera: Camera; seriesFilter: string | null }
  onViewChange?: (view: { camera: Camera; seriesFilter: string | null }) => void
  stageDock?: boolean
}
export type SpatialZoomApi = {
  zoom: number
  setZoom: (percent: number) => void
  front: () => void
  reset: () => void
}
let spatialZoomApi: SpatialZoomApi | null = null
let spatialZoomOwner = ''
let spatialZoomListeners: Array<() => void> = []
let spatialRelayout = () => {}

export function relayoutSpatialChart() {
  spatialRelayout()
}

function setSpatialZoomApi(next: SpatialZoomApi | null, ownerId: string) {
  if (!next && spatialZoomOwner !== ownerId) return
  if (next && spatialZoomOwner === ownerId && spatialZoomApi?.zoom === next.zoom) return
  spatialZoomOwner = next ? ownerId : ''
  spatialZoomApi = next
  spatialZoomListeners.forEach(fn => fn())
}

export function getSpatialZoomApi() {
  return spatialZoomApi
}

export function subscribeSpatialZoomApi(fn: () => void) {
  spatialZoomListeners.push(fn)
  return () => { spatialZoomListeners = spatialZoomListeners.filter(item => item !== fn) }
}

export function SpatialZoomDock({ api }: { api: SpatialZoomApi }) {
  let change = (value: number) => api.setZoom(Math.round(value))
  return <View className='spatial-dock'>
    <View className='spatial-dock-btn' hoverClass='none' onClick={api.front}><Text>正视</Text></View>
    <View className='spatial-dock-btn' hoverClass='none' onClick={api.reset}><Text>复位</Text></View>
    <Text className='spatial-dock-label'>{api.zoom}%</Text>
    <Slider className='spatial-dock-slider' min={50} max={200} step={1} value={api.zoom} activeColor='#2563eb' backgroundColor='#d5e2f4' blockSize={14} onChanging={event => change(Number(event.detail.value))} onChange={event => change(Number(event.detail.value))} />
  </View>
}
type Hit = { x: number; y: number; index: number }
type Native2d = CanvasRenderingContext2D
let sequence = 0
const number = (value: number) => Number(value.toPrecision(4)).toString()

// 先用接近屏幕的尺寸建画布，测量完成后再对齐视口。
function readSpatialSize() {
  try {
    let sys = Taro.getSystemInfoSync()
    return { width: Math.max(Math.round((sys.windowWidth || 375) - 28), 280), height: 300 }
  } catch {
    return { width: 320, height: 300 }
  }
}

function painterFrom2d(ctx: Native2d): SpatialCanvasContext {
  return {
    beginPath: () => ctx.beginPath(),
    moveTo: (x, y) => ctx.moveTo(x, y),
    lineTo: (x, y) => ctx.lineTo(x, y),
    closePath: () => ctx.closePath(),
    arc: (x, y, r, start, end) => ctx.arc(x, y, r, start, end),
    setStrokeStyle: (color) => { ctx.strokeStyle = color },
    setFillStyle: (color) => { ctx.fillStyle = color },
    setLineWidth: (weight) => { ctx.lineWidth = weight },
    setFontSize: (size) => { ctx.font = `${size}px "Microsoft YaHei", sans-serif` },
    setTextAlign: (align) => { ctx.textAlign = align },
    stroke: () => ctx.stroke(),
    fill: () => ctx.fill(),
    fillText: (text, x, y) => ctx.fillText(text, x, y),
    fillRect: (x, y, width, height) => ctx.fillRect(x, y, width, height),
  }
}

function findDomCanvas(id: string) {
  if (typeof document === 'undefined') return null
  let host = document.getElementById(id)
  let canvas = host instanceof HTMLCanvasElement ? host : host?.querySelector('canvas')
  return canvas && typeof canvas.getContext === 'function' ? canvas : null
}

export function Interactive3DChart({ data, colors, kind, showGrid = true, showLabels = true, colorStops = colors, initialView, onViewChange, stageDock = false }: Props) {
  const [id] = useState(() => `spatial-chart-${++sequence}`)
  let [camera, setCamera] = useState<Camera>(() => initialView?.camera ?? initialCamera)
  let [size, setSize] = useState(readSpatialSize)
  let [selected, setSelected] = useState<number | null>(null)
  let [seriesFilter, setSeriesFilter] = useState<string | null>(() => initialView?.seriesFilter ?? null)
  let [drawError, setDrawError] = useState('')
  let drag = useRef<{ x: number; y: number; moved: boolean } | null>(null)
  let hits = useRef<Hit[]>([])
  let cameraRef = useRef<Camera>(initialView?.camera ?? initialCamera)
  let draggingRef = useRef(false)
  let drawQueued = useRef(false)
  let aliveRef = useRef(true)
  let native2dRef = useRef<Native2d | null>(null)
  let painterRef = useRef<SpatialCanvasContext | null>(null)
  let skipDataReset = useRef(true)
  let onViewChangeRef = useRef(onViewChange)
  onViewChangeRef.current = onViewChange
  let latestRef = useRef({ data, colors, colorStops, kind, showGrid, showLabels, seriesFilter, selected, size, error: '', id })
  let isSurface = kind === 'surface' || kind === 'mesh'
  let weapp = Taro.getEnv() === Taro.ENV_TYPE.WEAPP
  let names = [...new Set(data.map(point => point.series ?? '数据'))]
  let visibleData = isSurface && seriesFilter ? data.filter(point => (point.series ?? '数据') === seriesFilter) : data
  let grid = isSurface ? surfaceGrid(visibleData) : null
  let error = grid?.error || (kind === 'scatter' && visibleData.some(point => !Number.isFinite(point.x) || !Number.isFinite(point.z)) ? '请选择三个有效的数值字段：X 横轴、Y 指标、Z 轴。' : '')
  latestRef.current = { data, colors, colorStops, kind, showGrid, showLabels, seriesFilter, selected, size, error, id }

  let paintFrame = () => {
    if (!aliveRef.current) return
    let latest = latestRef.current
    if (!latest.size.width || latest.error) { hits.current = []; return }
    try {
      let scene = buildSpatialScene(
        latest.kind,
        latest.data,
        latest.size.width,
        latest.size.height,
        cameraRef.current,
        latest.colors,
        latest.colorStops,
        { showGrid: latest.showGrid, showLabels: latest.showLabels && !draggingRef.current },
        latest.seriesFilter,
        draggingRef.current ? null : latest.selected,
      )
      hits.current = scene.hits
      let native = native2dRef.current
      let painter = painterRef.current
      if (native && painter) {
        native.setTransform(1, 0, 0, 1, 0, 0)
        native.clearRect(0, 0, latest.size.width, latest.size.height)
        paintSpatialShapes(painter, scene.shapes)
      } else {
        let context = Taro.createCanvasContext(latest.id)
        context.clearRect(0, 0, latest.size.width, latest.size.height)
        paintSpatialShapes(context, scene.shapes)
        context.draw()
      }
      onViewChangeRef.current?.({ camera: cameraRef.current, seriesFilter: latest.seriesFilter })
    } catch {
      setDrawError('画布初始化失败，请切换图表后重试。')
    }
  }

  let scheduleDraw = () => {
    if (drawQueued.current || !aliveRef.current) return
    drawQueued.current = true
    let run = () => { drawQueued.current = false; paintFrame() }
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(run)
      return
    }
    setTimeout(run, 16)
  }

  // 同步三维缩放，放大页右下角滑条和这里用同一套比例
  let publishZoom = (shown: number) => {
    setSpatialZoomApi({
      zoom: shown,
      setZoom: percent => {
        let nextZoom = clamp(Math.round(percent) / 100, 0.5, 2)
        if (Math.abs(cameraRef.current.zoom - nextZoom) < 0.001) return
        commitCamera({ ...cameraRef.current, zoom: nextZoom })
      },
      front: () => commitCamera({ yaw: 0, pitch: 0, zoom: 1 }),
      reset: () => { setSelected(null); commitCamera(initialCamera) },
    }, id)
  }
  let commitCamera = (next: Camera) => {
    cameraRef.current = next
    setCamera(next)
    scheduleDraw()
    publishZoom(Math.round(next.zoom * 100))
  }

  let start = (x: number, y: number) => { drag.current = { x, y, moved: false } }
  let move = (x: number, y: number) => {
    let previous = drag.current
    if (!previous) return
    let dx = x - previous.x
    let dy = y - previous.y
    if (Math.abs(dx) + Math.abs(dy) < 2) return
    drag.current = { x, y, moved: true }
    draggingRef.current = true
    let current = cameraRef.current
    cameraRef.current = { ...current, yaw: current.yaw + dx * 0.008, pitch: clamp(current.pitch + dy * 0.008, -1.35, 1.35) }
    scheduleDraw()
  }
  let endDrag = () => {
    let snap = cameraRef.current
    draggingRef.current = false
    setCamera(current => current.yaw === snap.yaw && current.pitch === snap.pitch && current.zoom === snap.zoom ? current : { ...snap })
    scheduleDraw()
  }
  let selectAt = (x: number, y: number) => {
    let closest: Hit | undefined
    let distance = 22
    hits.current.forEach(hit => { let d = Math.hypot(hit.x - x, hit.y - y); if (d < distance) { distance = d; closest = hit } })
    setSelected(closest?.index ?? null)
  }
  let reset = () => { setSelected(null); commitCamera(initialCamera) }

  useEffect(() => {
    aliveRef.current = true
    return () => { aliveRef.current = false }
  }, [])

  useEffect(() => {
    publishZoom(Math.round(cameraRef.current.zoom * 100))
    return () => setSpatialZoomApi(null, id)
  }, [id])

  useEffect(() => {
    let cancelled = false
    let apply = (width: number, height: number) => {
      if (cancelled || width < 8 || height < 8) return
      let sys = Taro.getSystemInfoSync()
      let route = ''
      try { route = Taro.getCurrentInstance().router?.path || '' } catch {}
      let expand = route.includes('chart-expand')
      let maxW = Math.max(Math.round(sys.windowWidth || width), 280)
      let maxH = expand ? Math.max(Math.round((sys.windowHeight || 700) - 88), 220) : 480
      let nextW = Math.max(8, Math.min(Math.round(width), maxW))
      let nextH = Math.max(8, Math.min(Math.round(height), maxH))
      setSize(current => Math.abs(current.width - nextW) < 2 && Math.abs(current.height - nextH) < 2 ? current : { width: nextW, height: nextH })
    }
    let measure = () => {
      if (cancelled) return
      Taro.createSelectorQuery().select(`.${id}-viewport`).boundingClientRect().exec(rects => {
        let rect = rects && rects[0]
        if (rect?.width > 8 && rect.height > 160) apply(rect.width, rect.height)
      })
    }
    spatialRelayout = measure
    let timers = [0, 80, 220].map(delay => setTimeout(measure, delay))
    Taro.nextTick(measure)
    let element = typeof document !== 'undefined' ? document.getElementById(`${id}-viewport`) : null
    let observer = element && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(entries => {
      let box = entries[0]?.contentRect
      if (box?.width > 8 && box.height > 8) apply(box.width, box.height)
    }) : null
    if (observer && element) observer.observe(element)
    Taro.onWindowResize(measure)
    return () => { cancelled = true; spatialRelayout = () => {}; timers.forEach(clearTimeout); observer?.disconnect(); Taro.offWindowResize(measure) }
  }, [id])

  useEffect(() => {
    if (!size.width) return
    let cancelled = false
    if (weapp) {
      native2dRef.current = null
      painterRef.current = null
      Taro.nextTick(() => { if (!cancelled) scheduleDraw() })
      return () => { cancelled = true }
    }
    let tries = 0
    let attach = () => {
      if (cancelled) return
      let canvas = findDomCanvas(id)
      if (canvas) {
        canvas.width = size.width
        canvas.height = size.height
        native2dRef.current = canvas.getContext('2d')
        if (native2dRef.current) painterRef.current = painterFrom2d(native2dRef.current)
        scheduleDraw()
        return
      }
      if (tries++ < 16) setTimeout(attach, 50)
    }
    Taro.nextTick(attach)
    return () => { cancelled = true }
  }, [id, size.width, size.height, weapp])

  useEffect(() => {
    if (typeof document === 'undefined') return
    let element = document.getElementById(`${id}-viewport`)
    if (!element) return
    let down = (event: PointerEvent) => {
      if (event.button !== 0) return
      element.setPointerCapture(event.pointerId)
      start(event.clientX, event.clientY)
    }
    let pointerMove = (event: PointerEvent) => move(event.clientX, event.clientY)
    let up = (event: PointerEvent) => {
      if (drag.current && !drag.current.moved) { let rect = element.getBoundingClientRect(); selectAt(event.clientX - rect.left, event.clientY - rect.top) }
      drag.current = null
      endDrag()
      if (element.hasPointerCapture(event.pointerId)) element.releasePointerCapture(event.pointerId)
    }
    let cancel = () => { drag.current = null; endDrag() }
    let key = (event: KeyboardEvent) => {
      if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home'].includes(event.key)) return
      event.preventDefault()
      if (event.key === 'Home') reset()
      else {
        let current = cameraRef.current
        commitCamera({ ...current, yaw: current.yaw + (event.key === 'ArrowLeft' ? -0.12 : event.key === 'ArrowRight' ? 0.12 : 0), pitch: clamp(current.pitch + (event.key === 'ArrowUp' ? -0.12 : event.key === 'ArrowDown' ? 0.12 : 0), -1.35, 1.35) })
      }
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
  }, [seriesFilter])

  useEffect(() => {
    if (skipDataReset.current) {
      skipDataReset.current = false
      return
    }
    setSelected(null)
    setSeriesFilter(null)
    setDrawError('')
  }, [data, kind])

  useEffect(() => { scheduleDraw() }, [data, kind, colors, colorStops, showGrid, showLabels, seriesFilter, selected, error])

  let nativeTouch = (event: { touches: Array<{ x: number; y: number }> }, moving: boolean) => {
    if (!weapp) return
    let touch = event.touches[0]
    if (touch) (moving ? move : start)(touch.x, touch.y)
  }
  let route = ''
  try { route = Taro.getCurrentInstance().router?.path || '' } catch {}
  let dockOutside = stageDock || route.includes('chart-expand')
  let zoomApi: SpatialZoomApi = {
    zoom: Math.round(camera.zoom * 100),
    setZoom: percent => {
      let nextZoom = clamp(Math.round(percent) / 100, 0.5, 2)
      if (Math.abs(cameraRef.current.zoom - nextZoom) < 0.001) return
      commitCamera({ ...cameraRef.current, zoom: nextZoom })
    },
    front: () => commitCamera({ yaw: 0, pitch: 0, zoom: 1 }),
    reset: () => { setSelected(null); commitCamera(initialCamera) },
  }
  let selectedPoint = selected === null ? undefined : visibleData[selected]
  return <View className='spatial-workbench'>
    <View className='spatial-toolbar'><Text className='spatial-instruction'>拖动旋转 · 滑条缩放 · 点击查看数值</Text></View>
    {isSurface && names.length > 1 && <View className='spatial-series-tabs'><Text>曲面系列</Text><View className='spatial-chip' hoverClass='none' onClick={() => setSeriesFilter(null)}><Text>全部</Text></View>{names.map(name => <View className={name === seriesFilter ? 'spatial-chip active' : 'spatial-chip'} hoverClass='none' key={name} onClick={() => setSeriesFilter(name)}><Text>{name}</Text></View>)}</View>}
    <View id={`${id}-viewport`} className={`spatial-viewport ${id}-viewport`}>
      {size.width > 0 && <Canvas id={id} canvasId={id} width={`${size.width}`} height={`${size.height}`} className='spatial-canvas' style={{ width: '100%', height: '100%' }} disableScroll
        onTouchStart={event => nativeTouch(event, false)} onTouchMove={event => nativeTouch(event, true)}
        onTouchEnd={() => { if (!weapp) return; let last = drag.current; if (last && !last.moved) selectAt(last.x, last.y); drag.current = null; endDrag() }}
        onTouchCancel={() => { drag.current = null; endDrag() }} />}
      {(error || drawError) && <View className='spatial-message'><Text>{error || drawError}</Text></View>}
    </View>
    {!dockOutside && <View className='spatial-dock-row'><SpatialZoomDock api={zoomApi} /></View>}
    <View className='spatial-status'><Text>水平 {Math.round(camera.yaw * 180 / Math.PI)}° · 俯仰 {Math.round(camera.pitch * 180 / Math.PI)}°</Text></View>
    {isSurface ? <View className='palette-value-legend'><Text>低 Z</Text><View className='palette-value-ramp' style={{background: `linear-gradient(90deg, ${colorStops.join(',')})`}}/><Text>高 Z</Text></View> : <View className='spatial-legend'>{names.map((name, index) => <View className='spatial-legend-item' key={name}><View className='spatial-swatch' style={{ background: colors[index % colors.length] }} /><Text>{name}</Text></View>)}</View>}
    <View className='spatial-readout'>{selectedPoint ? <Text>{selectedPoint.label} {selectedPoint.series ? `· ${selectedPoint.series}` : ''} · {kind === 'bar' ? `数值 ${number(selectedPoint.value)}` : `X ${number(selectedPoint.x!)} · Y ${number(selectedPoint.value)} · Z ${number(selectedPoint.z!)}`}</Text> : <Text>{isSurface ? '曲面连接真实 X、Y 网格，Z 为高度。' : kind === 'bar' ? '每个分类保留所有系列，柱高对应数值，负值位于零线下方。' : 'X、Y、Z 分别对应所选数值字段，颜色区分系列。'}</Text>}</View>
  </View>
}
