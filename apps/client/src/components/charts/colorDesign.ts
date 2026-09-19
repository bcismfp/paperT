export type ColorScheme = { id: string; label: string; colors: string[] }
export const semanticPalettes: ColorScheme[] = [
  { id: 'categorical', label: '分类 · 清晰对照', colors: ['#2563eb','#0d9488','#d97706','#7c3aed','#db2777','#475569','#65a30d','#0891b2','#9333ea','#b45309'] },
  { id: 'accessible', label: '分类 · 蓝橙对照', colors: ['#0072b2','#e69f00','#009e73','#cc79a7','#d55e00','#56b4e9','#555555','#887733'] },
  { id: 'viridis', label: '连续 · 紫绿黄', colors: ['#440154','#3b528b','#21918c','#5ec962','#fde725'] },
  { id: 'sequential-blue', label: '连续 · 浅深蓝', colors: ['#eff6ff','#bfdbfe','#60a5fa','#2563eb','#1e3a8a'] },
  { id: 'diverging', label: '正负 · 蓝白橙', colors: ['#2166ac','#92c5de','#f7f7f7','#f4a582','#b35806'] },
  { id: 'diverging-purple', label: '正负 · 紫白绿', colors: ['#762a83','#c2a5cf','#f7f7f7','#a6dba0','#1b7837'] },
]
export function recommendPalette(kind: string, values: number[]) {
  if (['correlation-heatmap','candlestick','volcano'].includes(kind) || (['matrix','heatmap','contour','waterfall'].includes(kind) && values.some(v => v < 0))) return 'diverging'
  if (['matrix','heatmap','contour','3d-surface','3d-mesh'].includes(kind)) return 'viridis'
  return 'categorical'
}
export function colorAt(colors: string[], fraction: number) {
  const stops = colors.length ? colors : ['#2563eb']
  const at = Math.max(0, Math.min(1, fraction)) * (stops.length - 1)
  const a = stops[Math.floor(at)], b = stops[Math.min(Math.ceil(at), stops.length - 1)]
  const mix = at - Math.floor(at)
  return '#' + [1,3,5].map(i => Math.round(parseInt(a.slice(i,i+2),16)*(1-mix)+parseInt(b.slice(i,i+2),16)*mix).toString(16).padStart(2,'0')).join('')
}
export function valueColor(colors: string[], value: number, min: number, max: number, diverging = min < 0) {
  const limit = Math.max(Math.abs(min),Math.abs(max))
  return colorAt(colors, diverging ? limit ? .5 + value / (2*limit) : .5 : max === min ? .5 : (value-min)/(max-min))
}
export function readableInk(color: string) {
  const channels = [1,3,5].map(i => { const c=parseInt(color.slice(i,i+2),16)/255; return c<=.04045?c/12.92:((c+.055)/1.055)**2.4 })
  const luminance = channels[0]*.2126+channels[1]*.7152+channels[2]*.0722
  return luminance > .23 ? '#172b46' : '#ffffff'
}
// Extend categorical schemes with distinct hues, never interpolate adjacent categories.
export function categoryColors(colors: string[], count: number) {
  return Array.from({length: Math.max(1,count)},(_,i)=> colors[i] ?? hslHex((i*137.508)%360, 58, i%2 ? 39 : 49))
}
function hslHex(h: number,s: number,l: number) {
  s/=100; l/=100
  const a=s*Math.min(l,1-l)
  return '#'+[0,8,4].map(n=>{const k=(n+h/30)%12;return Math.round(255*(l-a*Math.max(-1,Math.min(k-3,9-k,1)))).toString(16).padStart(2,'0')}).join('')
}
