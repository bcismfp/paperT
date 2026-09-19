import { useEffect } from 'react'
import { View } from '@tarojs/components'
import './pageBackdrop.scss'

/** Decorative, click-through background; no animation loop when disabled. */
export function PageBackdrop() {
  useEffect(() => {
    if (typeof document === 'undefined' || typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const layer=document.getElementById('page-backdrop')
    if (!layer || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let frame=0, x=50,y=30
    const move=(event:PointerEvent)=>{
      x=event.clientX/window.innerWidth*100;y=event.clientY/window.innerHeight*100
      if(!frame)frame=window.requestAnimationFrame(()=>{layer.style.setProperty('--cursor-x',`${x}%`);layer.style.setProperty('--cursor-y',`${y}%`);frame=0})
    }
    const visibility=()=>layer.classList.toggle('is-paused',document.hidden)
    window.addEventListener('pointermove',move,{passive:true});document.addEventListener('visibilitychange',visibility)
    return ()=>{window.removeEventListener('pointermove',move);document.removeEventListener('visibilitychange',visibility);window.cancelAnimationFrame(frame)}
  },[])
  return <View id='page-backdrop' className='page-backdrop' aria-hidden='true'>
    <View className='backdrop-aura aura-blue'/><View className='backdrop-aura aura-mint'/><View className='backdrop-aura aura-violet'/>
    <View className='backdrop-grid'/><View className='backdrop-cursor'/>
    {Array.from({length:14},(_,i)=><View key={i} className={`backdrop-spark spark-${i%3}`} style={{left:`${(i*37+7)%100}%`,top:`${(i*23+11)%100}%`,animationDelay:`-${i*1.7}s`,animationDuration:`${17+i%5*3}s`}}/>)}
  </View>
}
