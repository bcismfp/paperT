export type ScientificPoint = { label: string; value: number; series?: string; group?: string; rowId?: number; path?: string[] }
export type XY = [number, number]
export const unique = <T,>(items: T[]) => [...new Set(items)]

export function featureTable(data: ScientificPoint[]) {
  const features = unique(data.map(p => p.series).filter((s): s is string => Boolean(s)))
  const rows = new Map<string, {label: string; group?: string; values: Map<string, number>}>()
  let duplicate = false
  for (const p of data) {
    const key = p.rowId === undefined ? p.label : String(p.rowId)
    const row = rows.get(key) ?? {label: p.label, group: p.group, values: new Map<string,number>()}
    if (row.values.has(p.series ?? '')) duplicate = true
    if(Number.isFinite(p.value))row.values.set(p.series ?? '',p.value)
    rows.set(key,row)
  }
  return {features, rows:[...rows.values()], duplicate}
}

// Jacobi rotations diagonalize a real symmetric covariance matrix.
export function symmetricEigen(matrix: number[][]) {
  const n=matrix.length, a=matrix.map(row=>row.slice())
  const vectors=Array.from({length:n},(_,i)=>Array.from({length:n},(_,j)=>i===j?1:0) as number[])
  let converged = n < 2
  for(let iter=0;iter<50*n*n;iter++) {
    let p=0,q=1,largest=0
    for(let i=0;i<n;i++)for(let j=i+1;j<n;j++)if(Math.abs(a[i][j])>largest){largest=Math.abs(a[i][j]);p=i;q=j}
    if(largest<1e-11){converged=true;break}
    const angle=.5*Math.atan2(2*a[p][q],a[q][q]-a[p][p]),c=Math.cos(angle),s=Math.sin(angle)
    const app=a[p][p],aqq=a[q][q],apq=a[p][q]
    for(let i=0;i<n;i++)if(i!==p&&i!==q){const aip=a[i][p],aiq=a[i][q];a[i][p]=a[p][i]=c*aip-s*aiq;a[i][q]=a[q][i]=s*aip+c*aiq}
    a[p][p]=c*c*app-2*s*c*apq+s*s*aqq;a[q][q]=s*s*app+2*s*c*apq+c*c*aqq;a[p][q]=a[q][p]=0
    for(let i=0;i<n;i++){const vip=vectors[i][p],viq=vectors[i][q];vectors[i][p]=c*vip-s*viq;vectors[i][q]=s*vip+c*viq}
  }
  const components=Array.from({length:n},(_,i)=>({value:Math.max(0,a[i][i]),vector:vectors.map(row=>row[i])})).sort((a,b)=>b.value-a.value)
  // Deterministic sign: largest-magnitude loading is positive (sign itself is arbitrary).
  components.forEach(component=>{const pivot=component.vector.reduce((best,v,i,all)=>Math.abs(v)>Math.abs(all[best])?i:best,0);if(component.vector[pivot]<0)component.vector=component.vector.map(v=>-v)})
  return {components,converged}
}

export function computePca(data: ScientificPoint[]) {
  const table=featureTable(data)
  const fail=(error:string)=>({error, scores:[] as Array<{label:string;group?:string;x:number;y:number}>, ratios:[] as number[], loadings:[] as Array<{feature:string;pc1:number;pc2:number}>, omitted:0, constants:[] as string[]})
  if(table.duplicate)return fail('同一样本存在重复指标，请使用唯一的样本标识或先整理重复记录。')
  if(table.features.length<2)return fail('PCA 需要至少两个数值指标，请在数据映射中多选指标。')
  if(table.features.length>32)return fail('本地 PCA 最多处理 32 个指标，请先选择关键指标。')
  const complete=table.rows.filter(row=>table.features.every(f=>Number.isFinite(row.values.get(f))))
  if(complete.length<3)return fail('PCA 至少需要 3 个各指标完整的样本。缺失记录不会按零填充。')
  const stats=table.features.map(feature=>{const values=complete.map(r=>r.values.get(feature)!),mean=values.reduce((a,b)=>a+b,0)/values.length;return {feature,mean,sd:Math.sqrt(values.reduce((s,v)=>s+(v-mean)**2,0)/(values.length-1))}})
  const valid=stats.filter(s=>s.sd>1e-12),constants=stats.filter(s=>s.sd<=1e-12).map(s=>s.feature)
  if(valid.length<2)return fail('移除常量列后不足两个变化指标，无法计算二维 PCA。')
  const z=complete.map(row=>valid.map(s=>(row.values.get(s.feature)!-s.mean)/s.sd))
  const covariance=valid.map((_,i)=>valid.map((_,j)=>z.reduce((sum,row)=>sum+row[i]*row[j],0)/(z.length-1)))
  const eigen=symmetricEigen(covariance)
  if(!eigen.converged)return fail('主成分计算未收敛，请减少高度重复的指标。')
  const total=eigen.components.reduce((sum,c)=>sum+c.value,0),[first,second]=eigen.components
  return {error:'',scores:complete.map((row,i)=>({label:row.label,group:row.group,x:z[i].reduce((s,v,j)=>s+v*first.vector[j],0),y:z[i].reduce((s,v,j)=>s+v*second.vector[j],0)})),ratios:eigen.components.map(c=>c.value/total),loadings:valid.map((s,i)=>({feature:s.feature,pc1:first.vector[i],pc2:second.vector[i]})),omitted:table.rows.length-complete.length,constants}
}

export function computeRoc(data: ScientificPoint[], positive: string) {
  const classes=unique(data.map(p=>p.series??'')), positives=data.filter(p=>p.series===positive).length,negatives=data.length-positives
  const fail=(error:string)=>({error,points:[] as Array<{x:number;y:number;threshold:number}>,auc:0,positives,negatives})
  if(classes.length!==2||!classes.includes(positive)||!positives||!negatives)return fail('ROC 需要恰好两个真实类别，并明确选择阳性类别。')
  if(data.some(p=>!Number.isFinite(p.value)))return fail('预测分数必须是有效数值。')
  const sorted=data.slice().sort((a,b)=>b.value-a.value),points=[{x:0,y:0,threshold:Infinity}]
  let tp=0,fp=0
  for(let i=0;i<sorted.length;){const threshold=sorted[i].value;do {if(sorted[i].series===positive)tp++;else fp++;i++} while(i<sorted.length&&sorted[i].value===threshold);points.push({x:fp/negatives,y:tp/positives,threshold})}
  const auc=points.slice(1).reduce((area,p,i)=>area+(p.x-points[i].x)*(p.y+points[i].y)/2,0)
  return {error:'',points,auc,positives,negatives}
}

export type SunNode = {name:string;path:string[];value:number;own:number;children:SunNode[];start:number;end:number;depth:number;branch:number}
export function partitionSunburst(data: ScientificPoint[]) {
  const root:SunNode={name:'总量',path:[],value:0,own:0,children:[],start:-Math.PI/2,end:Math.PI*1.5,depth:0,branch:0}
  for(const p of data){
    if(!Number.isFinite(p.value)||p.value<0)return {root,nodes:[] as SunNode[],error:'旭日图需要非负的叶节点数值。'}
    const path=(p.path?.length?p.path:p.label.split('/')).map(s=>s.trim()).filter(Boolean)
    if(path.length>20)return {root,nodes:[] as SunNode[],error:'旭日图最多展示 20 层，请先合并更深的层级。'}
    if(!path.length)continue
    let current=root
    for(const name of path){let child=current.children.find(n=>n.name===name);if(!child){child={name,path:[...current.path,name],own:0,value:0,children:[],start:0,end:0,depth:current.depth+1,branch:0};current.children.push(child)}current=child}
    current.own+=p.value
  }
  const nodes:SunNode[]=[]
  let mixed=false
  const sum=(n:SunNode):number=>{if(n.own>0&&n.children.length)mixed=true;n.value=n.own+n.children.reduce((s,c)=>s+sum(c),0);return n.value}
  sum(root)
  if(mixed)return {root,nodes,error:'请只提供叶节点记录，不要同时填入父级合计，否则会重复计数。'}
  if(root.value<=0)return {root,nodes,error:'旭日图需要至少一个大于零的叶节点。'}
  const layout=(n:SunNode)=>{let start=n.start;n.children.forEach((c,i)=>{c.start=start;c.end=start+(n.end-n.start)*c.value/n.value;c.branch=n.depth===0?i:n.branch;start=c.end;if(c.value>0){nodes.push(c);layout(c)}})}
  layout(root)
  return {root,nodes,error:''}
}

export type FlowNode={name:string;x:number;y:number;width:number;height:number;value:number}
export type FlowLink={source:string;target:string;value:number;width:number;x0:number;x1:number;y0:number;y1:number}
export function layoutSankey(data: ScientificPoint[],width:number,height:number) {
  const nodes:FlowNode[]=[],links:FlowLink[]=[]
  if(data.some(p=>!p.series||!Number.isFinite(p.value)||p.value<0))return {nodes,links,error:'桑基图需要来源、去向和非负流量，不支持把负数当作流量。',total:0}
  const sums=new Map<string,{source:string;target:string;value:number}>()
  data.forEach(p=>{const key=JSON.stringify([p.label,p.series]);const link=sums.get(key)??{source:p.label,target:p.series!,value:0};link.value+=p.value;sums.set(key,link)})
  const edges=[...sums.values()].filter(e=>e.value>0),sources=unique(edges.map(e=>e.source)),targets=unique(edges.map(e=>e.target)),total=edges.reduce((s,e)=>s+e.value,0)
  if(!total)return {nodes,links,error:'没有大于零的流量。',total}
  const gap=18,pad=42,left=100,right=width-118,k=(height-pad*2-gap*(Math.max(sources.length,targets.length)-1))/total
  if(k<=0)return {nodes,links,error:'节点过多，请筛选节点或放大图表。',total}
  const make=(names:string[],side:'source'|'target')=>{const result=new Map<string,FlowNode>();let y=(height-(total*k+(names.length-1)*gap))/2;names.forEach(name=>{const value=edges.filter(e=>e[side]===name).reduce((s,e)=>s+e.value,0);const node={name,value,x:side==='source'?left:right,y,width:18,height:value*k};y+=node.height+gap;result.set(name,node);nodes.push(node)});return result}
  const a=make(sources,'source'),b=make(targets,'target'),ac=new Map<string,number>(),bc=new Map<string,number>()
  edges.forEach(e=>{const source=a.get(e.source)!,target=b.get(e.target)!,w=e.value*k,sy=ac.get(e.source)??0,ty=bc.get(e.target)??0;links.push({...e,width:w,x0:source.x+source.width,x1:target.x,y0:source.y+sy+w/2,y1:target.y+ty+w/2});ac.set(e.source,sy+w);bc.set(e.target,ty+w)})
  return {nodes,links,error:'',total}
}
