import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Button, Text, View } from '@tarojs/components'
import './chartExperience.scss'

export function ChartStage({ children, title, hasData, stylePanel }: { children: ReactNode; title: string; hasData: boolean; stylePanel?: ReactNode }) {
  const [expanded, setExpanded] = useState(false)
  const [settings, setSettings] = useState(false)
  const [zoom, setZoom] = useState(100)
  const root = useRef<HTMLElement | null>(null)
  const trigger = useRef<HTMLElement | null>(null)
  useEffect(() => {
    if (!expanded || typeof document === 'undefined') return
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const panel = root.current
    panel?.querySelector<HTMLElement>('.stage-close')?.focus()
    const keydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); setExpanded(false) }
      if (event.key === 'Tab') {
        const items = Array.from(panel?.querySelectorAll<HTMLElement>('[tabindex="0"],button,input') ?? []).filter(el => el.getClientRects().length && !el.hasAttribute('disabled'))
        const first=items[0], last=items[items.length-1]
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus() }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus() }
      }
    }
    document.addEventListener('keydown',keydown)
    return () => { document.body.style.overflow=overflow; document.removeEventListener('keydown',keydown); trigger.current?.focus() }
  },[expanded])
  return <View ref={root} className={`chart-stage ${expanded ? 'is-expanded' : ''}`} role={expanded ? 'dialog' : undefined} aria-modal={expanded || undefined} aria-label={expanded ? `${title} · 放大查看` : undefined}>
    <View className='chart-stage-bar'>
      <View className='stage-heading'><Text className='stage-eyebrow'>{expanded ? 'FOCUS VIEW' : 'LIVE CANVAS'}</Text><Text className='stage-title'>{expanded ? title : '图表预览'}</Text></View>
      {expanded ? <View className='stage-actions'><View className='stage-zoom'><Text>画布宽度</Text>{[100,125,150,200].map(value => <Button {...{tabIndex: 0}} key={value} className={zoom===value?'active':''} onClick={()=>setZoom(value)}>{value}%</Button>)}</View><Button {...{tabIndex: 0}} className='stage-settings-toggle' onClick={()=>setSettings(v=>!v)}>{settings?'收起样式':'样式设置'}</Button><Button {...{tabIndex: 0}} className='stage-close' onClick={()=>setExpanded(false)}>退出放大 ×</Button></View> : <Button ref={trigger} {...{tabIndex: 0}} className='stage-open' disabled={!hasData || undefined} onClick={()=>{setZoom(100);setExpanded(true)}}>⛶ 放大查看</Button>}
    </View>
    <View className={`stage-body ${expanded && settings ? 'with-settings' : ''}`}>
      <View className='chart-stage-scroll'><View className='chart-stage-content' style={{width: expanded ? `${zoom}%` : '100%'}}>{children}</View></View>
      {expanded && settings && <View className='stage-settings'><Text className='stage-settings-title'>即时调整 · 修改自动保留</Text>{stylePanel}</View>}
    </View>
    {expanded && <Text className='stage-footer'>超宽内容在画布内滚动 · 专业图点击查看数值 · 3D 拖动旋转 · Esc 退出</Text>}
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
