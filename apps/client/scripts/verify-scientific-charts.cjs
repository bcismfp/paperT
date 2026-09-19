const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict'),ts=require('typescript')
const base=path.resolve(__dirname,'../src/components/charts'),cache={}
function load(name){if(cache[name])return cache[name];const context={exports:{},require:n=>load(n.replace('./',''))};vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(base,name+'.ts'),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.CommonJS}}).outputText,context);return cache[name]=context.exports}
const m=load('scientificMath'),s=load('scientificScene'),c=load('colorDesign'),near=(a,b,tol=1e-8)=>assert.ok(Math.abs(a-b)<tol,`${a} != ${b}`)
for(const matrix of [[[2,1],[1,2]],[[4,1,2],[1,3,-1],[2,-1,5]]]){
 const eig=m.symmetricEigen(matrix);assert.ok(eig.converged)
 for(const v of eig.components){near(v.vector.reduce((sum,x)=>sum+x*x,0),1);matrix.forEach((row,i)=>near(row.reduce((sum,x,j)=>sum+x*v.vector[j],0),v.value*v.vector[i]))}
 eig.components.forEach((a,i)=>eig.components.forEach((b,j)=>{if(i!==j)near(a.vector.reduce((sum,x,k)=>sum+x*b.vector[k],0),0)}))
}
const rows=Array.from({length:7},(_,i)=>[i+1,(i+1)*7,Math.sin(i)]),points=rows.flatMap((r,i)=>r.map((value,j)=>({label:'S'+i,rowId:i,series:'F'+j,value})))
const pca=m.computePca(points);assert.equal(pca.error,'');near(pca.ratios.reduce((a,b)=>a+b,0),1)
const scaled=m.computePca(points.map(p=>({...p,value:p.series==='F1'?p.value*1000:p.value})))
pca.scores.forEach((p,i)=>{near(p.x,scaled.scores[i].x);near(p.y,scaled.scores[i].y)})
near(m.computePca(points.filter(p=>p.series!=='F2')).ratios[0],1)
assert.equal(m.computePca(points.filter(p=>!(p.rowId===2&&p.series==='F2'))).omitted,1)
assert.equal(m.computePca([...points,...['F0','F1','F2'].map(series=>({label:'全部缺失',rowId:99,series,value:NaN}))]).omitted,1)
assert.equal(m.computePca(points.map(p=>({...p,label:'重复名称'}))).scores.length,7)
assert.equal(m.computePca([...points,...rows.map((_,i)=>({label:'S'+i,rowId:i,series:'固定',value:5}))]).constants[0],'固定')
assert.ok(m.computePca([{label:'x',series:'A',value:1}]).error)
const roc=(scores,classes)=>scores.map((value,i)=>({label:'S'+i,value,series:classes[i]?'阳性':'阴性'}))
near(m.computeRoc(roc([.1,.4,.35,.8],[0,0,1,1]),'阳性').auc,.75)
near(m.computeRoc(roc([.1,.2,.8,.9],[0,0,1,1]),'阳性').auc,1)
near(m.computeRoc(roc([.9,.8,.2,.1],[0,0,1,1]),'阳性').auc,0)
const tied=roc([.5,.5,.5,.5],[0,1,0,1]);near(m.computeRoc(tied,'阳性').auc,.5);near(m.computeRoc(tied.reverse(),'阳性').auc,.5)
assert.equal(m.computeRoc(tied,'阳性').points.length,2)
const sun=m.partitionSunburst([{label:'A/X/a',value:2},{label:'A/X/b',value:3},{label:'A/Y/a',value:4},{label:'B/Z/a',value:5}]);assert.equal(sun.root.value,14);assert.equal(sun.error,'')
for(const parent of [sun.root,...sun.nodes].filter(n=>n.children.length)){near(parent.children.reduce((v,n)=>v+n.value,0),parent.value);near(parent.children.reduce((v,n)=>v+n.end-n.start,0),parent.end-parent.start)}
assert.ok(m.partitionSunburst([{label:'A',value:3},{label:'A/B',value:3}]).error)
const flowData=[{label:'搜索',series:'基础',value:80},{label:'搜索',series:'高级',value:35},{label:'推荐',series:'高级',value:70},{label:'推荐',series:'基础',value:20},{label:'搜索',series:'基础',value:5}]
for(const width of [520,1000]){
 const f=m.layoutSankey(flowData,width,380);assert.equal(f.error,'');assert.equal(f.total,210)
 for(const n of f.nodes){const left=n.x<width/2,links=f.links.filter(l=>left?l.source===n.name:l.target===n.name);near(links.reduce((a,l)=>a+l.width,0),n.height);for(const l of links){near(left?l.x0:l.x1,left?n.x+n.width:n.x);const y=left?l.y0:l.y1;assert.ok(y-l.width/2>=n.y-1e-8&&y+l.width/2<=n.y+n.height+1e-8)}}
}
const style={showLabels:true,showValues:true,showGrid:true},palette=c.semanticPalettes[0].colors
const datasets={pca:points,roc:tied,sankey:flowData,sunburst:[{label:'A/X/a',value:2},{label:'A/X/b',value:4},{label:'B/Y/a',value:5}],parallel:points,area:[{label:'M1',value:-3},{label:'M2',value:5}],bump:[{label:'Q1',series:'A',value:1},{label:'Q2',series:'A',value:3}]}
for(const [kind,data] of Object.entries(datasets))for(const width of [520,1100]){
 const scene=s.buildScientificScene(kind,data,width,380,palette,style,'阳性');assert.equal(scene.error,'',kind)
 for(const shape of scene.shapes)for(const value of [...Object.values(shape).filter(v=>typeof v==='number'),...(shape.points||[]).flat()])assert.ok(Number.isFinite(value),`${kind} finite geometry`)
 if(kind==='area')assert.ok(scene.shapes.some(p=>p.fill?.startsWith('rgba(')&&p.points.length===4))
 if(kind==='bump'){const dots=scene.shapes.filter(p=>p.type==='circle');near(dots[0].y,44);near(dots[1].y,316)}
 if(kind==='parallel'){const dots=scene.shapes.filter(p=>p.type==='circle');assert.ok(dots.every(p=>[64,64+(width-140)/2,width-76].some(x=>Math.abs(p.x-x)<1e-8)))}
 if(kind==='sunburst')assert.equal(scene.shapes.filter(p=>p.type==='sector').length,7)
 console.log('PASS geometry',kind,width)
}
console.log('PASS eigen residuals, orthogonality, PCA standardization, missing/constant values, ROC ties/AUC, hierarchy sums, Sankey endpoint conservation')
function compile(source,extra={}){const context={exports:{},...extra};vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,jsx:ts.JsxEmit.React}}).outputText,context);return context.exports}
const demos=compile(fs.readFileSync(path.join(base,'chartDemos.ts'),'utf8').replace(/^import.*$/mg,'')).chartDemos
const page=compile(fs.readFileSync(path.join(base,'../../pages/index/index.tsx'),'utf8').replace(/^import.*$/mg,'')+'\nexports.parse=parseChartTable;exports.map=getDefaultChartMapping;exports.build=buildChartPointsFromTable;',c)
for(const kind of Object.keys(datasets)){
 const table=page.parse(demos[kind].source),mapping={...page.map(table),...demos[kind].mapping},data=page.build(table,mapping,kind)
 for(const width of [320,520,1236]){const scene=s.buildScientificScene(kind,data,width,440,palette,style,'阳性');assert.equal(scene.error,'',kind+' demo must be drawable');assert.ok(scene.shapes.length>0)}
 if(kind==='sunburst')assert.equal(m.partitionSunburst(data).root.value,175)
 if(kind==='pca'){const result=m.computePca(data);assert.equal(result.scores.length,24);assert.ok(result.ratios[0]+result.ratios[1]>.9)}
 console.log('PASS full demo pipeline',kind)
}
