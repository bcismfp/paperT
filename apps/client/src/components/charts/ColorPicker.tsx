import { useEffect, useRef, useState } from 'react'
import Taro from '@tarojs/taro'
import { View } from '@tarojs/components'
import './colorPicker.scss'

type HsvColor = { hue: number; saturation: number; value: number }

function hexToHsv(hex: string): HsvColor {
  let normalized = /^#[0-9a-fA-F]{6}$/.test(hex) ? hex.slice(1) : '2563eb'
  let red = Number.parseInt(normalized.slice(0, 2), 16) / 255
  let green = Number.parseInt(normalized.slice(2, 4), 16) / 255
  let blue = Number.parseInt(normalized.slice(4, 6), 16) / 255
  let max = Math.max(red, green, blue)
  let min = Math.min(red, green, blue)
  let delta = max - min
  let hue = 0
  if (delta) {
    if (max === red) hue = 60 * (((green - blue) / delta) % 6)
    else if (max === green) hue = 60 * ((blue - red) / delta + 2)
    else hue = 60 * ((red - green) / delta + 4)
  }
  if (hue < 0) hue += 360
  return { hue, saturation: max ? delta / max : 0, value: max }
}

function hsvToHex({ hue, saturation, value }: HsvColor) {
  let chroma = value * saturation
  let segment = hue / 60
  let second = chroma * (1 - Math.abs((segment % 2) - 1))
  let match = value - chroma
  let [red, green, blue] = segment < 1 ? [chroma, second, 0] : segment < 2 ? [second, chroma, 0] : segment < 3 ? [0, chroma, second] : segment < 4 ? [0, second, chroma] : segment < 5 ? [second, 0, chroma] : [chroma, 0, second]
  return `#${[red, green, blue].map((channel) => Math.round((channel + match) * 255).toString(16).padStart(2, '0')).join('')}`
}

// 拖动时只移动色点，松手再把颜色交给页面，避免小程序滚动把滑动抢走。
export function ColorPicker({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  let [hsv, setHsv] = useState<HsvColor>(() => hexToHsv(value))
  let hsvRef = useRef(hsv)
  let onChangeRef = useRef(onChange)
  let dragMode = useRef<'sv' | 'hue' | null>(null)
  let lastPoint = useRef<{ x: number; y: number } | null>(null)
  let svRect = useRef({ left: 0, top: 0, width: 1, height: 1 })
  let hueRect = useRef({ left: 0, top: 0, width: 1, height: 1 })
  let pickerId = 'papert-color-picker'
  let isWeapp = Taro.getEnv() === Taro.ENV_TYPE.WEAPP
  onChangeRef.current = onChange

  useEffect(() => {
    if (dragMode.current) return
    let next = hexToHsv(value)
    hsvRef.current = next
    setHsv(next)
  }, [value])

  // 记下色块位置，还没排好版时不覆盖。
  let saveRect = (rect: { left: number; top: number; width: number; height: number } | null | undefined, target: { current: { left: number; top: number; width: number; height: number } }) => {
    if (!rect || rect.width <= 2 || rect.height <= 2) return
    target.current = { left: rect.left, top: rect.top, width: rect.width, height: rect.height }
  }
  let fillRects = (done: () => void) => {
    // 开发者工具里也有 document，小程序必须走选择器，不能拿页面外的节点。
    if (!isWeapp && typeof document !== 'undefined') {
      saveRect(document.getElementById(`${pickerId}-sv`)?.getBoundingClientRect(), svRect)
      saveRect(document.getElementById(`${pickerId}-hue`)?.getBoundingClientRect(), hueRect)
      done()
      return
    }
    let query = Taro.createSelectorQuery()
    let page = Taro.getCurrentInstance().page
    if (page) query = query.in(page as never)
    query.select(`#${pickerId}-sv`).boundingClientRect().select(`#${pickerId}-hue`).boundingClientRect().exec((rects) => {
      saveRect(rects?.[0], svRect)
      saveRect(rects?.[1], hueRect)
      done()
    })
  }

  useEffect(() => {
    let stopped = false
    let attempt = 0
    let measure = () => {
      if (stopped) return
      fillRects(() => {
        attempt += 1
        if (stopped || attempt >= 8) return
        if (svRect.current.width <= 2 || hueRect.current.width <= 2) setTimeout(measure, 40)
      })
    }
    measure()
    return () => { stopped = true }
  }, [])

  let pointOf = (event: any) => {
    let touch = event?.touches?.[0] || event?.changedTouches?.[0]
    if (!touch) return null
    let x = typeof touch.clientX === 'number' ? touch.clientX : touch.pageX
    let y = typeof touch.clientY === 'number' ? touch.clientY : touch.pageY
    if (typeof x !== 'number' || typeof y !== 'number') return null
    return { x, y }
  }
  let paint = (mode: 'sv' | 'hue', point: { x: number; y: number }, live: boolean) => {
    let rect = mode === 'sv' ? svRect.current : hueRect.current
    if (rect.width <= 2 || rect.height <= 2) return
    let next = mode === 'sv'
      ? { ...hsvRef.current, saturation: Math.max(0, Math.min(1, (point.x - rect.left) / rect.width)), value: 1 - Math.max(0, Math.min(1, (point.y - rect.top) / rect.height)) }
      : { ...hsvRef.current, hue: Math.max(0, Math.min(360, ((point.x - rect.left) / rect.width) * 360)) }
    hsvRef.current = next
    if (live) setHsv(next)
  }
  let updateColor = (event: any) => {
    if (!dragMode.current) return
    let point = pointOf(event)
    if (!point) return
    lastPoint.current = point
    paint(dragMode.current, point, true)
  }
  let beginDrag = (mode: 'sv' | 'hue', event: any) => {
    dragMode.current = mode
    let point = pointOf(event)
    if (point) lastPoint.current = point
    fillRects(() => {
      if (dragMode.current !== mode || !lastPoint.current) return
      paint(mode, lastPoint.current, true)
    })
  }
  let endDrag = () => {
    let mode = dragMode.current
    if (!mode) return
    let point = lastPoint.current
    dragMode.current = null
    let commit = () => {
      if (point) paint(mode, point, false)
      let hex = hsvToHex(hsvRef.current)
      let next = { ...hsvRef.current }
      setTimeout(() => {
        setHsv(next)
        onChangeRef.current(hex)
      }, 0)
    }
    let rect = mode === 'sv' ? svRect.current : hueRect.current
    if (rect.width > 2 && rect.height > 2) commit()
    else fillRects(commit)
  }

  useEffect(() => {
    if (isWeapp || typeof document === 'undefined') return
    let svElement = document.getElementById(`${pickerId}-sv`)
    let hueElement = document.getElementById(`${pickerId}-hue`)
    let bindMouse = (element: HTMLElement | null, mode: 'sv' | 'hue') => {
      if (!element) return () => undefined
      let onMouseDown = (event: MouseEvent) => {
        event.preventDefault()
        beginDrag(mode, event)
      }
      element.addEventListener('mousedown', onMouseDown)
      return () => element.removeEventListener('mousedown', onMouseDown)
    }
    let unbindSv = bindMouse(svElement, 'sv')
    let unbindHue = bindMouse(hueElement, 'hue')
    let onMouseMove = (event: MouseEvent) => updateColor(event)
    let onMouseUp = () => endDrag()
    window.addEventListener('mousemove', onMouseMove)
    window.addEventListener('mouseup', onMouseUp)
    window.addEventListener('blur', onMouseUp)
    return () => {
      unbindSv()
      unbindHue()
      window.removeEventListener('mousemove', onMouseMove)
      window.removeEventListener('mouseup', onMouseUp)
      window.removeEventListener('blur', onMouseUp)
    }
  }, [])

  return <View className='drag-color-picker'>
    <View id={`${pickerId}-sv`} className='color-saturation-box' hoverClass='none' catchMove style={{ background: `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, hsl(${hsv.hue}, 100%, 50%))` }} onTouchStart={(event) => beginDrag('sv', event)} onTouchMove={updateColor} onTouchEnd={endDrag} onTouchCancel={endDrag}>
      <View className='color-sv-handle' style={{ left: `${hsv.saturation * 100}%`, top: `${(1 - hsv.value) * 100}%`, background: hsvToHex(hsv) }} />
    </View>
    <View id={`${pickerId}-hue`} className='color-hue-track' hoverClass='none' catchMove onTouchStart={(event) => beginDrag('hue', event)} onTouchMove={updateColor} onTouchEnd={endDrag} onTouchCancel={endDrag}>
      <View className='color-hue-handle' style={{ left: `${(hsv.hue / 360) * 100}%`, background: hsvToHex({ hue: hsv.hue, saturation: 1, value: 1 }) }} />
    </View>
  </View>
}
