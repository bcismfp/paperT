const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const ts = require('typescript')
const root = path.resolve(__dirname, '..')
function load(source) {
  const context = { exports: {} }
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText, context)
  return context.exports
}
const geometry = load(fs.readFileSync(path.join(root, 'src/components/charts/geometry3d.ts'), 'utf8'))
for (const [width, height] of [[240, 270], [360, 300], [800, 480]]) {
  for (const yaw of [-Math.PI, -1.5, 0, 1.5, Math.PI]) {
    for (const pitch of [-1.35, 0, 0.44, 1.35]) {
      const project = geometry.projector(width, height, { yaw, pitch, zoom: 1 })
      geometry.cubeCorners.forEach(corner => {
        const p = project(corner)
        assert.ok(p.x >= 0 && p.x <= width && p.y >= 0 && p.y <= height, 'Rotated plot must fit its viewport')
      })
    }
  }
}
const grid = [0, 2, 10].flatMap(x => [-1, 4].map(value => ({ label: 'sample', x, value, z: x + value })))
assert.equal(geometry.surfaceGrid(grid).cells.length, 2)
assert.ok(geometry.surfaceGrid(grid.slice(1)).error, 'Do not fabricate cells across missing coordinates')
assert.ok(geometry.surfaceGrid([...grid, grid[0]]).error, 'Duplicate X/Y must be resolved explicitly')
assert.ok(geometry.surfaceGrid([{ value: 3, label: 'bad' }]).error)
const pagePath = path.join(root, 'src/pages/index/index.tsx')
const source = fs.readFileSync(pagePath, 'utf8')
const ast = ts.createSourceFile(pagePath, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
const names = new Set(['normalizeAnalysisCell', 'parseAnalysisNumber', 'chartAggregate', 'quantile', 'buildChartPointsFromTable', 'getDefaultChartMapping'])
const functions = ast.statements.filter(node => ts.isFunctionDeclaration(node) && names.has(node.name.text)).map(node => source.slice(node.getStart(ast), node.end)).join('\n')
const mapping = load(functions + '\nexports.build = buildChartPointsFromTable; exports.defaults = getDefaultChartMapping;')
const table = { headers: ['日', '人', '距离', '时长'], columns: [{ index: 0, type: 'categorical' }, { index: 1, type: 'categorical' }, { index: 2, type: 'numeric' }, { index: 3, type: 'numeric' }], rows: [['周一', 'A', '12', '30'], ['周一', 'B', '8', '25'], ['周一', 'C', '18', '50'], ['周二', 'A', '14', '35']] }
const defaults = mapping.defaults(table)
assert.equal(mapping.build(table, defaults, 'bar').length, 4)
assert.equal(mapping.build(table, { ...defaults, valueIndexes: [] }, 'bar').length, 0, 'Cleared measures must remain empty')
const multiple = mapping.build(table, { ...defaults, valueIndexes: [2, 3] }, 'bar')
assert.equal(multiple.length, 8)
assert.equal(new Set(multiple.map(point => point.series)).size, 6, 'User and measure must both survive wide/long mapping')
const spatial = { headers: ['X', 'Y', 'Z'], columns: [0,1,2].map(index => ({ index, type: 'numeric' })), rows: [['0','1','2'], ['1','2','3']] }
const points = mapping.build(spatial, mapping.defaults(spatial), '3d-scatter')
assert.deepEqual(JSON.parse(JSON.stringify(points.map(p => [p.x, p.value, p.z]))), [[0,1,2],[1,2,3]])
console.log('PASS: viewport fit, rotation geometry, real grid topology, empty selection, long/wide multi-series and XYZ mapping')
