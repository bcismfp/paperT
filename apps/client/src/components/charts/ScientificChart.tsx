import { useEffect, useMemo, useRef, useState } from 'react'
import Taro from '@tarojs/taro'
import { Button, Canvas, Text, View } from '@tarojs/components'
import { buildScientificScene, hitShape, type PlotStyle, type ScientificKind } from './scientificScene'
import { computePca, unique, type ScientificPoint } from './scientificMath'
import './scientific.scss'
let sequence=0
export function ScientificChart({kind,data,colors,styleConfig,positiveValue,onPositiveChange}:{kind:ScientificKind;data:ScientificPoint[];colors:string[];styleConfig:PlotStyle;positiveValue?:string;onPositiveChange?:(value:string)=>void}) {
  const [id]=useState(()=>`scientific-${++sequence}`)
  const [size,setSize]=useState({width:520,height:380})
  const [detail,setDetail]=useState('')
  const [localPositive,setLocalPositive]=useState('')
  const positiveChoice=positiveValue??localPositive
  const setPositiveChoice=onPositiveChange??setLocalPositive
  const [showLoadings,setShowLoadings]=useState(false)
  const [canvasError,setCanvasError]=useState('')
  const classes=unique(data.map(p=>p.series??''))
  const positive=classes.includes(positiveChoice)?positiveChoice:classes.find(c=>/^(阳性|1|true|positive)$/i.test(c))??classes[classes.length-1]??''
  const minimumWidth=kind==='parallel'?Math.max(480,classes.length*115):['sunburst','roc','pca'].includes(kind)?320:kind==='sankey'?520:440
  const minimumHeight=kind==='sankey'?Math.max(360,(Math.max(unique(data.map(p=>p.label)).length,classes.length))*32+90):kind==='roc'?280:320
  const scene=useMemo(()=>buildScientificScene(kind,data,size.width,size.height,colors,styleConfig,positive),[kind,data,size,colors,styleConfig,positive])
  const sceneRef=useRef(scene);sceneRef.current=scene
  const dpr=typeof window==='undefined'?1:Math.min(2,window.devicePixelRatio||1)
  useEffect(()=>{setDetail('');setCanvasError('')},[data,kind,positive])
  useEffect(()=>{
    const measure=()=>Taro.createSelectorQuery().select(`#${id}-scroll`).boundingClientRect().select(`#${id}-frame`).boundingClientRect().exec(rects=>{
      if(rects[0]?.width>0&&rects[1]?.height>0){const width=Math.max(minimumWidth,Math.round(rects[0].width)),height=Math.round(rects[1].height);setSize(old=>old.width===width&&old.height===height?old:{width,height})}
    })
    Taro.nextTick(measure)
    const outer=typeof document==='undefined'?null:document.getElementById(`${id}-scroll`),frame=typeof document==='undefined'?null:document.getElementById(`${id}-frame`)
    const observer=typeof ResizeObserver!=='undefined'?new ResizeObserver(measure):null
    if(outer)observer?.observe(outer);if(frame)observer?.observe(frame)
    Taro.onWindowResize(measure)
    return ()=>{observer?.disconnect();Taro.offWindowResize(measure)}
  },[id,minimumWidth,minimumHeight])
  const pick=(x:number,y:number)=>{const hit=[...sceneRef.current.shapes].reverse().find(shape=>hitShape(shape,x,y));setDetail(hit?.detail??'')}
  useEffect(()=>{
    if(typeof document==='undefined')return
    const el=document.getElementById(`${id}-frame`)
    if(!el)return
    const click=(event:MouseEvent)=>{const rect=el.getBoundingClientRect();pick(event.clientX-rect.left,event.clientY-rect.top)}
    el.addEventListener('click',click)
    return ()=>el.removeEventListener('click',click)
  },[id])
  useEffect(()=>{
    let cancelled=false,frame=0,attempts=0
    const draw=()=>{
      if(cancelled)return
      try{
        // Taro H5 queues paths but applies text/save/restore immediately. Use the
        // synchronous browser API so each shape keeps its own alignment and font.
        let context: Taro.CanvasContext
        if(Taro.getEnv()===Taro.ENV_TYPE.WEB&&typeof document!=='undefined'){
          const host=document.getElementById(id)
          const canvas=host instanceof HTMLCanvasElement?host:host?.querySelector('canvas')
          const native=canvas?.getContext('2d')
          if(!native){if(attempts++<12){frame=requestAnimationFrame(draw);return}throw new Error('Canvas not ready')}
          native.setTransform(1,0,0,1,0,0)
          const adapter:Record<string,unknown>={draw:()=>{},setFontSize:(n:number)=>{native.font=`${n}px "Microsoft YaHei", sans-serif`},setTextBaseline:(v:CanvasTextBaseline)=>{native.textBaseline=v},setTextAlign:(v:CanvasTextAlign)=>{native.textAlign=v},setFillStyle:(v:string)=>{native.fillStyle=v},setStrokeStyle:(v:string)=>{native.strokeStyle=v},setLineWidth:(v:number)=>{native.lineWidth=v}}
          for(const key of ['clearRect','save','restore','scale','fillText','beginPath','moveTo','lineTo','closePath','fill','stroke','arc','fillRect'] as const)adapter[key]=native[key].bind(native)
          context=adapter as unknown as Taro.CanvasContext
        }else context=Taro.createCanvasContext(id)
        context.clearRect(0,0,size.width*dpr,size.height*dpr)
        context.save();context.scale(dpr,dpr)
        context.setFontSize(styleConfig.fontSize??12)
        context.setTextBaseline('middle')
        for(const shape of scene.shapes){
          context.setStrokeStyle(shape.color);context.setFillStyle(shape.fill??shape.color);context.setLineWidth(shape.weight??1)
          if(shape.type==='text'){context.setTextAlign(shape.align??'center');context.fillText(shape.text!,shape.x!,shape.y!);continue}
          context.beginPath()
          if(shape.type==='path'){const points=shape.points!;if(!points.length)continue;context.moveTo(...points[0]);points.slice(1).forEach(p=>context.lineTo(...p));if(shape.fill){context.closePath();context.fill()}if(shape.weight)context.stroke()}
          if(shape.type==='circle'){context.arc(shape.x!,shape.y!,shape.r!,0,2*Math.PI);context.fill();context.setStrokeStyle('#ffffff');context.setLineWidth(1);context.stroke()}
          if(shape.type==='rect')context.fillRect(shape.x!,shape.y!,shape.width!,shape.height!)
          if(shape.type==='sector'){const {x,y,r,inner,start,end}=shape;context.arc(x!,y!,r!,start!,end!);context.arc(x!,y!,inner!,end!,start!,true);context.closePath();context.fill();context.stroke()}
        }
        context.restore();context.draw()
      }catch{setCanvasError('绘图失败，请切换图表后重试。')}
    }
    Taro.nextTick(draw)
    return ()=>{cancelled=true;if(frame)cancelAnimationFrame(frame)}
  },[id,scene,size,dpr,styleConfig.fontSize])
  const pca=useMemo(()=>kind==='pca'?computePca(data):null,[kind,data])
  return <View className={`scientific-chart scientific-${kind}`}>
    {kind==='roc'&&<View className='scientific-options'><Text>阳性类别</Text>{classes.map(name=><Button className={positive===name?'active':''} key={name} onClick={()=>setPositiveChoice(name)}>{name||'未填写'}</Button>)}</View>}
    {(scene.error||canvasError)?<View className='scientific-error'>{scene.error||canvasError}</View>:null}
    <View id={`${id}-scroll`} className='scientific-scroll' style={{display:scene.error?'none':undefined}}>
      <View id={`${id}-frame`} className='scientific-frame' style={{width:`${size.width}px`,minHeight:`${minimumHeight}px`,height:kind==='roc'?`${Math.max(280,Math.min(size.width-32,styleConfig.height==='large'?600:styleConfig.height==='compact'?320:440))}px`:undefined}}>
        <Canvas key={`${size.width}-${size.height}-${dpr}`} id={id} canvasId={id} width={`${Math.round(size.width*dpr)}`} height={`${Math.round(size.height*dpr)}`} style={{width:`${size.width}px`,height:`${size.height}px`}} onTouchEnd={event=>{if(Taro.getEnv()===Taro.ENV_TYPE.WEB)return;const point=event.changedTouches[0];if(point)pick(point.x,point.y)}}/>
      </View>
    </View>
    {!!scene.legend.length&&<View className='scientific-legend'>{scene.legend.map((entry,i)=><View className='scientific-legend-item' key={`${entry.name}-${i}`}><View className='scientific-swatch' style={{background:entry.color}}/><Text>{entry.name}</Text></View>)}</View>}
    {detail&&<View className='scientific-detail' aria-live='polite'>{detail}</View>}
    {!!scene.summary.length&&<View className='scientific-summary'>{scene.summary.map(s=><Text className='scientific-summary-item' key={s}>{s}</Text>)}</View>}
    <Text className='scientific-description'>{scene.description}</Text>
    {pca&&!pca.error&&<View className='scientific-loadings'><Button onClick={()=>setShowLoadings(v=>!v)}>{showLoadings?'收起':'查看'}主成分系数</Button>{showLoadings&&<><Text>以下系数乘以标准化后的指标并求和得到主成分坐标；正负号可以整体翻转而不改变结果。</Text><View className='loadings-row'><Text>指标</Text><Text>PC1</Text><Text>PC2</Text></View>{pca.loadings.map(l=><View className='loadings-row' key={l.feature}><Text>{l.feature}</Text><Text>{l.pc1.toFixed(3)}</Text><Text>{l.pc2.toFixed(3)}</Text></View>)}</>}</View>}
  </View>
}
