export type Vec3 = [number, number, number]
export type Camera = { yaw: number; pitch: number; zoom: number }
export type SpatialPoint = { label: string; value: number; x?: number; z?: number; series?: string }
export const initialCamera: Camera = { yaw: -0.62, pitch: 0.44, zoom: 1 }
export const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))

export function domain(values: number[], includeZero = false): [number, number] {
  let min = includeZero ? 0 : Infinity
  let max = includeZero ? 0 : -Infinity
  values.forEach(value => { if (Number.isFinite(value)) { min = Math.min(min, value); max = Math.max(max, value) } })
  if (!Number.isFinite(min)) return [0, 1]
  if (min === max) { const pad = Math.max(Math.abs(min) * 0.1, 1); return [min - pad, max + pad] }
  return [min, max]
}

export function normalize(value: number, extent: [number, number]) {
  return (value - extent[0]) / (extent[1] - extent[0]) * 2 - 1
}

export function rotate(point: Vec3, camera: Camera): Vec3 {
  const [x, y, z] = point
  const side = x * Math.cos(camera.yaw) + z * Math.sin(camera.yaw)
  const depth = -x * Math.sin(camera.yaw) + z * Math.cos(camera.yaw)
  return [side, y * Math.cos(camera.pitch) - depth * Math.sin(camera.pitch), y * Math.sin(camera.pitch) + depth * Math.cos(camera.pitch)]
}

export const cubeCorners: Vec3[] = [-1, 1].flatMap(x => [-1, 1].flatMap(y => [-1, 1].map(z => [x, y, z] as Vec3)))

// Fit the entire rotated cube inside the viewport, including narrow mobile screens.
export function projector(width: number, height: number, camera: Camera) {
  const rotated = cubeCorners.map(point => rotate(point, camera))
  const halfWidth = Math.max(...rotated.map(point => Math.abs(point[0])))
  const halfHeight = Math.max(...rotated.map(point => Math.abs(point[1])))
  const scale = Math.min(Math.max(width - 100, 40) / (2 * halfWidth), Math.max(height - 100, 40) / (2 * halfHeight)) * camera.zoom
  return (point: Vec3) => {
    const [x, y, depth] = rotate(point, camera)
    return { x: width / 2 + x * scale, y: height / 2 - y * scale, depth }
  }
}

export function surfaceGrid(data: SpatialPoint[]) {
  if (data.some(point => !Number.isFinite(point.x) || !Number.isFinite(point.value) || !Number.isFinite(point.z))) {
    return { error: '请为每条记录指定有效的 X、Y、Z 数值；缺失坐标无法构成曲面。', cells: [] as SpatialPoint[][] }
  }
  const xs = [...new Set(data.map(point => point.x!))].sort((a, b) => a - b)
  const ys = [...new Set(data.map(point => point.value))].sort((a, b) => a - b)
  const lookup = new Map(data.map(point => [`${point.x},${point.value}`, point]))
  if (lookup.size !== data.length) return { error: '同一 X、Y 位置有多个 Z 值，请先选择一个系列或汇总重复坐标。', cells: [] as SpatialPoint[][] }
  if (xs.length < 2 || ys.length < 2 || xs.length * ys.length !== lookup.size) {
    return { error: '曲面需要完整的 X × Y 网格（每个方向至少 2 个坐标）。不规则点集可使用 3D 散点图。', cells: [] as SpatialPoint[][] }
  }
  const cells: SpatialPoint[][] = []
  for (let x = 0; x < xs.length - 1; x++) {
    for (let y = 0; y < ys.length - 1; y++) {
      cells.push([[xs[x], ys[y]], [xs[x + 1], ys[y]], [xs[x + 1], ys[y + 1]], [xs[x], ys[y + 1]]].map(([a, b]) => lookup.get(`${a},${b}`)!))
    }
  }
  return { error: '', cells }
}
