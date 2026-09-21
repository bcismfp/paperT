import { useEffect, useRef, useState, type ReactNode } from 'react'
import Taro from '@tarojs/taro'
import { Button, Text, View } from '@tarojs/components'
import './chartExperience.scss'

export function ChartStage({ children, title, hasData, stylePanel, expanded = false, onExpandChange, zoom = 100, onZoomChange, settings = false, onSettingsChange }: { children: ReactNode; title: string; hasData: boolean; stylePanel?: ReactNode; expanded?: boolean; onExpandChange?: (expanded: boolean) => void; zoom?: number; onZoomChange?: (zoom: number) => void; settings?: boolean; onSettingsChange?: (settings: boolean) => void }) {
  const root = useRef<HTMLElement | null>(null)
  const trigger = useRef<HTMLElement | null>(null)
  let weapp = Taro.getEnv() === Taro.ENV_TYPE.WEAPP
  useEffect(() => {
    if (!expanded || typeof document === 'undefined') return
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const panel = root.current
    panel?.querySelector<HTMLElement>('.stage-close')?.focus()
    const keydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); onExpandChange?.(false) }
      if (event.key === 'Tab') {
        const items = Array.from(panel?.querySelectorAll<HTMLElement>('[tabindex="0"],button,input') ?? []).filter(el => el.getClientRects().length && !el.hasAttribute('disabled'))
        const first=items[0], last=items[items.length-1]
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus() }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus() }
      }
    }
    document.addEventListener('keydown',keydown)
    return () => { document.body.style.overflow=overflow; document.removeEventListener('keydown',keydown); trigger.current?.focus() }
  },[expanded, onExpandChange])
  let openExpanded = () => {
    onZoomChange?.(100)
    onSettingsChange?.(false)
    onExpandChange?.(true)
    if (weapp) Taro.pageScrollTo({ scrollTop: 0, duration: 0 })
    else if (typeof window !== 'undefined') window.scrollTo(0, 0)
  }
  let action = (className: string, onClick: () => void, label: string, active?: boolean) =>
    <Button key={label} hoverClass='none' {...{tabIndex: 0}} className={`${className}${active ? ' active' : ''}`} onClick={onClick}>{label}</Button>
  return <View ref={root} className={`chart-stage ${expanded ? 'is-expanded' : ''}`} role={expanded ? 'dialog' : undefined} aria-modal={expanded || undefined} aria-label={expanded ? `${title} · 放大查看` : undefined}>
    <View className='chart-stage-bar'>
      <View className='stage-heading'><Text className='stage-eyebrow'>{expanded ? 'FOCUS VIEW' : 'LIVE CANVAS'}</Text><Text className='stage-title'>{expanded ? title : '图表预览'}</Text></View>
      {!weapp && <View className={`stage-actions${expanded ? '' : ' is-hidden'}`}><View className='stage-zoom'><Text>画布宽度</Text>{[100,125,150,200].map(value => action('zoom-btn', () => onZoomChange?.(value), `${value}%`, zoom===value))}</View>{action('stage-settings-toggle', () => onSettingsChange?.(!settings), settings?'收起样式':'样式设置')}{action('stage-close', () => onExpandChange?.(false), '退出放大 ×')}</View>}
      {weapp ? <View ref={trigger} className={`stage-open${hasData ? '' : ' is-disabled'}`} hoverClass='none' onClick={() => { if (hasData) openExpanded() }}><Text>⛶ 放大查看</Text></View> : <Button ref={trigger} hoverClass='none' {...{tabIndex: 0}} className={`stage-open${expanded ? ' is-hidden' : ''}`} disabled={!hasData || undefined} onClick={openExpanded}>⛶ 放大查看</Button>}
    </View>
    <View className={`stage-body ${expanded && settings ? 'with-settings' : ''}`}>
      <View className='chart-stage-scroll'><View className='chart-stage-content' style={{width: expanded ? `${zoom}%` : '100%'}}>{children}</View></View>
      {expanded && settings && <View className='stage-settings'><Text className='stage-settings-title'>即时调整 · 修改自动保留</Text>{stylePanel}</View>}
    </View>
    {expanded && !weapp && <Text className='stage-footer'>超宽内容在画布内滚动 · 专业图点击查看数值 · 3D 拖动旋转 · Esc 退出</Text>}
  </View>
}

export function PlayfulScene() {
  const [scene,setScene]=useState(0)
  useEffect(() => {
    if (typeof document === 'undefined') return
    const heading=document.querySelector<HTMLElement>('.heading')
    if (!heading) return
    heading.style.setProperty('--play-accent', ['#769ef5','#5fc3b4','#b09bea'][scene])
    if (typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const move=(event: PointerEvent)=> {
      const rect=heading.getBoundingClientRect()
      heading.style.setProperty('--play-x', `${(event.clientX-rect.left)/rect.width*100}%`)
      heading.style.setProperty('--play-y', `${(event.clientY-rect.top)/rect.height*100}%`)
    }
    heading.addEventListener('pointermove',move)
    return ()=>{heading.removeEventListener('pointermove',move);heading.style.removeProperty('--play-accent')}
  },[scene])
  return <Button className={`playful-scene scene-${scene}`} aria-label='切换工作台动态场景' onClick={()=>setScene(value=>(value+1)%3)}>
    <View className='scene-art'><View className='scene-orbit orbit-a'/><View className='scene-orbit orbit-b'/><View className='scene-core'>✦</View>{[0,1,2,3,4].map(i=><View key={i} className={`scene-column column-${i}`} />)}</View>
    <View className='scene-caption'><Text>{['数据星环','节奏波形','空间积木'][scene]}</Text><Text>点一下，换个灵感</Text></View>
  </Button>
}
