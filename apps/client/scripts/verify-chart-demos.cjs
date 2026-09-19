const fs=require('node:fs'), path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict'),ts=require('typescript')
const root=path.resolve(__dirname,'..')
const read=p=>fs.readFileSync(path.join(root,p),'utf8')
function load(source, extra={}) {
  const context={exports:{},...extra}
  const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,jsx:ts.JsxEmit.React}}).outputText
  vm.runInNewContext(js,context)
  return context.exports
}
const colors=load(read('src/components/charts/colorDesign.ts'))
const demos=load(read('src/components/charts/chartDemos.ts').replace(/^import.*$/mg,'')).chartDemos
const source=read('src/pages/index/index.tsx').replace(/^import.*$/mg,'')
const page=load(source+'\nexports.parse=parseChartTable;exports.map=getDefaultChartMapping;exports.build=buildChartPointsFromTable;exports.svg=buildChartSvg;exports.colors=resolveCategoricalColors;',colors)
assert.equal(Object.keys(demos).length,42)
for(const [kind,demo] of Object.entries(demos)) {
  const table=page.parse(demo.source)
  assert.ok(table,kind+' must parse')
  const mapping={...page.map(table),...demo.mapping}
  const data=page.build(table,mapping,kind)
  assert.ok(data.length>0,kind+' must render nonempty data')
  assert.ok(data.every(p=>Number.isFinite(p.value)),kind+' must have finite values')
  if(kind==='boxplot') assert.equal(data.filter(p=>p.stats).length,3)
  if(kind==='correlation-heatmap') { assert.equal(data.length,16); assert.ok(data.every(p=>Math.abs(p.value)<=1.00001)); }
  if(kind==='candlestick') assert.deepEqual([...new Set(data.map(p=>p.series))],['开盘','最高','最低','收盘'])
  if(kind==='bar') {assert.equal(data.length,15);assert.equal(new Set(data.map(p=>p.series)).size,3)}
  console.log('PASS',kind,data.length)
}
assert.equal(colors.recommendPalette('heatmap',[-2,3]),'diverging')
assert.equal(colors.recommendPalette('3d-surface',[1,2]),'viridis')
assert.equal(colors.valueColor(['#0000ff','#ffffff','#ff0000'],0,-3,9),'#ffffff')
assert.equal(colors.readableInk('#ffffff'),'#172b46')
assert.equal(colors.readableInk('#000000'),'#ffffff')
assert.equal(new Set(colors.categoryColors(['#2563eb','#e69f00'],16)).size,16)
assert.ok(page.svg([{label:'进度',value:73}],'gauge',colors.semanticPalettes[0]).includes('73%'),'Gauge export must preserve the actual percentage')
const stablePalette={...colors.semanticPalettes[0],colorKeys:['A','B','C']}
const reordered=page.colors([{label:'C',value:3},{label:'A',value:1},{label:'B',value:2}],stablePalette)
assert.equal(reordered[0],stablePalette.colors[2])
assert.equal(reordered[1],stablePalette.colors[0])
console.log('PASS semantic colors, zero midpoint, contrast and categorical extension')
