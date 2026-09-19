import { computePca, computeRoc, featureTable, layoutSankey, partitionSunburst, unique, type ScientificPoint, type XY } from './scientificMath'
import { categoryColors, colorAt, readableInk } from './colorDesign'
export type ScientificKind = 'area'|'sunburst'|'sankey'|'parallel'|'bump'|'pca'|'roc'
export type PlotStyle = {showGrid:boolean;showLabels:boolean;showValues:boolean;fontSize?:number;lineWidth?:number;fillOpacity?:number;height?:'compact'|'standard'|'large'}
export type Shape = {type:'path'|'rect'|'circle'|'text'|'sector';points?:XY[];x?:number;y?:number;width?:number;height?:number;r?:number;inner?:number;start?:number;end?:number;text?:string;align?:'left'|'center'|'right';color:string;fill?:string;weight?:number;detail?:string}
export type Scene = {shapes:Shape[];legend:{name:string;color:string}[];description:string;error:string;summary:string[]}
const num=(v:number)=>Number(v.toPrecision(4)).toString()
const rgba=(c:string,alpha:number)=>`rgba(${parseInt(c.slice(1,3),16)},${parseInt(c.slice(3,5),16)},${parseInt(c.slice(5,7),16)},${alpha})`
const extent=(values:number[],zero=false):[number,number]=>{let lo=Math.min(...values, ...(zero?[0]:[])),hi=Math.max(...values,...(zero?[0]:[]));if(lo===hi){const pad=Math.max(Math.abs(lo)*.05,1);lo-=pad;hi+=pad}return [lo,hi]}
export function buildScientificScene(kind:ScientificKind,data:ScientificPoint[],width:number,height:number,colors:string[],style:PlotStyle,positive=''):Scene {
  const scene:Scene={shapes:[],legend:[],description:'',error:'',summary:[]},shapes=scene.shapes
  const font=style.fontSize??12,weight=style.lineWidth??2.5
  const fit=(value:string,pixels:number)=>{const count=Math.max(2,Math.floor(pixels/font));return value.length>count?value.slice(0,count-1)+'…':value}
  const line=(points:XY[],color='#bccce0',w=1,detail?:string,fill?:string)=>shapes.push({type:'path',points,color,weight:w,detail,fill})
  const text=(value:string,x:number,y:number,align:'left'|'center'|'right'='center',color='#637a96')=>shapes.push({type:'text',text:value,x,y,align,color})
  const dot=(x:number,y:number,color:string,detail:string,r=4)=>shapes.push({type:'circle',x,y,r,color,fill:color,detail})
  const square=kind==='roc'?Math.min(width-140,height-108):0
  const left=square?(width-square)/2:64,right=square?left+square:width-76,top=44,bottom=square?top+square:height-64,pw=right-left,ph=bottom-top
  const xLabels=(labels:string[])=>labels.forEach((name,i)=>{if(style.showLabels&&(labels.length<10||i%Math.ceil(labels.length/8)===0||i===labels.length-1))text(fit(name,Math.max(32,pw/Math.min(8,labels.length)*.85)),labels.length===1?(left+right)/2:left+i/(labels.length-1)*pw,bottom+24)})
  const axes=(xd:[number,number],yd:[number,number],xName:string,yName:string)=>{
    const x=(v:number)=>left+(v-xd[0])/(xd[1]-xd[0])*pw,y=(v:number)=>bottom-(v-yd[0])/(yd[1]-yd[0])*ph
    for(let i=0;i<=4;i++){const a=xd[0]+(xd[1]-xd[0])*i/4,b=yd[0]+(yd[1]-yd[0])*i/4;if(style.showGrid){line([[x(a),top],[x(a),bottom]],'#edf2f8');line([[left,y(b)],[right,y(b)]],'#edf2f8')}if(style.showLabels){text(num(a),x(a),bottom+22);text(num(b),left-12,y(b),'right')}}
    line([[left,top],[left,bottom],[right,bottom]])
    if(style.showLabels){text(xName,(left+right)/2,bottom+46);text(yName,left,18,'left')}
    return {x,y}
  }
  if(!data.length){scene.error='没有有效数据。';return scene}
  if(kind==='pca'){
    const pca=computePca(data);if(pca.error){scene.error=pca.error;return scene}
    const groups=unique(pca.scores.map(p=>p.group??'样本')),palette=categoryColors(colors,groups.length)
    const xd=extent(pca.scores.map(p=>p.x)),yd=extent(pca.scores.map(p=>p.y))
    // Preserve equal screen distance per score unit, even on a wide viewport.
    const unit=Math.max((xd[1]-xd[0])/pw,(yd[1]-yd[0])/ph)*1.1,cx=(xd[0]+xd[1])/2,cy=(yd[0]+yd[1])/2
    const xy=axes([cx-unit*pw/2,cx+unit*pw/2],[cy-unit*ph/2,cy+unit*ph/2],`PC1 · ${(pca.ratios[0]*100).toFixed(1)}%`,`PC2 · ${(pca.ratios[1]*100).toFixed(1)}%`)
    pca.scores.forEach(p=>dot(xy.x(p.x),xy.y(p.y),palette[groups.indexOf(p.group??'样本')],`${p.label}${p.group?' · '+p.group:''}｜PC1 ${num(p.x)} · PC2 ${num(p.y)}`,5))
    scene.legend=groups.map((name,i)=>({name,color:palette[i]}))
    scene.summary=[`完整样本 ${pca.scores.length} · 移除缺失样本 ${pca.omitted}`,`前两主成分解释 ${((pca.ratios[0]+pca.ratios[1])*100).toFixed(1)}% 的标准化方差`,...(pca.constants.length?[`已移除常量列：${pca.constants.join('、')}`]:[])]
    scene.description='PCA 将多个标准化指标压缩到两个新坐标。每个点是一条样本；距离只反映这两个方向上的差异，须结合解释率阅读，不代表因果或显著性。'
  } else if(kind==='roc'){
    const roc=computeRoc(data,positive);if(roc.error){scene.error=roc.error;return scene}
    const xy=axes([0,1],[0,1],'FPR · 假阳性率','TPR · 真阳性率')
    line([[xy.x(0),xy.y(0)],[xy.x(1),xy.y(1)]],'#aebdce',1)
    line(roc.points.map(p=>[xy.x(p.x),xy.y(p.y)]),colors[0],weight)
    roc.points.forEach(p=>dot(xy.x(p.x),xy.y(p.y),colors[0],`阈值 ≥ ${p.threshold===Infinity?'∞':num(p.threshold)}｜FPR ${(p.x*100).toFixed(1)}% · TPR ${(p.y*100).toFixed(1)}%`))
    scene.summary=[`AUC = ${roc.auc.toFixed(3)}`,`阳性 ${roc.positives} · 阴性 ${roc.negatives} · 相同分数合并阈值`]
    scene.legend=[{name:'ROC 曲线',color:colors[0]},{name:'随机基线 AUC 0.5',color:'#aebdce'}]
    scene.description='分数越高越倾向于所选阳性。横轴 FPR 是把阴性错判为阳性的比例，纵轴 TPR 是找到真实阳性的比例。改变阈值得到曲线，越靠近左上角通常越好；AUC 是曲线下面积。切换阳性类别不会反转原始分数。点击折点查看阈值；当前数据的效果不能代替独立测试集验证。'
  } else if(kind==='sunburst'){
    const tree=partitionSunburst(data);if(tree.error){scene.error=tree.error;return scene}
    const depth=Math.max(...tree.nodes.map(n=>n.depth)),radius=Math.min(width,height)/2-28,cx=width/2,cy=height/2,inner=radius*.22,band=(radius-inner)/depth
    if(band<12){scene.error='层级较深，请放大画布或减少层级。';return scene}
    const palette=categoryColors(colors,tree.root.children.length)
    tree.nodes.forEach(n=>{
      const r0=inner+(n.depth-1)*band,r1=r0+band-1,color=colorAt([palette[n.branch],'#e7edf7'],(n.depth-1)/(depth+1)),mid=(n.start+n.end)/2,r=(r0+r1)/2
      shapes.push({type:'sector',x:cx,y:cy,r:r1,inner:r0,start:n.start,end:n.end,color:'#ffffff',fill:color,weight:1,detail:`${n.path.join(' / ')}｜${num(n.value)} · 占总量 ${(n.value/tree.root.value*100).toFixed(1)}%`})
      if(style.showLabels&&(n.end-n.start)*r>Math.max(38,Math.min(n.name.length,6)*font)&&band>font+3)text(n.name.length>6?n.name.slice(0,5)+'…':n.name,cx+Math.cos(mid)*r,cy+Math.sin(mid)*r,'center',readableInk(color))
    })
    text('总量',cx,cy-10);text(num(tree.root.value),cx,cy+10,'center','#284569')
    scene.legend=tree.root.children.map((n,i)=>({name:`${n.name} · ${num(n.value)}`,color:palette[i]}))
    scene.summary=[`${depth} 层 · ${tree.nodes.length} 个节点`]
    scene.description='从内向外是父级到子级；子扇区的角度之和等于父扇区。相同一级分支使用同色系。点击扇区查看完整路径、数值与占比；只输入叶节点，不重复输入父级合计。'
  } else if(kind==='sankey'){
    const flow=layoutSankey(data,width,height);if(flow.error){scene.error=flow.error;return scene}
    const sources=unique(flow.links.map(l=>l.source)),palette=categoryColors(colors,sources.length)
    flow.links.forEach(l=>{
      const dx=l.x1-l.x0
      const curve=(offset:number)=>Array.from({length:33},(_,i)=>{const t=i/32,u=1-t;return [u*u*u*l.x0+3*u*u*t*(l.x0+dx*.5)+3*u*t*t*(l.x1-dx*.5)+t*t*t*l.x1,u*u*u*(l.y0+offset)+3*u*u*t*(l.y0+offset)+3*u*t*t*(l.y1+offset)+t*t*t*(l.y1+offset)] as XY})
      const color=palette[sources.indexOf(l.source)]
      line([...curve(-l.width/2),...curve(l.width/2).reverse()],color,.5,`${l.source} → ${l.target}｜流量 ${num(l.value)}`,rgba(color,.38))
    })
    flow.nodes.forEach(n=>{const source=n.x<width/2,color=source?palette[sources.indexOf(n.name)]:'#647d9c';shapes.push({type:'rect',x:n.x,y:n.y,width:n.width,height:n.height,color,fill:color,detail:`${source?'来源':'去向'} ${n.name}｜总流量 ${num(n.value)}`});if(style.showLabels){text(fit(n.name,85),source?n.x-9:n.x+n.width+9,n.y+n.height/2-7,source?'right':'left');if(style.showValues)text(num(n.value),source?n.x-9:n.x+n.width+9,n.y+n.height/2+11,source?'right':'left')}})
    scene.summary=[`总流量 ${num(flow.total)} · ${sources.length} 个来源 · ${unique(flow.links.map(l=>l.target)).length} 个去向`]
    scene.description='每条带状连线从来源节点的一个区间连接到去向节点的对应区间。带宽与流量成正比，节点高度等于相连流量之和；当前展示两阶段流向。点击连线核对数量。'
  } else if(kind==='parallel'){
    const table=featureTable(data);if(table.features.length<2||table.duplicate){scene.error=table.duplicate?'同一样本有重复指标，请检查数据映射。':'平行坐标需要至少两个数值指标。';return scene}
    if(table.features.some(f=>!table.rows.some(r=>r.values.has(f)))){scene.error='存在没有有效数值的指标，请取消选择该指标后再绘制。';return scene}
    const n=table.features.length,domains=table.features.map(f=>extent(table.rows.flatMap(r=>r.values.has(f)?[r.values.get(f)!]:[]))),x=(i:number)=>left+i/(n-1)*pw,y=(v:number,i:number)=>bottom-(v-domains[i][0])/(domains[i][1]-domains[i][0])*ph,palette=categoryColors(colors,table.rows.length)
    table.features.forEach((f,i)=>{line([[x(i),top],[x(i),bottom]],'#c7d5e7',1.4);if(style.showLabels){text(fit(f,pw/(n-1)-20),x(i),top-22);[0,.5,1].forEach(t=>{const v=domains[i][0]+(domains[i][1]-domains[i][0])*t;text(num(v),x(i)-7,y(v,i),'right');line([[x(i)-3,y(v,i)],[x(i)+3,y(v,i)]])})}})
    table.rows.forEach((row,index)=>{let points:XY[]=[];const detail=`${row.label}｜`+table.features.map(f=>`${f} ${row.values.has(f)?num(row.values.get(f)!):'缺失'}`).join(' · ');const flush=()=>{if(points.length>1)line(points,palette[index],weight,detail);points=[]};table.features.forEach((f,i)=>{const v=row.values.get(f);if(v===undefined){flush();return}points.push([x(i),y(v,i)]);dot(x(i),y(v,i),palette[index],detail,3)});flush()})
    scene.legend=table.rows.map((row,i)=>({name:row.label,color:palette[i]}))
    scene.description='每根竖轴是一个指标，每条同色轨迹是一个样本。轴使用各自数值范围，线与轴的交点就是原始数值；斜率不能跨单位比较。缺失指标处断线，不补零。点击轨迹查看原始值。'
  } else if(kind==='bump'||kind==='area'){
    const labels=unique(data.map(p=>p.label)),names=unique(data.map(p=>p.series??'数值')),palette=categoryColors(colors,names.length)
    const pairs=new Map<string,ScientificPoint>();let duplicate=false
    data.forEach(p=>{const key=JSON.stringify([p.label,p.series??'数值']);if(pairs.has(key))duplicate=true;pairs.set(key,p)})
    if(duplicate){scene.error='同一横轴与系列存在重复值，请先汇总后绘制。';return scene}
    if(kind==='bump'&&data.some(p=>p.value<1||!Number.isInteger(p.value))){scene.error='凹凸图使用正整数排名，1 为第一名；请先将原始指标转换为排名。';return scene}
    const yd=kind==='bump'?[1,Math.max(2,...data.map(p=>p.value))] as [number,number]:extent(data.map(p=>p.value),true)
    const x=(i:number)=>labels.length===1?(left+right)/2:left+i/(labels.length-1)*pw,y=(v:number)=>kind==='bump'?top+(v-1)/(yd[1]-1)*ph:bottom-(v-yd[0])/(yd[1]-yd[0])*ph
    const ticks=kind==='bump'?(yd[1]<=12?Array.from({length:yd[1]},(_,i)=>i+1):Array.from({length:11},(_,i)=>1+Math.round(i*(yd[1]-1)/10))):Array.from({length:5},(_,i)=>yd[0]+i/4*(yd[1]-yd[0]))
    ticks.forEach(v=>{if(style.showGrid)line([[left,y(v)],[right,y(v)]],'#e5edf7');if(style.showLabels)text(num(v),left-12,y(v),'right')});xLabels(labels)
    if(style.showLabels)text(kind==='bump'?'排名 · 1 在顶部':'数值 · 填充至零基线',left,17,'left')
    names.forEach((name,si)=>{let points:XY[]=[];const flush=()=>{if(points.length){if(kind==='area')line([[points[0][0],y(0)],...points,[points[points.length-1][0],y(0)]],palette[si],0,`${name} · 面积填充`,rgba(palette[si],style.fillOpacity??.32));line(points,palette[si],weight,name)}points=[]};labels.forEach((label,i)=>{const p=pairs.get(JSON.stringify([label,name]));if(!p){flush();return}points.push([x(i),y(p.value)])});flush();labels.forEach((label,i)=>{const p=pairs.get(JSON.stringify([label,name]));if(!p)return;dot(x(i),y(p.value),palette[si],`${name} · ${label}｜${kind==='bump'?'排名 ':''}${num(p.value)}`,kind==='bump'?5:3);if(style.showValues&&labels.length*names.length<=24)text(num(p.value),x(i),y(p.value)-13,'center',palette[si]);if(style.showLabels&&kind==='bump'&&i===labels.length-1)text(fit(name,width-right-18),right+12,y(p.value),'left',palette[si])})})
    scene.legend=names.map((name,i)=>({name,color:palette[i]}))
    scene.description=kind==='bump'?'同色线连接同一对象在各期的排名，交叉意味着名次互换，不表示总量变化。并列排名可重合，缺失期断线；点击节点查看具体名次。':'面积从每条系列曲线填充至零基线，强化规模感。多系列以透明叠加显示，不是堆叠总量；缺失处断开，点击点查看数值。'
  }
  return scene
}

export function hitShape(shape:Shape,x:number,y:number) {
  if(!shape.detail)return false
  if(shape.type==='circle')return Math.hypot(x-shape.x!,y-shape.y!)<Math.max(shape.r!+5,9)
  if(shape.type==='rect')return x>=shape.x!&&x<=shape.x!+shape.width!&&y>=shape.y!&&y<=shape.y!+shape.height!
  if(shape.type==='sector'){const dx=x-shape.x!,dy=y-shape.y!,r=Math.hypot(dx,dy);let a=Math.atan2(dy,dx);while(a<shape.start!)a+=Math.PI*2;return r>=shape.inner!&&r<=shape.r!&&a<=shape.end!}
  if(shape.type==='path'){
    const points=shape.points!
    if(shape.fill){let inside=false;for(let i=0,j=points.length-1;i<points.length;j=i++){const a=points[i],b=points[j];if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])inside=!inside}if(inside)return true}
    for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i],dx=b[0]-a[0],dy=b[1]-a[1],t=Math.max(0,Math.min(1,((x-a[0])*dx+(y-a[1])*dy)/(dx*dx+dy*dy||1)));if(Math.hypot(x-a[0]-t*dx,y-a[1]-t*dy)<6)return true}
  }
  return false
}
