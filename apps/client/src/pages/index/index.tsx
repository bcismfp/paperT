import { useEffect, useRef, useState } from 'react'
import Taro, { useDidShow } from '@tarojs/taro'
import { Button, Canvas, Input, Text, Textarea, View } from '@tarojs/components'
import { type TaskKind } from '@papert/contracts'
import * as XLSX from 'xlsx'
import { Interactive3DChart } from '../../components/charts/Interactive3DChart'
import { initialCamera, type Camera } from '../../components/charts/geometry3d'
import { composeSpatialFigure, composeSpatialTripleFigure, paintSpatialShapes, spatialFigureToSvg, spatialKindOf } from '../../components/charts/spatialScene'
import { chartDemos } from '../../components/charts/chartDemos'
import { ScientificChart } from '../../components/charts/ScientificChart'
import type { ScientificKind } from '../../components/charts/scientificScene'
import { PageBackdrop } from '../../components/charts/PageBackdrop'
import { ChartStage, PlayfulScene } from '../../components/charts/ChartStage'
import { setChartExpandSession } from '../../components/charts/chartExpandSession'
import { ColorPicker } from '../../components/charts/ColorPicker'
import { semanticPalettes, recommendPalette, categoryColors, valueColor, readableInk } from '../../components/charts/colorDesign'
import { citationKindOptions, createCitationRecord, exportCitationsBibtex, exportCitationsCsv, exportCitationsRis, formatCitationList, parseCitationInput, reviewCitationRecords } from '../../features/citation/citationCore'
import type { CitationRecord, CitationResult, CitationStyle } from '../../features/citation/citationCore'
import { checkCitationDocument } from '../../features/citation/documentCheckCore'
import type { CitationDocumentCheck } from '../../features/citation/documentCheckCore'
import './index.scss'

type ToolMode = 'chart' | 'analysis' | 'citation' | 'document-check'
export type ChartType =
  | 'bar'
  | 'horizontal-bar'
  | 'matrix'
  | 'line'
  | 'area'
  | 'step'
  | 'lollipop'
  | 'boxplot'
  | 'violin'
  | 'strip'
  | 'density'
  | 'scatter'
  | 'bubble'
  | 'histogram'
  | 'dumbbell'
  | '3d-scatter'
  | '3d-surface'
  | '3d-mesh'
  | 'correlation-heatmap'
  | 'heatmap'
  | 'contour'
  | 'combo'
  | 'bump'
  | 'pie'
  | 'doughnut'
  | 'radar'
  | 'funnel'
  | 'gauge'
  | 'waterfall'
  | 'treemap'
  | 'sunburst'
  | 'sankey'
  | 'parallel'
  | 'candlestick'
  | 'pca'
  | 'roc'
  | 'volcano'
  | 'venn'
  | 'wordcloud'
  | 'regression'
  | 'pareto'
  | 'polar'

// 二维导出器覆盖具有稳定二维语义的图表。3D 使用专用场景导出器；
// 其余专业图表先在画布中正确呈现，避免误导出成默认柱状图。
const chartExportSupportedTypes: ChartType[] = [
  'bar', 'horizontal-bar', 'matrix', 'line', 'area', 'step', 'lollipop', 'boxplot',
  'scatter', 'bubble', 'histogram', 'dumbbell', 'correlation-heatmap',
  'pie', 'doughnut', 'funnel', 'gauge', 'waterfall', 'pareto', 'polar',
]
type ChartExportFormat = 'svg' | 'png' | 'triple-svg' | 'triple-png'
type ChartSort = 'original' | 'value-desc' | 'value-asc' | 'label-asc' | 'label-desc' | 'absolute-desc'

const chartSortOptions: Array<{ id: ChartSort; label: string; hint: string }> = [
  { id: 'original', label: '原始顺序', hint: '保留粘贴数据的顺序，适合时间序列和实验流程。' },
  { id: 'value-desc', label: '数值降序', hint: '从高到低排列，适合排名、构成和漏斗图。' },
  { id: 'value-asc', label: '数值升序', hint: '从低到高排列，适合查找低值项和对比差异。' },
  { id: 'label-asc', label: '标签正序', hint: '按类别名称正序排列，便于查找和核对。' },
  { id: 'label-desc', label: '标签倒序', hint: '按类别名称倒序排列，保留相同标签的原始先后。' },
  { id: 'absolute-desc', label: '绝对值降序', hint: '按数值绝对值从高到低排列，适合含正负变化的数据。' },
]

type ChartPalette = {
  id: string
  label: string
  colors: string[]
  colorKeys?: string[]
  stops?: string[]
}

type ChartBoxStats = {
  min: number
  q1: number
  median: number
  q3: number
  max: number
  count: number
}

const chartPalettePresets: ChartPalette[] = [
  ...semanticPalettes,
  { id: 'ocean', label: '海洋蓝', colors: ['#2563eb', '#4d83f3', '#7da6fa', '#9bbcff', '#bed2ff', '#d9e5ff'] },
  { id: 'indigo', label: '靛青', colors: ['#4338ca', '#6366f1', '#818cf8', '#a5b4fc', '#c4b5fd', '#ddd6fe'] },
  { id: 'forest', label: '森林绿', colors: ['#047857', '#059669', '#10b981', '#34d399', '#6ee7b7', '#a7f3d0'] },
  { id: 'sunset', label: '日落橙', colors: ['#dc2626', '#ea580c', '#f97316', '#f59e0b', '#fbbf24', '#fde68a'] },
  { id: 'berry', label: '莓果红', colors: ['#9f1239', '#be123c', '#e11d48', '#f43f5e', '#fb7185', '#fecdd3'] },
  { id: 'mono', label: '学术灰', colors: ['#111827', '#374151', '#4b5563', '#6b7280', '#9ca3af', '#d1d5db'] },
  { id: 'scientific', label: '科研彩', colors: ['#0f766e', '#0e7490', '#0284c7', '#2563eb', '#7c3aed', '#9333ea'] },
]

const colorPickerOptions = ['#1d4ed8', '#2563eb', '#06b6d4', '#0f766e', '#16a34a', '#84cc16', '#eab308', '#f97316', '#dc2626', '#db2777', '#9333ea', '#475569']

function getChartPalette(id: string, customColors: string[], customPalettes: ChartPalette[] = []): ChartPalette {
  if (id === 'custom-draft') {
    const fallback = chartPalettePresets[0].colors
    return { id, label: '自定义草稿', colors: customColors.map((color, index) => /^#[0-9a-fA-F]{6}$/.test(color) ? color : fallback[index % fallback.length]) }
  }
  return [...chartPalettePresets, ...customPalettes].find((palette) => palette.id === id) ?? chartPalettePresets[0]
}

type ChartPoint = {
  path?: string[]
  rowId?: number
  group?: string
  label: string
  value: number
  x?: number
  series?: string
  size?: number
  secondaryValue?: number
  z?: number
  stats?: ChartBoxStats
  matrixMode?: 'count' | 'correlation'
}

type ChartTableColumn = {
  index: number
  name: string
  type: AnalysisColumnType
  unique: number
}

type ChartTable = {
  headers: string[]
  rows: Array<Array<string | null>>
  columns: ChartTableColumn[]
  headerDetected: boolean
}

type ChartAggregation = 'raw' | 'mean' | 'median' | 'sum' | 'count'
type ChartDisplayMode = 'grouped' | 'stacked' | 'small-multiples'

export type ChartMapping = {
  hierarchyIndexes?: number[]
  xIndex: number | null
  valueIndexes: number[]
  seriesIndex: number | null
  sizeIndex: number | null
  zIndex: number | null
  secondaryIndex: number | null
  aggregation: ChartAggregation
  displayMode: ChartDisplayMode
}

type ChartStyleConfig = {
  fontSize?: number
  lineWidth?: number
  fillOpacity?: number
  showValues: boolean
  showLabels: boolean
  showGrid: boolean
  smoothLines: boolean
  height: 'compact' | 'standard' | 'large'
  dimension: '2d' | '3d'
}

const defaultChartStyle: ChartStyleConfig = {
  fontSize: 12, lineWidth: 2.5, fillOpacity: .32,
  showValues: true,
  showLabels: true,
  showGrid: true,
  smoothLines: false,
  height: 'standard',
  dimension: '2d',
}

function getChartDomain(values: number[]) {
  const validValues = values.filter((value) => Number.isFinite(value))
  if (!validValues.length) return { min: 0, max: 1 }
  const min = Math.min(...validValues)
  const max = Math.max(...validValues)
  if (min === max) {
    const padding = Math.max(Math.abs(min) * 0.08, 1)
    return { min: min - padding, max: max + padding }
  }
  const padding = (max - min) * 0.06
  return { min: min - padding, max: max + padding }
}

function chartColorWithAlpha(color: string, alpha: number) {
  const { red, green, blue } = hexToRgb(color)
  return `rgba(${red}, ${green}, ${blue}, ${Math.max(0, Math.min(1, alpha))})`
}

function sortChartData(data: ChartPoint[], sortMode: ChartSort) {
  if (sortMode === 'original') return data
  if (data.some((point) => point.series)) {
    const seriesOrder = Array.from(new Set(data.map((point) => point.series).filter((series): series is string => Boolean(series))))
    const grouped = Array.from(new Set(data.map((point) => point.label))).map((label) => ({
      label,
      points: seriesOrder.map((series) => data.find((point) => point.label === label && point.series === series) ?? { label, series, value: 0 }),
    }))
    grouped.sort((left, right) => {
      let comparison = 0
      const leftValue = left.points.reduce((sum, point) => sum + point.value, 0)
      const rightValue = right.points.reduce((sum, point) => sum + point.value, 0)
      if (sortMode === 'value-desc') comparison = rightValue - leftValue
      if (sortMode === 'value-asc') comparison = leftValue - rightValue
      if (sortMode === 'absolute-desc') comparison = Math.abs(rightValue) - Math.abs(leftValue)
      if (sortMode === 'label-asc') comparison = left.label.localeCompare(right.label, 'zh-CN')
      if (sortMode === 'label-desc') comparison = right.label.localeCompare(left.label, 'zh-CN')
      return comparison
    })
    return grouped.flatMap((group) => group.points)
  }
  return data
    .map((point, index) => ({ point, index }))
    .sort((left, right) => {
      let comparison = 0
      if (sortMode === 'value-desc') comparison = right.point.value - left.point.value
      if (sortMode === 'value-asc') comparison = left.point.value - right.point.value
      if (sortMode === 'absolute-desc') comparison = Math.abs(right.point.value) - Math.abs(left.point.value)
      if (sortMode === 'label-asc') comparison = left.point.label.localeCompare(right.point.label, 'zh-CN')
      if (sortMode === 'label-desc') comparison = right.point.label.localeCompare(left.point.label, 'zh-CN')
      return comparison || left.index - right.index
    })
    .map(({ point }) => point)
}

type AnalysisColumnType = 'numeric' | 'categorical' | 'date' | 'text'

type AnalysisSummary = {
  count: number
  mean: number
  median: number
  standardDeviation: number
  min: number
  max: number
  q1: number
  q3: number
}

type AnalysisTopValue = {
  label: string
  count: number
  percent: number
}

type AnalysisColumn = {
  name: string
  type: AnalysisColumnType
  valid: number
  missing: number
  invalid: number
  unique: number
  summary: AnalysisSummary | null
  topValues: AnalysisTopValue[]
  likelyId: boolean
}

type AnalysisGroupSummary = {
  label: string
  count: number
  mean: number
  median: number
  standardDeviation: number
  min: number
  max: number
}

type AnalysisCorrelation = {
  left: string
  right: string
  value: number
  count: number
}

type AnalysisTrendPoint = {
  label: string
  value: number
  count?: number
}

type AnalysisGoal = 'overview' | 'quality' | 'compare' | 'trend' | 'distribution' | 'relationship' | 'pivot'
type AnalysisAggregation = 'mean' | 'median' | 'sum' | 'count'

type AnalysisGroupedValue = {
  label: string
  count: number
  value: number
  mean: number
  median: number
  standardDeviation: number
  min: number
  max: number
}

type AnalysisDistributionBin = {
  label: string
  count: number
  percent: number
  min: number
  max: number
}

type AnalysisPivot = {
  rowLabels: string[]
  columnLabels: string[]
  counts: number[][]
}

type AnalysisResult = {
  totalRows: number
  totalCells: number
  missingCells: number
  headerDetected: boolean
  delimiter: string
  columns: AnalysisColumn[]
  rows: Array<Array<string | null>>
  preview: string[][]
  duplicateRows: number
  mainNumericColumn: number | null
  mainGroupColumn: number | null
  dateColumn: number | null
  groups: AnalysisGroupSummary[]
  correlations: AnalysisCorrelation[]
  trend: AnalysisTrendPoint[]
  outlierCount: number
  suggestions: string[]
  warnings: string[]
}

type AnalysisFilters = {
  categoryIndex: number | null
  categoryValues: string[]
  numericIndex: number | null
  numericMin: string
  numericMax: string
  dateIndex: number | null
  dateFrom: string
  dateTo: string
  excludeMissing: boolean
  excludeDuplicates: boolean
  excludeInvalid: boolean
  excludeOutliers: boolean
}

type AnalysisRowFocus = {
  columnIndex: number
  label: string
  rowIndex?: number
  min?: number
  max?: number
}

type AnalysisOutlierDetail = {
  rowIndex: number
  value: number
  lower: number
  upper: number
}

type AnalysisChartSpec = {
  data: ChartPoint[]
  chartType: ChartType
  title: string
  reason: string
}

type AnalysisRecipe = {
  columnNames: string[]
  goal: AnalysisGoal
  groupIndex: number | null
  valueIndex: number | null
  dateIndex: number | null
  leftIndex: number | null
  rightIndex: number | null
  rowIndex: number | null
  columnIndex: number | null
  aggregation: AnalysisAggregation
  filters: AnalysisFilters
  savedAt: string
}

type AnalysisViewState = {
  goal: AnalysisGoal
  groupIndex: number | null
  valueIndex: number | null
  dateIndex: number | null
  leftIndex: number | null
  rightIndex: number | null
  rowIndex: number | null
  columnIndex: number | null
  aggregation: AnalysisAggregation
  filters: AnalysisFilters
}

type AnalysisFileInfo = {
  name: string
  size: number
}

const analysisFileExtensions = ['csv', 'tsv', 'txt', 'xlsx', 'xls']
const analysisMaxFileBytes = 10 * 1024 * 1024
const analysisMaxInputCharacters = 200000
const citationFileExtensions = ['ris', 'bib', 'bibtex', 'csv', 'txt']
const citationMaxFileBytes = 2 * 1024 * 1024
const citationMaxInputCharacters = 200000
const citationStorageKey = 'papert.citations.library.v1'
const citationDocxMaxFileBytes = 10 * 1024 * 1024
const documentCheckMaxInputCharacters = 200000

type DocumentResult = CitationDocumentCheck

// 基础功能在端侧完成；API 仅用于可选的任务记录同步，未启动时不影响使用。
const API_BASE = 'http://localhost:8080'

const tools: Array<{
  mode: ToolMode
  kind: TaskKind
  icon: string
  title: string
  description: string
}> = [
  { mode: 'chart', kind: 'chart', icon: '▥', title: '生成图表', description: '把数字快速变成清晰图表' },
  { mode: 'analysis', kind: 'analysis', icon: '⌁', title: '分析数据', description: '均值、缺失和分布一眼看懂' },
  { mode: 'citation', kind: 'citation', icon: '❞', title: '整理引用', description: '导入题录、核对字段、去重并导出' },
  { mode: 'document-check', kind: 'document-check', icon: '✓', title: '检查文档', description: '核对正文引用与文末参考文献' },
]

const examples: Record<ToolMode, string> = {
  chart: '类别,数值\n实验组,86\n对照组,72\n预实验,64\n复测,91\n第一周,58\n第二周,63\n第三周,71\n第四周,76\n第五周,82\n第六周,88\n第七周,93\n第八周,97',
  analysis: '年级,组别,成绩,学习时长\n大一,实验组,86,12\n大一,实验组,91,14\n大一,对照组,72,8\n大一,对照组,76,9\n大二,实验组,88,13\n大二,实验组,95,16\n大二,对照组,79,10\n大二,对照组,83,11\n大三,实验组,92,15\n大三,对照组,81,9',
  citation: '[1] 王明. 大学生学习行为研究[J]. 教育研究, 2023, 44(2): 12-18.\n[2] Smith J. Digital learning and student performance[J]. 2022.\n[2] Smith J. Digital learning and student performance[J]. 2022.\n[3] 李华, 张伟. 混合式教学效果评价[J]. 现代教育技术, 2021, 31(4): 55-62.\n[4] 陈晓. 学习分析在高校教学中的应用[M]. 北京: 高等教育出版社, 2020.\n[5] Zhao L. Student engagement in online courses[J]. 2019.\n[6] 周宁. 教育数据治理研究[D]. 上海: 华东师范大学, 2018.\n[7] 未知作者. 一条待补充的引用',
  'document-check': '研究显示，数字化工具能够提升学习效率[1]。后续研究也指出，工具效果取决于学习目标[2–3]。\n\n参考文献\n[1] 王明. 大学生学习行为研究[J]. 教育研究, 2023, 44(2): 12-18.\n[2] Smith J. Digital learning and student performance[J]. 2022.\n[3] 李华. 混合式教学效果评价[J]. 现代教育技术, 2021, 31(4): 55-62.',
}

const placeholders: Record<ToolMode, string> = {
  chart: '粘贴两列数据，或粘贴带有明确数字的文字，例如：\n类别,数值\n实验组,86\n对照组,72\n\n也支持：实验组达到 86',
  analysis: '粘贴表格数据，首行可作为表头。支持 CSV、制表符、分号或逐行数字，例如：\n组别\t成绩\n实验组\t86\n对照组\t72',
  citation: '每行一条题录；也可直接粘贴 RIS、BibTeX，或带表头的 CSV。识别后请核对字段。',
  'document-check': '粘贴全文，或上传 DOCX。为获得可靠的对应结果，请包含“参考文献”标题和可读取的文字编号，例如：\n\n正文引用[1]。\n\n参考文献\n[1] 作者. 题名[J]. 刊名, 年份。',
}

function parseCitationCheckResponse(value: unknown): CitationDocumentCheck {
  let result: unknown = value
  if (typeof result === 'string') {
    try { result = JSON.parse(result) } catch { throw new Error('检查服务返回了无法读取的结果。') }
  }
  if (!result || typeof result !== 'object' || !Array.isArray((result as CitationDocumentCheck).issues)) {
    throw new Error('检查服务返回的结果格式不完整。')
  }
  return result as CitationDocumentCheck
}

function documentIssueLabel(code: string) {
  const labels: Record<string, string> = {
    citation_without_reference: '正文引用缺少文末条目',
    reference_not_cited: '文末条目未在正文引用',
    duplicate_reference_number: '文末编号重复',
    reference_number_gap: '文末编号断号',
    possible_duplicate_reference: '疑似重复条目',
    reference_section_not_found: '未找到参考文献标题',
    reference_entries_not_found: '未识别到编号条目',
    no_numeric_citations: '未识别到数字引用',
  }
  return labels[code] ?? '引用检查提示'
}

function formatDocumentCheckReport(result: CitationDocumentCheck) {
  const lines = [
    `paperT 引用检查清单${result.sourceName ? ` · ${result.sourceName}` : ''}`,
    `正文引用编号：${result.citedNumbers.length ? result.citedNumbers.join(', ') : '未识别到'}；文末条目：${result.referenceEntryCount}`,
    '',
    ...result.issues.map((issue) => {
      const position = issue.paragraph ? `（第 ${issue.paragraph} ${result.sourceName ? '段' : '行'}）` : ''
      return `【${documentIssueLabel(issue.code)}】${position}${issue.message}${issue.excerpt ? `\n  ${issue.excerpt}` : ''}`
    }),
    '',
    '本清单只核对顺序编码制的文中编号与文末条目，不判断文献真实性或引用内容是否支持正文。',
  ]
  return lines.join('\n')
}

function parseChartPoints(source: string): ChartPoint[] {
  return source
    .split(/\r?\n/)
    .map((line, index) => {
      const cells = line
        .split(/[,，\t;；]/)
        .map((cell) => cell.trim())
        .filter(Boolean)
      const fallback = line.trim().match(/^(.*?)(?:[\s:：]+|达到|为|是)(-?\d+(?:\.\d+)?)\s*$/)
      const dumbbellRange = cells.length === 3 && !Number.isFinite(Number(cells[0])) && Number.isFinite(Number(cells[1])) && Number.isFinite(Number(cells[2]))
      const bubblePoint = cells.length === 4 && Number.isFinite(Number(cells[0])) && Number.isFinite(Number(cells[2])) && Number.isFinite(Number(cells[3]))
      const explicitX = cells.length === 3 && !dumbbellRange && Number.isFinite(Number(cells[0])) && Number.isFinite(Number(cells[2])) ? Number(cells[0]) : bubblePoint ? Number(cells[0]) : undefined
      const rawValue = bubblePoint ? cells[2] : cells.length > 1 ? cells[cells.length - 1] : fallback?.[2]
      const value = rawValue === undefined ? Number.NaN : Number(rawValue)
      const hasSeries = cells.length === 3 && explicitX === undefined && !dumbbellRange
      const label = bubblePoint ? cells[1] : dumbbellRange ? cells[0] : cells.length === 3 && explicitX !== undefined ? cells[1] : hasSeries ? cells[0] : cells.length > 1 ? cells.slice(0, -1).join(' / ') : fallback?.[1]?.trim() ?? `项目 ${index + 1}`
      const series = hasSeries ? cells[1] : undefined
      return { label, value, ...(explicitX === undefined ? {} : { x: explicitX }), ...(series ? { series } : {}), ...(bubblePoint ? { size: Number(cells[3]) } : {}), ...(dumbbellRange ? { secondaryValue: Number(cells[1]) } : {}) }
    })
    .filter((point) => point.label && Number.isFinite(point.value))
}

function chartTableFromAnalysis(result: AnalysisResult): ChartTable {
  return {
    headers: result.columns.map((column) => column.name),
    rows: result.rows,
    columns: result.columns.map((column, index) => ({ index, name: column.name, type: column.type, unique: column.unique })),
    headerDetected: result.headerDetected,
  }
}

function parseChartTable(source: string): ChartTable | null {
  try {
    const result = analyze(source)
    if (!result.rows.length || !result.columns.length) return null
    return chartTableFromAnalysis(result)
  } catch {
    return null
  }
}

function getDefaultChartMapping(table: ChartTable): ChartMapping {
  const numericIndexes = table.columns.filter((column) => column.type === 'numeric').map((column) => column.index)
  const dimensionIndexes = table.columns.filter((column) => column.type === 'categorical' || column.type === 'date').map((column) => column.index)
  const xIndex = dimensionIndexes[0] ?? (numericIndexes.length > 1 ? numericIndexes[0] : null)
  const seriesIndex = dimensionIndexes.find((index) => index !== xIndex) ?? null
  const measures = numericIndexes.filter(index => index !== xIndex)
  return {
    xIndex,
    valueIndexes: measures.slice(0, 1),
    seriesIndex,
    sizeIndex: measures[1] ?? null,
    zIndex: measures[1] ?? null,
    secondaryIndex: measures[1] ?? null,
    aggregation: 'mean',
    displayMode: 'grouped',
  }
}

function getChartMappingColumnOptions(table: ChartTable, types: AnalysisColumnType[], exclude: number | null = null) {
  return table.columns.filter((column) => types.includes(column.type) && column.index !== exclude)
}

function chartAggregate(values: number[], aggregation: ChartAggregation) {
  if (!values.length) return null
  if (aggregation === 'raw') return values[values.length - 1]
  if (aggregation === 'count') return values.length
  if (aggregation === 'sum') return values.reduce((sum, value) => sum + value, 0)
  if (aggregation === 'median') return quantile(values, 0.5)
  return values.reduce((sum, value) => sum + value, 0) / values.length
}

function buildChartPointsFromTable(table: ChartTable, mapping: ChartMapping, chartType: ChartType): ChartPoint[] {
  const valueIndexes = mapping.valueIndexes
  if (chartType === 'sunburst') {
    const hierarchy = mapping.hierarchyIndexes ?? table.columns.filter(c => c.type !== 'numeric').map(c => c.index)
    if (!hierarchy.length || valueIndexes.length !== 1) return []
    return table.rows.flatMap(row => {
      const value = parseAnalysisNumber(row[valueIndexes[0]])
      const path = hierarchy.flatMap(index => (row[index] ?? '未填写').split('/').map(part => part.trim() || '未填写'))
      return value === null ? [] : [{ label: path.join('/'), path, value }]
    })
  }
  const xIndex = mapping.xIndex
  const isRawChart = chartType === 'scatter' || chartType === 'bubble' || chartType === 'histogram' || chartType === 'dumbbell' || chartType === '3d-scatter' || chartType === 'boxplot' || chartType === 'violin' || chartType === 'strip' || chartType === 'density' || chartType === 'contour' || chartType === 'sankey' || chartType === 'parallel' || chartType === 'bump' || chartType === '3d-surface' || chartType === '3d-mesh' || chartType === 'candlestick' || chartType === 'pca' || chartType === 'roc' || chartType === 'volcano' || chartType === 'venn' || chartType === 'wordcloud'
  const groups = new Map<string, { label: string; series?: string; x?: number; z?: number; size?: number; secondaryValue?: number; values: number[] }>()
  const points: ChartPoint[] = []
  table.rows.forEach((row, rowIndex) => {
    const label = xIndex === null ? `项目 ${rowIndex + 1}` : row[xIndex] ?? '未填写'
    const needsNumericX = ['3d-scatter', '3d-surface', '3d-mesh'].includes(chartType)
    const xNumber = xIndex === null ? (needsNumericX ? undefined : rowIndex + 1) : parseAnalysisNumber(row[xIndex]) ?? (needsNumericX ? undefined : rowIndex + 1)
    const seriesValue = mapping.seriesIndex === null ? undefined : row[mapping.seriesIndex] ?? '未填写'
    const size = mapping.sizeIndex === null ? undefined : parseAnalysisNumber(row[mapping.sizeIndex]) ?? undefined
    const z = mapping.zIndex === null ? undefined : parseAnalysisNumber(row[mapping.zIndex]) ?? undefined
    const secondaryValue = mapping.secondaryIndex === null ? undefined : parseAnalysisNumber(row[mapping.secondaryIndex]) ?? undefined
    valueIndexes.forEach((valueIndex) => {
      const value = parseAnalysisNumber(row[valueIndex])
      if (value === null) {
        // Retain sample/feature identity without imputing a numeric value.
        if (chartType === 'pca' || chartType === 'parallel') points.push({ label, value: NaN, rowId: rowIndex, group: seriesValue, series: table.headers[valueIndex] })
        return
      }
      const series = ['pca', 'parallel'].includes(chartType) ? table.headers[valueIndex] : valueIndexes.length > 1 ? [seriesValue, table.headers[valueIndex]].filter(Boolean).join(' · ') : seriesValue
      const groupKey = `${label}\u0001${series ?? ''}\u0001${valueIndex}`
      if (isRawChart || mapping.aggregation === 'raw') {
        points.push({ label, value, ...(['pca', 'parallel'].includes(chartType) ? { rowId: rowIndex, group: seriesValue } : {}), x: xNumber, ...(series ? { series } : {}), ...(size === undefined ? {} : { size }), ...(z === undefined ? {} : { z }), ...(secondaryValue === undefined ? {} : { secondaryValue }) })
        return
      }
      const current = groups.get(groupKey) ?? { label, ...(series ? { series } : {}), x: xNumber, ...(size === undefined ? {} : { size }), ...(z === undefined ? {} : { z }), ...(secondaryValue === undefined ? {} : { secondaryValue }), values: [] }
      current.values.push(value)
      groups.set(groupKey, current)
    })
  })
  if (chartType === 'boxplot') {
    const names = [...new Set(points.map(p => p.series ?? p.label))]
    return names.map(name => {
      const values = points.filter(p => (p.series ?? p.label) === name).map(p => p.value).sort((a,b)=>a-b)
      const q1 = quantile(values,.25), median = quantile(values,.5), q3 = quantile(values,.75)
      return { label: name, value: median, stats: { min: values[0], q1, median, q3, max: values[values.length-1], count: values.length } }
    })
  }
  if (chartType === 'correlation-heatmap') {
    return valueIndexes.flatMap(a => valueIndexes.flatMap(b => {
      const pairs = table.rows.map(row => [parseAnalysisNumber(row[a]),parseAnalysisNumber(row[b])]).filter((p): p is [number,number] => p[0] !== null && p[1] !== null)
      if (pairs.length < 2) return []
      const value = calculateAnalysisCorrelation(pairs.map(p=>p[0]),pairs.map(p=>p[1]))
      return Number.isFinite(value) ? [{label:table.headers[a],series:table.headers[b],value,matrixMode:'correlation' as const}] : []
    }))
  }
  if (isRawChart || mapping.aggregation === 'raw') return points
  return Array.from(groups.values()).flatMap((group) => {
    const value = chartAggregate(group.values, mapping.aggregation)
    return value === null ? [] : [{ label: group.label, value, ...(group.series ? { series: group.series } : {}), ...(group.x === undefined ? {} : { x: group.x }), ...(group.size === undefined ? {} : { size: group.size }), ...(group.z === undefined ? {} : { z: group.z }), ...(group.secondaryValue === undefined ? {} : { secondaryValue: group.secondaryValue }) }]
  })
}

function normalizeAnalysisCell(value: string | null | undefined): string | null {
  const normalized = (value ?? '').trim()
  if (!normalized || /^(?:na|n\/a|null|nil|none|缺失|无|未填写|未填|-|—)$/i.test(normalized)) return null
  return normalized
}

function parseAnalysisNumber(value: string | null | undefined): number | null {
  const normalized = normalizeAnalysisCell(value)
  if (normalized === null) return null
  const numberText = normalized.replace(/[，,]/g, '').replace(/^¥|^￥|^\$/g, '').replace(/%$/, '').replace(/−/g, '-')
  const number = Number(numberText)
  return Number.isFinite(number) && numberText !== '' ? number : null
}

function isAnalysisDate(value: string | null): boolean {
  if (!value || parseAnalysisNumber(value) !== null) return false
  if (/^\d{4}(?:[-/.年]\d{1,2}(?:[-/.月]\d{1,2})?)?(?:日)?$/.test(value)) return true
  const timestamp = Date.parse(value)
  return Number.isFinite(timestamp) && /\d/.test(value)
}

function detectAnalysisDelimiter(lines: string[]): string {
  const candidates = [
    { delimiter: '\t', count: lines.reduce((sum, line) => sum + (line.match(/\t/g)?.length ?? 0), 0) },
    { delimiter: ',', count: lines.reduce((sum, line) => sum + (line.match(/[,，]/g)?.length ?? 0), 0) },
    { delimiter: ';', count: lines.reduce((sum, line) => sum + (line.match(/[;；]/g)?.length ?? 0), 0) },
  ]
  const best = candidates.sort((left, right) => right.count - left.count)[0]
  return best?.count ? best.delimiter : ''
}

function splitAnalysisLine(line: string, delimiter: string): string[] {
  if (!delimiter) return [line.trim()]
  const normalized = line.replace(/，/g, ',').replace(/；/g, ';')
  const cells: string[] = []
  let current = ''
  let quoted = false
  for (let index = 0; index < normalized.length; index += 1) {
    const character = normalized[index]
    if (character === '"') {
      if (quoted && normalized[index + 1] === '"') {
        current += '"'
        index += 1
      } else {
        quoted = !quoted
      }
    } else if (character === delimiter && !quoted) {
      cells.push(current.trim())
      current = ''
    } else {
      current += character
    }
  }
  cells.push(current.trim())
  return cells
}

function quantile(values: number[], position: number): number {
  if (!values.length) return 0
  const sorted = values.slice().sort((left, right) => left - right)
  const index = (sorted.length - 1) * position
  const lower = Math.floor(index)
  const upper = Math.ceil(index)
  if (lower === upper) return sorted[lower]
  return sorted[lower] + (sorted[upper] - sorted[lower]) * (index - lower)
}

function summarizeAnalysisValues(values: number[]): AnalysisSummary | null {
  if (!values.length) return null
  const sum = values.reduce((result, value) => result + value, 0)
  const mean = sum / values.length
  const variance = values.length > 1
    ? values.reduce((result, value) => result + (value - mean) ** 2, 0) / (values.length - 1)
    : 0
  return {
    count: values.length,
    mean,
    median: quantile(values, 0.5),
    standardDeviation: Math.sqrt(variance),
    min: values.reduce((minimum, value) => Math.min(minimum, value), Number.POSITIVE_INFINITY),
    max: values.reduce((maximum, value) => Math.max(maximum, value), Number.NEGATIVE_INFINITY),
    q1: quantile(values, 0.25),
    q3: quantile(values, 0.75),
  }
}

function inferAnalysisColumnType(name: string, values: Array<string | null>): AnalysisColumnType {
  const nonMissing = values.map(normalizeAnalysisCell).filter((value): value is string => value !== null)
  if (!nonMissing.length) return 'text'
  const numericCount = nonMissing.filter((value) => parseAnalysisNumber(value) !== null).length
  const dateCount = nonMissing.filter((value) => isAnalysisDate(value)).length
  if (dateCount / nonMissing.length >= 0.75 && numericCount / nonMissing.length < 0.75) return 'date'
  if (numericCount / nonMissing.length >= 0.75) return 'numeric'
  const uniqueCount = new Set(nonMissing).size
  if (uniqueCount <= Math.min(20, Math.max(4, Math.ceil(nonMissing.length * 0.5)))) return 'categorical'
  if (name.length <= 12 && nonMissing.every((value) => value.length <= 18)) return 'categorical'
  return 'text'
}

function isLikelyAnalysisId(name: string, values: Array<string | null>): boolean {
  const normalizedName = name.toLocaleLowerCase()
  if (!/(^|[\s_-])(id|no|code)([\s_-]|$)/i.test(normalizedName) && !/(编号|序号|学号|工号|证件号)/.test(name)) return false
  const nonMissing = values.map(normalizeAnalysisCell).filter((value): value is string => value !== null)
  return nonMissing.length > 1 && new Set(nonMissing).size / nonMissing.length > 0.9
}

function getAnalysisTopValues(values: Array<string | null>): AnalysisTopValue[] {
  const nonMissing = values.map(normalizeAnalysisCell).filter((value): value is string => value !== null)
  const counts = new Map<string, number>()
  nonMissing.forEach((value) => counts.set(value, (counts.get(value) ?? 0) + 1))
  return Array.from(counts.entries())
    .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0], 'zh-CN'))
    .slice(0, 6)
    .map(([label, count]) => ({ label, count, percent: count / Math.max(nonMissing.length, 1) * 100 }))
}

function calculateAnalysisCorrelation(left: number[], right: number[]): number {
  const leftMean = left.reduce((sum, value) => sum + value, 0) / left.length
  const rightMean = right.reduce((sum, value) => sum + value, 0) / right.length
  const numerator = left.reduce((sum, value, index) => sum + (value - leftMean) * (right[index] - rightMean), 0)
  const leftVariance = left.reduce((sum, value) => sum + (value - leftMean) ** 2, 0)
  const rightVariance = right.reduce((sum, value) => sum + (value - rightMean) ** 2, 0)
  const denominator = Math.sqrt(leftVariance * rightVariance)
  return denominator ? numerator / denominator : 0
}

function analyze(source: string): AnalysisResult {
  const rawLines = source.split(/\r?\n/)
  let start = 0
  let end = rawLines.length
  while (start < end && !rawLines[start].trim()) start += 1
  while (end > start && !rawLines[end - 1].trim()) end -= 1
  const lines = rawLines.slice(start, end)
  const delimiter = detectAnalysisDelimiter(lines.filter((line) => line.trim()))
  const firstNonEmptyIndex = lines.findIndex((line) => line.trim())
  const firstCells = firstNonEmptyIndex >= 0 ? splitAnalysisLine(lines[firstNonEmptyIndex], delimiter) : []
  const secondNonEmptyLine = lines.slice(firstNonEmptyIndex + 1).find((line) => line.trim())
  const secondCells = secondNonEmptyLine === undefined ? [] : splitAnalysisLine(secondNonEmptyLine, delimiter)
  const firstHasNumber = firstCells.some((cell) => parseAnalysisNumber(cell) !== null)
  const secondHasNumber = secondCells.some((cell) => parseAnalysisNumber(cell) !== null)
  const headerDetected = Boolean(firstCells.length && !firstHasNumber && (secondHasNumber || firstCells.length > 1))
  const headerCells = headerDetected ? firstCells : []
  const dataLines = (headerDetected ? lines.slice(firstNonEmptyIndex + 1) : lines).filter((line) => line.trim())
  const parsedRows = dataLines.map((line) => splitAnalysisLine(line, delimiter).map(normalizeAnalysisCell))
  const width = Math.max(headerCells.length, ...parsedRows.map((row) => row.length), 0)
  const headers = Array.from({ length: width }, (_, index) => headerCells[index] || `列 ${index + 1}`)
  const rows = parsedRows.map((row) => Array.from({ length: width }, (_, index) => row[index] ?? null))
  const columns = headers.map((name, index) => {
    const values = rows.map((row) => row[index] ?? null)
    const type = inferAnalysisColumnType(name, values)
    const nonMissing = values.filter((value): value is string => value !== null)
    const numericValues = values.map(parseAnalysisNumber).filter((value): value is number => value !== null)
    const valid = type === 'numeric'
      ? numericValues.length
      : type === 'date'
        ? values.filter((value) => value !== null && isAnalysisDate(value)).length
        : nonMissing.length
    const invalid = type === 'numeric'
      ? values.filter((value) => value !== null && parseAnalysisNumber(value) === null).length
      : type === 'date'
        ? values.filter((value) => value !== null && !isAnalysisDate(value)).length
        : 0
    return {
      name,
      type,
      valid,
      missing: rows.length - valid,
      invalid,
      unique: new Set(values.filter((value): value is string => value !== null)).size,
      summary: type === 'numeric' ? summarizeAnalysisValues(numericValues) : null,
      topValues: getAnalysisTopValues(values),
      likelyId: isLikelyAnalysisId(name, values),
    }
  })
  const numericIndexes = columns.map((column, index) => column.type === 'numeric' && !column.likelyId ? index : -1).filter((index) => index >= 0)
  const allNumericIndexes = columns.map((column, index) => column.type === 'numeric' ? index : -1).filter((index) => index >= 0)
  const mainNumericColumn = numericIndexes[0] ?? allNumericIndexes[0] ?? null
  const dateColumn = columns.findIndex((column) => column.type === 'date')
  const groupCandidates = columns.map((column, index) => column.type === 'categorical' && !column.likelyId ? index : -1).filter((index) => index >= 0)
  const mainGroupColumn = groupCandidates[0] ?? null
  const groups: AnalysisGroupSummary[] = []
  if (mainNumericColumn !== null && mainGroupColumn !== null) {
    const grouped = new Map<string, number[]>()
    rows.forEach((row) => {
      const label = row[mainGroupColumn] ?? '未填写'
      const value = parseAnalysisNumber(row[mainNumericColumn])
      if (value !== null) {
        const values = grouped.get(label) ?? []
        values.push(value)
        grouped.set(label, values)
      }
    })
    Array.from(grouped.entries()).slice(0, 12).forEach(([label, values]) => {
      const summary = summarizeAnalysisValues(values)
      if (summary) groups.push({ label, count: summary.count, mean: summary.mean, median: summary.median, standardDeviation: summary.standardDeviation, min: summary.min, max: summary.max })
    })
  }
  const correlations: AnalysisCorrelation[] = []
  allNumericIndexes.slice(0, 6).forEach((leftIndex, index) => {
    allNumericIndexes.slice(index + 1, 6).forEach((rightIndex) => {
      const left: number[] = []
      const right: number[] = []
      rows.forEach((row) => {
        const leftValue = parseAnalysisNumber(row[leftIndex])
        const rightValue = parseAnalysisNumber(row[rightIndex])
        if (leftValue !== null && rightValue !== null) {
          left.push(leftValue)
          right.push(rightValue)
        }
      })
      if (left.length >= 3) correlations.push({ left: columns[leftIndex].name, right: columns[rightIndex].name, value: calculateAnalysisCorrelation(left, right), count: left.length })
    })
  })
  const trend: AnalysisTrendPoint[] = []
  if (dateColumn >= 0 && mainNumericColumn !== null) {
    rows.map((row) => ({ label: row[dateColumn], value: parseAnalysisNumber(row[mainNumericColumn]) }))
      .filter((point): point is { label: string; value: number } => point.label !== null && point.value !== null)
      .sort((left, right) => (Date.parse(left.label) || 0) - (Date.parse(right.label) || 0))
      .forEach((point) => trend.push({ label: point.label, value: point.value }))
  }
  const mainSummary = mainNumericColumn === null ? null : columns[mainNumericColumn].summary
  const outlierCount = mainSummary
    ? rows.reduce((count, row) => {
      const value = parseAnalysisNumber(row[mainNumericColumn as number])
      const iqr = mainSummary.q3 - mainSummary.q1
      return value !== null && (value < mainSummary.q1 - iqr * 1.5 || value > mainSummary.q3 + iqr * 1.5) ? count + 1 : count
    }, 0)
    : 0
  const suggestions: string[] = []
  if (mainNumericColumn !== null) suggestions.push(`可查看“${columns[mainNumericColumn].name}”的描述统计与异常值`)
  if (mainGroupColumn !== null && mainNumericColumn !== null) suggestions.push(`已发现分组字段，可比较各${columns[mainGroupColumn].name}的${columns[mainNumericColumn].name}`)
  if (dateColumn >= 0 && mainNumericColumn !== null) suggestions.push(`已发现时间字段，可查看${columns[mainNumericColumn].name}的变化趋势`)
  if (correlations.length) suggestions.push(`已发现 ${correlations.length} 组数值变量，可查看相关关系`)
  if (!suggestions.length) suggestions.push('当前数据更适合先检查列类型和缺失值，再补充可计算的数值列')
  const missingCells = columns.reduce((sum, column) => sum + column.missing, 0)
  const warnings: string[] = []
  if (missingCells > 0) warnings.push(`发现 ${missingCells} 个空缺单元格，统计时按缺失值处理，不会自动当作 0`)
  const duplicateRows = rows.length - new Set(rows.map((row) => row.map((value) => value ?? '').join('\u0001'))).size
  if (duplicateRows > 0) warnings.push(`发现 ${duplicateRows} 行完全重复记录，比较和汇总时仍会保留，请确认是否为重复采样`)
  if (columns.some((column) => column.likelyId)) warnings.push(`已识别出 ${columns.filter((column) => column.likelyId).map((column) => column.name).join('、')}，默认不参与统计`)
  if (columns.some((column) => column.invalid > 0)) warnings.push(`发现 ${columns.filter((column) => column.invalid > 0).map((column) => column.name).join('、')}存在无法按字段类型解析的值`)
  if (outlierCount && mainNumericColumn !== null) warnings.push(`“${columns[mainNumericColumn].name}”有 ${outlierCount} 个值落在 IQR 参考范围外，仅表示可能异常，不代表录入错误`)
  return {
    totalRows: rows.length,
    totalCells: rows.length * width,
    missingCells: columns.reduce((sum, column) => sum + column.missing, 0),
    headerDetected,
    delimiter: delimiter || '逐行',
    columns,
    rows,
    preview: rows.slice(0, 8).map((row) => row.map((value) => value ?? '')),
    duplicateRows,
    mainNumericColumn,
    mainGroupColumn,
    dateColumn: dateColumn >= 0 ? dateColumn : null,
    groups,
    correlations: correlations.slice(0, 6),
    trend: trend.slice(0, 24),
    outlierCount,
    suggestions,
    warnings,
  }
}

function getAnalysisColumnSnapshot(sourceColumn: AnalysisColumn, values: Array<string | null>): AnalysisColumn {
  const nonMissing = values.filter((value): value is string => value !== null)
  const numericValues = values.map(parseAnalysisNumber).filter((value): value is number => value !== null)
  const valid = sourceColumn.type === 'numeric'
    ? numericValues.length
    : sourceColumn.type === 'date'
      ? values.filter((value) => value !== null && isAnalysisDate(value)).length
      : nonMissing.length
  const invalid = sourceColumn.type === 'numeric'
    ? values.filter((value) => value !== null && parseAnalysisNumber(value) === null).length
    : sourceColumn.type === 'date'
      ? values.filter((value) => value !== null && !isAnalysisDate(value)).length
      : 0
  return {
    ...sourceColumn,
    valid,
    missing: values.filter((value) => value === null).length,
    invalid,
    unique: new Set(nonMissing).size,
    summary: sourceColumn.type === 'numeric' ? summarizeAnalysisValues(numericValues) : null,
    topValues: getAnalysisTopValues(values),
  }
}

function createAnalysisViewData(data: AnalysisResult, rows: Array<Array<string | null>>): AnalysisResult {
  const columns = data.columns.map((column, index) => getAnalysisColumnSnapshot(column, rows.map((row) => row[index] ?? null)))
  const duplicateRows = rows.length - new Set(rows.map((row) => row.map((value) => value ?? '').join('\u0001'))).size
  const missingCells = columns.reduce((sum, column) => sum + column.missing, 0)
  const invalidColumns = columns.filter((column) => column.invalid > 0).map((column) => column.name)
  const mainSummary = data.mainNumericColumn === null ? null : columns[data.mainNumericColumn]?.summary ?? null
  const outlierCount = mainSummary
    ? rows.reduce((count, row) => {
      const value = parseAnalysisNumber(row[data.mainNumericColumn as number])
      const iqr = mainSummary.q3 - mainSummary.q1
      return value !== null && (value < mainSummary.q1 - iqr * 1.5 || value > mainSummary.q3 + iqr * 1.5) ? count + 1 : count
    }, 0)
    : 0
  const warnings: string[] = []
  if (missingCells > 0) warnings.push(`当前范围有 ${missingCells} 个空缺单元格，统计时按缺失值处理，不会自动当作 0`)
  if (duplicateRows > 0) warnings.push(`当前范围有 ${duplicateRows} 行完全重复记录`)
  if (invalidColumns.length) warnings.push(`当前范围的 ${invalidColumns.join('、')} 存在无法按字段类型解析的值`)
  if (outlierCount && data.mainNumericColumn !== null) warnings.push(`“${data.columns[data.mainNumericColumn].name}”有 ${outlierCount} 个值落在 IQR 参考范围外，仅表示可能异常，不代表录入错误`)
  return {
    ...data,
    totalRows: rows.length,
    totalCells: rows.length * columns.length,
    missingCells,
    columns,
    rows,
    preview: rows.slice(0, 8).map((row) => row.map((value) => value ?? '')),
    duplicateRows,
    outlierCount,
    warnings,
  }
}

function getAnalysisDuplicateKey(row: Array<string | null>) {
  return row.map((value) => value ?? '').join('\u0001')
}

function getAnalysisFilteredRowIndexes(data: AnalysisResult, filters: AnalysisFilters): number[] {
  const categoryValues = new Set(filters.categoryValues)
  const numericMin = parseAnalysisNumber(filters.numericMin)
  const numericMax = parseAnalysisNumber(filters.numericMax)
  const dateFrom = filters.dateFrom ? Date.parse(filters.dateFrom) : Number.NaN
  const dateTo = filters.dateTo ? Date.parse(filters.dateTo) : Number.NaN
  const outlierIndex = filters.numericIndex ?? data.mainNumericColumn
  const outlierValues = outlierIndex === null ? [] : data.rows.map((row) => parseAnalysisNumber(row[outlierIndex])).filter((value): value is number => value !== null)
  const outlierSummary = outlierValues.length ? summarizeAnalysisValues(outlierValues) : null
  const outlierIqr = outlierSummary ? outlierSummary.q3 - outlierSummary.q1 : 0
  const outlierLower = outlierSummary ? outlierSummary.q1 - outlierIqr * 1.5 : Number.NEGATIVE_INFINITY
  const outlierUpper = outlierSummary ? outlierSummary.q3 + outlierIqr * 1.5 : Number.POSITIVE_INFINITY
  const seen = new Set<string>()

  return data.rows.map((row, index) => ({ row, index })).filter(({ row }) => {
    if (filters.categoryIndex !== null && categoryValues.size > 0 && !categoryValues.has(row[filters.categoryIndex] ?? '未填写')) return false
    if (filters.numericIndex !== null && (numericMin !== null || numericMax !== null)) {
      const value = parseAnalysisNumber(row[filters.numericIndex])
      if (value === null || (numericMin !== null && value < numericMin) || (numericMax !== null && value > numericMax)) return false
    }
    if (filters.dateIndex !== null && (Number.isFinite(dateFrom) || Number.isFinite(dateTo))) {
      const value = row[filters.dateIndex]
      const timestamp = value ? Date.parse(value) : Number.NaN
      if (!Number.isFinite(timestamp) || (Number.isFinite(dateFrom) && timestamp < dateFrom) || (Number.isFinite(dateTo) && timestamp > dateTo)) return false
    }
    if (filters.excludeMissing && row.some((value) => value === null)) return false
    if (filters.excludeInvalid && data.columns.some((column, columnIndex) => {
      const value = row[columnIndex]
      return value !== null && ((column.type === 'numeric' && parseAnalysisNumber(value) === null) || (column.type === 'date' && !isAnalysisDate(value)))
    })) return false
    if (filters.excludeOutliers && outlierIndex !== null && outlierSummary) {
      const value = parseAnalysisNumber(row[outlierIndex])
      if (value === null || value < outlierLower || value > outlierUpper) return false
    }
    const key = getAnalysisDuplicateKey(row)
    if (filters.excludeDuplicates && seen.has(key)) return false
    seen.add(key)
    return true
  }).map(({ index }) => index)
}

function getAnalysisColumnIndexes(data: AnalysisResult, type: AnalysisColumnType) {
  return data.columns.map((column, index) => column.type === type && !column.likelyId ? index : -1).filter((index) => index >= 0)
}

function getAvailableAnalysisGoals(data: AnalysisResult): Set<AnalysisGoal> {
  const available = new Set<AnalysisGoal>(['overview', 'quality'])
  const numericIndexes = getAnalysisColumnIndexes(data, 'numeric')
  const categoryIndexes = getAnalysisColumnIndexes(data, 'categorical')
  const dateIndexes = getAnalysisColumnIndexes(data, 'date')
  if (numericIndexes.some((index) => getAnalysisNumericValues(data, index).length > 0)) available.add('distribution')
  if (categoryIndexes.some((groupIndex) => numericIndexes.some((valueIndex) => getAnalysisGroupedValues(data, groupIndex, valueIndex, 'mean').length >= 2))) available.add('compare')
  if (dateIndexes.some((dateIndex) => numericIndexes.some((valueIndex) => getAnalysisTrendValues(data, dateIndex, valueIndex, 'mean').length >= 2))) available.add('trend')
  const hasRelationship = numericIndexes.some((leftIndex, index) => numericIndexes.slice(index + 1).some((rightIndex) => {
    const leftValues: number[] = []
    const rightValues: number[] = []
    data.rows.forEach((row) => {
      const left = parseAnalysisNumber(row[leftIndex])
      const right = parseAnalysisNumber(row[rightIndex])
      if (left !== null && right !== null) {
        leftValues.push(left)
        rightValues.push(right)
      }
    })
    return leftValues.length >= 3 && new Set(leftValues).size > 1 && new Set(rightValues).size > 1
  }))
  if (hasRelationship) available.add('relationship')
  if (categoryIndexes.some((rowIndex, index) => categoryIndexes.slice(index + 1).some((columnIndex) => {
    return new Set(data.rows.map((row) => row[rowIndex] ?? '未填写')).size > 1 && new Set(data.rows.map((row) => row[columnIndex] ?? '未填写')).size > 1
  }))) available.add('pivot')
  return available
}

function getAnalysisNumericValues(data: AnalysisResult, columnIndex: number) {
  return data.rows.map((row) => parseAnalysisNumber(row[columnIndex])).filter((value): value is number => value !== null)
}

function getAnalysisAggregateValue(values: number[], aggregation: AnalysisAggregation) {
  if (aggregation === 'count') return values.length
  if (!values.length) return null
  if (aggregation === 'sum') return values.reduce((sum, value) => sum + value, 0)
  const summary = summarizeAnalysisValues(values)
  if (!summary) return null
  return aggregation === 'median' ? summary.median : summary.mean
}

function getAnalysisGroupedValues(data: AnalysisResult, groupIndex: number, valueIndex: number | null, aggregation: AnalysisAggregation): AnalysisGroupedValue[] {
  const grouped = new Map<string, { rows: number; values: number[] }>()
  data.rows.forEach((row) => {
    const label = row[groupIndex] ?? '未填写'
    const bucket = grouped.get(label) ?? { rows: 0, values: [] }
    bucket.rows += 1
    if (valueIndex !== null) {
      const value = parseAnalysisNumber(row[valueIndex])
      if (value !== null) bucket.values.push(value)
    }
    grouped.set(label, bucket)
  })
  return Array.from(grouped.entries())
    .map(([label, bucket]) => {
      const value = aggregation === 'count' ? bucket.rows : getAnalysisAggregateValue(bucket.values, aggregation)
      const summary = summarizeAnalysisValues(bucket.values)
      if (value === null) return null
      return {
        label,
        count: aggregation === 'count' ? bucket.rows : bucket.values.length,
        value,
        mean: summary?.mean ?? value,
        median: summary?.median ?? value,
        standardDeviation: summary?.standardDeviation ?? 0,
        min: summary?.min ?? value,
        max: summary?.max ?? value,
      }
    })
    .filter((group): group is AnalysisGroupedValue => group !== null)
    .sort((left, right) => right.value - left.value || left.label.localeCompare(right.label, 'zh-CN'))
}

function getAnalysisTrendValues(data: AnalysisResult, dateIndex: number, valueIndex: number, aggregation: AnalysisAggregation): AnalysisTrendPoint[] {
  const grouped = new Map<string, number[]>()
  data.rows.forEach((row) => {
    const label = row[dateIndex]
    const value = parseAnalysisNumber(row[valueIndex])
    if (label !== null && value !== null) {
      const values = grouped.get(label) ?? []
      values.push(value)
      grouped.set(label, values)
    }
  })
  return Array.from(grouped.entries())
    .map(([label, values]) => ({ label, value: getAnalysisAggregateValue(values, aggregation) ?? 0, count: values.length }))
    .sort((left, right) => {
      const leftTime = Date.parse(left.label)
      const rightTime = Date.parse(right.label)
      if (Number.isFinite(leftTime) && Number.isFinite(rightTime)) return leftTime - rightTime
      return left.label.localeCompare(right.label, 'zh-CN')
    })
}

function getAnalysisDistribution(values: number[]): AnalysisDistributionBin[] {
  if (!values.length) return []
  const min = values.reduce((minimum, value) => Math.min(minimum, value), Number.POSITIVE_INFINITY)
  const max = values.reduce((maximum, value) => Math.max(maximum, value), Number.NEGATIVE_INFINITY)
  if (min === max) return [{ label: formatNumber(min), count: values.length, percent: 100, min, max }]
  const binCount = Math.min(8, Math.max(4, Math.ceil(Math.sqrt(values.length))))
  const width = (max - min) / binCount
  const bins = Array.from({ length: binCount }, (_, index) => ({
    min: min + index * width,
    max: index === binCount - 1 ? max : min + (index + 1) * width,
    count: 0,
  }))
  values.forEach((value) => {
    const index = Math.min(binCount - 1, Math.floor((value - min) / width))
    bins[index].count += 1
  })
  return bins.map((bin) => ({
    label: `${formatNumber(bin.min)}–${formatNumber(bin.max)}`,
    count: bin.count,
    percent: bin.count / values.length * 100,
    min: bin.min,
    max: bin.max,
  }))
}

function getAnalysisOutliers(values: number[]) {
  const summary = summarizeAnalysisValues(values)
  if (!summary) return []
  const iqr = summary.q3 - summary.q1
  const lower = summary.q1 - iqr * 1.5
  const upper = summary.q3 + iqr * 1.5
  return values.filter((value) => value < lower || value > upper)
}

function getAnalysisCorrelation(data: AnalysisResult, leftIndex: number, rightIndex: number) {
  const pairedLeft: number[] = []
  const pairedRight: number[] = []
  data.rows.forEach((row) => {
    const left = parseAnalysisNumber(row[leftIndex])
    const right = parseAnalysisNumber(row[rightIndex])
    if (left !== null && right !== null) { pairedLeft.push(left); pairedRight.push(right) }
  })
  return { value: pairedLeft.length >= 3 ? calculateAnalysisCorrelation(pairedLeft, pairedRight) : 0, count: pairedLeft.length }
}

function getAnalysisBoxplotPoints(data: AnalysisResult, groupIndex: number, valueIndex: number): ChartPoint[] {
  const grouped = new Map<string, number[]>()
  data.rows.forEach((row) => {
    const value = parseAnalysisNumber(row[valueIndex])
    if (value === null) return
    const label = row[groupIndex] ?? '未填写'
    const values = grouped.get(label) ?? []
    values.push(value)
    grouped.set(label, values)
  })
  return Array.from(grouped.entries()).slice(0, 12).flatMap(([label, values]) => {
    const summary = summarizeAnalysisValues(values)
    return summary ? [{ label, value: summary.median, stats: { ...summary, count: values.length } }] : []
  })
}

function getAnalysisCorrelationMatrix(data: AnalysisResult): ChartPoint[] {
  const numericIndexes = getAnalysisColumnIndexes(data, 'numeric').slice(0, 8)
  return numericIndexes.flatMap((rowIndex) => numericIndexes.map((columnIndex) => {
    const correlation = rowIndex === columnIndex ? { value: 1, count: data.rows.length } : getAnalysisCorrelation(data, rowIndex, columnIndex)
    return {
      label: data.columns[rowIndex].name,
      series: data.columns[columnIndex].name,
      value: correlation.count >= 3 || rowIndex === columnIndex ? correlation.value : 0,
      matrixMode: 'correlation' as const,
    }
  }))
}

function getAnalysisPivot(data: AnalysisResult, rowIndex: number, columnIndex: number): AnalysisPivot {
  const rowLabels = Array.from(new Set(data.rows.map((row) => row[rowIndex] ?? '未填写'))).slice(0, 12)
  const columnLabels = Array.from(new Set(data.rows.map((row) => row[columnIndex] ?? '未填写'))).slice(0, 8)
  const rowMap = new Map(rowLabels.map((label, index) => [label, index]))
  const columnMap = new Map(columnLabels.map((label, index) => [label, index]))
  const counts = rowLabels.map(() => columnLabels.map(() => 0))
  data.rows.forEach((row) => {
    const rowPosition = rowMap.get(row[rowIndex] ?? '未填写')
    const columnPosition = columnMap.get(row[columnIndex] ?? '未填写')
    if (rowPosition !== undefined && columnPosition !== undefined) counts[rowPosition][columnPosition] += 1
  })
  return { rowLabels, columnLabels, counts }
}

function getAnalysisCategoryValues(data: AnalysisResult, columnIndex: number): string[] {
  return Array.from(new Set(data.rows.map((row) => row[columnIndex] ?? '未填写')))
    .sort((left, right) => left.localeCompare(right, 'zh-CN'))
}

function getAnalysisFocusedRows(data: AnalysisResult, focus: AnalysisRowFocus | null): Array<Array<string | null>> {
  if (!focus) return []
  if (focus.rowIndex !== undefined) {
    const row = data.rows[focus.rowIndex]
    return row ? [row] : []
  }
  return data.rows.filter((row) => {
    const value = row[focus.columnIndex]
    if (focus.min !== undefined || focus.max !== undefined) {
      const numericValue = parseAnalysisNumber(value)
      return numericValue !== null && (focus.min === undefined || numericValue >= focus.min) && (focus.max === undefined || numericValue <= focus.max)
    }
    return (value ?? '未填写') === focus.label
  })
}

function getAnalysisOutlierDetails(data: AnalysisResult): AnalysisOutlierDetail[] {
  if (data.mainNumericColumn === null) return []
  const summary = data.columns[data.mainNumericColumn]?.summary
  if (!summary) return []
  const iqr = summary.q3 - summary.q1
  if (iqr <= 0) return []
  const lower = summary.q1 - iqr * 1.5
  const upper = summary.q3 + iqr * 1.5
  return data.rows.flatMap((row, rowIndex) => {
    const value = parseAnalysisNumber(row[data.mainNumericColumn as number])
    return value !== null && (value < lower || value > upper) ? [{ rowIndex, value, lower, upper }] : []
  })
}

function getAnalysisChartSpec(data: AnalysisResult, goal: AnalysisGoal, groupIndex: number | null, valueIndex: number | null, dateIndex: number | null, leftIndex: number | null, rightIndex: number | null, rowIndex: number | null, columnIndex: number | null, aggregation: AnalysisAggregation): AnalysisChartSpec | null {
  const numericIndex = valueIndex ?? data.mainNumericColumn
  if (goal === 'compare' && groupIndex !== null) {
    if (valueIndex !== null && aggregation !== 'count') {
      const boxplotData = getAnalysisBoxplotPoints(data, groupIndex, valueIndex)
      if (boxplotData.length >= 2 && boxplotData.some((point) => (point.stats?.count ?? 0) >= 3)) {
        return { data: boxplotData, chartType: 'boxplot', title: `${data.columns[groupIndex].name}分布比较`, reason: `用箱线图同时展示每组的中位数、四分位区间、范围和可能的异常值，比只看均值更能看出组内差异。` }
      }
    }
    const groups = getAnalysisGroupedValues(data, groupIndex, valueIndex, aggregation).slice(0, 12)
    if (groups.length < 2) return null
    return { data: groups.map((group) => ({ label: group.label, value: group.value })), chartType: groups.length > 6 ? 'horizontal-bar' : 'bar', title: `${data.columns[groupIndex].name}分组比较`, reason: `按“${data.columns[groupIndex].name}”分组，使用${analysisAggregationOptions.find((option) => option.id === aggregation)?.label ?? '均值'}展示当前范围的差异。` }
  }
  if (goal === 'trend' && dateIndex !== null && numericIndex !== null) {
    const points = getAnalysisTrendValues(data, dateIndex, numericIndex, aggregation)
    if (points.length < 2) return null
    return { data: points.map((point) => ({ label: point.label, value: point.value })), chartType: 'line', title: `${data.columns[numericIndex].name}时间趋势`, reason: `按“${data.columns[dateIndex].name}”排序，使用${analysisAggregationOptions.find((option) => option.id === aggregation)?.label ?? '均值'}连接时间点。` }
  }
  if (goal === 'distribution' && numericIndex !== null) {
    const bins = getAnalysisDistribution(getAnalysisNumericValues(data, numericIndex))
    if (!bins.length) return null
    return { data: bins.map((bin) => ({ label: bin.label, value: bin.count })), chartType: 'bar', title: `${data.columns[numericIndex].name}数值分布`, reason: '把数值按区间分箱，柱高表示每个区间的记录数，比直接展示均值更能看出集中和离散。' }
  }
  if (goal === 'relationship' && leftIndex !== null && rightIndex !== null && leftIndex !== rightIndex) {
    const points: ChartPoint[] = []
    data.rows.forEach((row, index) => {
      const x = parseAnalysisNumber(row[leftIndex])
      const value = parseAnalysisNumber(row[rightIndex])
      if (x !== null && value !== null) points.push({ label: `第 ${index + 1} 行`, value, x })
    })
    if (points.length < 3) return null
    return { data: points.slice(0, 1000), chartType: 'scatter', title: `${data.columns[leftIndex].name} × ${data.columns[rightIndex].name}`, reason: `使用${Math.min(points.length, 1000)}条有效配对值绘制散点图，横轴是真实的“${data.columns[leftIndex].name}”，不把行号当作横轴。` }
  }
  if (goal === 'pivot' && rowIndex !== null && columnIndex !== null && rowIndex !== columnIndex) {
    const pivot = getAnalysisPivot(data, rowIndex, columnIndex)
    const groupedData = pivot.rowLabels.flatMap((label, rowPosition) => pivot.columnLabels.map((series, columnPosition) => ({ label, series, value: pivot.counts[rowPosition][columnPosition] })))
    if (groupedData.length < 2) return null
    return { data: groupedData, chartType: 'matrix', title: `${data.columns[rowIndex].name} × ${data.columns[columnIndex].name}`, reason: `用矩阵热力图保留“${data.columns[rowIndex].name}”和“${data.columns[columnIndex].name}”的全部交叉单元格，颜色表示数量、数字保留精确值。` }
  }
  if (goal === 'quality') {
    const issues = data.columns.map((column) => ({ label: column.name, value: column.missing + column.invalid })).filter((point) => point.value > 0)
    if (!issues.length) return null
    return { data: issues.sort((left, right) => right.value - left.value).slice(0, 12), chartType: issues.length > 6 ? 'horizontal-bar' : 'bar', title: '字段质量问题', reason: '用柱高展示每个字段的缺失值和无效值数量，帮助优先处理影响最大的字段。' }
  }
  if (numericIndex !== null) {
    const bins = getAnalysisDistribution(getAnalysisNumericValues(data, numericIndex))
    if (bins.length) return { data: bins.map((bin) => ({ label: bin.label, value: bin.count })), chartType: 'bar', title: `${data.columns[numericIndex].name}分布`, reason: '当前数据最适合先看数值分布和异常区间。' }
  }
  const categoryIndex = getAnalysisColumnIndexes(data, 'categorical')[0]
  if (categoryIndex !== undefined) {
    const topValues = data.columns[categoryIndex].topValues.map((item) => ({ label: item.label, value: item.count }))
    if (topValues.length) return { data: topValues, chartType: topValues.length > 6 ? 'horizontal-bar' : 'bar', title: `${data.columns[categoryIndex].name}频数`, reason: '当前没有适合计算的数值指标，先用频数图查看分类构成。' }
  }
  return null
}

function getAnalysisCorrelationLabel(value: number) {
  const strength = Math.abs(value) >= 0.8 ? '很强' : Math.abs(value) >= 0.6 ? '较强' : Math.abs(value) >= 0.3 ? '中等' : '较弱'
  return `${value >= 0 ? '正' : '负'}相关，强度${strength}`
}

function formatFileSize(size: number) {
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`
  return `${(size / (1024 * 1024)).toFixed(1)} MB`
}

function getFileExtension(fileName: string) {
  return fileName.split('.').pop()?.toLocaleLowerCase() ?? ''
}

function parseAnalysisFileContent(content: string | ArrayBuffer, fileName: string) {
  const extension = getFileExtension(fileName)
  if (!analysisFileExtensions.includes(extension)) throw new Error('暂不支持该文件格式，请选择 CSV、TSV、TXT 或 XLSX/XLS 文件。')
  const workbook = XLSX.read(content, { type: typeof content === 'string' ? 'string' : 'array', cellDates: true })
  const firstSheetName = workbook.SheetNames[0]
  if (!firstSheetName) throw new Error('文件中没有可读取的工作表。')
  const sheet = workbook.Sheets[firstSheetName]
  const text = XLSX.utils.sheet_to_csv(sheet, { blankrows: true })
  if (!text.trim()) throw new Error('文件中没有可分析的数据。')
  if (text.length > analysisMaxInputCharacters) throw new Error(`文件内容超过 ${analysisMaxInputCharacters.toLocaleString()} 个字符，请先筛选或缩小数据范围。`)
  return text
}

function formatNumber(value: number) {
  return Number.isInteger(value) ? String(value) : value.toFixed(2)
}

type RgbColor = { red: number; green: number; blue: number }

function hexToRgb(hex: string): RgbColor {
  const normalized = /^#[0-9a-fA-F]{6}$/.test(hex) ? hex.slice(1) : '2563eb'
  return {
    red: Number.parseInt(normalized.slice(0, 2), 16),
    green: Number.parseInt(normalized.slice(2, 4), 16),
    blue: Number.parseInt(normalized.slice(4, 6), 16),
  }
}

function rgbToHex({ red, green, blue }: RgbColor) {
  return `#${[red, green, blue].map((channel) => Math.round(channel).toString(16).padStart(2, '0')).join('')}`
}

function interpolateColor(start: string, end: string, ratio: number) {
  const first = hexToRgb(start)
  const second = hexToRgb(end)
  return rgbToHex({
    red: first.red + (second.red - first.red) * ratio,
    green: first.green + (second.green - first.green) * ratio,
    blue: first.blue + (second.blue - first.blue) * ratio,
  })
}

/**
 * 根据数据量把调色板均匀扩展为足够多的颜色。
 * 数据超过原始颜色数量时，在相邻颜色之间做 RGB 插值，避免循环重复颜色。
 */
function expandPaletteColors(colors: string[], dataCount: number) {
  const baseColors = colors.filter((color) => /^#[0-9a-fA-F]{6}$/.test(color))
  const safeColors = baseColors.length ? baseColors : ['#2563eb']
  const targetCount = Math.max(1, safeColors.length, dataCount)
  if (targetCount <= safeColors.length) return safeColors.slice()
  if (safeColors.length === 1) {
    const end = safeColors[0].toLowerCase() === '#ffffff' ? '#111827' : '#ffffff'
    return Array.from({ length: targetCount }, (_, index) => interpolateColor(safeColors[0], end, index / (targetCount - 1)))
  }
  return Array.from({ length: targetCount }, (_, index) => {
    const position = (index / (targetCount - 1)) * (safeColors.length - 1)
    const startIndex = Math.floor(position)
    const endIndex = Math.min(startIndex + 1, safeColors.length - 1)
    return interpolateColor(safeColors[startIndex], safeColors[endIndex], position - startIndex)
  })
}

const chartExportCanvasId = 'paperT-chart-export'
const customPaletteStorageKey = 'papert.chart.custom-palettes.v1'
const analysisRecipeStorageKey = 'papert.analysis.recipe.v1'

function readCustomPalettes(): ChartPalette[] {
  try {
    const raw = Taro.getStorageSync(customPaletteStorageKey)
    if (Array.isArray(raw)) return raw.filter((palette): palette is ChartPalette => Boolean(palette && typeof palette.id === 'string' && typeof palette.label === 'string' && Array.isArray(palette.colors) && palette.colors.length > 0 && palette.colors.every((color: unknown) => typeof color === 'string' && /^#[0-9a-fA-F]{6}$/.test(color))))
  } catch {
    // 本地存储不可用时继续使用内置配色，不影响图表功能。
  }
  return []
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function downloadSvgAsPng(svg: string, filename: string, width: number, height: number, onDone: (ok: boolean) => void) {
  let image = new Image()
  image.onload = () => {
    let canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    let context = canvas.getContext('2d')
    if (!context) {
      onDone(false)
      return
    }
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, width, height)
    context.drawImage(image, 0, 0, width, height)
    canvas.toBlob((blob) => {
      if (!blob) {
        onDone(false)
        return
      }
      downloadBlob(blob, filename)
      onDone(true)
    }, 'image/png')
  }
  image.onerror = () => onDone(false)
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

function escapeAnalysisCsvCell(value: string | null | undefined) {
  const text = value ?? ''
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

function getAnalysisCsv(data: AnalysisResult) {
  const header = data.columns.map((column) => escapeAnalysisCsvCell(column.name)).join(',')
  const rows = data.rows.map((row) => row.map(escapeAnalysisCsvCell).join(','))
  return `\uFEFF${[header, ...rows].join('\n')}`
}

function exportAnalysisText(content: string, filename: string, onMessage: (message: string) => void) {
  if (Taro.getEnv() === Taro.ENV_TYPE.WEAPP) {
    Taro.setClipboardData({ data: content, success: () => onMessage('内容已复制，可粘贴到表格软件中保存。'), fail: () => onMessage('复制失败，请尝试在浏览器端导出。') })
    return
  }
  if (typeof document === 'undefined' || typeof URL === 'undefined') {
    onMessage('当前端暂不支持下载，请复制结果或改用浏览器端。')
    return
  }
  downloadBlob(new Blob([content], { type: 'text/csv;charset=utf-8' }), filename)
  onMessage(`已导出当前范围：${filename}`)
}

function exportCitationText(content: string, filename: string, onMessage: (message: string) => void) {
  if (Taro.getEnv() === Taro.ENV_TYPE.WEAPP) {
    Taro.setClipboardData({ data: content, success: () => onMessage(`内容已复制，可粘贴到文件中保存为 ${filename}。`), fail: () => onMessage('复制失败，请重试。') })
    return
  }
  if (typeof document === 'undefined' || typeof URL === 'undefined') {
    onMessage('当前端无法下载文件，请复制格式化结果。')
    return
  }
  downloadBlob(new Blob([content], { type: 'text/plain;charset=utf-8' }), filename)
  onMessage(`已导出 ${filename}`)
}

function exportAnalysisCsv(data: AnalysisResult, filename: string, onMessage: (message: string) => void) {
  exportAnalysisText(getAnalysisCsv(data), filename, onMessage)
}

function IndexPage() {
  const [backgroundEnabled, setBackgroundEnabled] = useState(() => { try { return Taro.getStorageSync('papert-background-motion') !== false } catch { return true } })
  let [chartExpanded, setChartExpanded] = useState(false)
  let [chartZoom, setChartZoom] = useState(100)
  let [chartSettings, setChartSettings] = useState(false)
  let [weappExpandOpen, setWeappExpandOpen] = useState(false)
  let [weappExportCanvas, setWeappExportCanvas] = useState(false)
  // 导出画布是原生组件，平时挂在页面上会挡住点击，只在导出时挂上。
  let mountWeappExportCanvas = (draw: () => void) => {
    setWeappExportCanvas(true)
    setTimeout(() => Taro.nextTick(draw), 50)
  }
  let closeExpanded = () => { setChartExpanded(false); setChartZoom(100); setChartSettings(false) }
  useDidShow(() => { setWeappExpandOpen(false) })
  useEffect(() => {
    if (Taro.getEnv() !== Taro.ENV_TYPE.WEAPP || !weappExpandOpen) return
    let cancelled = false
    let timer = setTimeout(() => {
      Taro.nextTick(() => {
        if (cancelled) return
        Taro.navigateTo({ url: '/pages/chart-expand/index', fail: () => setWeappExpandOpen(false) })
      })
    }, 50)
    return () => { cancelled = true; clearTimeout(timer) }
  }, [weappExpandOpen])
  const [mode, setMode] = useState<ToolMode>('chart')
  const [rocPositive, setRocPositive] = useState('')
  const [toolInputs, setToolInputs] = useState<Record<ToolMode, string>>({ chart: '', analysis: '', citation: '', 'document-check': '' })
  const [aiEnabled, setAiEnabled] = useState(false)
  const [notice, setNotice] = useState('基础功能在本地完成，AI 默认关闭。')
  const [chartData, setChartData] = useState<ChartPoint[]>([])
  const [chartTable, setChartTable] = useState<ChartTable | null>(null)
  const [chartMapping, setChartMapping] = useState<ChartMapping | null>(null)
  const [chartStyle, setChartStyle] = useState<ChartStyleConfig>(defaultChartStyle)
  const [chartType, setChartType] = useState<ChartType>('bar')
  const [chartSort, setChartSort] = useState<ChartSort>('original')
  const [paletteId, setPaletteId] = useState<string>('auto')
  const [reversePalette, setReversePalette] = useState(false)
  const [demoSource, setDemoSource] = useState<string | null>(null)
  const [customColors, setCustomColors] = useState(['#2563eb', '#4d83f3', '#7da6fa', '#9bbcff', '#bed2ff', '#d9e5ff'])
  const [customPaletteName, setCustomPaletteName] = useState('我的配色')
  const [customPalettes, setCustomPalettes] = useState<ChartPalette[]>([])
  const [customPalettesLoaded, setCustomPalettesLoaded] = useState(false)
  const [analysisData, setAnalysisData] = useState<AnalysisResult | null>(null)
  const [analysisViewState, setAnalysisViewState] = useState<AnalysisViewState | null>(null)
  const [analysisFile, setAnalysisFile] = useState<AnalysisFileInfo | null>(null)
  const [chartFile, setChartFile] = useState<AnalysisFileInfo | null>(null)
  const [chartFileLoading, setChartFileLoading] = useState(false)
  const [analysisFileLoading, setAnalysisFileLoading] = useState(false)
  const [citationFileLoading, setCitationFileLoading] = useState(false)
  const [citationFile, setCitationFile] = useState<AnalysisFileInfo | null>(null)
  const [documentFileLoading, setDocumentFileLoading] = useState(false)
  const [documentFile, setDocumentFile] = useState<AnalysisFileInfo | null>(null)
  const [citationFormat, setCitationFormat] = useState<CitationStyle>('gbt')
  const [citationLibraryReady, setCitationLibraryReady] = useState(false)
  const resultPanelRef = useRef<HTMLElement | null>(null)
  const spatialViewRef = useRef<{ camera: Camera; seriesFilter: string | null }>({ camera: initialCamera, seriesFilter: null })

  const input = toolInputs[mode]
  const setToolInput = (targetMode: ToolMode, value: string) => {
    setToolInputs((current) => ({ ...current, [targetMode]: value }))
  }
  const setInput = (value: string) => setToolInput(mode, value)

  const revealAnalysisResult = () => {
    if (typeof window === 'undefined') return
    window.setTimeout(() => resultPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 0)
  }
  const [citationData, setCitationData] = useState<CitationResult | null>(null)
  const [documentData, setDocumentData] = useState<DocumentResult | null>(null)

  useEffect(() => {
    try {
      const saved = Taro.getStorageSync(citationStorageKey)
      if (saved && Array.isArray(saved.records)) setCitationData(reviewCitationRecords(saved.records as CitationRecord[], saved.inputFormat ?? 'text'))
    } catch {
      // 本地引用库不可用时仍可直接粘贴和整理。
    } finally {
      setCitationLibraryReady(true)
    }
  }, [])

  useEffect(() => {
    if (!citationLibraryReady || !citationData) return
    const timer = setTimeout(() => {
      try {
        Taro.setStorageSync(citationStorageKey, { records: citationData.records, inputFormat: citationData.inputFormat })
      } catch {
        // 超出本地存储上限时不影响当前会话的引用整理。
      }
    }, 400)
    return () => clearTimeout(timer)
  }, [citationData, citationLibraryReady])

  const updateCitationRecord = (id: string, patch: Partial<CitationRecord>) => {
    setCitationData((current) => current ? reviewCitationRecords(current.records.map((record) => record.id === id ? { ...record, ...patch, raw: '' } : record), current.inputFormat) : current)
  }
  const addCitationRecord = () => {
    setCitationData((current) => {
      const previous = current ?? { records: [], duplicates: 0, warnings: [], inputFormat: 'text' as const }
      return reviewCitationRecords([...previous.records, createCitationRecord(previous.records.length)], previous.inputFormat)
    })
    setNotice('已新增空白题录。请补齐作者、题名和年份；缺失信息不会自动猜测。')
  }
  const removeCitationDuplicates = () => {
    setCitationData((current) => current ? reviewCitationRecords(current.records.filter((record) => !record.duplicateOf), current.inputFormat) : current)
    setNotice('已移除标记为重复的记录。请先确认重复判断符合你的文献。')
  }
  const deleteCitationRecord = (id: string) => {
    setCitationData((current) => current ? reviewCitationRecords(current.records.filter((record) => record.id !== id), current.inputFormat) : current)
  }
  const copyCitationOutput = () => {
    if (!citationData) return
    const output = formatCitationList(citationData.records, citationFormat)
    if (!output) { setNotice('当前没有可复制的引用条目。'); return }
    Taro.setClipboardData({ data: output, success: () => setNotice('已复制整理后的引用列表。'), fail: () => setNotice('复制失败，请重试。') })
  }
  const copyDocumentCheckReport = () => {
    if (!documentData) return
    exportCitationText(formatDocumentCheckReport(documentData), '引用检查清单.txt', setNotice)
  }
  const exportCitationFormat = (format: 'ris' | 'bibtex' | 'csv') => {
    if (!citationData) return
    const exporters = {
      ris: { content: exportCitationsRis(citationData.records), filename: 'references.ris' },
      bibtex: { content: exportCitationsBibtex(citationData.records), filename: 'references.bib' },
      csv: { content: exportCitationsCsv(citationData.records), filename: 'references.csv' },
    }
    exportCitationText(exporters[format].content, exporters[format].filename, setNotice)
  }

  useEffect(() => {
    if (typeof document === 'undefined' || typeof window === 'undefined') return
    const lockResize = () => {
      const textareas = Array.from(document.querySelectorAll<HTMLTextAreaElement>('.editor-shell textarea'))
      document.querySelectorAll<HTMLElement>('.editor-shell taro-textarea-core').forEach((host) => {
        const internal = host.shadowRoot?.querySelector<HTMLTextAreaElement>('textarea') ?? host.querySelector<HTMLTextAreaElement>('textarea')
        if (internal && !textareas.includes(internal)) textareas.push(internal)
      })
      textareas.forEach((textarea) => textarea.style.setProperty('resize', 'none', 'important'))
    }
    lockResize()
    const frame = window.requestAnimationFrame(lockResize)
    return () => window.cancelAnimationFrame(frame)
  }, [mode])

  const activeTool = tools.find((tool) => tool.mode === mode) ?? tools[0]
  const recommendedId = recommendPalette(chartType, chartData.map(point => point.value))
  const basePalette = getChartPalette(paletteId === 'auto' ? recommendedId : paletteId, customColors, customPalettes)
  const chartPalette = { ...basePalette, colors: reversePalette ? [...basePalette.colors].reverse() : basePalette.colors, colorKeys: [...new Set(chartData.map(point => point.series ?? point.label))] }
  const loadChartDemo = () => {
    const demo = chartDemos[chartType]
    const apply = () => {
      const table = parseChartTable(demo.source)
      if (!table) { setNotice('示例数据读取失败'); return }
      const mapping = { ...getDefaultChartMapping(table), ...demo.mapping }
      setToolInput('chart', demo.source); setDemoSource(demo.source)
      setChartTable(table); setChartMapping(mapping); setChartFile(null)
      setChartData(buildChartPointsFromTable(table, mapping, chartType))
      setChartSort('original'); setChartStyle(defaultChartStyle)
      setRocPositive('')
      setNotice('已载入演示数据：' + demo.title + '。' + (demo.limitation ?? demo.insight))
    }
    if (toolInputs.chart.trim() && toolInputs.chart !== demoSource) {
      void Taro.showModal({ title: '载入此图示例？', content: '将替换当前图表的输入和结果。请先保存需要保留的数据。', confirmText: '载入示例' }).then(result => { if (result.confirm) apply() })
    } else apply()
  }
  const sortedChartData = sortChartData(chartData, chartSort)

  useEffect(() => {
    setCustomPalettes(readCustomPalettes())
    setCustomPalettesLoaded(true)
  }, [])

  useEffect(() => {
    if (!customPalettesLoaded) return
    try {
      Taro.setStorageSync(customPaletteStorageKey, customPalettes)
    } catch {
      // 本地存储失败时不阻断当前会话使用。
    }
  }, [customPalettes, customPalettesLoaded])

  const switchTool = (nextMode: ToolMode) => {
    if (nextMode === mode) return
    setMode(nextMode)
    const nextTool = tools.find((tool) => tool.mode === nextMode)
    setNotice(`已切换到“${nextTool?.title ?? '工具'}”，当前数据和已有结果已保留。`)
  }

  const openChartFromAnalysis = (points: ChartPoint[], suggestedType: ChartType) => {
    const chartInput = points.map((point) => {
      if (point.series) return `${point.label},${point.series},${point.value}`
      return point.x === undefined ? `${point.label},${point.value}` : `${point.x},${point.label},${point.value}`
    }).join('\n')
    setToolInput('chart', chartInput)
    setMode('chart')
    setChartTable(null)
    setChartMapping(null)
    setChartData(points)
    setChartType(suggestedType)
    setChartSort(suggestedType === 'line' || suggestedType === 'scatter' || suggestedType === 'matrix' || suggestedType === 'correlation-heatmap' || suggestedType === 'boxplot' ? 'original' : 'value-desc')
    setNotice('已把当前分析结果带入图表工具，可以继续调整图表类型、排序和配色。')
  }

  const selectPalette = (nextId: string) => {
    if (nextId === 'custom-draft') {
      setCustomColors(chartPalette.colors)
      setCustomPaletteName('我的配色')
    }
    setPaletteId(nextId)
  }

  const saveCustomPalette = () => {
    const palette = getChartPalette('custom-draft', customColors, customPalettes)
    const savedPalette: ChartPalette = {
      id: `custom-${Date.now()}`,
      label: customPaletteName.trim() || `自定义配色 ${customPalettes.length + 1}`,
      colors: palette.colors,
    }
    setCustomPalettes((items) => [...items, savedPalette])
    setPaletteId(savedPalette.id)
    setNotice(`已保存配色“${savedPalette.label}”，仅保存在当前设备。`)
  }

  const deleteCustomPalette = (id: string) => {
    setCustomPalettes((items) => items.filter((palette) => palette.id !== id))
    if (paletteId === id) setPaletteId('ocean')
    setNotice('已删除本地自定义配色。')
  }

  const changeChartType = (nextType: ChartType) => {
    setChartType(nextType)
    if (chartTable && chartMapping) setChartData(buildChartPointsFromTable(chartTable, chartMapping, nextType))
  }

  const updateChartMapping = (patch: Partial<ChartMapping>) => {
    if (!chartTable) return
    const nextMapping = { ...(chartMapping ?? getDefaultChartMapping(chartTable)), ...patch }
    setChartMapping(nextMapping)
    setChartData(buildChartPointsFromTable(chartTable, nextMapping, chartType))
  }

  const chooseAnalysisFile = async () => {
    if (mode !== 'analysis' || analysisFileLoading) return
    setAnalysisFileLoading(true)
    try {
      let fileName = ''
      let fileSize = 0
      let content: string | ArrayBuffer
      if (Taro.getEnv() === Taro.ENV_TYPE.WEAPP) {
        const result = await Taro.chooseMessageFile({ count: 1, type: 'file', extension: analysisFileExtensions })
        const file = result.tempFiles[0]
        if (!file) return
        fileName = file.name
        fileSize = file.size
        if (fileSize > analysisMaxFileBytes) throw new Error(`文件超过 ${formatFileSize(analysisMaxFileBytes)}，请先筛选或缩小文件。`)
        content = await new Promise<string | ArrayBuffer>((resolve, reject) => {
          Taro.getFileSystemManager().readFile({
            filePath: file.path,
            success: (readResult) => resolve(readResult.data),
            fail: (error) => reject(new Error(error.errMsg)),
          })
        })
      } else {
        if (typeof document === 'undefined') throw new Error('当前端暂不支持选择本地文件。')
        const file = await new Promise<File | null>((resolve) => {
          const chooser = document.createElement('input')
          chooser.type = 'file'
          chooser.accept = analysisFileExtensions.map((extension) => `.${extension}`).join(',')
          chooser.onchange = () => resolve(chooser.files?.[0] ?? null)
          chooser.click()
        })
        if (!file) return
        fileName = file.name
        fileSize = file.size
        if (fileSize > analysisMaxFileBytes) throw new Error(`文件超过 ${formatFileSize(analysisMaxFileBytes)}，请先筛选或缩小文件。`)
        content = await file.arrayBuffer()
      }
      const text = parseAnalysisFileContent(content, fileName)
      const result = analyze(text)
      setInput(text)
      setAnalysisFile({ name: fileName, size: fileSize })
      setAnalysisViewState(null)
      setAnalysisData(result)
      setNotice(`已上传并完成分析：${fileName}，共 ${result.totalRows} 行、${result.columns.length} 列。`)
      revealAnalysisResult()
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      if (!/cancel|取消/i.test(message)) setNotice(`读取文件失败：${message}`)
    } finally {
      setAnalysisFileLoading(false)
    }
  }

  const chooseCitationFile = async () => {
    if (mode !== 'citation' || citationFileLoading) return
    setCitationFileLoading(true)
    try {
      let fileName = ''
      let fileSize = 0
      let content = ''
      if (Taro.getEnv() === Taro.ENV_TYPE.WEAPP) {
        const result = await Taro.chooseMessageFile({ count: 1, type: 'file', extension: citationFileExtensions })
        const file = result.tempFiles[0]
        if (!file) return
        fileName = file.name
        fileSize = file.size
        if (fileSize > citationMaxFileBytes) throw new Error(`文件超过 ${formatFileSize(citationMaxFileBytes)}，请先拆分后导入。`)
        content = await new Promise<string>((resolve, reject) => {
          Taro.getFileSystemManager().readFile({
            filePath: file.path,
            encoding: 'utf8',
            success: (readResult) => resolve(String(readResult.data ?? '')),
            fail: (error) => reject(new Error(error.errMsg)),
          })
        })
      } else {
        if (typeof document === 'undefined') throw new Error('当前端暂不支持选择本地文件。')
        const file = await new Promise<File | null>((resolve) => {
          const chooser = document.createElement('input')
          chooser.type = 'file'
          chooser.accept = citationFileExtensions.map((extension) => '.' + extension).join(',')
          chooser.onchange = () => resolve(chooser.files?.[0] ?? null)
          chooser.click()
        })
        if (!file) return
        fileName = file.name
        fileSize = file.size
        if (fileSize > citationMaxFileBytes) throw new Error(`文件超过 ${formatFileSize(citationMaxFileBytes)}，请先拆分后导入。`)
        content = await file.text()
      }
      if (content.length > citationMaxInputCharacters) throw new Error(`文件内容超过 ${citationMaxInputCharacters.toLocaleString()} 个字符，请拆分后导入。`)
      const result = parseCitationInput(content)
      setToolInput('citation', content)
      setCitationFile({ name: fileName, size: fileSize })
      setCitationData(result)
      setNotice(`已导入 ${fileName}：识别出 ${result.records.length} 条记录，发现 ${result.duplicates} 条疑似重复。`)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      if (!/cancel|取消/i.test(message)) setNotice(`读取引用文件失败：${message}`)
    } finally {
      setCitationFileLoading(false)
    }
  }

  const chooseDocumentFile = async () => {
    if (mode !== 'document-check' || documentFileLoading) return
    setDocumentFileLoading(true)
    setDocumentData(null)
    try {
      let fileName = ''
      let fileSize = 0
      let checked: CitationDocumentCheck
      if (Taro.getEnv() === Taro.ENV_TYPE.WEAPP) {
        const result = await Taro.chooseMessageFile({ count: 1, type: 'file', extension: ['docx'] })
        const file = result.tempFiles[0]
        if (!file) return
        fileName = file.name
        fileSize = file.size
        if (fileSize > citationDocxMaxFileBytes) throw new Error('DOCX 文件不能大于 10 MB。')
        const upload = await Taro.uploadFile({
          url: `${API_BASE}/api/v1/citation-check`,
          filePath: file.path,
          name: 'file',
        })
        let payload: unknown
        try { payload = typeof upload.data === 'string' ? JSON.parse(upload.data) : upload.data } catch { payload = null }
        if (upload.statusCode < 200 || upload.statusCode >= 300) {
          throw new Error(payload && typeof payload === 'object' && 'error' in payload ? String((payload as { error: unknown }).error) : 'DOCX 检查失败，请稍后重试。')
        }
        checked = parseCitationCheckResponse(payload)
      } else {
        if (typeof document === 'undefined') throw new Error('当前端暂不支持选择本地文件。')
        const file = await new Promise<File | null>((resolve) => {
          const chooser = document.createElement('input')
          chooser.type = 'file'
          chooser.accept = '.docx'
          chooser.onchange = () => resolve(chooser.files?.[0] ?? null)
          chooser.click()
        })
        if (!file) return
        fileName = file.name
        fileSize = file.size
        if (fileSize > citationDocxMaxFileBytes) throw new Error('DOCX 文件不能大于 10 MB。')
        const form = new FormData()
        form.append('file', file, file.name)
        const response = await fetch(`${API_BASE}/api/v1/citation-check`, { method: 'POST', body: form })
        const payload = await response.json().catch(() => null)
        if (!response.ok) {
          throw new Error(payload && typeof payload === 'object' && 'error' in payload ? String(payload.error) : 'DOCX 检查失败，请稍后重试。')
        }
        checked = parseCitationCheckResponse(payload)
      }
      setToolInput('document-check', '')
      setDocumentFile({ name: fileName, size: fileSize })
      setDocumentData(checked)
      const errors = checked.issues.filter((issue) => issue.severity === 'error').length
      const warnings = checked.issues.filter((issue) => issue.severity === 'warning').length
      setNotice(`已完成 ${fileName} 的引用检查：${errors} 项需优先核对，${warnings} 项提示。原文未被改写。`)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      if (!/cancel|取消/i.test(message)) setNotice(`DOCX 检查失败：${message}`)
    } finally {
      setDocumentFileLoading(false)
    }
  }

  const chooseChartFile = async () => {
    if (mode !== 'chart' || chartFileLoading) return
    setChartFileLoading(true)
    try {
      let fileName = ''
      let fileSize = 0
      let content: string | ArrayBuffer
      if (Taro.getEnv() === Taro.ENV_TYPE.WEAPP) {
        const result = await Taro.chooseMessageFile({ count: 1, type: 'file', extension: analysisFileExtensions })
        const file = result.tempFiles[0]
        if (!file) return
        fileName = file.name
        fileSize = file.size
        if (fileSize > analysisMaxFileBytes) throw new Error(`文件超过 ${formatFileSize(analysisMaxFileBytes)}，请先筛选或缩小文件。`)
        content = await new Promise<string | ArrayBuffer>((resolve, reject) => {
          Taro.getFileSystemManager().readFile({
            filePath: file.path,
            success: (readResult) => resolve(readResult.data),
            fail: (error) => reject(new Error(error.errMsg)),
          })
        })
      } else {
        if (typeof document === 'undefined') throw new Error('当前端暂不支持选择本地文件。')
        const file = await new Promise<File | null>((resolve) => {
          const chooser = document.createElement('input')
          chooser.type = 'file'
          chooser.accept = analysisFileExtensions.map((extension) => `.${extension}`).join(',')
          chooser.onchange = () => resolve(chooser.files?.[0] ?? null)
          chooser.click()
        })
        if (!file) return
        fileName = file.name
        fileSize = file.size
        if (fileSize > analysisMaxFileBytes) throw new Error(`文件超过 ${formatFileSize(analysisMaxFileBytes)}，请先筛选或缩小文件。`)
        content = await file.arrayBuffer()
      }
      const text = parseAnalysisFileContent(content, fileName)
      const table = parseChartTable(text)
      if (!table) throw new Error('文件中没有可用于绘图的数据。')
      const mapping = getDefaultChartMapping(table)
      setToolInput('chart', text)
      setChartFile({ name: fileName, size: fileSize })
      setChartTable(table)
      setChartMapping(mapping)
      setChartData(buildChartPointsFromTable(table, mapping, chartType))
      setNotice(`已载入图表数据：${fileName}，识别出 ${table.rows.length} 行、${table.columns.length} 列，可在右侧调整字段映射。`)
      revealAnalysisResult()
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      if (!/cancel|取消/i.test(message)) setNotice(`读取文件失败：${message}`)
    } finally {
      setChartFileLoading(false)
    }
  }

  const createTask = async (kind: TaskKind, inputSummary: string) => {
    try {
      const response = await fetch(`${API_BASE}/api/v1/tasks`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind, aiEnabled, inputSummary }),
      })
      if (response.ok) {
        setNotice(kind === 'analysis' ? '已完成本地分析，原始文件未上传。' : aiEnabled ? '已完成本地处理，并记录 AI 辅助任务。' : '已完成本地处理，任务记录已同步。')
      }
    } catch {
      setNotice('已完成本地处理；API 未启动，暂未同步任务记录。')
    }
  }

  const runTool = () => {
    if (!input.trim()) {
      setNotice(mode === 'analysis' ? '请先粘贴数据或选择一个数据文件。' : mode === 'document-check' ? '请粘贴包含参考文献部分的全文，或上传 DOCX。' : `请先粘贴${activeTool.title.replace('生成', '').replace('整理', '')}所需内容。`)
      return
    }

    if (mode === 'chart') {
      const table = parseChartTable(input)
      if (table) {
        const mapping = chartMapping ?? getDefaultChartMapping(table)
        setChartTable(table)
        setChartMapping(mapping)
        const points = buildChartPointsFromTable(table, mapping, chartType)
        setChartData(points)
        setNotice(points.length ? `已识别 ${table.rows.length} 行、${table.columns.length} 列，生成 ${points.length} 个绘图点，可继续调整字段映射。` : '数据已读取，但当前字段映射没有生成有效数值。')
      } else {
        const points = parseChartPoints(input)
        setChartTable(null)
        setChartMapping(null)
        setChartData(points)
        setNotice(points.length ? `已识别 ${points.length} 条数据，可以直接查看图表。` : '没有识别到有效的表格或“标签,数值”数据。')
      }
    }
    if (mode === 'analysis') {
      try {
        const result = analyze(input)
        setAnalysisViewState(null)
        setAnalysisData(result)
        const numericCount = result.columns.filter((column) => column.type === 'numeric' && !column.likelyId).length
        setNotice(`分析完成：${result.totalRows} 行、${result.columns.length} 列，识别出 ${numericCount} 个数值字段。`)
        revealAnalysisResult()
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        setAnalysisViewState(null)
        setAnalysisData(null)
        setNotice(`分析失败：${message || '数据格式无法识别，请检查表格内容。'}`)
        return
      }
    }
    if (mode === 'citation') {
      const result = parseCitationInput(input)
      setCitationData(result)
      setCitationFile(null)
      setNotice(`已整理 ${result.records.length} 条记录，发现 ${result.duplicates} 条疑似重复；字段缺失会单独提示，不会自动补造。`)
    }
    if (mode === 'document-check') {
      const result = checkCitationDocument(input)
      setDocumentData(result)
      setDocumentFile(null)
      const errors = result.issues.filter((issue) => issue.severity === 'error').length
      const warnings = result.issues.filter((issue) => issue.severity === 'warning').length
      setNotice(`引用对应检查完成：${errors} 项需优先核对，${warnings} 项提示。原文未被改写。`)
    }
    void createTask(activeTool.kind, aiEnabled && mode !== 'analysis' ? input.slice(0, 160) : '')
  }

  const exportChart = (format: ChartExportFormat) => {
    if (!sortedChartData.length) {
      setNotice('请先生成图表，再导出图片。')
      return
    }
    let spatialKind = spatialKindOf(chartType, chartStyle.dimension)
    if (spatialKind) {
      let triple = format === 'triple-svg' || format === 'triple-png'
      let asPng = format === 'png' || format === 'triple-png'
      let view = spatialViewRef.current
      let colors = resolveCategoricalColors(sortedChartData, chartPalette)
      let style = { showGrid: chartStyle.showGrid, showLabels: chartStyle.showLabels }
      let figure = triple
        ? composeSpatialTripleFigure(spatialKind, sortedChartData, colors, chartPalette.colors, style, view.seriesFilter)
        : composeSpatialFigure(spatialKind, sortedChartData, view.camera, colors, chartPalette.colors, style, view.seriesFilter)
      if (figure.error) {
        setNotice(figure.error)
        return
      }
      if (Taro.getEnv() === Taro.ENV_TYPE.WEAPP) {
        if (!asPng) setNotice('小程序端使用 PNG 保存图片，已自动切换为高清 PNG。')
        let compact = triple
          ? composeSpatialTripleFigure(spatialKind, sortedChartData, colors, chartPalette.colors, style, view.seriesFilter, { panelWidth: 400, panelHeight: 480 })
          : composeSpatialFigure(spatialKind, sortedChartData, view.camera, colors, chartPalette.colors, style, view.seriesFilter, { panelWidth: 1200, panelHeight: 560 })
        mountWeappExportCanvas(() => {
          let context = Taro.createCanvasContext(chartExportCanvasId)
          paintSpatialShapes(context, compact.shapes)
          context.draw(false, () => {
            void Taro.canvasToTempFilePath({
              canvasId: chartExportCanvasId,
              x: 0,
              y: 0,
              width: Math.min(compact.width, 1200),
              height: Math.min(compact.height, 720),
              destWidth: Math.min(compact.width, 1200) * 2,
              destHeight: Math.min(compact.height, 720) * 2,
            }).then(({ tempFilePath }) => Taro.saveImageToPhotosAlbum({ filePath: tempFilePath }))
              .finally(() => setWeappExportCanvas(false))
          })
        })
        setNotice(triple ? '已保存三视图 PNG，可插入文档。' : '已保存当前视角 PNG。文档中无法旋转，请先调好角度。')
        return
      }
      if (typeof document === 'undefined' || typeof URL === 'undefined') {
        setNotice('当前端暂不支持直接下载，请改用浏览器或微信小程序端。')
        return
      }
      let svg = spatialFigureToSvg(figure)
      let filename = `papert-${chartType}-${triple ? 'views' : 'view'}`
      if (!asPng) {
        downloadBlob(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), `${filename}.svg`)
        setNotice(triple ? '已导出正视、侧视、斜视三视图 SVG。Word：插入 → 图片，图下写图注。' : '已导出当前视角 SVG。Word：插入 → 图片；文档中无法旋转，请先调好角度。')
        return
      }
      downloadSvgAsPng(svg, `${filename}.png`, figure.width * 2, figure.height * 2, (ok) => {
        setNotice(ok ? (triple ? '已导出三视图 PNG，可直接插入 Word。' : '已导出当前视角 PNG。Word：插入 → 图片，图下写图注。') : 'PNG 导出失败，请改用 SVG。')
      })
      return
    }
    if (!chartExportSupportedTypes.includes(chartType)) {
      setNotice('当前图表已正确显示，但该专业图表暂未接入专用图片导出器，避免导出成错误的默认柱状图。')
      return
    }
    if (Taro.getEnv() === Taro.ENV_TYPE.WEAPP) {
      if (format === 'svg' || format === 'triple-svg') setNotice('小程序端使用 PNG 保存图片，已自动切换为高清 PNG。')
      mountWeappExportCanvas(() => exportChartToWeapp(sortedChartData, chartType, chartPalette, () => setWeappExportCanvas(false)))
      return
    }
    if (typeof document === 'undefined' || typeof URL === 'undefined') {
      setNotice('当前端暂不支持直接下载，请改用浏览器或微信小程序端。')
      return
    }
    const svg = buildChartSvg(sortedChartData, chartType, chartPalette)
    if (format === 'svg' || format === 'triple-svg') {
      downloadBlob(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), `papert-${chartType}-chart.svg`)
      setNotice('图表已导出为 SVG 图片，适合插入 Word 或继续编辑。')
      return
    }
    downloadSvgAsPng(svg, `papert-${chartType}-chart.png`, 2400, 1440, (ok) => {
      setNotice(ok ? '图表已导出为 PNG 图片。' : 'PNG 导出失败，请改用 SVG。')
    })
  }

  const renderChartToolbar = (styleOnly = false) => <ChartToolbar styleOnly={styleOnly} reversePalette={reversePalette} onReversePalette={() => setReversePalette(value => !value)} onLoadDemo={loadChartDemo} chartType={chartType} chartSort={chartSort} palette={chartPalette} paletteId={paletteId} customColors={customColors} customPalettes={customPalettes} customPaletteName={customPaletteName} hasData={chartData.length > 0 && (chartExportSupportedTypes.includes(chartType) || Boolean(spatialKindOf(chartType, chartStyle.dimension)))} spatialExport={Boolean(spatialKindOf(chartType, chartStyle.dimension))} table={chartTable} mapping={chartMapping} styleConfig={chartStyle} onChange={changeChartType} onMappingChange={updateChartMapping} onStyleChange={(patch) => setChartStyle((current) => ({ ...current, ...patch }))} onSortChange={setChartSort} onPaletteChange={selectPalette} onCustomPaletteNameChange={setCustomPaletteName} onCustomColorChange={(index, color) => { setPaletteId('custom-draft'); setCustomColors((colors) => colors.map((value, colorIndex) => colorIndex === index ? color : value)) }} onSaveCustomPalette={saveCustomPalette} onDeleteCustomPalette={deleteCustomPalette} onExport={exportChart} />
  let chartStageTitle = toolInputs.chart === chartDemos[chartType].source ? chartDemos[chartType].title : '当前图表'
  let renderPreview = () => <View className={`chart-result-shell chart-height-${chartStyle.height} ${spatialKindOf(chartType, chartStyle.dimension) ? 'is-spatial' : ''} ${chartStyle.showValues ? '' : 'hide-chart-values'} ${chartStyle.showLabels ? '' : 'hide-chart-labels'} ${chartStyle.showGrid ? '' : 'hide-chart-grid'} ${chartStyle.smoothLines ? 'smooth-chart-lines' : ''}`}>{chartMapping && !chartMapping.valueIndexes.length ? <EmptyResult text='尚未选择指标，请在数据映射中选择数值字段' /> : <ChartResult rocPositive={rocPositive} onRocPositiveChange={setRocPositive} data={sortedChartData} chartType={chartType} palette={chartPalette} displayMode={chartMapping?.displayMode ?? 'grouped'} styleConfig={chartStyle} spatialView={spatialViewRef.current} onSpatialViewChange={(view) => { spatialViewRef.current = view }} stageDock={chartExpanded} />}</View>
  useEffect(() => {
    setChartExpandSession({
      title: chartStageTitle,
      spatial: Boolean(spatialKindOf(chartType, chartStyle.dimension)),
      renderChart: renderPreview,
      renderStyle: () => renderChartToolbar(true),
    })
  })
  let openExpanded = (value: boolean) => {
    if (!value) { closeExpanded(); return }
    if (Taro.getEnv() === Taro.ENV_TYPE.WEAPP) {
      setWeappExpandOpen(true)
      return
    }
    setChartExpanded(true)
  }
  let chartStageNode = (
    <ChartStage expanded={chartExpanded} onExpandChange={openExpanded} zoom={chartZoom} onZoomChange={setChartZoom} settings={chartSettings} onSettingsChange={setChartSettings} stylePanel={renderChartToolbar(true)} title={chartStageTitle} hasData={chartData.length > 0}>
      {renderPreview()}
    </ChartStage>
  )
  return (
    <View className={chartExpanded ? 'page is-chart-expanded' : 'page'}>
      {backgroundEnabled && <PageBackdrop />}
      <View className='topbar'>
        <View className='brand'>
          <View className='brand-mark'>P</View>
          <View>
            <Text className='brand-name'>paperT</Text>
            <Text className='brand-caption'>论文工作台</Text>
          </View>
        </View>
        <View className='topbar-actions'><Button className={backgroundEnabled ? 'backdrop-toggle active' : 'backdrop-toggle'} onClick={() => { const next = !backgroundEnabled; setBackgroundEnabled(next); try { Taro.setStorageSync('papert-background-motion', next) } catch {} }}>✦ 背景动效：{backgroundEnabled ? '开启' : '关闭'}</Button><View className='topbar-note'>本地优先 · AI 可选</View></View>
      </View>

      <View className='layout'>
        <View className='sidebar'>
          <Text className='nav-label'>工具箱</Text>
          {tools.map((tool) => (
            <View className={mode === tool.mode ? 'nav-item active' : 'nav-item'} key={tool.mode} onClick={() => switchTool(tool.mode)}>
              <Text className='nav-icon'>{tool.icon}</Text>
              <View className='nav-copy'>
                <Text className='nav-title'>{tool.title}</Text>
                <Text className='nav-description'>{tool.description}</Text>
              </View>
            </View>
          ))}
          <View className='sidebar-tip'>
            <Text className='tip-title'>小提示</Text>
            <Text className='tip-copy'>不打开 AI，也能完成常用的图表、统计和引用整理。</Text>
          </View>
        </View>

        <View className='main'>
          <View className='heading'>
            <View>
              <Text className='eyebrow'>论文工作台 / {activeTool.title}</Text>
              <Text className='heading-title'>{activeTool.title}</Text>
              <Text className='heading-subtitle'>{activeTool.description}，结果会即时显示在右侧。</Text>
            </View>
            {mode === 'chart' && <PlayfulScene />}
            {mode === 'document-check' ? <Text className='document-rule-badge'>规则检查 · 不调用 AI</Text> : <Button className={aiEnabled ? 'ai-toggle enabled' : 'ai-toggle'} onClick={() => setAiEnabled((value) => !value)}>
              <Text className='ai-dot'>✦</Text>
              {aiEnabled ? 'AI 已开启' : 'AI 辅助关闭'}
            </Button>}
          </View>

          <View className='mobile-tools'>
            {tools.map((tool) => (
              <View className={mode === tool.mode ? 'mobile-tool active' : 'mobile-tool'} key={tool.mode} onClick={() => switchTool(tool.mode)}>
                <Text>{tool.icon} {tool.title}</Text>
              </View>
            ))}
          </View>

          <View className='workspace'>
            <View className='panel input-panel'>
              <View className='panel-header'>
                <View className='panel-heading-copy'>
                  <Text className='panel-kicker'>STEP 1</Text>
                  <Text className='panel-title'>{mode === 'analysis' ? '粘贴或上传数据' : mode === 'citation' ? '粘贴或导入题录' : mode === 'document-check' ? '粘贴全文或上传 DOCX' : '粘贴材料'}</Text>
                </View>
                {mode !== 'chart' && <Button className='example-button' onClick={() => { setInput(examples[mode]); if (mode === 'analysis') setAnalysisFile(null); if (mode === 'citation') { setCitationFile(null); setCitationData(parseCitationInput(examples.citation)) } if (mode === 'document-check') { setDocumentFile(null); setDocumentData(null) } }}>使用示例</Button>}
              </View>
              {mode === 'chart' && <View className='analysis-file-picker chart-file-picker'>
                <View className='analysis-file-action-row'>
                  <Button className={chartFileLoading ? 'file-button is-disabled' : 'file-button'} disabled={chartFileLoading || undefined} onClick={chooseChartFile}>{chartFileLoading ? '读取中…' : '选择数据文件'}</Button>
                  <Text className='file-format-hint'>CSV / TSV / TXT / XLSX / XLS</Text>
                </View>
                <Text className='file-local-hint'>支持长表和宽表，文件只在当前设备读取，不会上传原文。</Text>
                {chartFile && <View className='analysis-file-info'>
                  <View className='analysis-file-status-row'>
                    <Text className='analysis-file-check'>✓</Text>
                    <View className='analysis-file-copy'>
                      <Text className='analysis-file-name'>{chartFile.name}</Text>
                      <Text className='analysis-file-ready'>{chartTable ? `已载入：${chartTable.rows.length} 行 · ${chartTable.columns.length} 列` : '已载入，点击“开始生成图表”'}</Text>
                    </View>
                  </View>
                  <Text className='analysis-file-size'>{formatFileSize(chartFile.size)}</Text>
                </View>}
              </View>}
              {mode === 'analysis' && <View className='analysis-file-picker'>
                <View className='analysis-file-action-row'>
                  <Button className={analysisFileLoading ? 'file-button is-disabled' : 'file-button'} disabled={analysisFileLoading || undefined} onClick={chooseAnalysisFile}>{analysisFileLoading ? '读取中…' : '选择数据文件'}</Button>
                  <Text className='file-format-hint'>CSV / TSV / TXT / XLSX / XLS</Text>
                </View>
                <Text className='file-local-hint'>文件只在当前设备读取，不会因为选择文件而上传原文。</Text>
                {analysisFile && <View className='analysis-file-info'>
                  <View className='analysis-file-status-row'>
                    <Text className='analysis-file-check'>✓</Text>
                    <View className='analysis-file-copy'>
                      <Text className='analysis-file-name'>{analysisFile.name}</Text>
                      <Text className='analysis-file-ready'>{analysisData ? `已载入并完成分析：${analysisData.totalRows} 行 · ${analysisData.columns.length} 列` : '已载入，点击“开始分析”查看结果'}</Text>
                    </View>
                  </View>
                  <Text className='analysis-file-size'>{formatFileSize(analysisFile.size)}</Text>
                </View>}
              </View>}
              {mode === 'citation' && <View className='analysis-file-picker citation-file-picker'>
                <View className='analysis-file-action-row'>
                  <Button className={citationFileLoading ? 'file-button is-disabled' : 'file-button'} disabled={citationFileLoading || undefined} onClick={chooseCitationFile}>{citationFileLoading ? '读取中…' : '导入引用文件'}</Button>
                  <Text className='file-format-hint'>RIS / BibTeX / CSV / TXT</Text>
                </View>
                <Text className='file-local-hint'>文件只在当前设备解析。暂不联网检索文献；缺失信息需要你核对后补齐。</Text>
                {citationFile && <View className='analysis-file-info'>
                  <View className='analysis-file-status-row'>
                    <Text className='analysis-file-check'>✓</Text>
                    <View className='analysis-file-copy'>
                      <Text className='analysis-file-name'>{citationFile.name}</Text>
                      <Text className='analysis-file-ready'>已导入题录，可在右侧检查字段并选择输出格式</Text>
                    </View>
                  </View>
                  <Text className='analysis-file-size'>{formatFileSize(citationFile.size)}</Text>
                </View>}
              </View>}
              {mode === 'document-check' && <View className='analysis-file-picker document-file-picker'>
                <View className='analysis-file-action-row'>
                  <Button className={documentFileLoading ? 'file-button is-disabled' : 'file-button'} disabled={documentFileLoading || undefined} onClick={chooseDocumentFile}>{documentFileLoading ? '正在上传并检查…' : '选择 DOCX 检查'}</Button>
                  <Text className='file-format-hint'>DOCX · 最大 10 MB</Text>
                </View>
                <Text className='file-local-hint'>DOCX 会发送到 paperT 检查服务进行规则解析，不调用 AI；粘贴的文字在本机检查。</Text>
                {documentFile && <View className='analysis-file-info'>
                  <View className='analysis-file-status-row'>
                    <Text className='analysis-file-check'>✓</Text>
                    <View className='analysis-file-copy'>
                      <Text className='analysis-file-name'>{documentFile.name}</Text>
                      <Text className='analysis-file-ready'>已完成正文引用与文末编号核对</Text>
                    </View>
                  </View>
                  <Text className='analysis-file-size'>{formatFileSize(documentFile.size)}</Text>
                </View>}
              </View>}
              <View className='editor-shell'>
                <Textarea
                  className='editor'
                  value={input}
                  onInput={(event) => { setInput(event.detail.value); if (mode === 'analysis') setAnalysisFile(null); if (mode === 'citation') { setCitationFile(null); setCitationData(null) } if (mode === 'document-check') { setDocumentFile(null); setDocumentData(null) } if (mode === 'chart') { setChartTable(null); setChartMapping(null); setChartFile(null) } }}
                  placeholder={placeholders[mode]}
                  maxlength={mode === 'analysis' || mode === 'citation' || mode === 'document-check' ? (mode === 'analysis' ? analysisMaxInputCharacters : mode === 'citation' ? citationMaxInputCharacters : documentCheckMaxInputCharacters) : 20000}
                  autoHeight={false}
                />
              </View>
              <View className='editor-footer'>
                <Text>{input.length.toLocaleString()} / {(mode === 'analysis' ? analysisMaxInputCharacters : mode === 'citation' ? citationMaxInputCharacters : mode === 'document-check' ? documentCheckMaxInputCharacters : 20000).toLocaleString()}</Text>
                <Text>{mode === 'analysis' || mode === 'citation' || mode === 'document-check' ? (mode === 'document-check' ? '粘贴内容在本机解析' : '文件仅在当前设备读取') : '支持直接粘贴，不上传原文'}</Text>
              </View>
              {!(mode === 'document-check' && documentFile) && <Button className='run-button' onClick={runTool}>{mode === 'citation' ? '整理并检查引用' : mode === 'document-check' ? '检查引用对应关系' : `开始${activeTool.title.replace('生成', '').replace('整理', '')}`} <Text>→</Text></Button>}
            </View>

            <View className='panel result-panel' ref={resultPanelRef}>
              <View className='panel-header result-header'>
                <View className='panel-heading-copy'>
                  <Text className='panel-kicker'>STEP 2</Text>
                  <Text className='panel-title'>处理结果</Text>
                </View>
                <Text className='local-badge'>本地完成</Text>
              </View>
              {mode === 'chart' && renderChartToolbar()}
              {mode === 'chart' && !weappExpandOpen && chartStageNode}
              {mode === 'analysis' && <AnalysisResultView data={analysisData} viewState={analysisViewState} onViewStateChange={setAnalysisViewState} onNotify={setNotice} onOpenChart={openChartFromAnalysis} />}
              {mode === 'citation' && <CitationResultView
                data={citationData}
                style={citationFormat}
                onStyleChange={setCitationFormat}
                onRecordChange={updateCitationRecord}
                onAddRecord={addCitationRecord}
                onDeleteRecord={deleteCitationRecord}
                onRemoveDuplicates={removeCitationDuplicates}
                onCopyOutput={copyCitationOutput}
                onExport={exportCitationFormat}
              />}
              {mode === 'document-check' && <DocumentResultView data={documentData} onCopy={copyDocumentCheckReport} />}
            </View>
          </View>

          <View className='notice' aria-live='polite'>
            <Text className='notice-icon'>i</Text>
            <Text>{notice}</Text>
          </View>
          {weappExportCanvas && !weappExpandOpen && <Canvas canvasId={chartExportCanvasId} width='1200' height='720' className='export-canvas' style={{ position: 'fixed', top: '0', left: '-2400px', width: '1200px', height: '720px' }} />}
        </View>
      </View>
    </View>
  )
}
function exportChartToWeapp(data: ChartPoint[], chartType: ChartType, palette: ChartPalette, onDone?: () => void) {
  const width = 1200
  const height = 720
  const padding = 90
  const max = Math.max(...data.map((point) => point.value), 1)
  const colors = resolveCategoricalColors(data, palette)
  const context = Taro.createCanvasContext(chartExportCanvasId)

  context.setFillStyle('#ffffff')
  context.fillRect(0, 0, width, height)
  context.setFillStyle('#172033')
  context.setFontSize(28)
  context.fillText('paperT 图表', padding, 48)

  if (chartType === 'pie' || chartType === 'doughnut') {
    const total = data.reduce((sum, point) => sum + Math.max(point.value, 0), 0) || 1
    const cx = width / 2
    const cy = height / 2
    const radius = 230
    let start = -Math.PI / 2
    data.forEach((point, index) => {
      const end = start + (Math.max(point.value, 0) / total) * Math.PI * 2
      context.beginPath()
      context.moveTo(cx, cy)
      context.arc(cx, cy, radius, start, end)
      context.closePath()
      context.setFillStyle(colors[index % colors.length])
      context.fill()
      start = end
    })
    if (chartType === 'doughnut') {
      context.beginPath()
      context.arc(cx, cy, radius * 0.46, 0, Math.PI * 2)
      context.setFillStyle('#ffffff')
      context.fill()
    }
    context.setFontSize(18)
    data.forEach((point, index) => {
      const y = 78 + index * 43
      const percent = ((Math.max(point.value, 0) / total) * 100).toFixed(1)
      context.setFillStyle(colors[index % colors.length])
      context.fillRect(730, y - 15, 18, 18)
      context.setFillStyle('#50617c')
      context.fillText(point.label, 760, y)
      context.fillText(`${percent}%`, 1070, y)
    })
  } else if (chartType === 'line' || chartType === 'area' || chartType === 'step') {
    const xStep = data.length > 1 ? (width - padding * 2) / (data.length - 1) : 0
    const coordinates = data.map((point, index) => [padding + index * xStep, height - padding - (point.value / max) * (height - padding * 2)] as const)
    coordinates.slice(1).forEach(([x, y], index) => {
      const [previousX, previousY] = coordinates[index]
      context.beginPath()
      context.moveTo(previousX, previousY)
      if (chartType === 'step') {
        context.lineTo(x, previousY)
        context.lineTo(x, y)
      } else {
        context.lineTo(x, y)
      }
      context.setStrokeStyle(colors[index % colors.length])
      context.setLineWidth(8)
      context.stroke()
    })
    coordinates.forEach(([x, y], index) => {
      context.beginPath()
      context.arc(x, y, 10, 0, Math.PI * 2)
      context.setFillStyle(colors[index % colors.length])
      context.fill()
      context.setFillStyle('#50617c')
      context.setFontSize(18)
      context.fillText(formatNumber(data[index].value), x - 18, y - 18)
    })
  } else if (chartType === 'boxplot') {
    const points = data.filter((point): point is ChartPoint & { stats: ChartBoxStats } => Boolean(point.stats))
    const boxMin = Math.min(...points.map((point) => point.stats.min))
    const boxMax = Math.max(...points.map((point) => point.stats.max))
    const boxDomain = getChartDomain([boxMin, boxMax])
    const boxRange = Math.max(boxDomain.max - boxDomain.min, 1)
    const chartHeight = height - padding * 2
    const toY = (value: number) => height - padding - ((value - boxDomain.min) / boxRange) * chartHeight
    const xStep = (width - padding * 2) / Math.max(points.length, 1)
    context.setFillStyle('#50617c')
    context.setFontSize(18)
    context.fillText(formatNumber(boxDomain.max), 18, padding + 6)
    context.fillText(formatNumber((boxDomain.max + boxDomain.min) / 2), 18, height / 2)
    context.fillText(formatNumber(boxDomain.min), 18, height - padding)
    points.forEach((point, index) => {
      const stats = point.stats
      const x = padding + xStep * index + xStep / 2
      const color = colors[index % colors.length]
      context.setStrokeStyle(color)
      context.setLineWidth(4)
      context.beginPath()
      context.moveTo(x, toY(stats.max))
      context.lineTo(x, toY(stats.min))
      context.stroke()
      context.setLineWidth(2)
      context.beginPath()
      context.moveTo(x - 24, toY(stats.max))
      context.lineTo(x + 24, toY(stats.max))
      context.moveTo(x - 24, toY(stats.min))
      context.lineTo(x + 24, toY(stats.min))
      context.stroke()
      context.setFillStyle(chartColorWithAlpha(color, 0.18))
      context.fillRect(x - 32, toY(stats.q3), 64, Math.max(8, toY(stats.q1) - toY(stats.q3)))
      context.setStrokeStyle(color)
      context.strokeRect(x - 32, toY(stats.q3), 64, Math.max(8, toY(stats.q1) - toY(stats.q3)))
      context.setLineWidth(5)
      context.beginPath()
      context.moveTo(x - 34, toY(stats.median))
      context.lineTo(x + 34, toY(stats.median))
      context.stroke()
      context.setFillStyle('#50617c')
      context.setFontSize(16)
      context.fillText(formatNumber(stats.median), x - 22, toY(stats.median) - 12)
      context.fillText(point.label.slice(0, 8), x - 28, height - 28)
    })
  } else if (chartType === 'correlation-heatmap') {
    const series = Array.from(new Set(data.map((point) => point.series).filter((value): value is string => Boolean(value))))
    const labels = Array.from(new Set(data.map((point) => point.label)))
    const getValue = (label: string, seriesName: string) => data.find((point) => point.label === label && point.series === seriesName)?.value ?? 0
    const cellWidth = Math.min(130, (width - padding * 2 - 170) / Math.max(series.length, 1))
    const rowHeight = Math.min(58, (height - padding * 2 - 70) / Math.max(labels.length, 1))
    const matrixLeft = padding + 170
    const matrixTop = padding + 28
    const negativeColor = colors[Math.min(3, colors.length - 1)]
    context.setFillStyle('#50617c')
    context.setFontSize(17)
    context.fillText('变量', padding, matrixTop + rowHeight * 0.58)
    series.forEach((name, index) => context.fillText(name.slice(0, 10), matrixLeft + index * cellWidth + 8, matrixTop + rowHeight * 0.58))
    labels.forEach((label, rowIndex) => {
      const y = matrixTop + (rowIndex + 1) * rowHeight
      context.setFillStyle('#50617c')
      context.fillText(label.slice(0, 12), padding, y + rowHeight * 0.58)
      series.forEach((seriesName, columnIndex) => {
        const value = getValue(label, seriesName)
        const color = value < 0 ? negativeColor : colors[0]
        context.setFillStyle(valueColor(palette.colors, value, -1, 1, true))
        context.fillRect(matrixLeft + columnIndex * cellWidth, y, cellWidth - 4, rowHeight - 4)
        context.setFillStyle(readableInk(valueColor(palette.colors, value, -1, 1, true)))
        context.setFontSize(17)
        context.fillText(value.toFixed(2), matrixLeft + columnIndex * cellWidth + 12, y + rowHeight * 0.58)
      })
    })
  } else if (chartType === 'matrix') {
    const series = Array.from(new Set(data.map((point) => point.series).filter((value): value is string => Boolean(value))))
    const labels = Array.from(new Set(data.map((point) => point.label)))
    const getValue = (label: string, seriesName: string) => data.find((point) => point.label === label && point.series === seriesName)?.value ?? 0
    const rowTotals = labels.map((label) => series.reduce((sum, seriesName) => sum + getValue(label, seriesName), 0))
    const columnTotals = series.map((seriesName) => labels.reduce((sum, label) => sum + getValue(label, seriesName), 0))
    const grandTotal = rowTotals.reduce((sum, value) => sum + value, 0)
    const cellWidth = Math.min(150, (width - padding * 2 - 170) / Math.max(series.length + 1, 1))
    const rowHeight = Math.min(54, (height - padding * 2 - 70) / Math.max(labels.length + 1, 1))
    const matrixLeft = padding + 170
    const matrixTop = padding + 28
    const matrixMax = Math.max(...data.map((point) => point.value), 1)
    const drawCell = (value: number, x: number, y: number) => {
      const alpha = value <= 0 ? 0.05 : 0.12 + (value / matrixMax) * 0.7
      context.setFillStyle(valueColor(palette.colors, value, 0, Math.max(...data.map(p=>p.value),1), false))
      context.fillRect(x, y, cellWidth - 4, rowHeight - 4)
      context.setFillStyle(readableInk(valueColor(palette.colors, value, 0, matrixMax, false)))
      context.setFontSize(18)
      context.fillText(formatNumber(value), x + (cellWidth - 4) / 2 - 12, y + rowHeight * 0.58)
    }
    context.setFillStyle('#50617c')
    context.setFontSize(18)
    context.fillText('行 / 列', padding, matrixTop + rowHeight * 0.58)
    series.forEach((seriesName, index) => context.fillText(seriesName, matrixLeft + index * cellWidth + 20, matrixTop + rowHeight * 0.58))
    context.fillText('合计', matrixLeft + series.length * cellWidth + 20, matrixTop + rowHeight * 0.58)
    labels.forEach((label, rowIndex) => {
      const y = matrixTop + (rowIndex + 1) * rowHeight
      context.setFillStyle('#50617c')
      context.setFontSize(18)
      context.fillText(label, padding, y + rowHeight * 0.58)
      series.forEach((seriesName, seriesIndex) => drawCell(getValue(label, seriesName), matrixLeft + seriesIndex * cellWidth, y))
      context.setFillStyle('#f3f6fb')
      context.fillRect(matrixLeft + series.length * cellWidth, y, cellWidth - 4, rowHeight - 4)
      context.setFillStyle('#50617c')
      context.fillText(formatNumber(rowTotals[rowIndex]), matrixLeft + series.length * cellWidth + 20, y + rowHeight * 0.58)
    })
    const totalsY = matrixTop + (labels.length + 1) * rowHeight
    context.setFillStyle('#50617c')
    context.fillText('合计', padding, totalsY + rowHeight * 0.58)
    columnTotals.forEach((value, index) => { context.setFillStyle('#f3f6fb'); context.fillRect(matrixLeft + index * cellWidth, totalsY, cellWidth - 4, rowHeight - 4); context.setFillStyle('#50617c'); context.fillText(formatNumber(value), matrixLeft + index * cellWidth + 20, totalsY + rowHeight * 0.58) })
    context.setFillStyle('#f3f6fb')
    context.fillRect(matrixLeft + series.length * cellWidth, totalsY, cellWidth - 4, rowHeight - 4)
    context.setFillStyle('#50617c')
    context.fillText(formatNumber(grandTotal), matrixLeft + series.length * cellWidth + 20, totalsY + rowHeight * 0.58)
  } else if (chartType === 'bar' && data.some((point) => point.series)) {
    const series = Array.from(new Set(data.map((point) => point.series).filter((value): value is string => Boolean(value))))
    const labels = Array.from(new Set(data.map((point) => point.label)))
    const getValue = (label: string, seriesName: string) => data.find((point) => point.label === label && point.series === seriesName)?.value ?? 0
    const domain = getBarDomain(data.map((point) => point.value))
    const range = Math.max(domain.max - domain.min, 1)
    const plotHeight = height - padding * 2
    const zeroY = height - padding - ((0 - domain.min) / range) * plotHeight
    const groupWidth = (width - padding * 2) / Math.max(labels.length, 1)
    const barWidth = Math.max(12, Math.min(32, (groupWidth * 0.72) / Math.max(series.length, 1) - 5))
    context.setStrokeStyle('#cbd7e8')
    context.setLineWidth(2)
    context.beginPath()
    context.moveTo(padding, zeroY)
    context.lineTo(width - padding, zeroY)
    context.stroke()
    labels.forEach((label, labelIndex) => {
      const groupLeft = padding + labelIndex * groupWidth
      const groupBarsWidth = series.length * (barWidth + 5) - 5
      series.forEach((seriesName, seriesIndex) => {
        const value = getValue(label, seriesName)
        const barHeight = Math.max(3, (Math.abs(value) / range) * plotHeight)
        const x = groupLeft + (groupWidth - groupBarsWidth) / 2 + seriesIndex * (barWidth + 5)
        const y = value >= 0 ? zeroY - barHeight : zeroY
        context.setFillStyle(colors[seriesIndex % colors.length])
        context.fillRect(x, y, barWidth, barHeight)
        context.setFillStyle('#50617c')
        context.setFontSize(15)
        context.fillText(formatNumber(value), x, value >= 0 ? y - 8 : y + barHeight + 18)
      })
      context.setFillStyle('#8290a6')
      context.setFontSize(15)
      context.fillText(label, groupLeft + groupWidth / 2 - Math.min(36, label.length * 7), height - 32)
    })
    series.forEach((seriesName, index) => {
      context.setFillStyle(colors[index % colors.length])
      context.fillRect(padding + index * 150, 70, 16, 16)
      context.setFillStyle('#50617c')
      context.setFontSize(16)
      context.fillText(seriesName, padding + 24 + index * 150, 84)
    })
  } else if (chartType === 'horizontal-bar') {
    const rowHeight = (height - padding * 2) / Math.max(data.length, 1)
    data.forEach((point, index) => {
      const y = padding + index * rowHeight + rowHeight * 0.2
      const barWidth = (Math.max(point.value, 0) / max) * (width - padding * 2 - 190)
      context.setFillStyle(colors[index % colors.length])
      context.fillRect(padding + 150, y, barWidth, rowHeight * 0.56)
      context.setFillStyle('#50617c')
      context.setFontSize(18)
      context.fillText(point.label, padding, y + rowHeight * 0.42)
      context.fillText(formatNumber(point.value), padding + 160 + barWidth, y + rowHeight * 0.42)
    })
  } else if (chartType === 'gauge') {
    const value = Math.max(0, data[0]?.value ?? 0)
    const percent = Math.min(1, value / 100)
    const cx = width / 2
    const cy = height - 120
    const radius = 220
    context.beginPath()
    context.arc(cx, cy, radius, Math.PI, Math.PI * 2)
    context.setStrokeStyle('#e8eef8')
    context.setLineWidth(48)
    context.stroke()
    context.beginPath()
    context.arc(cx, cy, radius, Math.PI, Math.PI + Math.PI * percent)
    context.setStrokeStyle(colors[0])
    context.setLineWidth(48)
    context.stroke()
    context.setFillStyle('#172033')
    context.setFontSize(48)
    context.fillText(`${Math.round(percent * 100)}%`, cx - 46, cy - 20)
    context.setFontSize(20)
    context.setFillStyle('#50617c')
    context.fillText(data[0]?.label ?? '当前值', cx - 40, cy + 26)
  } else if (chartType === 'funnel') {
    const rowHeight = (height - padding * 2) / Math.max(data.length, 1)
    data.forEach((point, index) => {
      const ratio = Math.max(0.22, point.value / max)
      const barWidth = (width - padding * 2) * ratio
      const x = (width - barWidth) / 2
      const y = padding + index * rowHeight
      context.setFillStyle(colors[index % colors.length])
      context.fillRect(x, y + 7, barWidth, rowHeight - 14)
      context.setFillStyle('#ffffff')
      context.setFontSize(18)
      context.fillText(`${point.label}  ${formatNumber(point.value)}`, x + 14, y + rowHeight * 0.58)
    })
  } else if (chartType === 'scatter') {
    const xValues = data.map((point, index) => point.x ?? index)
    const xDomain = getChartDomain(xValues)
    const yDomain = getChartDomain(data.map((point) => point.value))
    const xRange = Math.max(xDomain.max - xDomain.min, 1)
    const yRange = Math.max(yDomain.max - yDomain.min, 1)
    data.forEach((point, index) => {
      const x = padding + 0.05 * (width - padding * 2) + ((xValues[index] - xDomain.min) / xRange) * 0.9 * (width - padding * 2)
      const y = height - padding - 0.05 * (height - padding * 2) - ((point.value - yDomain.min) / yRange) * 0.9 * (height - padding * 2)
      context.beginPath()
      context.arc(x, y, 14, 0, Math.PI * 2)
      context.setFillStyle(colors[index % colors.length])
      context.fill()
    })
  } else if (chartType === 'bubble') {
    const xValues = data.map((point, index) => point.x ?? index + 1)
    const xDomain = getChartDomain(xValues)
    const yDomain = getChartDomain(data.map((point) => point.value))
    const sizeValues = data.map((point) => Math.max(0, point.size ?? Math.abs(point.value)))
    const sizeDomain = getChartDomain(sizeValues)
    const xRange = Math.max(xDomain.max - xDomain.min, 1)
    const yRange = Math.max(yDomain.max - yDomain.min, 1)
    const sizeRange = Math.max(sizeDomain.max - sizeDomain.min, 1)
    data.forEach((point, index) => {
      const x = padding + 0.05 * (width - padding * 2) + ((xValues[index] - xDomain.min) / xRange) * 0.9 * (width - padding * 2)
      const y = height - padding - 0.05 * (height - padding * 2) - ((point.value - yDomain.min) / yRange) * 0.9 * (height - padding * 2)
      const radius = 14 + ((sizeValues[index] - sizeDomain.min) / sizeRange) * 24
      context.beginPath()
      context.arc(x, y, radius, 0, Math.PI * 2)
      context.setFillStyle(colors[index % colors.length])
      context.setGlobalAlpha(0.78)
      context.fill()
      context.setGlobalAlpha(1)
    })
  } else if (chartType === 'histogram') {
    const values = data.map((point) => point.value)
    const histogramMin = Math.min(...values)
    const histogramMax = Math.max(...values)
    const binCount = Math.max(5, Math.min(12, Math.ceil(Math.sqrt(values.length))))
    const binStep = histogramMax === histogramMin ? 1 : (histogramMax - histogramMin) / binCount
    const counts = Array.from({ length: binCount }, (_, index) => values.filter((value) => index === binCount - 1 ? value >= histogramMin + index * binStep && value <= histogramMax : value >= histogramMin + index * binStep && value < histogramMin + (index + 1) * binStep).length)
    const histogramMaxCount = Math.max(...counts, 1)
    const histogramBarWidth = (width - padding * 2) / binCount * 0.78
    counts.forEach((count, index) => {
      const x = padding + index * ((width - padding * 2) / binCount) + histogramBarWidth * 0.14
      const barHeight = Math.max(3, (count / histogramMaxCount) * (height - padding * 2))
      context.setFillStyle(colors[index % colors.length])
      context.fillRect(x, height - padding - barHeight, histogramBarWidth, barHeight)
      context.setFillStyle('#50617c')
      context.setFontSize(16)
      context.fillText(String(count), x + histogramBarWidth / 2 - 7, height - padding - barHeight - 10)
      context.setFontSize(13)
      context.fillText(formatNumber(histogramMin + index * binStep), x, height - 30)
    })
  } else if (chartType === 'dumbbell') {
    const endpoints = data.flatMap((point) => [point.secondaryValue ?? point.value, point.value])
    const dumbbellDomain = getChartDomain(endpoints)
    const dumbbellRange = Math.max(dumbbellDomain.max - dumbbellDomain.min, 1)
    const rowHeight = (height - padding * 2) / Math.max(data.length, 1)
    data.forEach((point, index) => {
      const start = point.secondaryValue ?? point.value
      const startX = padding + ((start - dumbbellDomain.min) / dumbbellRange) * (width - padding * 2)
      const endX = padding + ((point.value - dumbbellDomain.min) / dumbbellRange) * (width - padding * 2)
      const y = padding + index * rowHeight + rowHeight / 2
      context.setStrokeStyle(colors[index % colors.length])
      context.setLineWidth(5)
      context.beginPath()
      context.moveTo(Math.min(startX, endX), y)
      context.lineTo(Math.max(startX, endX), y)
      context.stroke()
      context.setFillStyle('#94a3b8')
      context.beginPath()
      context.arc(startX, y, 10, 0, Math.PI * 2)
      context.fill()
      context.setFillStyle(colors[index % colors.length])
      context.beginPath()
      context.arc(endX, y, 10, 0, Math.PI * 2)
      context.fill()
      context.setFillStyle('#50617c')
      context.setFontSize(16)
      context.fillText(point.label, 18, y + 6)
      context.fillText(`${formatNumber(start)} → ${formatNumber(point.value)}`, width - 190, y + 6)
    })
  } else if (chartType === 'lollipop') {
    const barWidth = (width - padding * 2) / Math.max(data.length, 1)
    data.forEach((point, index) => {
      const x = padding + index * barWidth + barWidth / 2
      const y = height - padding - (point.value / max) * (height - padding * 2)
      context.setStrokeStyle(colors[index % colors.length])
      context.setLineWidth(8)
      context.beginPath()
      context.moveTo(x, height - padding)
      context.lineTo(x, y)
      context.stroke()
      context.beginPath()
      context.arc(x, y, 15, 0, Math.PI * 2)
      context.setFillStyle(colors[index % colors.length])
      context.fill()
    })
  } else if (chartType === 'radar') {
    const cx = width / 2
    const cy = height / 2 + 25
    const radius = 220
    const radarPoints = data.map((point, index) => {
      const angle = (Math.PI * 2 * index) / Math.max(data.length, 1) - Math.PI / 2
      return [cx + Math.cos(angle) * radius * (point.value / max), cy + Math.sin(angle) * radius * (point.value / max)] as const
    })
    radarPoints.forEach(([x, y], index) => {
      const next = radarPoints[(index + 1) % radarPoints.length]
      context.beginPath()
      context.moveTo(cx, cy)
      context.lineTo(x, y)
      context.lineTo(next[0], next[1])
      context.closePath()
      context.setFillStyle(colors[index % colors.length])
      context.fill()
    })
    context.beginPath()
    radarPoints.forEach(([x, y], index) => index === 0 ? context.moveTo(x, y) : context.lineTo(x, y))
    context.closePath()
    context.setStrokeStyle(colors[0])
    context.setLineWidth(7)
    context.stroke()
  } else if (chartType === 'waterfall') {
    let cumulative = 0
    const barWidth = (width - padding * 2) / Math.max(data.length, 1) * 0.58
    data.forEach((point, index) => {
      const start = cumulative
      cumulative += point.value
      const low = Math.min(start, cumulative)
      const high = Math.max(start, cumulative)
      const x = padding + index * ((width - padding * 2) / data.length) + barWidth * 0.36
      const y = height - padding - (high / max) * (height - padding * 2)
      const barHeight = Math.max(3, ((high - low) / max) * (height - padding * 2))
      context.setFillStyle(colors[index % colors.length])
      context.fillRect(x, y, barWidth, barHeight)
    })
  } else if (chartType === 'treemap') {
    const total = data.reduce((sum, point) => sum + Math.max(point.value, 0), 0) || 1
    let x = padding
    data.forEach((point, index) => {
      const cellWidth = Math.max(70, (Math.max(point.value, 0) / total) * (width - padding * 2))
      const safeWidth = Math.min(cellWidth, width - padding - x)
      context.setFillStyle(colors[index % colors.length])
      context.fillRect(x, padding, Math.max(8, safeWidth - 5), height - padding * 2)
      context.setFillStyle('#ffffff')
      context.setFontSize(18)
      context.fillText(point.label, x + 12, height / 2)
      x += safeWidth
    })
  } else if (chartType === 'pareto') {
    const sorted = data
    const total = sorted.reduce((sum, point) => sum + Math.max(point.value, 0), 0) || 1
    const barWidth = (width - padding * 2) / Math.max(sorted.length, 1) * 0.58
    let running = 0
    sorted.forEach((point, index) => {
      const x = padding + index * ((width - padding * 2) / sorted.length) + barWidth * 0.36
      const barHeight = (point.value / Math.max(...sorted.map((item) => item.value), 1)) * (height - padding * 2)
      context.setFillStyle(colors[index % colors.length])
      context.fillRect(x, height - padding - barHeight, barWidth, barHeight)
      running += Math.max(point.value, 0)
      const lineX = padding + index * ((width - padding * 2) / Math.max(sorted.length - 1, 1))
      const lineY = height - padding - (running / total) * (height - padding * 2)
      context.beginPath()
      context.arc(lineX, lineY, 9, 0, Math.PI * 2)
      context.setFillStyle(colors[0])
      context.fill()
    })
  } else if (chartType === 'polar') {
    const cx = width / 2
    const cy = height / 2
    const baseRadius = 42
    data.forEach((point, index) => {
      const angle = (index / Math.max(data.length, 1)) * Math.PI * 2 - Math.PI / 2
      const radius = baseRadius + (Math.max(point.value, 0) / max) * 150
      context.beginPath()
      context.moveTo(cx, cy)
      context.lineTo(cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius)
      context.setLineWidth(18)
      context.setStrokeStyle(colors[index % colors.length])
      context.stroke()
    })
    context.beginPath()
    context.arc(cx, cy, baseRadius * 0.58, 0, Math.PI * 2)
    context.setFillStyle('#ffffff')
    context.fill()
  } else {
    const barWidth = (width - padding * 2) / Math.max(data.length, 1) * 0.58
    data.forEach((point, index) => {
      const x = padding + index * ((width - padding * 2) / data.length) + barWidth * 0.36
      const barHeight = (point.value / max) * (height - padding * 2)
      context.setFillStyle(colors[index % colors.length])
      context.fillRect(x, height - padding - barHeight, barWidth, barHeight)
      context.setFillStyle('#50617c')
      context.setFontSize(18)
      context.fillText(formatNumber(point.value), x + barWidth / 2 - 18, height - padding - barHeight - 14)
    })
  }

  context.draw(false, () => {
    void Taro.canvasToTempFilePath({
      canvasId: chartExportCanvasId,
      x: 0,
      y: 0,
      width,
      height,
      destWidth: 2400,
      destHeight: 1440,
    }).then(({ tempFilePath }) => Taro.saveImageToPhotosAlbum({ filePath: tempFilePath }))
      .then(() => Taro.showToast({ title: '图片已保存', icon: 'success' }))
      .catch(() => Taro.showToast({ title: '保存失败，请检查相册权限', icon: 'none' }))
      .finally(() => onDone?.())
  })
}

function ChartMappingChoice({ title, options, value, onChange, multiple = false, values = [] }: { title: string; options: ChartTableColumn[]; value: number | null; onChange: (index: number | null) => void; multiple?: boolean; values?: number[] }) {
  const toggle = (index: number) => {
    if (!multiple) {
      onChange(value === index ? null : index)
      return
    }
    onChange(index)
  }
  return <View className='chart-mapping-group'>
    <Text className='chart-mapping-label'>{title}</Text>
    <View className='chart-mapping-options'>
      {multiple ? options.map((option) => <View className={values.includes(option.index) ? 'chart-mapping-option active' : 'chart-mapping-option'} key={option.index} onClick={() => toggle(option.index)}><Text>{option.name}</Text></View>) : <>
        <View className={value === null ? 'chart-mapping-option active' : 'chart-mapping-option'} onClick={() => onChange(null)}><Text>不使用</Text></View>
        {options.map((option) => <View className={value === option.index ? 'chart-mapping-option active' : 'chart-mapping-option'} key={option.index} onClick={() => toggle(option.index)}><Text>{option.name}</Text></View>)}
      </>}
    </View>
  </View>
}

function ChartMappingPanel({ table, mapping, chartType, onChange }: { table: ChartTable | null; mapping: ChartMapping | null; chartType: ChartType; onChange: (patch: Partial<ChartMapping>) => void }) {
  if (!table) return <View className='chart-mapping-panel chart-mapping-empty'><Text className='chart-mapping-title'>数据映射</Text><Text className='chart-mapping-copy'>粘贴或上传数据后，这里会识别字段。你可以指定横轴、指标、系列、气泡大小和 Z 轴，适配长表与宽表。</Text></View>
  const active = mapping ?? getDefaultChartMapping(table)
  const dimensions = getChartMappingColumnOptions(table, ['categorical', 'date', 'numeric'])
  const numeric = getChartMappingColumnOptions(table, ['numeric'])
  const isDumbbell = chartType === 'dumbbell'
  const is3d = ['3d-scatter', '3d-surface', '3d-mesh'].includes(chartType)
  const singleMetric = ['sunburst','sankey','roc','bump'].includes(chartType)
  const hint = chartType === 'sunburst' ? '按父级到子级选择层级，叶节点总和决定扇区角度。'
    : chartType === 'pca' ? '横轴位置由主成分计算得出；选择样本标识、多个指标和可选的着色分组。'
    : chartType === 'parallel' ? '每行一个样本，每个选中的指标是一根独立数轴。'
    : chartType === 'roc' ? '一个预测分数指标 + 恰好两个真实类别；在图上选择阳性类别。'
    : chartType === 'sankey' ? '选择来源、去向和一个非负流量指标，相同路径按总和汇总。'
    : chartType === 'bump' ? '选择期次、对象和正整数排名，第一名位于顶部。'
    : isDumbbell
    ? '哑铃图需要同一项目的起点和终点。'
    : is3d
      ? '选择数值横轴 X、指标 Y 和 Z 轴。曲面和网格以 X、Y 定位，以 Z 表达高度；散点可按系列着色。'
      : active.seriesIndex !== null
        ? '已按系列字段拆分，同一横轴分类会并列显示多个系列。'
        : '选择系列字段，或在指标中多选数值列，系统会自动生成多系列。'
  return <View className='chart-mapping-panel'>
    <View className='chart-mapping-header'><View><Text className='chart-mapping-title'>数据映射</Text><Text className='chart-mapping-copy'>{table.rows.length} 行 · {table.columns.length} 列 · {hint}</Text></View><Text className='chart-mapping-badge'>{table.headerDetected ? '已识别表头' : '无表头数据'}</Text></View>
    {chartType === 'sunburst' && <><ChartMappingChoice title='层级顺序（从内到外，按选择顺序排列）' options={dimensions.filter(c => !active.valueIndexes.includes(c.index))} value={null} values={active.hierarchyIndexes ?? table.columns.filter(c => c.type !== 'numeric').map(c => c.index)} multiple onChange={index => { if (index === null) return; const selected = active.hierarchyIndexes ?? table.columns.filter(c => c.type !== 'numeric').map(c => c.index); onChange({ hierarchyIndexes: selected.includes(index) ? selected.filter(i => i !== index) : [...selected,index] }) }} /><Text className='chart-mapping-copy'>{(active.hierarchyIndexes ?? table.columns.filter(c => c.type !== 'numeric').map(c => c.index)).map(i => table.headers[i]).join(' → ') || '请选择层级'} · 只选择一个数值指标，叶节点重复路径按总和汇总。</Text></>}
    {chartType !== 'sunburst' && <ChartMappingChoice title={chartType === 'sankey' ? '来源' : chartType === 'bump' ? '期次' : ['pca','parallel','roc'].includes(chartType) ? '样本标识' : is3d ? 'X 轴（数值）' : '横轴 / 分类'} options={is3d ? numeric : dimensions} value={active.xIndex} onChange={(index) => onChange({ xIndex: index })} />}
    <ChartMappingChoice title={singleMetric ? (chartType === 'roc' ? '预测分数（单选）' : chartType === 'bump' ? '排名（单选）' : '数值指标（单选）') : '指标（可多选）'} options={numeric} value={null} values={active.valueIndexes} multiple onChange={(index) => { if (index === null) return; const next = active.valueIndexes.includes(index) ? active.valueIndexes.filter((value) => value !== index) : singleMetric ? [index] : [...active.valueIndexes, index]; onChange({ valueIndexes: next }) }} />
    {!active.valueIndexes.length && <Text className='chart-mapping-copy'>尚未选择指标，请至少选择一个数值字段生成图表。</Text>}
    {!['sunburst','parallel'].includes(chartType) && <ChartMappingChoice title={chartType === 'sankey' ? '去向' : chartType === 'roc' ? '真实类别' : chartType === 'bump' ? '排名对象' : chartType === 'pca' ? '着色分组（可选）' : '系列 / 分组'} options={getChartMappingColumnOptions(table, chartType === 'roc' ? ['categorical', 'date', 'numeric'] : ['categorical', 'date'], active.xIndex)} value={active.seriesIndex} onChange={(index) => onChange({ seriesIndex: index })} />}
    {chartType === 'bubble' && <ChartMappingChoice title='气泡大小' options={numeric.filter((option) => !active.valueIndexes.includes(option.index))} value={active.sizeIndex} onChange={(index) => onChange({ sizeIndex: index })} />}
    {is3d && <ChartMappingChoice title='Z 轴' options={numeric.filter((option) => !active.valueIndexes.includes(option.index))} value={active.zIndex} onChange={(index) => onChange({ zIndex: index })} />}
    {isDumbbell && <ChartMappingChoice title='终点 / 起点' options={numeric.filter((option) => !active.valueIndexes.includes(option.index))} value={active.secondaryIndex} onChange={(index) => onChange({ secondaryIndex: index })} />}
    {!['sunburst','pca','roc','parallel','sankey','bump'].includes(chartType) && <View className='chart-mapping-row'><View className='chart-mapping-group compact'><Text className='chart-mapping-label'>重复记录汇总</Text><View className='chart-mapping-options'>{(['mean', 'median', 'sum', 'count', 'raw'] as ChartAggregation[]).map((aggregation) => <View className={active.aggregation === aggregation ? 'chart-mapping-option active' : 'chart-mapping-option'} key={aggregation} onClick={() => onChange({ aggregation })}><Text>{{ mean: '均值', median: '中位数', sum: '总和', count: '计数', raw: '保留原始' }[aggregation]}</Text></View>)}</View></View><View className='chart-mapping-group compact'><Text className='chart-mapping-label'>系列布局</Text><View className='chart-mapping-options'>{(['grouped', 'stacked', 'small-multiples'] as ChartDisplayMode[]).map((displayMode) => <View className={active.displayMode === displayMode ? 'chart-mapping-option active' : 'chart-mapping-option'} key={displayMode} onClick={() => onChange({ displayMode })}><Text>{{ grouped: '并列', stacked: '堆叠', 'small-multiples': '分面小图' }[displayMode]}</Text></View>)}</View></View></View>}
  </View>
}

function ChartStylePanel({ styleConfig, onChange, chartType }: { styleConfig: ChartStyleConfig; onChange: (patch: Partial<ChartStyleConfig>) => void; chartType: ChartType }) {
  const toggle = (key: 'showValues' | 'showLabels' | 'showGrid' | 'smoothLines') => onChange({ [key]: !styleConfig[key] })
  const scientific = ['area','sunburst','sankey','parallel','bump','pca','roc'].includes(chartType)
  return <View className='chart-style-panel'>
    <View className='chart-style-heading'><Text className='chart-mapping-title'>格式与画布</Text><Text className='chart-mapping-copy'>样式调整只影响展示，不改变原始数据。</Text></View>
    <View className='chart-style-options'>{([['showValues', '显示数值'], ['showLabels', '显示标签'], ['showGrid', '显示网格'], ['smoothLines', '圆角线段']] as Array<['showValues' | 'showLabels' | 'showGrid' | 'smoothLines', string]>).filter(([key]) => key === 'smoothLines' ? chartType === 'line' : key === 'showGrid' ? !['sunburst','sankey','parallel'].includes(chartType) : key === 'showValues' ? !['sunburst','parallel','pca','roc'].includes(chartType) : true).map(([key, label]) => <View className={styleConfig[key] ? 'chart-style-option active' : 'chart-style-option'} key={key} onClick={() => toggle(key)}><Text>{styleConfig[key] ? '✓ ' : ''}{label}</Text></View>)}</View>
    <View className='chart-style-row'><Text className='chart-mapping-label'>图表高度</Text><View className='chart-style-options'>{(['compact', 'standard', 'large'] as ChartStyleConfig['height'][]).map((height) => <View className={styleConfig.height === height ? 'chart-style-option active' : 'chart-style-option'} key={height} onClick={() => onChange({ height })}><Text>{{ compact: '紧凑', standard: '标准', large: '宽松' }[height]}</Text></View>)}</View></View>
    {scientific && ([{key:'fontSize',label:'字号',values:[11,12,16],fallback:12},{key:'lineWidth',label:'线宽',values:[1.5,2.5,4],fallback:2.5},{key:'fillOpacity',label:'面积填充浓度',values:[.18,.32,.5],fallback:.32}] as const).filter(option => option.key === 'fillOpacity' ? chartType === 'area' : option.key === 'lineWidth' ? !['sunburst','sankey','pca'].includes(chartType) : true).map(option => <View className='chart-style-row' key={option.key}><Text className='chart-mapping-label'>{option.label}</Text><View className='chart-style-options'>{option.values.map(value => <View className={(styleConfig[option.key] ?? option.fallback) === value ? 'chart-style-option active' : 'chart-style-option'} key={value} onClick={() => onChange({[option.key]:value})}>{option.key === 'fillOpacity' ? Math.round(value*100)+'%' : value+'px'}</View>)}</View></View>)}
    {chartType === 'bar' && <View className='chart-style-row'><Text className='chart-mapping-label'>维度</Text><View className='chart-style-options'>{(['2d', '3d'] as ChartStyleConfig['dimension'][]).map((dimension) => <View className={styleConfig.dimension === dimension ? 'chart-style-option active' : 'chart-style-option'} key={dimension} onClick={() => onChange({ dimension })}><Text>{dimension.toUpperCase()}</Text></View>)}</View></View>}
  </View>
}

function ChartToolbar({
  styleOnly = false,
  reversePalette, onReversePalette, onLoadDemo,
  chartType,
  chartSort,
  palette,
  paletteId,
  customColors,
  customPalettes,
  customPaletteName,
  hasData,
  spatialExport = false,
  table,
  mapping,
  styleConfig,
  onChange,
  onMappingChange,
  onStyleChange,
  onSortChange,
  onPaletteChange,
  onCustomPaletteNameChange,
  onCustomColorChange,
  onSaveCustomPalette,
  onDeleteCustomPalette,
  onExport,
}: {
  styleOnly?: boolean
  reversePalette: boolean
  onReversePalette: () => void
  onLoadDemo: () => void
  chartType: ChartType
  chartSort: ChartSort
  palette: ChartPalette
  paletteId: string
  customColors: string[]
  customPalettes: ChartPalette[]
  customPaletteName: string
  hasData: boolean
  spatialExport?: boolean
  table: ChartTable | null
  mapping: ChartMapping | null
  styleConfig: ChartStyleConfig
  onChange: (value: ChartType) => void
  onMappingChange: (patch: Partial<ChartMapping>) => void
  onStyleChange: (patch: Partial<ChartStyleConfig>) => void
  onSortChange: (value: ChartSort) => void
  onPaletteChange: (value: string) => void
  onCustomPaletteNameChange: (value: string) => void
  onCustomColorChange: (index: number, value: string) => void
  onSaveCustomPalette: () => void
  onDeleteCustomPalette: (id: string) => void
  onExport: (format: ChartExportFormat) => void
}) {
  const [activeCustomColorIndex, setActiveCustomColorIndex] = useState(0)
  const [showAllPalettes, setShowAllPalettes] = useState(false)
  const [controlPanel, setControlPanel] = useState<'charts' | 'mapping' | 'style'>(styleOnly ? 'style' : 'charts')
  // 用系统弹窗输入，避免在页面里挂原生输入框后无法点击。
  let askText = (title: string, content: string, placeholder: string, onConfirm: (value: string) => void) => {
    let options = {
      title,
      content,
      editable: true,
      placeholderText: placeholder,
      success: (result: { confirm: boolean; content?: string }) => {
        let value = result.content?.trim()
        if (result.confirm && value) onConfirm(value)
      },
    }
    void Taro.showModal(options as Parameters<typeof Taro.showModal>[0])
  }
  let editPaletteName = () => askText('配色名称', customPaletteName, '我的配色', (value) => onCustomPaletteNameChange(value.slice(0, 20)))
  let editCustomHex = (index: number, color: string) => {
    setActiveCustomColorIndex(index)
    askText('颜色值', color, '#2563eb', (raw) => {
      if (/^#?[0-9a-fA-F]{6}$/.test(raw)) onCustomColorChange(index, raw.startsWith('#') ? raw : `#${raw}`)
    })
  }
  const chartTypeGroups: Array<{ label: string; items: Array<{ type: ChartType; label: string }> }> = [
    { label: '比较', items: [{ type: 'bar', label: '柱状' }, { type: 'horizontal-bar', label: '横向柱状' }, { type: 'matrix', label: '矩阵热力图' }, { type: 'lollipop', label: '棒棒糖' }, { type: 'dumbbell', label: '哑铃' }] },
    { label: '趋势', items: [{ type: 'line', label: '折线' }, { type: 'area', label: '面积' }, { type: 'step', label: '阶梯' }] },
    { label: '分布', items: [{ type: 'histogram', label: '直方图' }, { type: 'density', label: '密度图' }, { type: 'boxplot', label: '箱线图' }, { type: 'violin', label: '小提琴图' }, { type: 'strip', label: '点带图' }] },
    { label: '关系', items: [{ type: 'scatter', label: '散点' }, { type: 'bubble', label: '气泡' }, { type: 'correlation-heatmap', label: '相关性热图' }, { type: 'heatmap', label: '数值热图' }, { type: 'contour', label: '等高线' }, { type: 'regression', label: '回归拟合' }] },
    { label: '构成', items: [{ type: 'pie', label: '饼图' }, { type: 'doughnut', label: '环形' }, { type: 'funnel', label: '漏斗' }, { type: 'waterfall', label: '瀑布' }, { type: 'treemap', label: '矩形树图' }, { type: 'sunburst', label: '旭日图' }, { type: 'pareto', label: '帕累托' }, { type: 'polar', label: '极坐标' }] },
    { label: '多维 / 流向', items: [{ type: 'radar', label: '雷达' }, { type: 'gauge', label: '仪表盘' }, { type: 'parallel', label: '平行坐标' }, { type: 'sankey', label: '桑基图' }, { type: 'bump', label: '凹凸图' }, { type: 'combo', label: '柱线组合' }] },
    { label: '3D / 专业', items: [{ type: '3d-scatter', label: '3D 散点' }, { type: '3d-surface', label: '3D 曲面' }, { type: '3d-mesh', label: '3D 网格' }, { type: 'candlestick', label: 'K线' }, { type: 'pca', label: 'PCA' }, { type: 'roc', label: 'ROC' }, { type: 'volcano', label: '火山图' }, { type: 'venn', label: '韦恩图' }, { type: 'wordcloud', label: '词云' }] },
  ]
  return (
    <View className='chart-workbench-controls'>
      {!styleOnly && <View className='chart-control-tabs'>
        {([['charts', '图表库'], ['mapping', '数据映射'], ['style', '格式与导出']] as Array<['charts' | 'mapping' | 'style', string]>).map(([id, label]) => <View className={controlPanel === id ? 'chart-control-tab active' : 'chart-control-tab'} key={id} onClick={() => setControlPanel(id)}><Text>{label}</Text>{id === 'mapping' && table && <Text className='chart-control-tab-badge'>{table.columns.length}</Text>}</View>)}
      </View>}
      {controlPanel === 'charts' && <View className='chart-catalog-panel'>
        <View className='chart-catalog-heading'><View><Text className='chart-mapping-title'>图表库</Text><Text className='chart-mapping-copy'>先选表达方式，再调整数据映射与格式</Text></View><Text className='chart-catalog-count'>{chartTypeGroups.reduce((sum, group) => sum + group.items.length, 0)} 种</Text></View>
        {chartTypeGroups.map((group) => <View className='chart-type-group' key={group.label}><Text className='chart-type-group-label'>{group.label}</Text><View className='chart-types'>{group.items.map((item) => <View className={chartType === item.type ? 'chart-type active' : 'chart-type'} key={item.type} onClick={() => onChange(item.type)}>{item.label}</View>)}</View></View>)}
      </View>}
      {controlPanel === 'charts' && <View className='chart-demo-card'><View className='chart-demo-copy'><Text className='chart-demo-kicker'>此图使用实例 · 演示数据</Text><Text className='chart-demo-title'>{chartDemos[chartType].title}</Text><Text className='chart-demo-insight'>{chartDemos[chartType].insight}</Text>{chartDemos[chartType].limitation && <Text className='chart-demo-limit'>{chartDemos[chartType].limitation}</Text>}</View><View className='chart-demo-load' hoverClass='none' onClick={onLoadDemo}><Text>载入此图示例 →</Text></View></View>}
      {controlPanel === 'mapping' && <ChartMappingPanel table={table} mapping={mapping} chartType={chartType} onChange={onMappingChange} />}
      {controlPanel === 'style' && <><ChartStylePanel chartType={chartType} styleConfig={styleConfig} onChange={onStyleChange} /><View className='chart-toolbar'>
      <View className='chart-sort-panel'>
        <View className='chart-sort-heading'><Text className='chart-sort-label'>排序方式</Text><Text className='chart-sort-current'>{chartSortOptions.find((item) => item.id === chartSort)?.label}</Text></View>
        <View className='chart-sort-options'>
          {chartSortOptions.map((item) => <View className={chartSort === item.id ? 'chart-sort-option active' : 'chart-sort-option'} key={item.id} onClick={() => onSortChange(item.id)}>{item.label}</View>)}
        </View>
        <Text className='chart-sort-hint'>{chartSortOptions.find((item) => item.id === chartSort)?.hint}</Text>
      </View>
      <View className='palette-panel'>
        <View className='palette-heading'><Text>配色</Text><Text className='palette-current'>{palette.label}</Text></View>
        <Text className='palette-guidance'>分类用不同色相；数值大小用连续色阶；正负关系围绕零使用双色。颜色跟随类别，不随排序改变。</Text>
        <View className='palette-tools'><Button className={paletteId === 'auto' ? 'active' : ''} onClick={() => onPaletteChange('auto')}>自动适配图表</Button><Button className={reversePalette ? 'active' : ''} onClick={onReversePalette}>反转色序</Button></View>
        <View className='palette-presets'>
          {chartPalettePresets.filter((_, index) => index < semanticPalettes.length || showAllPalettes).map((item) => <View className={paletteId === item.id ? 'palette-option active' : 'palette-option'} key={item.id} onClick={() => onPaletteChange(item.id)}>
            <View className='palette-swatches'>{item.colors.slice(0, 5).map((color) => <View className='palette-swatch' style={{ background: color }} key={color} />)}</View>
            <Text>{item.label}</Text>
          </View>)}
          {customPalettes.map((item) => <View className={paletteId === item.id ? 'palette-option active saved-palette-option' : 'palette-option saved-palette-option'} key={item.id} onClick={() => onPaletteChange(item.id)}>
            <View className='palette-swatches'>{item.colors.slice(0, 5).map((color) => <View className='palette-swatch' style={{ background: color }} key={color} />)}</View>
            <Text>{item.label}</Text>
            <Text className='delete-palette' onClick={(event) => { event.stopPropagation(); onDeleteCustomPalette(item.id) }}>×</Text>
          </View>)}
          <View className={paletteId === 'custom-draft' ? 'palette-option active' : 'palette-option'} hoverClass='none' onClick={() => onPaletteChange('custom-draft')}>
            <View className='palette-swatches'>{customColors.slice(0, 5).map((color) => <View className='palette-swatch' style={{ background: color }} key={color} />)}</View>
            <Text>新建自定义</Text>
          </View>
        </View>
        <View className='palette-tools'><Button onClick={() => setShowAllPalettes(value => !value)}>{showAllPalettes ? '收起更多主题' : '更多单色主题'}</Button></View>
        {paletteId === 'custom-draft' && <View className='custom-colors'>
          <View className='custom-palette-name' onClick={editPaletteName}><Text>{customPaletteName || '我的配色'}</Text></View>
          {customColors.map((color, index) => <View className={activeCustomColorIndex === index ? 'custom-color active' : 'custom-color'} key={index}>
            <View className='custom-color-dot' style={{ background: color }} onClick={() => setActiveCustomColorIndex(index)} />
            <View className='custom-color-input' onClick={() => editCustomHex(index, color)}><Text>{color}</Text></View>
          </View>)}
          <Text className='custom-color-caption'>当前编辑第 {activeCustomColorIndex + 1} 个颜色：拖动上方色块调整明度/饱和度，拖动下方色条调整色相</Text>
          <ColorPicker value={customColors[activeCustomColorIndex] ?? '#2563eb'} onChange={(color) => onCustomColorChange(activeCustomColorIndex, color)} />
          <View className='quick-color-palette'>{colorPickerOptions.map((color) => <View className='quick-color-swatch' key={color} style={{ background: color }} onClick={() => onCustomColorChange(activeCustomColorIndex, color)} />)}</View>
          <Button className='save-palette-button' onClick={onSaveCustomPalette}>保存配色</Button>
        </View>}
      </View>
      <View className='export-actions'>
        <Text className='export-hint'>{spatialExport ? '先旋转到合适视角再导出；三视图为正视、侧视、斜视。Word：插入 → 图片，图下写图注。文档中无法旋转。' : hasData ? '当前图表可导出' : '专业图表暂需专用导出器'}</Text>
        <Button className={hasData ? 'export-button' : 'export-button is-disabled'} disabled={!hasData || undefined} onClick={() => onExport('svg')}>SVG 图片</Button>
        <Button className={hasData ? 'export-button' : 'export-button is-disabled'} disabled={!hasData || undefined} onClick={() => onExport('png')}>PNG 图片</Button>
        {spatialExport && <Button className={hasData ? 'export-button' : 'export-button is-disabled'} disabled={!hasData || undefined} onClick={() => onExport('triple-svg')}>三视图 SVG</Button>}
        {spatialExport && <Button className={hasData ? 'export-button' : 'export-button is-disabled'} disabled={!hasData || undefined} onClick={() => onExport('triple-png')}>三视图 PNG</Button>}
      </View>
      </View></>}
    </View>
  )
}

function resolveCategoricalColors(data: ChartPoint[], palette: ChartPalette) {
  const series = getChartSeriesNames(data)
  const keys = series.length ? series : data.map(p=>p.label)
  const stableKeys = palette.colorKeys ?? [...new Set(keys)]
  const colors = categoryColors(palette.colors, stableKeys.length)
  return keys.map(key=>colors[Math.max(0,stableKeys.indexOf(key))])
}

function ChartResult({ data, chartType, palette, displayMode = 'grouped', styleConfig = defaultChartStyle, rocPositive, onRocPositiveChange, spatialView, onSpatialViewChange, stageDock = false }: { data: ChartPoint[]; chartType: ChartType; palette: ChartPalette; displayMode?: ChartDisplayMode; styleConfig?: ChartStyleConfig; rocPositive?:string;onRocPositiveChange?:(value:string)=>void; spatialView?: { camera: Camera; seriesFilter: string | null }; onSpatialViewChange?: (view: { camera: Camera; seriesFilter: string | null }) => void; stageDock?: boolean }) {
  if (!data.length && chartType === 'sunburst') return <ChartRequirement title='旭日图需要层级路径和一个数值指标' copy='在数据映射中按从内到外的顺序选择层级，并且只选择一个数值指标。也支持用“业务/地区/产品”表示路径。' />
  if (!data.length) return <EmptyResult text='生成后会在这里显示图表预览' />
  const seriesCount = new Set(data.map(point => point.series).filter(Boolean)).size
  const keys = seriesCount ? getChartSeriesNames(data) : data.map(point => point.label)
  const stableKeys = palette.colorKeys ?? [...new Set(keys)]
  const distinct = categoryColors(palette.colors, stableKeys.length)
  const expandedPalette = { ...palette, stops: palette.colors, colors: keys.map(key => distinct[Math.max(0, stableKeys.indexOf(key))]) }
  if (['3d-scatter', '3d-surface', '3d-mesh'].includes(chartType) || (chartType === 'bar' && styleConfig.dimension === '3d')) {
    const kind = chartType === '3d-scatter' ? 'scatter' : chartType === '3d-surface' ? 'surface' : chartType === '3d-mesh' ? 'mesh' : 'bar'
    return <Interactive3DChart key={kind} kind={kind} data={data} colors={expandedPalette.colors} colorStops={palette.colors} showGrid={styleConfig.showGrid} showLabels={styleConfig.showLabels} initialView={spatialView} onViewChange={onSpatialViewChange} stageDock={stageDock} />
  }
  if (['area', 'sunburst', 'sankey', 'parallel', 'bump', 'pca', 'roc'].includes(chartType)) return <ScientificChart key={chartType} kind={chartType as ScientificKind} data={data} colors={palette.colors} styleConfig={styleConfig} positiveValue={rocPositive} onPositiveChange={onRocPositiveChange} />
  if (chartType === 'line') return <LineChartResult data={data} palette={expandedPalette} />
  if (chartType === 'step') return <StepChartResult data={data} palette={expandedPalette} />
  if (chartType === 'matrix') return data.some((point) => point.series) ? <MatrixChartResult data={data} palette={expandedPalette} /> : <ChartRequirement title='矩阵热力图需要二维分类数据' copy='请使用三列：横轴分类、纵轴分类（系列）、数值。例如：月份,地区,销售额。' />
  if (chartType === 'lollipop') return <LollipopChartResult data={data} palette={expandedPalette} />
  if (chartType === 'boxplot') return data.some((point) => point.stats) ? <BoxplotChartResult data={data} palette={expandedPalette} /> : <ChartRequirement title='箱线图需要分组原始数据' copy='请从“数据分析 → 比较分组”打开箱线图，系统会根据每组的原始数值计算四分位数和须线。' />
  if (chartType === 'scatter') return <ScatterChartResult data={data} palette={expandedPalette} />
  if (chartType === 'bubble') return <BubbleChartResult data={data} palette={expandedPalette} />
  if (chartType === 'histogram') return <HistogramChartResult data={data} palette={expandedPalette} />
  if (chartType === 'density') return <DensityChartResult data={data} palette={expandedPalette} />
  if (chartType === 'violin') return <ViolinChartResult data={data} palette={expandedPalette} />
  if (chartType === 'strip') return <StripChartResult data={data} palette={expandedPalette} />
  if (chartType === 'dumbbell') return data.some((point) => point.secondaryValue !== undefined) ? <DumbbellChartResult data={data} palette={expandedPalette} /> : <ChartRequirement title='哑铃图需要两个端点' copy='请使用三列：项目,起点,终点。例如：部门,42,76。' />
  if (chartType === 'correlation-heatmap') return data.some((point) => point.matrixMode === 'correlation') ? <CorrelationHeatmapChartResult data={data} palette={expandedPalette} /> : <ChartRequirement title='相关性热图需要多个数值字段' copy='请从“数据分析 → 变量关系”点击“查看全部数值字段的相关性热图”，这样才会使用完整的相关系数矩阵。' />
  if (chartType === 'heatmap') return data.some((point) => point.series) ? <NumericHeatmapChartResult data={data} palette={expandedPalette} /> : <ChartRequirement title='数值热图需要行、列和数值' copy='请使用三列：行分类、列分类、数值；系统会按每个单元格保留精确值并用颜色表达大小。' />
  if (chartType === 'contour') return <ContourChartResult data={data} palette={expandedPalette} />
  if (chartType === 'regression') return <RegressionChartResult data={data} palette={expandedPalette} />
  if (chartType === 'combo') return <ComboChartResult data={data} palette={expandedPalette} />
  if (chartType === 'pie') return <PieChartResult data={data} palette={expandedPalette} />
  if (chartType === 'doughnut') return <PieChartResult data={data} palette={expandedPalette} doughnut />
  if (chartType === 'radar') return <RadarChartResult data={data} palette={expandedPalette} />
  if (chartType === 'funnel') return <FunnelChartResult data={data} palette={expandedPalette} />
  if (chartType === 'gauge') return <GaugeChartResult data={data} palette={expandedPalette} />
  if (chartType === 'waterfall') return <WaterfallChartResult data={data} palette={expandedPalette} />
  if (chartType === 'treemap') return <TreemapChartResult data={data} palette={expandedPalette} />
  if (chartType === 'candlestick') return <CandlestickChartResult data={data} palette={expandedPalette} />
  if (chartType === 'volcano') return <VolcanoChartResult data={data} palette={expandedPalette} />
  if (chartType === 'venn') return <VennChartResult data={data} palette={expandedPalette} />
  if (chartType === 'wordcloud') return <WordCloudChartResult data={data} palette={expandedPalette} />
  if (chartType === 'pareto') return <ParetoChartResult data={data} palette={expandedPalette} />
  if (chartType === 'polar') return <PolarChartResult data={data} palette={expandedPalette} />
  if (chartType === 'horizontal-bar') return <HorizontalBarChartResult data={data} palette={expandedPalette} />
  if (data.some((point) => point.series)) return displayMode === 'stacked' ? <StackedBarChartResult data={data} palette={expandedPalette} /> : displayMode === 'small-multiples' ? <SmallMultiplesBarChartResult data={data} palette={expandedPalette} /> : <GroupedBarChartResult data={data} palette={expandedPalette} />
  const max = Math.max(...data.map((point) => point.value), 1)
  return (
    <View className='result-content'>
      <View className='chart'>
        {data.map((point, index) => (
          <View className='bar-item' key={`${point.label}-${point.value}`}>
            <Text className='bar-value'>{formatNumber(point.value)}</Text>
            <View className='bar-track'><View className='bar' style={{ height: `${Math.max(6, (point.value / max) * 100)}%`, background: expandedPalette.colors[index] }} /></View>
            <Text className='bar-label'>{point.label}</Text>
          </View>
        ))}
      </View>
      <Text className='result-hint'>已按数值自动缩放，可切换多种图表样式，并导出 SVG / PNG 图片。</Text>
    </View>
  )
}

function ChartRequirement({ title, copy }: { title: string; copy: string }) {
  return <View className='result-content chart-requirement'><View className='chart-requirement-icon'>i</View><Text className='chart-requirement-title'>{title}</Text><Text className='chart-requirement-copy'>{copy}</Text></View>
}

function getBarDomain(values: number[]) {
  const validValues = values.filter((value) => Number.isFinite(value))
  const minValue = Math.min(0, ...validValues)
  const maxValue = Math.max(0, ...validValues)
  const range = Math.max(maxValue - minValue, 1)
  return {
    min: minValue < 0 ? minValue - range * 0.06 : 0,
    max: maxValue + range * 0.06,
  }
}

function StackedBarChartResult({ data, palette }: { data: ChartPoint[]; palette: ChartPalette }) {
  const labels = Array.from(new Set(data.map((point) => point.label)))
  const series = Array.from(new Set(data.map((point) => point.series).filter((value): value is string => Boolean(value))))
  const getValue = (label: string, seriesName: string) => data.find((point) => point.label === label && point.series === seriesName)?.value ?? 0
  const totals = labels.map((label) => series.reduce((sum, seriesName) => sum + Math.max(0, getValue(label, seriesName)), 0))
  const domain = getBarDomain(totals)
  const range = Math.max(domain.max - domain.min, 1)
  const chartWidth = Math.max(100, labels.length * 112)
  return <View className='result-content'>
    <View className='grouped-bar-scroll'><View className='grouped-bar-chart' style={{ minWidth: `${chartWidth}px` }}><View className='grouped-bar-plot'><View className='grouped-bar-groups'>{labels.map((label) => { let cumulative = 0; return <View className='grouped-bar-group' key={label}><View className='grouped-bar-group-bars'><View className='grouped-bar-column stacked-bar-column'>{series.map((seriesName, seriesIndex) => { const value = Math.max(0, getValue(label, seriesName)); const height = (value / range) * 100; const bottom = (cumulative / range) * 100; cumulative += value; return <View className='stacked-bar-segment' key={`${label}-${seriesName}`} style={{ bottom: `${bottom}%`, height: `${Math.max(1.5, height)}%`, background: palette.colors[seriesIndex % palette.colors.length] }} /> })}</View></View><Text className='grouped-bar-label'>{label}</Text></View> })}</View></View></View></View>
    <View className='grouped-bar-legend'>{series.map((seriesName, index) => <View className='grouped-bar-legend-item' key={seriesName}><View className='legend-dot' style={{ background: palette.colors[index % palette.colors.length] }} /><Text>{seriesName}</Text></View>)}</View>
    <Text className='result-hint'>堆叠柱状图把同一分类的多个系列叠在一起，适合看总量和构成；需要比较系列之间的精确差异时建议切换为并列。</Text>
  </View>
}

function SmallMultiplesBarChartResult({ data, palette }: { data: ChartPoint[]; palette: ChartPalette }) {
  const series = Array.from(new Set(data.map((point) => point.series).filter((value): value is string => Boolean(value))))
  return <View className='result-content'><View className='small-multiple-grid'>{series.map((seriesName) => <View className='small-multiple-item' key={seriesName}><Text className='small-multiple-title'>{seriesName}</Text><GroupedBarChartResult data={data.filter((point) => point.series === seriesName)} palette={palette} /></View>)}</View><Text className='result-hint'>分面小图为每个系列使用独立小图，同时保留相同的横轴分类，适合系列较多时避免颜色和标签拥挤。</Text></View>
}

function getChartSeriesNames(data: ChartPoint[]) {
  return Array.from(new Set(data.map((point) => point.series).filter((value): value is string => Boolean(value))))
}

function chartSeriesPoints(data: ChartPoint[], seriesName: string) {
  return data.filter((point) => point.series === seriesName).map(({ series: _series, ...point }) => point)
}

function GroupedBarChartResult({ data, palette }: { data: ChartPoint[]; palette: ChartPalette }) {
  const labels = Array.from(new Set(data.map((point) => point.label)))
  const series = Array.from(new Set(data.map((point) => point.series).filter((value): value is string => Boolean(value))))
  const getValue = (label: string, seriesName: string) => data.find((point) => point.label === label && point.series === seriesName)?.value ?? 0
  const domain = getBarDomain(data.map((point) => point.value))
  const range = Math.max(domain.max - domain.min, 1)
  const zeroTop = `${100 - ((0 - domain.min) / range) * 100}%`
  const chartWidth = Math.max(100, labels.length * 112)
  return <View className='result-content'>
    <View className='grouped-bar-scroll'>
      <View className='grouped-bar-chart' style={{ minWidth: `${chartWidth}px` }}>
        <View className='grouped-bar-plot'>
          <View className='grouped-bar-grid-line' style={{ top: zeroTop }} />
          <View className='grouped-bar-groups'>
            {labels.map((label) => <View className='grouped-bar-group' key={label}>
              <View className='grouped-bar-group-bars'>
                {series.map((seriesName, seriesIndex) => {
                  const value = getValue(label, seriesName)
                  const height = Math.max(1.5, (Math.abs(value) / range) * 100)
                  const top = value >= 0 ? 100 - ((0 - domain.min) / range) * 100 - height : 100 - ((0 - domain.min) / range) * 100
                  const color = palette.colors[seriesIndex % palette.colors.length]
                  return <View className='grouped-bar-column' key={`${label}-${seriesName}`}>
                    <View className='grouped-bar-fill' style={{ top: `${top}%`, height: `${height}%`, background: color }} />
                    <Text className='grouped-bar-value' style={{ top: `${value >= 0 ? Math.max(0, top - 8) : Math.min(94, top + height + 1)}%` }}>{formatNumber(value)}</Text>
                  </View>
                })}
              </View>
              <Text className='grouped-bar-label'>{label}</Text>
            </View>)}
          </View>
        </View>
      </View>
    </View>
    <View className='grouped-bar-legend'>{series.map((seriesName, index) => <View className='grouped-bar-legend-item' key={seriesName}><View className='legend-dot' style={{ background: palette.colors[index % palette.colors.length] }} /><Text>{seriesName}</Text></View>)}</View>
    <Text className='result-hint'>二维数据按“横轴分类 + 系列字段”分组；同一分类内并列显示各系列，颜色与图例一一对应，不会把每条记录误当成独立分类。</Text>
  </View>
}

function LineChartResult({ data, palette, filled = false }: { data: ChartPoint[]; palette: ChartPalette; filled?: boolean }) {
  return data.some((point) => point.series) ? <MultiLineChartResult data={data} palette={palette} filled={filled} /> : <SingleLineChartResult data={data} palette={palette} filled={filled} />
}

function SingleLineChartResult({ data, palette, filled = false }: { data: ChartPoint[]; palette: ChartPalette; filled?: boolean }) {
  const colors = resolveCategoricalColors(data, palette)
  const chartRef = useRef<HTMLElement | null>(null)
  const [chartSize, setChartSize] = useState({ width: 0, height: 248 })
  const max = Math.max(...data.map((point) => point.value), 1)
  const points = data.map((point, index) => ({
    ...point,
    left: data.length === 1 ? 50 : (index / (data.length - 1)) * 100,
    top: 100 - (point.value / max) * 88,
  }))

  useEffect(() => {
    const element = chartRef.current
    if (!element || typeof window === 'undefined') return
    const updateSize = () => setChartSize({ width: element.clientWidth, height: element.clientHeight || 248 })
    updateSize()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(updateSize)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  return (
    <View className='result-content'>
      <View className='line-chart' ref={chartRef} style={{ minWidth: `${data.length * 58}px` }}>
        {[25, 50, 75].map((position) => <View className='line-grid' style={{ top: `${position}%` }} key={position} />)}
        {filled && <View className='area-fill' style={{ background: `linear-gradient(180deg, ${colors[0]}66 0%, ${colors[colors.length - 1]}11 100%)`, clipPath: `polygon(${points.map((point) => `${point.left}% ${point.top}%`).join(', ')}, 100% 100%, 0% 100%)` }} />}
        {points.slice(1).map((point, index) => {
          const previous = points[index]
          const dx = point.left - previous.left
          const delta = point.top - previous.top
          const direction = delta > 0 ? 'falling' : delta < 0 ? 'rising' : 'flat'
          const top = Math.min(previous.top, point.top)
          const height = direction === 'flat' ? 3 : Math.max(Math.abs(delta), 0.8)
          if (chartSize.width > 0) {
            const deltaX = (dx / 100) * chartSize.width
            const deltaY = (delta / 100) * chartSize.height
            const length = Math.hypot(deltaX, deltaY)
            const angle = Math.atan2(deltaY, deltaX) * (180 / Math.PI)
            return <View className='line-segment precise' key={`${previous.label}-${point.label}`} style={{ left: `${previous.left}%`, top: `calc(${previous.top}% - 1.5px)`, width: `${length}px`, height: '3px', background: colors[index % colors.length], transform: `rotate(${angle}deg)` }} />
          }
          return <View className={`line-segment ${direction}`} key={`${previous.label}-${point.label}`} style={{ left: `${previous.left}%`, top: `${top}%`, width: `${dx}%`, height: direction === 'flat' ? '3px' : `${height}%`, background: colors[index % colors.length] }} />
        })}
        {points.map((point, index) => <View className='line-point' key={`${point.label}-${point.value}`} style={{ left: `${point.left}%`, top: `${point.top}%`, background: colors[index % colors.length], boxShadow: `0 0 0 2px ${colors[index % colors.length]}55` }}><Text>{formatNumber(point.value)}</Text></View>)}
      </View>
      <View className='line-labels' style={{ minWidth: `${data.length * 58}px` }}>{points.map((point) => <Text className='line-label' key={point.label}>{point.label}</Text>)}</View>
      <Text className='result-hint'>折线图适合观察趋势，横轴标签过多时会自动压缩显示。</Text>
    </View>
  )
}

function StepChartResult({ data, palette }: { data: ChartPoint[]; palette: ChartPalette }) {
  if (data.some((point) => point.series)) return <MultiLineChartResult data={data} palette={palette} stepped />
  const colors = palette.colors
  const max = Math.max(...data.map((point) => point.value), 1)
  const points = data.map((point, index) => ({ ...point, left: data.length === 1 ? 50 : (index / (data.length - 1)) * 100, top: 100 - (point.value / max) * 88 }))
  return <View className='result-content'><View className='step-chart'>
    {[25, 50, 75].map((position) => <View className='line-grid' style={{ top: `${position}%` }} key={position} />)}
    {points.slice(1).map((point, index) => {
      const previous = points[index]
      return <View key={`${previous.label}-${point.label}`}>
        <View className='step-segment horizontal' style={{ left: `${previous.left}%`, top: `${previous.top}%`, width: `${point.left - previous.left}%`, background: colors[index % colors.length] }} />
        <View className='step-segment vertical' style={{ left: `calc(${point.left}% - 1.5px)`, top: `${Math.min(previous.top, point.top)}%`, height: `${Math.abs(previous.top - point.top)}%`, background: colors[index % colors.length] }} />
      </View>
    })}
    {points.map((point, index) => <View className='line-point' key={`${point.label}-${point.value}`} style={{ left: `${point.left}%`, top: `${point.top}%`, background: colors[index % colors.length], boxShadow: `0 0 0 2px ${colors[index % colors.length]}55` }}><Text>{formatNumber(point.value)}</Text></View>)}
  </View><View className='line-labels'>{points.map((point) => <Text className='line-label' key={point.label}>{point.label}</Text>)}</View><Text className='result-hint'>阶梯图适合表现分段变化或政策、实验阶段的离散跃迁。</Text></View>
}

function BoxplotChartResult({ data, palette }: { data: ChartPoint[]; palette: ChartPalette }) {
  const precomputed = data.filter((point): point is ChartPoint & { stats: ChartBoxStats } => Boolean(point.stats))
  const groups = new Map<string, number[]>()
  data.forEach((point) => {
    const label = point.series ? `${point.label} · ${point.series}` : point.label
    groups.set(label, [...(groups.get(label) ?? []), point.value])
  })
  const derived = Array.from(groups.entries()).filter(([, values]) => values.length >= 2).map(([label, values]) => ({ label, value: quantile(values, 0.5), stats: { min: Math.min(...values), q1: quantile(values, 0.25), median: quantile(values, 0.5), q3: quantile(values, 0.75), max: Math.max(...values), count: values.length } }))
  const points: Array<ChartPoint & { stats: ChartBoxStats }> = precomputed.length ? precomputed : derived
  const [selectedLabel, setSelectedLabel] = useState<string | null>(null)
  if (!points.length) return <EmptyResult text='当前数据没有足够的分组统计信息，无法绘制箱线图' />
  const min = Math.min(...points.map((point) => point.stats.min))
  const max = Math.max(...points.map((point) => point.stats.max))
  const domain = getChartDomain([min, max])
  const range = Math.max(domain.max - domain.min, 1)
  const toTop = (value: number) => `${5 + (1 - (value - domain.min) / range) * 90}%`
  const selected = points.find((point) => point.label === selectedLabel)
  return <View className='result-content'>
    <View className='boxplot-axis'><Text>{formatNumber(domain.max)}</Text><Text>{formatNumber((domain.max + domain.min) / 2)}</Text><Text>{formatNumber(domain.min)}</Text></View>
    <View className='boxplot-chart'>
      {[5, 50, 95].map((position) => <View className='line-grid' style={{ top: `${position}%` }} key={position} />)}
      {points.map((point, index) => {
        const stats = point.stats
        const boxTop = toTop(stats.q3)
        const boxBottom = toTop(stats.q1)
        const medianTop = toTop(stats.median)
        const whiskerTop = toTop(stats.max)
        const whiskerBottom = toTop(stats.min)
        return <View className='boxplot-item' key={point.label} onClick={() => setSelectedLabel(point.label)}>
          <View className='boxplot-whisker' style={{ top: whiskerTop, height: `calc(${whiskerBottom} - ${whiskerTop})`, background: palette.colors[index % palette.colors.length] }} />
          <View className='boxplot-cap' style={{ top: whiskerTop, background: palette.colors[index % palette.colors.length] }} />
          <View className='boxplot-cap' style={{ top: whiskerBottom, background: palette.colors[index % palette.colors.length] }} />
          <View className={selectedLabel === point.label ? 'boxplot-box selected' : 'boxplot-box'} style={{ top: boxTop, height: `calc(${boxBottom} - ${boxTop})`, borderColor: palette.colors[index % palette.colors.length], background: `${palette.colors[index % palette.colors.length]}22` }} />
          <View className='boxplot-median' style={{ top: medianTop, background: palette.colors[index % palette.colors.length] }} />
          <Text className='boxplot-value' style={{ top: `calc(${medianTop} - 24px)` }}>{formatNumber(stats.median)}</Text>
          <Text className='boxplot-label'>{point.label}</Text>
        </View>
      })}
    </View>
    {selected && <View className='boxplot-selection'><Text className='boxplot-selection-title'>{selected.label} · N={selected.stats.count}</Text><Text>最小 {formatNumber(selected.stats.min)} · Q1 {formatNumber(selected.stats.q1)} · 中位数 {formatNumber(selected.stats.median)} · Q3 {formatNumber(selected.stats.q3)} · 最大 {formatNumber(selected.stats.max)}</Text></View>}
    <Text className='result-hint'>箱体表示四分位区间，中线是中位数，须线表示当前范围；点击分组查看完整统计。</Text>
  </View>
}

function MultiLineChartResult({ data, palette, filled = false, stepped = false }: { data: ChartPoint[]; palette: ChartPalette; filled?: boolean; stepped?: boolean }) {
  const labels = Array.from(new Set(data.map((point) => point.label)))
  const series = Array.from(new Set(data.map((point) => point.series).filter((value): value is string => Boolean(value))))
  const domain = getChartDomain(data.map((point) => point.value))
  const range = Math.max(domain.max - domain.min, 1)
  const chartRef = useRef<HTMLElement | null>(null)
  const [chartSize, setChartSize] = useState({ width: 0, height: 248 })
  useEffect(() => {
    const element = chartRef.current
    if (!element || typeof window === 'undefined') return
    const updateSize = () => setChartSize({ width: element.clientWidth, height: element.clientHeight || 248 })
    updateSize()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(updateSize)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  const lines = series.map((seriesName, seriesIndex) => {
    const points = labels.map((label, index) => {
      const point = data.find((item) => item.label === label && item.series === seriesName)
      const value = point?.value ?? 0
      return { label, value, left: labels.length === 1 ? 50 : (index / (labels.length - 1)) * 100, top: 100 - ((value - domain.min) / range) * 88 }
    })
    return { seriesName, seriesIndex, points }
  })
  return <View className='result-content'>
    <View className='line-chart multi-line-chart' ref={chartRef} style={{ minWidth: `${labels.length * 58}px` }}>
      {[25, 50, 75].map((position) => <View className='line-grid' style={{ top: `${position}%` }} key={position} />)}
      {filled && lines.map((line) => <View className='multi-line-area' key={`${line.seriesName}-area`} style={{ background: `${palette.colors[line.seriesIndex % palette.colors.length]}18`, clipPath: `polygon(${line.points.map((point) => `${point.left}% ${point.top}%`).join(', ')}, 100% 100%, 0% 100%)` }} />)}
      {lines.map((line) => <View key={line.seriesName}>{line.points.slice(1).map((point, index) => { const previous = line.points[index]; const dx = point.left - previous.left; const delta = point.top - previous.top; const color = palette.colors[line.seriesIndex % palette.colors.length]; if (stepped) return <View key={`${line.seriesName}-${previous.label}-${point.label}`}><View className='step-segment horizontal' style={{ left: `${previous.left}%`, top: `${previous.top}%`, width: `${dx}%`, background: color }} /><View className='step-segment vertical' style={{ left: `calc(${point.left}% - 1.5px)`, top: `${Math.min(previous.top, point.top)}%`, height: `${Math.abs(delta)}%`, background: color }} /></View>; const length = chartSize.width > 0 ? Math.hypot((dx / 100) * chartSize.width, (delta / 100) * chartSize.height) : 0; const angle = Math.atan2(delta * chartSize.height, dx * chartSize.width) * (180 / Math.PI); return <View className='line-segment precise' key={`${line.seriesName}-${previous.label}-${point.label}`} style={{ left: `${previous.left}%`, top: `calc(${previous.top}% - 1.5px)`, width: `${length}px`, height: '3px', background: color, transform: `rotate(${angle}deg)` }} /> })}{line.points.map((point) => <View className='line-point' key={`${line.seriesName}-${point.label}`} style={{ left: `${point.left}%`, top: `${point.top}%`, background: palette.colors[line.seriesIndex % palette.colors.length], boxShadow: `0 0 0 2px ${palette.colors[line.seriesIndex % palette.colors.length]}55` }}><Text>{formatNumber(point.value)}</Text></View>)}</View>)}
    </View>
    <View className='line-labels' style={{ minWidth: `${labels.length * 58}px` }}>{labels.map((label) => <Text className='line-label' key={label}>{label}</Text>)}</View>
    <View className='grouped-bar-legend'>{lines.map((line) => <View className='grouped-bar-legend-item' key={line.seriesName}><View className='legend-dot' style={{ background: palette.colors[line.seriesIndex % palette.colors.length] }} /><Text>{line.seriesName}</Text></View>)}</View>
    <Text className='result-hint'>同一横轴分类下，每个系列都有独立折线；缺失组合按 0 绘制并保留图例，避免把不同用户串成一条线。</Text>
  </View>
}

function CorrelationHeatmapChartResult({ data, palette }: { data: ChartPoint[]; palette: ChartPalette }) {
  const labels = Array.from(new Set(data.map((point) => point.label)))
  const series = Array.from(new Set(data.map((point) => point.series).filter((value): value is string => Boolean(value))))
  const getValue = (label: string, seriesName: string) => data.find((point) => point.label === label && point.series === seriesName)?.value ?? 0
  const [selectedCell, setSelectedCell] = useState<{ label: string; series: string; value: number } | null>(null)
  const stops = palette.stops ?? palette.colors
  const cellBackground = (value: number) => valueColor(stops, value, -1, 1, true)
  const cellTextColor = (value: number) => readableInk(cellBackground(value))
  const gridStyle = { gridTemplateColumns: `150px repeat(${Math.max(series.length, 1)}, minmax(64px, 1fr))` }
  return <View className='result-content'>
    <View className='correlation-scroll'><View className='correlation-grid'>
      <View className='correlation-row correlation-header' style={gridStyle}><Text className='correlation-corner'>变量</Text>{series.map((name) => <Text className='correlation-header-cell' key={name}>{name}</Text>)}</View>
      {labels.map((label) => <View className='correlation-row' style={gridStyle} key={label}><Text className='correlation-row-label'>{label}</Text>{series.map((seriesName) => { const value = getValue(label, seriesName); return <View className='correlation-cell' key={`${label}-${seriesName}`} style={{ background: cellBackground(value) }} onClick={() => setSelectedCell({ label, series: seriesName, value })}><Text style={{ color: cellTextColor(value) }}>{value.toFixed(2)}</Text></View> })}</View>)}
    </View></View>
    <View className='palette-value-legend'><Text>−1 · 负相关</Text><View className='palette-value-ramp' style={{background: `linear-gradient(90deg, ${stops.join(',')})`}}/><Text>+1 · 正相关</Text></View>
    {selectedCell && <View className='matrix-selection'><Text className='matrix-selection-title'>已选单元格</Text><Text>{selectedCell.label} × {selectedCell.series}：r = {selectedCell.value.toFixed(2)}</Text></View>}
    <Text className='result-hint'>相关性热图适合同时查看多个数值字段；系数接近 0 表示线性关系较弱，不代表没有任何关系。</Text>
  </View>
}

function MatrixChartResult({ data, palette }: { data: ChartPoint[]; palette: ChartPalette }) {
  const labels = Array.from(new Set(data.map((point) => point.label)))
  const series = Array.from(new Set(data.map((point) => point.series).filter((value): value is string => Boolean(value))))
  const max = Math.max(...data.map((point) => point.value), 1)
  const primaryColor = palette.colors[0] ?? '#2563eb'
  const getValue = (label: string, seriesName: string) => data.find((point) => point.label === label && point.series === seriesName)?.value ?? 0
  const rowTotals = labels.map((label) => series.reduce((sum, seriesName) => sum + getValue(label, seriesName), 0))
  const columnTotals = series.map((seriesName) => labels.reduce((sum, label) => sum + getValue(label, seriesName), 0))
  const grandTotal = rowTotals.reduce((sum, value) => sum + value, 0)
  const [selectedCell, setSelectedCell] = useState<{ label: string; series: string; value: number } | null>(null)
  const stops = palette.stops ?? palette.colors
  const cellBackground = (value: number) => valueColor(stops, value, 0, max, false)
  const cellTextColor = (value: number) => readableInk(cellBackground(value))
  return <View className='result-content'>
    <View className='matrix-scroll'>
      <View className='matrix-grid'>
        <View className='matrix-row matrix-header'>
          <Text className='matrix-corner'>行 / 列</Text>
          {series.map((seriesName) => <Text className='matrix-header-cell' key={seriesName}>{seriesName}</Text>)}
          <Text className='matrix-total-header'>合计</Text>
        </View>
        {labels.map((label, rowIndex) => <View className='matrix-row' key={label}>
          <Text className='matrix-row-label'>{label}</Text>
          {series.map((seriesName) => {
            const value = getValue(label, seriesName)
            return <View className='matrix-cell' key={`${label}-${seriesName}`} style={{ background: cellBackground(value) }} onClick={() => setSelectedCell({ label, series: seriesName, value })}><Text className='matrix-cell-value' style={{ color: cellTextColor(value) }}>{formatNumber(value)}</Text></View>
          })}
          <Text className='matrix-total-cell'>{formatNumber(rowTotals[rowIndex])}</Text>
        </View>)}
        <View className='matrix-row matrix-total-row'>
          <Text className='matrix-row-label'>合计</Text>
          {columnTotals.map((value, index) => <Text className='matrix-total-cell' key={`column-total-${series[index]}`}>{formatNumber(value)}</Text>)}
          <Text className='matrix-total-cell'>{formatNumber(grandTotal)}</Text>
        </View>
      </View>
    </View>
    <View className='matrix-legend'><Text>低</Text><View className='matrix-legend-gradient' style={{ background: `linear-gradient(90deg, ${stops.join(',')})` }} /><Text>高</Text><Text className='matrix-legend-caption'>颜色按单元格数量变化，数字为精确值</Text></View>
    {selectedCell && <View className='matrix-selection'><Text className='matrix-selection-title'>已选单元格</Text><Text>{selectedCell.label} × {selectedCell.series}：{formatNumber(selectedCell.value)} 条</Text></View>}
    <Text className='result-hint'>矩阵同时保留行、列、每个单元格和合计；适合核对完整交叉关系。</Text>
  </View>
}

function ScatterChartResult({ data, palette }: { data: ChartPoint[]; palette: ChartPalette }) {
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null)
  const series = Array.from(new Set(data.map((point) => point.series).filter((value): value is string => Boolean(value))))
  const pointColor = (point: ChartPoint, index: number) => point.series ? palette.colors[Math.max(0, series.indexOf(point.series)) % palette.colors.length] : palette.colors[index % palette.colors.length]
  const xValues = data.map((point, index) => point.x ?? index)
  const yValues = data.map((point) => point.value)
  const xDomain = getChartDomain(xValues)
  const yDomain = getChartDomain(yValues)
  const xRange = Math.max(xDomain.max - xDomain.min, 1)
  const yRange = Math.max(yDomain.max - yDomain.min, 1)
  const selectedPoint = selectedIndex === null ? null : data[selectedIndex]
  const pointPosition = (index: number) => ({
    left: `${5 + ((xValues[index] - xDomain.min) / xRange) * 90}%`,
    top: `${95 - ((yValues[index] - yDomain.min) / yRange) * 90}%`,
  })
  return <View className='result-content'>
    <View className='scatter-layout'>
      <View className='scatter-y-axis'><Text>{formatNumber(yDomain.max)}</Text><Text>{formatNumber((yDomain.max + yDomain.min) / 2)}</Text><Text>{formatNumber(yDomain.min)}</Text></View>
      <View className='scatter-chart'>
        {[5, 50, 95].map((position) => <View className='line-grid' style={{ top: `${position}%` }} key={`horizontal-${position}`} />)}
        {[5, 50, 95].map((position) => <View className='scatter-vertical-grid' style={{ left: `${position}%` }} key={`vertical-${position}`} />)}
        {data.map((point, index) => <View className={selectedIndex === index ? 'scatter-hit-area selected' : 'scatter-hit-area'} key={`${point.label}-${point.value}-${index}`} style={pointPosition(index)} onClick={() => setSelectedIndex(index)}><View className='scatter-point' style={{ background: pointColor(point, index) }} /></View>)}
      </View>
    </View>
    <View className='scatter-x-axis'><Text>{formatNumber(xDomain.min)}</Text><Text>{formatNumber((xDomain.max + xDomain.min) / 2)}</Text><Text>{formatNumber(xDomain.max)}</Text></View>
    {series.length > 0 && <View className='grouped-bar-legend'>{series.map((seriesName, index) => <View className='grouped-bar-legend-item' key={seriesName}><View className='legend-dot' style={{ background: palette.colors[index % palette.colors.length] }} /><Text>{seriesName}</Text></View>)}</View>}
    {selectedPoint && selectedIndex !== null ? <View className='scatter-selection'><Text className='scatter-selection-title'>已选第 {selectedIndex + 1} 个点</Text><Text>{selectedPoint.label} · 横轴 {formatNumber(xValues[selectedIndex])} · 纵轴 {formatNumber(selectedPoint.value)}</Text></View> : <Text className='scatter-axis-caption'>横轴为真实数值范围，纵轴为对应数值；点击数据点查看原始位置。</Text>}
    <Text className='result-hint'>散点图不再给每个点叠加文字，避免标签遮挡数据；当前保留 {data.length} 个有效点。</Text>
  </View>
}

function BubbleChartResult({ data, palette }: { data: ChartPoint[]; palette: ChartPalette }) {
  const xValues = data.map((point, index) => point.x ?? index + 1)
  const yValues = data.map((point) => point.value)
  const sizeValues = data.map((point) => Math.max(0, point.size ?? Math.abs(point.value)))
  const xDomain = getChartDomain(xValues)
  const yDomain = getChartDomain(yValues)
  const sizeDomain = getChartDomain(sizeValues)
  const xRange = Math.max(xDomain.max - xDomain.min, 1)
  const yRange = Math.max(yDomain.max - yDomain.min, 1)
  const sizeRange = Math.max(sizeDomain.max - sizeDomain.min, 1)
  const series = Array.from(new Set(data.map((point) => point.series).filter((value): value is string => Boolean(value))))
  const colorFor = (point: ChartPoint, index: number) => point.series ? palette.colors[Math.max(0, series.indexOf(point.series)) % palette.colors.length] : palette.colors[index % palette.colors.length]
  return <View className='result-content'>
    <View className='scatter-layout'>
      <View className='scatter-y-axis'><Text>{formatNumber(yDomain.max)}</Text><Text>{formatNumber((yDomain.max + yDomain.min) / 2)}</Text><Text>{formatNumber(yDomain.min)}</Text></View>
      <View className='scatter-chart'>
        {[5, 50, 95].map((position) => <View className='line-grid' style={{ top: `${position}%` }} key={`bubble-horizontal-${position}`} />)}
        {data.map((point, index) => {
          const left = 5 + ((xValues[index] - xDomain.min) / xRange) * 90
          const top = 95 - ((yValues[index] - yDomain.min) / yRange) * 90
          const radius = 8 + ((sizeValues[index] - sizeDomain.min) / sizeRange) * 20
          return <View className='bubble-point' key={`${point.label}-${index}`} style={{ left: `${left}%`, top: `${top}%`, width: `${radius * 2}px`, height: `${radius * 2}px`, background: colorFor(point, index), marginLeft: `${-radius}px`, marginTop: `${-radius}px` }}><Text>{point.label}</Text></View>
        })}
      </View>
    </View>
    <View className='scatter-x-axis'><Text>{formatNumber(xDomain.min)}</Text><Text>{formatNumber((xDomain.max + xDomain.min) / 2)}</Text><Text>{formatNumber(xDomain.max)}</Text></View>
    <Text className='scatter-axis-caption'>横轴为 X，纵轴为 Y，气泡面积代表第三个数值字段；当前保留 {data.length} 个有效点。</Text>
    <Text className='result-hint'>气泡图适合同时观察三个变量，气泡大小不是装饰，而是第三个指标的编码。</Text>
  </View>
}




function HistogramChartResult({ data, palette }: { data: ChartPoint[]; palette: ChartPalette }) {
  if (data.some((point) => point.series)) return <SmallMultiplesHistogramChartResult data={data} palette={palette} />
  const values = data.map((point) => point.value).filter((value) => Number.isFinite(value))
  const min = Math.min(...values)
  const max = Math.max(...values)
  const binCount = Math.max(5, Math.min(12, Math.ceil(Math.sqrt(values.length))))
  const step = max === min ? 1 : (max - min) / binCount
  const bins = Array.from({ length: binCount }, (_, index) => {
    const lower = min + index * step
    const upper = index === binCount - 1 ? max : lower + step
    const count = values.filter((value) => index === binCount - 1 ? value >= lower && value <= upper : value >= lower && value < upper).length
    return { lower, upper, count }
  })
  const maxCount = Math.max(...bins.map((bin) => bin.count), 1)
  return <View className='result-content'>
    <View className='histogram-chart'>{bins.map((bin, index) => <View className='histogram-item' key={`${bin.lower}-${index}`}><Text className='histogram-value'>{bin.count}</Text><View className='histogram-track'><View className='histogram-fill' style={{ height: `${Math.max(3, (bin.count / maxCount) * 100)}%`, background: palette.colors[index % palette.colors.length] }} /></View><Text className='histogram-label'>{formatNumber(bin.lower)}</Text></View>)}</View>
    <Text className='result-hint'>直方图把连续数值分箱后统计频数；柱子相邻表示区间连续，适合观察集中、偏斜和多峰形状。</Text>
  </View>
}

function SmallMultiplesHistogramChartResult({ data, palette }: { data: ChartPoint[]; palette: ChartPalette }) {
  const series = getChartSeriesNames(data)
  return <View className='result-content'><View className='small-multiple-grid'>{series.map((seriesName) => <View className='small-multiple-item' key={seriesName}><Text className='small-multiple-title'>{seriesName}</Text><HistogramChartResult data={chartSeriesPoints(data, seriesName)} palette={palette} /></View>)}</View><Text className='result-hint'>多系列直方图分别使用相同图形结构，避免把不同用户的分布混成一个频数总和。</Text></View>
}

function DensityChartResult({ data, palette }: { data: ChartPoint[]; palette: ChartPalette }) {
  const names = getChartSeriesNames(data)
  const groups = names.length ? names.map(name => ({name, values:data.filter(p=>p.series===name).map(p=>p.value)})) : [{name:'全部样本',values:data.map(p=>p.value)}]
  const all=data.map(p=>p.value), spread=Math.max(Math.max(...all)-Math.min(...all),1)
  const min=Math.min(...all)-spread*.15, max=Math.max(...all)+spread*.15
  const curves=groups.map(group=> {
    const mean=group.values.reduce((a,b)=>a+b,0)/group.values.length
    const sd=Math.sqrt(group.values.reduce((a,b)=>a+(b-mean)**2,0)/group.values.length)
    const bandwidth=Math.max(1.06*sd*group.values.length**(-.2),spread/64)
    return {...group,density:Array.from({length:80},(_,i)=>{const x=min+i/79*(max-min);return group.values.reduce((sum,v)=>sum+Math.exp(-.5*((x-v)/bandwidth)**2),0)/(group.values.length*bandwidth*Math.sqrt(2*Math.PI))})}
  })
  const peak=Math.max(...curves.flatMap(c=>c.density),.00001)
  return <View className='result-content density-comparison'>{curves.map((curve,index)=><View className='density-panel' key={curve.name}><View className='density-caption'><Text>{curve.name}</Text><Text>n = {curve.values.length}</Text></View><View className='density-plot'><View className='density-area' style={{background:palette.colors[index%palette.colors.length],clipPath:'polygon(0% 100%, '+curve.density.map((v,i)=>(i/79*100)+'% '+(100-v/peak*90)+'%').join(', ')+', 100% 100%)'}}/></View><View className='density-axis'><Text>{formatNumber(min)}</Text><Text>{formatNumber((min+max)/2)}</Text><Text>{formatNumber(max)}</Text></View></View>)}<Text className='result-hint'>各组使用相同横轴与密度纵轴，便于比较集中程度和多峰形状。曲线为高斯核密度估计；不为采样点堆叠标签。</Text></View>
}

function SmallMultiplesDensityChartResult({ data, palette }: { data: ChartPoint[]; palette: ChartPalette }) {
  const series = getChartSeriesNames(data)
  return <View className='result-content'><View className='small-multiple-grid'>{series.map((seriesName) => <View className='small-multiple-item' key={seriesName}><Text className='small-multiple-title'>{seriesName}</Text><DensityChartResult data={chartSeriesPoints(data, seriesName)} palette={palette} /></View>)}</View><Text className='result-hint'>多系列密度图使用分面小图保留各自的分布形状，横轴口径一致。</Text></View>
}

function ViolinChartResult({ data, palette }: { data: ChartPoint[]; palette: ChartPalette }) {
  const groupNames = getChartSeriesNames(data)
  const groups = groupNames.length ? groupNames.map((name) => ({ name, values: data.filter((point) => point.series === name).map((point) => point.value) })) : [{ name: '全部数据', values: data.map((point) => point.value) }]
  const domain = getChartDomain(data.map((point) => point.value))
  const range = Math.max(domain.max - domain.min, 1)
  return <View className='result-content'><View className='violin-chart'>{groups.map((group, index) => { const values = group.values; const mean = values.reduce((sum, value) => sum + value, 0) / Math.max(values.length, 1); const median = quantile(values, 0.5); const bins = Array.from({ length: 16 }, (_, binIndex) => { const value = domain.min + (binIndex / 15) * range; return values.reduce((sum, item) => sum + Math.exp(-0.5 * ((item - value) / Math.max(range / 8, 0.0001)) ** 2), 0) }) ; const peak = Math.max(...bins, 1); const polygon = bins.map((bin, binIndex) => `${50 - (bin / peak) * 42}% ${95 - (binIndex / 15) * 90}%`).concat(bins.slice().reverse().map((bin, binIndex) => `${50 + (bin / peak) * 42}% ${5 + (binIndex / 15) * 90}%`)).join(', '); return <View className='violin-item' key={group.name}><View className='violin-plot'><View className='violin-shape' style={{ clipPath: `polygon(${polygon})`, background: palette.colors[index % palette.colors.length] }} /><View className='violin-median' style={{ top: `${95 - ((median - domain.min) / range) * 90}%`, background: palette.colors[index % palette.colors.length] }} /><Text className='violin-value' style={{ top: `${95 - ((mean - domain.min) / range) * 90}%` }}>{formatNumber(mean)}</Text></View><Text className='violin-label'>{group.name}</Text></View> })}</View><Text className='result-hint'>小提琴图同时表达分布形状和中心位置；中线为中位数，标签数值为均值。</Text></View>
}

function StripChartResult({ data, palette }: { data: ChartPoint[]; palette: ChartPalette }) {
  const groups = getChartSeriesNames(data)
  const groupNames = groups.length ? groups : ['全部数据']
  const domain = getChartDomain(data.map((point) => point.value))
  const range = Math.max(domain.max - domain.min, 1)
  return <View className='result-content'><View className='strip-chart'>{groupNames.map((groupName, groupIndex) => <View className='strip-row' key={groupName}><Text className='strip-label'>{groupName}</Text><View className='strip-track'>{data.filter((point) => groups.length ? point.series === groupName : true).map((point, index) => <View className='strip-dot' key={`${point.label}-${index}`} style={{ left: `${5 + ((point.value - domain.min) / range) * 90}%`, background: palette.colors[groupIndex % palette.colors.length] }} />)}</View></View>)}</View><View className='strip-axis'><Text>{formatNumber(domain.min)}</Text><Text>{formatNumber((domain.min + domain.max) / 2)}</Text><Text>{formatNumber(domain.max)}</Text></View><Text className='result-hint'>点带图保留每条原始记录，适合查看组内离散程度和异常点，不会用均值掩盖个体差异。</Text></View>
}

function NumericHeatmapChartResult({ data, palette }: { data: ChartPoint[]; palette: ChartPalette }) {
  const labels = Array.from(new Set(data.map((point) => point.label)))
  const series = getChartSeriesNames(data)
  const values = data.map((point) => point.value)
  const domain = getChartDomain(values)
  const range = Math.max(domain.max - domain.min, 1)
  const getValue = (label: string, seriesName: string) => data.find((point) => point.label === label && point.series === seriesName)?.value ?? 0
  const gridStyle = { gridTemplateColumns: `130px repeat(${Math.max(series.length, 1)}, minmax(64px, 1fr))` }
  return <View className='result-content'><View className='correlation-scroll'><View className='numeric-heatmap-grid'><View className='correlation-row correlation-header' style={gridStyle}><Text className='correlation-corner'>行 / 列</Text>{series.map((name) => <Text className='correlation-header-cell' key={name}>{name}</Text>)}</View>{labels.map((label) => <View className='correlation-row' style={gridStyle} key={label}><Text className='correlation-row-label'>{label}</Text>{series.map((seriesName) => { const value = getValue(label, seriesName); const alpha = 0.08 + ((value - domain.min) / range) * 0.78; return <View className='correlation-cell' key={`${label}-${seriesName}`} style={{ background: valueColor(palette.stops ?? palette.colors, value, Math.min(...values), Math.max(...values)), color: readableInk(valueColor(palette.stops ?? palette.colors, value, Math.min(...values), Math.max(...values))) }}><Text>{formatNumber(value)}</Text></View> })}</View>)}</View></View><View className='palette-value-legend'><Text>{formatNumber(Math.min(...values) < 0 ? -Math.max(...values.map(Math.abs)) : Math.min(...values))}</Text><View className='palette-value-ramp' style={{background: `linear-gradient(90deg, ${(palette.stops ?? palette.colors).join(',')})`}}/><Text>{formatNumber(Math.min(...values) < 0 ? Math.max(...values.map(Math.abs)) : Math.max(...values))}</Text></View><Text className='result-hint'>数值热图保留每个行列单元格的原始数值，颜色只作为大小提示，不替代数字。</Text></View>
}

function RegressionChartResult({ data, palette }: { data: ChartPoint[]; palette: ChartPalette }) {
  const xValues = data.map((point, index) => point.x ?? index + 1)
  const yValues = data.map((point) => point.value)
  const xMean = xValues.reduce((sum, value) => sum + value, 0) / Math.max(xValues.length, 1)
  const yMean = yValues.reduce((sum, value) => sum + value, 0) / Math.max(yValues.length, 1)
  const denominator = xValues.reduce((sum, value) => sum + (value - xMean) ** 2, 0)
  const slope = denominator ? xValues.reduce((sum, value, index) => sum + (value - xMean) * (yValues[index] - yMean), 0) / denominator : 0
  const intercept = yMean - slope * xMean
  const correlation = calculateAnalysisCorrelation(xValues, yValues)
  return <View className='result-content'><ScatterChartResult data={data} palette={palette} /><View className='regression-summary'><Text>拟合线：y = {formatNumber(slope)}x {intercept >= 0 ? '+' : '−'} {formatNumber(Math.abs(intercept))}</Text><Text>Pearson r = {formatNumber(correlation)}</Text></View><Text className='result-hint'>回归图只描述线性拟合关系，不代表因果关系；请结合样本量和异常点判断。</Text></View>
}

function ContourChartResult({ data, palette }: { data: ChartPoint[]; palette: ChartPalette }) {
  const columns = Array.from(new Set(data.map((point) => point.label)))
  const rows = getChartSeriesNames(data)
  if (!rows.length || columns.length < 2) return <ChartRequirement title='等高线图需要 X、Y、Z 三列' copy='请用两列定位网格，再用一列数值表达高度；普通的一维分类数据不适合推断等高线。' />
  const values = data.map((point) => point.value)
  const domain = getChartDomain(values)
  const range = Math.max(domain.max - domain.min, 1)
  const valueOf = (label: string, row: string) => data.find((point) => point.label === label && point.series === row)?.value ?? 0
  return <View className='result-content'><View className='contour-wrap'><View className='contour-y-labels'>{rows.map((row) => <Text key={row}>{row}</Text>)}</View><View className='contour-main'><View className='contour-grid' style={{ gridTemplateColumns: `repeat(${columns.length}, minmax(28px, 1fr))` }}>{rows.flatMap((row, rowIndex) => columns.map((label, columnIndex) => { const value = valueOf(label, row); const normalized = (value - domain.min) / range; return <View className='contour-cell' key={`${row}-${label}`} style={{ background: valueColor(palette.stops ?? palette.colors, value, Math.min(...values), Math.max(...values)), color: readableInk(valueColor(palette.stops ?? palette.colors, value, Math.min(...values), Math.max(...values))) }}><Text>{formatNumber(value)}</Text></View> }))}</View><View className='contour-x-labels'>{columns.map((column) => <Text key={column}>{column}</Text>)}</View></View></View><View className='contour-levels'><Text>低</Text><View className='contour-level-gradient' style={{background: `linear-gradient(90deg, ${(palette.stops ?? palette.colors).join(',')})`}} /><Text>高</Text></View><Text className='result-hint'>当前是 X、Y 网格色阶视图：颜色对应 Z 值，保留精确数字；真正的等值线尚未实现。</Text></View>
}


function CandlestickChartResult({ data, palette }: { data: ChartPoint[]; palette: ChartPalette }) {
  const fields = getChartSeriesNames(data)
  const labels = Array.from(new Set(data.map((point) => point.label)))
  if (fields.length < 4) return <ChartRequirement title='K 线图需要开、高、低、收四个数值字段' copy='在“指标（可多选）”中按开盘、最高、最低、收盘顺序选择四列。' />
  const getValue = (label: string, field: string) => data.find((point) => point.label === label && point.series === field)?.value ?? 0
  const all = labels.flatMap((label) => fields.slice(0, 4).map((field) => getValue(label, field)))
  const domain = getChartDomain(all)
  const range = Math.max(domain.max - domain.min, 1)
  const top = (value: number) => `${5 + (1 - (value - domain.min) / range) * 88}%`
  return <View className='result-content'><View className='candlestick-chart'>{labels.map((label, index) => { const open = getValue(label, fields[0]); const high = getValue(label, fields[1]); const low = getValue(label, fields[2]); const close = getValue(label, fields[3]); const rising = close >= open; const tone = rising ? (palette.stops ?? palette.colors).slice(-1)[0] : (palette.stops ?? palette.colors)[0]; return <View className='candlestick-item' key={label}><View className='candlestick-wick' style={{ top: top(high), height: `calc(${top(low)} - ${top(high)})`, background: tone }} /><View className={rising ? 'candlestick-body rising' : 'candlestick-body falling'} style={{ background: tone, borderColor: tone, top: top(Math.max(open, close)), height: `max(6px, calc(${top(Math.min(open, close))} - ${top(Math.max(open, close))}))` }} /><Text className='candlestick-label'>{label}</Text></View>})}</View><View className='candlestick-legend'><Text>{fields[0]} 开</Text><Text>{fields[1]} 高</Text><Text>{fields[2]} 低</Text><Text>{fields[3]} 收</Text></View><Text className='result-hint'>K 线图保留开、高、低、收四个位置；上涨与下跌分别使用当前色序的两端，适合时间序列价格或区间变化。</Text></View>
}

function VolcanoChartResult({ data, palette }: { data: ChartPoint[]; palette: ChartPalette }) {
  const xValues = data.map((point, index) => point.x ?? index)
  const yValues = data.map((point) => -Math.log10(Math.max(Math.abs(point.value), 1e-12)))
  const xDomain = getChartDomain(xValues)
  const yDomain = getChartDomain(yValues)
  const xRange = Math.max(xDomain.max - xDomain.min, 1)
  const yRange = Math.max(yDomain.max - yDomain.min, 1)
  return <View className='result-content'><View className='volcano-chart'>{data.map((point, index) => { const x = 5 + ((xValues[index] - xDomain.min) / xRange) * 90; const y = 95 - ((yValues[index] - yDomain.min) / yRange) * 90; const significant = yValues[index] > 1.3 && Math.abs(xValues[index]) > 1; return <View className='volcano-point' key={`${point.label}-${index}`} style={{ left: `${x}%`, top: `${y}%`, background: significant ? (xValues[index] < 0 ? (palette.stops ?? palette.colors)[0] : (palette.stops ?? palette.colors).slice(-1)[0]) : '#94a3b8' }}><Text>{point.label}</Text></View> })}</View><View className='scatter-x-axis'><Text>效应值 {formatNumber(xDomain.min)}</Text><Text>0</Text><Text>{formatNumber(xDomain.max)}</Text></View><Text className='result-hint'>火山图把效应值放在横轴，把 −log10(p) 放在纵轴；当前用常见的 |效应值| &gt; 1、p &lt; 0.05 作为探索性高亮。</Text></View>
}

function VennChartResult({ data, palette }: { data: ChartPoint[]; palette: ChartPalette }) {
  const sets = getChartSeriesNames(data)
  if (sets.length < 2) return <ChartRequirement title='韦恩图需要集合成员关系' copy='请使用三列中的“成员 ID”和“集合名称”；至少提供两个集合，重复成员会自动计算交集。' />
  const members = new Map<string, Set<string>>()
  sets.slice(0, 3).forEach((set) => members.set(set, new Set(data.filter((point) => point.series === set).map((point) => point.label))))
  const first = members.get(sets[0]) ?? new Set<string>()
  const second = members.get(sets[1]) ?? new Set<string>()
  const intersection = new Set([...first].filter((member) => second.has(member)))
  const union = new Set([...first, ...second])
  return <View className='result-content'><View className={`venn-chart venn-count-${Math.min(sets.length, 3)}`}>{sets.slice(0, 3).map((set, index) => <View className='venn-circle' key={set} style={{ background: `${palette.colors[index % palette.colors.length]}44`, borderColor: palette.colors[index % palette.colors.length] }}><Text>{set}</Text><Text>{members.get(set)?.size ?? 0}</Text></View>)}<View className='venn-intersection'><Text>{intersection.size}</Text></View></View><View className='venn-summary'><Text>并集 {union.size}</Text><Text>前两集合交集 {intersection.size}</Text><Text>集合 {sets.length} 个</Text></View><Text className='result-hint'>韦恩图只适合集合成员数据；图形中的数量来自成员 ID 去重后的集合运算。</Text></View>
}

function WordCloudChartResult({ data, palette }: { data: ChartPoint[]; palette: ChartPalette }) {
  const values = data.map((point) => point.value)
  const domain = getChartDomain(values)
  const range = Math.max(domain.max - domain.min, 1)
  return <View className='result-content'><View className='wordcloud-chart'>{data.slice().sort((left, right) => right.value - left.value).map((point, index) => <Text className='wordcloud-word' key={`${point.label}-${index}`} style={{ color: palette.colors[index % palette.colors.length], fontSize: `${14 + ((point.value - domain.min) / range) * 27}px`, transform: `rotate(${index % 3 === 0 ? -3 : index % 3 === 1 ? 2 : 0}deg)` }}>{point.label}</Text>)}</View><Text className='result-hint'>词云用字号表达权重；建议先把文本分词或整理成“词语、频数”两列后再使用。</Text></View>
}

function ComboChartResult({ data, palette }: { data: ChartPoint[]; palette: ChartPalette }) {
  const series = getChartSeriesNames(data)
  if (series.length < 2) return <ChartRequirement title='柱线组合图需要至少两个系列' copy='请使用三列：分类、系列、数值；第一个系列绘制柱状，第二个系列绘制折线。' />
  const labels = Array.from(new Set(data.map((point) => point.label)))
  const getValue = (label: string, seriesName: string) => data.find((point) => point.label === label && point.series === seriesName)?.value ?? 0
  const allValues = data.filter((point) => point.series === series[0] || point.series === series[1]).map((point) => point.value)
  const domain = getBarDomain(allValues)
  const range = Math.max(domain.max - domain.min, 1)
  const barValues = labels.map((label) => getValue(label, series[0]))
  const lineValues = labels.map((label) => getValue(label, series[1]))
  const chartRef = useRef<HTMLElement | null>(null)
  const [chartSize, setChartSize] = useState({ width: 0, height: 258 })
  useEffect(() => {
    const element = chartRef.current
    if (!element || typeof window === 'undefined') return
    const updateSize = () => setChartSize({ width: element.clientWidth, height: element.clientHeight || 258 })
    updateSize()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(updateSize)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  const linePoints = lineValues.map((value, index) => ({ value, left: labels.length === 1 ? 50 : (index / (labels.length - 1)) * 100, top: 95 - ((value - domain.min) / range) * 90 }))
  return <View className='result-content'><View className='combo-chart' ref={chartRef}><View className='combo-zero-line' style={{ top: `${100 - ((0 - domain.min) / range) * 100}%` }} />{labels.map((label, index) => { const value = barValues[index]; const height = Math.max(2, (Math.abs(value) / range) * 90); const top = value >= 0 ? 100 - ((0 - domain.min) / range) * 100 - height : 100 - ((0 - domain.min) / range) * 100; return <View className='combo-bar-item' key={label}><View className='combo-bar' style={{ top: `${top}%`, height: `${height}%`, background: palette.colors[0] }} /><Text className='combo-label'>{label}</Text><Text className='combo-bar-value' style={{ top: `${Math.max(0, top - 8)}%` }}>{formatNumber(value)}</Text></View> })}<View className='combo-line-layer'>{linePoints.slice(1).map((point, index) => { const previous = linePoints[index]; const dx = point.left - previous.left; const delta = point.top - previous.top; const length = chartSize.width > 0 ? Math.hypot((dx / 100) * chartSize.width, (delta / 100) * chartSize.height) : 0; const angle = Math.atan2(delta * chartSize.height, dx * chartSize.width) * (180 / Math.PI); return <View className='line-segment precise' key={`${series[1]}-${index}`} style={{ left: `${previous.left}%`, top: `calc(${previous.top}% - 1.5px)`, width: `${length}px`, background: palette.colors[1 % palette.colors.length], transform: `rotate(${angle}deg)` }} /> })}{linePoints.map((point, index) => <View className='combo-line-point' key={`${series[1]}-${index}`} style={{ left: `${point.left}%`, top: `${point.top}%`, background: palette.colors[1 % palette.colors.length] }}><Text>{formatNumber(point.value)}</Text></View>)}</View></View><View className='grouped-bar-legend'><View className='grouped-bar-legend-item'><View className='legend-dot' style={{ background: palette.colors[0] }} /><Text>{series[0]} · 柱</Text></View><View className='grouped-bar-legend-item'><View className='legend-dot' style={{ background: palette.colors[1 % palette.colors.length] }} /><Text>{series[1]} · 线</Text></View></View><Text className='result-hint'>柱线组合图共用同一数值轴；如果两个系列量纲不同，应先标准化或改用双轴专业图表。</Text></View>
}

function DumbbellChartResult({ data, palette }: { data: ChartPoint[]; palette: ChartPalette }) {
  const endpoints = data.flatMap((point) => [point.secondaryValue ?? point.value, point.value])
  const domain = getChartDomain(endpoints)
  const range = Math.max(domain.max - domain.min, 1)
  const position = (value: number) => `${((value - domain.min) / range) * 100}%`
  return <View className='result-content'>
    <View className='dumbbell-axis'><Text>{formatNumber(domain.min)}</Text><Text>{formatNumber((domain.min + domain.max) / 2)}</Text><Text>{formatNumber(domain.max)}</Text></View>
    <View className='dumbbell-chart'>{data.map((point, index) => { const start = point.secondaryValue ?? point.value; return <View className='dumbbell-row' key={`${point.label}-${index}`}><Text className='dumbbell-label'>{point.label}</Text><View className='dumbbell-track'><View className='dumbbell-line' style={{ left: position(Math.min(start, point.value)), width: `${Math.abs(((point.value - start) / range) * 100)}%`, background: palette.colors[index % palette.colors.length] }} /><View className='dumbbell-dot' style={{ left: position(start), background: '#94a3b8' }} /><View className='dumbbell-dot' style={{ left: position(point.value), background: palette.colors[index % palette.colors.length] }} /></View><Text className='dumbbell-values'>{formatNumber(start)} → {formatNumber(point.value)}</Text></View> })}</View>
    <Text className='result-hint'>哑铃图强调同一项目的两个端点和变化距离，适合比较前后、目标与实际或两组状态。</Text>
  </View>
}

function HorizontalBarChartResult({ data, palette }: { data: ChartPoint[]; palette: ChartPalette }) {
  if (data.some((point) => point.series)) return <HorizontalGroupedBarChartResult data={data} palette={palette} />
  const max = Math.max(...data.map((point) => point.value), 1)
  return <View className='result-content'><View className='horizontal-chart'>{data.map((point, index) => <View className='horizontal-row' key={`${point.label}-${point.value}`}><Text className='horizontal-label'>{point.label}</Text><View className='horizontal-track'><View className='horizontal-fill' style={{ width: `${Math.max(3, (point.value / max) * 100)}%`, background: palette.colors[index % palette.colors.length] }} /></View><Text className='horizontal-value'>{formatNumber(point.value)}</Text></View>)}</View><Text className='result-hint'>横向柱状图适合长标签或需要直接比较排名的分类数据。</Text></View>
}

function HorizontalGroupedBarChartResult({ data, palette }: { data: ChartPoint[]; palette: ChartPalette }) {
  const labels = Array.from(new Set(data.map((point) => point.label)))
  const series = getChartSeriesNames(data)
  const max = Math.max(...data.map((point) => point.value), 1)
  return <View className='result-content'><View className='horizontal-grouped-chart'>{labels.map((label) => <View className='horizontal-group' key={label}><Text className='horizontal-label'>{label}</Text><View className='horizontal-group-bars'>{series.map((seriesName, index) => { const value = data.find((point) => point.label === label && point.series === seriesName)?.value ?? 0; return <View className='horizontal-group-row' key={seriesName}><View className='horizontal-track'><View className='horizontal-fill' style={{ width: `${Math.max(2, (value / max) * 100)}%`, background: palette.colors[index % palette.colors.length] }} /></View><Text className='horizontal-value'>{formatNumber(value)}</Text></View> })}</View></View>)}</View><View className='grouped-bar-legend'>{series.map((seriesName, index) => <View className='grouped-bar-legend-item' key={seriesName}><View className='legend-dot' style={{ background: palette.colors[index % palette.colors.length] }} /><Text>{seriesName}</Text></View>)}</View><Text className='result-hint'>横向二维柱状图按分类分组，每组内部纵向列出多个系列，适合长标签和系列较多的场景。</Text></View>
}

function LollipopChartResult({ data, palette }: { data: ChartPoint[]; palette: ChartPalette }) {
  if (data.some((point) => point.series)) return <SmallMultiplesLollipopChartResult data={data} palette={palette} />
  const max = Math.max(...data.map((point) => point.value), 1)
  return <View className='result-content'><View className='chart lollipop-chart'>{data.map((point, index) => <View className='bar-item' key={`${point.label}-${point.value}`}><Text className='bar-value'>{formatNumber(point.value)}</Text><View className='lollipop-track'><View className='lollipop-stem' style={{ height: `${Math.max(6, (point.value / max) * 100)}%`, background: palette.colors[index % palette.colors.length] }} /><View className='lollipop-dot' style={{ bottom: `${Math.max(6, (point.value / max) * 100)}%`, background: palette.colors[index % palette.colors.length] }} /></View><Text className='bar-label'>{point.label}</Text></View>)}</View><Text className='result-hint'>棒棒糖图比柱状图更轻量，适合展示多项指标的相对高低。</Text></View>
}

function SmallMultiplesLollipopChartResult({ data, palette }: { data: ChartPoint[]; palette: ChartPalette }) {
  const series = getChartSeriesNames(data)
  return <View className='result-content'><View className='small-multiple-grid'>{series.map((seriesName) => <View className='small-multiple-item' key={seriesName}><Text className='small-multiple-title'>{seriesName}</Text><LollipopChartResult data={chartSeriesPoints(data, seriesName)} palette={palette} /></View>)}</View><Text className='result-hint'>每个系列单独绘制棒棒糖图，保持同一横轴口径。</Text></View>
}

function RadarChartResult({ data, palette }: { data: ChartPoint[]; palette: ChartPalette }) {
  if (data.some((point) => point.series)) return <SmallMultiplesRadarChartResult data={data} palette={palette} />
  const color = palette.colors[0]
  const max = Math.max(...data.map((point) => point.value), 1)
  const points = data.map((point, index) => {
    const angle = (Math.PI * 2 * index) / Math.max(data.length, 1) - Math.PI / 2
    const radius = (point.value / max) * 43
    return `${50 + Math.cos(angle) * radius}% ${50 + Math.sin(angle) * radius}%`
  })
  return <View className='result-content'><View className='radar-layout'><View className='radar-chart'><View className='radar-ring ring-one' /><View className='radar-ring ring-two' /><View className='radar-ring ring-three' /><View className='radar-data' style={{ background: `linear-gradient(135deg, ${palette.colors[0]}88, ${palette.colors[palette.colors.length - 1]}44)`, borderColor: color, clipPath: `polygon(${points.join(', ')})` }} /></View><View className='radar-legend'>{data.slice(0, 10).map((point, index) => <View className='radar-item' key={point.label}><View className='legend-dot' style={{ background: palette.colors[index % palette.colors.length] }} /><Text className='legend-label'>{point.label}</Text><Text className='legend-value'>{formatNumber(point.value)}</Text></View>)}</View></View><Text className='result-hint'>雷达图适合同时比较多个维度；维度较多时建议保留关键指标。</Text></View>
}

function SmallMultiplesRadarChartResult({ data, palette }: { data: ChartPoint[]; palette: ChartPalette }) {
  const series = getChartSeriesNames(data)
  return <View className='result-content'><View className='small-multiple-grid'>{series.map((seriesName) => <View className='small-multiple-item' key={seriesName}><Text className='small-multiple-title'>{seriesName}</Text><RadarChartResult data={chartSeriesPoints(data, seriesName)} palette={palette} /></View>)}</View><Text className='result-hint'>雷达图对多系列使用小图比较，避免把不同用户的维度值连成同一条轮廓。</Text></View>
}

function FunnelChartResult({ data, palette }: { data: ChartPoint[]; palette: ChartPalette }) {
  if (data.some((point) => point.series)) return <SmallMultiplesFunnelChartResult data={data} palette={palette} />
  const max = Math.max(...data.map((point) => point.value), 1)
  return <View className='result-content'><View className='funnel-chart'>{data.map((point, index) => <View className='funnel-stage' key={`${point.label}-${point.value}`} style={{ width: `${Math.max(8, point.value / max * 100)}%`, background: palette.colors[index % palette.colors.length] }}><Text>{point.label} · {formatNumber(point.value)} ({((point.value / max) * 100).toFixed(0)}%)</Text></View>)}</View><Text className='result-hint'>漏斗图会遵循当前排序；展示转化阶段时建议选择“数值降序”或保留原始阶段顺序。</Text></View>
}

function SmallMultiplesFunnelChartResult({ data, palette }: { data: ChartPoint[]; palette: ChartPalette }) {
  const series = getChartSeriesNames(data)
  return <View className='result-content'><View className='small-multiple-grid'>{series.map((seriesName) => <View className='small-multiple-item' key={seriesName}><Text className='small-multiple-title'>{seriesName}</Text><FunnelChartResult data={chartSeriesPoints(data, seriesName)} palette={palette} /></View>)}</View><Text className='result-hint'>不同系列分别保留完整漏斗阶段，避免阶段值相互覆盖。</Text></View>
}

function GaugeChartResult({ data, palette }: { data: ChartPoint[]; palette: ChartPalette }) {
  if (data.some((point) => point.series)) return <SmallMultiplesGaugeChartResult data={data} palette={palette} />
  const color = palette.colors[0]
  const max = Math.max(...data.map((point) => point.value), 1)
  const point = data[0]
  const percent = Math.max(0, Math.min(100, point?.value ?? 0))
  return <View className='result-content'><View className='gauge-wrap'><View className='gauge' style={{ background: `conic-gradient(from 270deg, ${palette.colors[0]} 0deg ${percent * 0.9}deg, ${palette.colors[1 % palette.colors.length]} ${percent * 0.9}deg ${percent * 1.8}deg, #e8eef8 ${percent * 1.8}deg 180deg, transparent 180deg 360deg)` }}><View className='gauge-hole'><Text className='gauge-value'>{percent.toFixed(0)}%</Text><Text className='gauge-label'>{point?.label ?? '当前值'}</Text></View></View></View><Text className='result-hint'>仪表盘按0–100百分比显示第一条指标，数值73表示73%；超出范围的数值需要先换算为百分比。</Text></View>
}

function SmallMultiplesGaugeChartResult({ data, palette }: { data: ChartPoint[]; palette: ChartPalette }) {
  const series = getChartSeriesNames(data)
  return <View className='result-content'><View className='small-multiple-grid'>{series.map((seriesName) => <View className='small-multiple-item' key={seriesName}><Text className='small-multiple-title'>{seriesName}</Text><GaugeChartResult data={chartSeriesPoints(data, seriesName)} palette={palette} /></View>)}</View><Text className='result-hint'>每个系列独立显示指标进度。</Text></View>
}

function WaterfallChartResult({ data, palette }: { data: ChartPoint[]; palette: ChartPalette }) {
  if (data.some((point) => point.series)) return <SmallMultiplesWaterfallChartResult data={data} palette={palette} />
  let cumulative = 0
  const steps = data.map((point) => {
    const start = cumulative
    cumulative += point.value
    return { ...point, start, end: cumulative }
  })
  const min = Math.min(0, ...steps.map((step) => Math.min(step.start, step.end)))
  const max = Math.max(1, ...steps.map((step) => Math.max(step.start, step.end)))
  const range = max - min
  return <View className='result-content'><View className='chart waterfall-chart'>{steps.map((step, index) => { const low = Math.min(step.start, step.end); const high = Math.max(step.start, step.end); return <View className='bar-item' key={`${step.label}-${step.value}`}><Text className='bar-value'>{formatNumber(step.value)}</Text><View className='waterfall-track'><View className='waterfall-bar' style={{ bottom: `${((low - min) / range) * 100}%`, height: `${Math.max(3, ((high - low) / range) * 100)}%`, background: step.value < 0 ? (palette.stops ?? palette.colors)[0] : (palette.stops ?? palette.colors).slice(-1)[0] }} /></View><Text className='bar-label'>{step.label}</Text></View> })}</View><Text className='result-hint'>瀑布图按顺序累加或扣减，适合展示总量变化的构成过程。</Text></View>
}

function SmallMultiplesWaterfallChartResult({ data, palette }: { data: ChartPoint[]; palette: ChartPalette }) {
  const series = getChartSeriesNames(data)
  return <View className='result-content'><View className='small-multiple-grid'>{series.map((seriesName) => <View className='small-multiple-item' key={seriesName}><Text className='small-multiple-title'>{seriesName}</Text><WaterfallChartResult data={chartSeriesPoints(data, seriesName)} palette={palette} /></View>)}</View><Text className='result-hint'>每个系列独立累加，便于比较不同用户或不同方案的变化路径。</Text></View>
}

function TreemapChartResult({ data, palette }: { data: ChartPoint[]; palette: ChartPalette }) {
  if (data.some(point=>point.series)) return <SmallMultiplesTreemapChartResult data={data} palette={palette}/>
  const positive=data.map((point,index)=>({...point,index})).filter(p=>p.value>0).sort((a,b)=>b.value-a.value)
  const total=positive.reduce((sum,p)=>sum+p.value,0)
  const tiles: Array<{label:string;value:number;index:number;x:number;y:number;w:number;h:number}>=[]
  const split=(items:typeof positive,x:number,y:number,w:number,h:number)=> {
    if(items.length===1){tiles.push({...items[0],x,y,w,h});return}
    if(!items.length)return
    const sum=items.reduce((a,p)=>a+p.value,0);let at=1,part=items[0].value
    while(at<items.length-1 && part+items[at].value<=sum/2){part+=items[at].value;at++}
    const ratio=part/sum
    if(w*1.5>h){split(items.slice(0,at),x,y,w*ratio,h);split(items.slice(at),x+w*ratio,y,w*(1-ratio),h)}
    else {split(items.slice(0,at),x,y,w,h*ratio);split(items.slice(at),x,y+h*ratio,w,h*(1-ratio))}
  }
  split(positive,0,0,100,100)
  return <View className='result-content'><View className='treemap-proportional'>{tiles.map(tile=><View className='treemap-tile' key={tile.index} style={{left:tile.x+'%',top:tile.y+'%',width:tile.w+'%',height:tile.h+'%',background:palette.colors[tile.index%palette.colors.length],color:readableInk(palette.colors[tile.index%palette.colors.length])}}><Text>{tile.label}</Text><Text>{(tile.value/total*100).toFixed(1)}%</Text></View>)}</View><Text className='result-hint'>矩形面积严格按非负数值占比分配，适合寻找主要组成部分；当前为单层构成。</Text></View>
}

function SmallMultiplesTreemapChartResult({ data, palette }: { data: ChartPoint[]; palette: ChartPalette }) {
  const series = getChartSeriesNames(data)
  return <View className='result-content'><View className='small-multiple-grid'>{series.map((seriesName) => <View className='small-multiple-item' key={seriesName}><Text className='small-multiple-title'>{seriesName}</Text><TreemapChartResult data={chartSeriesPoints(data, seriesName)} palette={palette} /></View>)}</View><Text className='result-hint'>各系列单独表达构成比例，避免把不同系列混为一个总构成。</Text></View>
}

function ParetoChartResult({ data, palette }: { data: ChartPoint[]; palette: ChartPalette }) {
  if (data.some((point) => point.series)) return <SmallMultiplesParetoChartResult data={data} palette={palette} />
  const sorted = data
  const max = Math.max(...sorted.map((point) => point.value), 1)
  const total = sorted.reduce((sum, point) => sum + Math.max(point.value, 0), 0) || 1
  let running = 0
  const points = sorted.map((point, index) => {
    running += Math.max(point.value, 0)
    return { ...point, index, cumulative: (running / total) * 100 }
  })
  return <View className='result-content'><View className='pareto-chart'><View className='pareto-bars'>{points.map((point) => <View className='pareto-item' key={`${point.label}-${point.value}`}><Text className='bar-value'>{formatNumber(point.value)}</Text><View className='pareto-track'><View className='pareto-fill' style={{ height: `${Math.max(5, (point.value / max) * 100)}%`, background: palette.colors[point.index % palette.colors.length] }} /></View><Text className='bar-label'>{point.label}</Text></View>)}</View><View className='pareto-line'>{points.map((point) => <View className='pareto-dot' key={`${point.label}-dot`} style={{ left: `${points.length === 1 ? 50 : (point.index / (points.length - 1)) * 100}%`, top: `${100 - point.cumulative}%`, background: palette.colors[0], boxShadow: `0 0 0 2px ${palette.colors[0]}55` }}><Text>{point.cumulative.toFixed(0)}%</Text></View>)}</View></View><Text className='result-hint'>帕累托图会遵循当前排序；如果要突出主要因素，建议选择“数值降序”。</Text></View>
}

function SmallMultiplesParetoChartResult({ data, palette }: { data: ChartPoint[]; palette: ChartPalette }) {
  const series = getChartSeriesNames(data)
  return <View className='result-content'><View className='small-multiple-grid'>{series.map((seriesName) => <View className='small-multiple-item' key={seriesName}><Text className='small-multiple-title'>{seriesName}</Text><ParetoChartResult data={chartSeriesPoints(data, seriesName)} palette={palette} /></View>)}</View><Text className='result-hint'>每个系列分别计算累计贡献率，保留各自的主要因素。</Text></View>
}

function PolarChartResult({ data, palette }: { data: ChartPoint[]; palette: ChartPalette }) {
  if (data.some((point) => point.series)) return <SmallMultiplesPolarChartResult data={data} palette={palette} />
  const max = Math.max(...data.map((point) => Math.max(point.value, 0)), 1)
  const bars = data.map((point, index) => ({
    ...point,
    angle: (index / Math.max(data.length, 1)) * 360,
    length: 34 + (Math.max(point.value, 0) / max) * 72,
  }))
  return <View className='result-content'><View className='polar-layout'><View className='polar-chart'>
    <View className='polar-ring polar-ring-one' /><View className='polar-ring polar-ring-two' /><View className='polar-ring polar-ring-three' />
    {bars.map((item, index) => <View className='polar-bar' key={`${item.label}-${item.value}`} style={{ height: `${item.length}px`, background: palette.colors[index % palette.colors.length], transform: `rotate(${item.angle}deg)` }} />)}
    <View className='polar-hole' />
  </View><View className='pie-legend'>{bars.slice(0, 10).map((item, index) => <View className='legend-item' key={item.label}><View className='legend-dot' style={{ background: palette.colors[index % palette.colors.length] }} /><Text className='legend-label'>{item.label}</Text><Text className='legend-value'>{formatNumber(item.value)}</Text></View>)}</View></View><Text className='result-hint'>极坐标柱图用角度表示类别、半径表示数值；示例数据应使用非负数。</Text></View>
}

function SmallMultiplesPolarChartResult({ data, palette }: { data: ChartPoint[]; palette: ChartPalette }) {
  const series = getChartSeriesNames(data)
  return <View className='result-content'><View className='small-multiple-grid'>{series.map((seriesName) => <View className='small-multiple-item' key={seriesName}><Text className='small-multiple-title'>{seriesName}</Text><PolarChartResult data={chartSeriesPoints(data, seriesName)} palette={palette} /></View>)}</View><Text className='result-hint'>每个系列独立显示极坐标分布。</Text></View>
}

function PieChartResult({ data, palette, doughnut = false }: { data: ChartPoint[]; palette: ChartPalette; doughnut?: boolean }) {
  if (data.some((point) => point.series)) return <MultiPieChartResult data={data} palette={palette} doughnut={doughnut} />
  const total = data.reduce((sum, point) => sum + Math.max(point.value, 0), 0) || 1
  const colors = palette.colors
  let start = 0
  const sections = data.map((point, index) => {
    const angle = (Math.max(point.value, 0) / total) * 360
    const section = `${colors[index % colors.length]} ${start}deg ${start + angle}deg`
    start += angle
    return { ...point, section, percent: (Math.max(point.value, 0) / total) * 100, color: colors[index % colors.length] }
  })
  return (
    <View className='result-content'>
      <View className='pie-layout'>
        <View className={doughnut ? 'pie doughnut' : 'pie'} style={{ background: `conic-gradient(${sections.map((item) => item.section).join(', ')})` }}>{doughnut && <View className='doughnut-hole'><Text>{formatNumber(total)} 总量</Text></View>}</View>
        <View className='pie-legend'>{sections.slice(0, 8).map((item) => <View className='legend-item' key={item.label}><View className='legend-dot' style={{ background: item.color }} /><Text className='legend-label'>{item.label}</Text><Text className='legend-value'>{item.percent.toFixed(1)}%</Text></View>)}</View>
      </View>
      <Text className='result-hint'>{doughnut ? '环形图保留了饼图的构成表达，同时为中心位置留出摘要空间。' : '饼图按数值占比绘制，适合展示构成，不建议用于比较接近的细小差异。'}</Text>
    </View>
  )
}

function MultiPieChartResult({ data, palette, doughnut = false }: { data: ChartPoint[]; palette: ChartPalette; doughnut?: boolean }) {
  const series = Array.from(new Set(data.map((point) => point.series).filter((value): value is string => Boolean(value))))
  return <View className='result-content'><View className='pie-multiples'>{series.map((seriesName) => <View className='pie-multiple-item' key={seriesName}><Text className='small-multiple-title'>{seriesName}</Text><PieChartResult data={data.filter((point) => point.series === seriesName).map(({ series: _series, ...point }) => point)} palette={palette} doughnut={doughnut} /></View>)}</View><Text className='result-hint'>多系列饼图使用分面小图分开表达，每个系列内部仍保持同一分类口径，避免把不同用户直接叠成一个比例。</Text></View>
}

function buildChartSvg(data: ChartPoint[], chartType: ChartType, palette: ChartPalette) {
  const width = 1200
  const height = 720
  const padding = 90
  const max = Math.max(...data.map((point) => point.value), 1)
  const colors = resolveCategoricalColors(data, palette)
  const accent = colors[0]
  const escape = (text: string) => text.replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[character] ?? character)
  const xStep = data.length > 1 ? (width - padding * 2) / (data.length - 1) : 0
  const coordinates = data.map((point, index) => [padding + index * xStep, height - padding - (point.value / max) * (height - padding * 2)] as const)
  const labels = coordinates.map(([x, y], index) => `<text x="${x}" y="${height - 35}" text-anchor="middle" fill="#8290a6" font-size="16">${escape(data[index].label)}</text><text x="${x}" y="${y - 18}" text-anchor="middle" fill="#50617c" font-size="18">${formatNumber(data[index].value)}</text>`).join('')
  let body = ''

  if (chartType === 'pie' || chartType === 'doughnut') {
    const total = data.reduce((sum, point) => sum + Math.max(point.value, 0), 0) || 1
    let start = 0
    const cx = 360
    const cy = height / 2
    const radius = 250
    const polar = (angle: number) => [cx + radius * Math.cos((angle - 90) * Math.PI / 180), cy + radius * Math.sin((angle - 90) * Math.PI / 180)]
    const slices = data.map((point, index) => {
      const angle = Math.max(point.value, 0) / total * 360
      const [x1, y1] = polar(start)
      const [x2, y2] = polar(start + angle)
      const largeArc = angle > 180 ? 1 : 0
      const path = `M ${cx} ${cy} L ${x1} ${y1} A ${radius} ${radius} 0 ${largeArc} 1 ${x2} ${y2} Z`
      start += angle
      return `<path d="${path}" fill="${colors[index % colors.length]}"/>`
    }).join('')
    const hole = chartType === 'doughnut' ? `<circle cx="${cx}" cy="${cy}" r="112" fill="#ffffff"/><text x="${cx}" y="${cy + 8}" text-anchor="middle" fill="#50617c" font-size="22">${data.length} 项</text>` : ''
    const legend = data.map((point, index) => {
      const y = 78 + index * 43
      const percent = ((Math.max(point.value, 0) / total) * 100).toFixed(1)
      return `<rect x="730" y="${y - 15}" width="18" height="18" rx="4" fill="${colors[index % colors.length]}"/><text x="760" y="${y}" fill="#50617c" font-size="18">${escape(point.label)}</text><text x="1130" y="${y}" text-anchor="end" fill="#50617c" font-size="18">${percent}%</text>`
    }).join('')
    body = `${slices}${hole}<text x="${cx}" y="${cy + 8}" text-anchor="middle" fill="#50617c" font-size="22">${chartType === 'pie' ? `${data.length} 项` : ''}</text>${legend}`
  } else if (chartType === 'line' || chartType === 'area' || chartType === 'step') {
    const points = coordinates.map(([x, y]) => `${x},${y}`).join(' ')
    const stepPoints = coordinates.flatMap(([x, y], index) => index === 0 ? [`${x},${y}`] : [`${x},${coordinates[index - 1][1]}`, `${x},${y}`]).join(' ')
    const gradient = `<defs><linearGradient id="paperTLineGradient" x1="0" y1="0" x2="1" y2="0">${colors.map((color, index) => `<stop offset="${(index / Math.max(colors.length - 1, 1)) * 100}%" stop-color="${color}"/>`).join('')}</linearGradient><linearGradient id="paperTAreaGradient" x1="0" y1="0" x2="0" y2="1">${colors.map((color, index) => `<stop offset="${(index / Math.max(colors.length - 1, 1)) * 100}%" stop-color="${color}" stop-opacity="${0.42 - index * (0.28 / Math.max(colors.length - 1, 1))}"/>`).join('')}</linearGradient></defs>`
    const area = chartType === 'area' ? `<polygon points="${points} ${width - padding},${height - padding} ${padding},${height - padding}" fill="url(#paperTAreaGradient)"/>` : ''
    body = `${gradient}${area}<polyline points="${chartType === 'step' ? stepPoints : points}" fill="none" stroke="url(#paperTLineGradient)" stroke-width="8" stroke-linejoin="round" stroke-linecap="round"/>${coordinates.map(([x, y], index) => `<circle cx="${x}" cy="${y}" r="10" fill="${colors[index % colors.length]}"/>`).join('')}${labels}`
  } else if (chartType === 'boxplot') {
    const points = data.filter((point): point is ChartPoint & { stats: ChartBoxStats } => Boolean(point.stats))
    const boxMin = Math.min(...points.map((point) => point.stats.min))
    const boxMax = Math.max(...points.map((point) => point.stats.max))
    const boxDomain = getChartDomain([boxMin, boxMax])
    const boxRange = Math.max(boxDomain.max - boxDomain.min, 1)
    const chartHeight = height - padding * 2
    const toY = (value: number) => height - padding - ((value - boxDomain.min) / boxRange) * chartHeight
    const xStep = (width - padding * 2) / Math.max(points.length, 1)
    const axis = `<text x="24" y="${padding + 6}" fill="#8290a6" font-size="16">${formatNumber(boxDomain.max)}</text><text x="24" y="${height / 2}" fill="#8290a6" font-size="16">${formatNumber((boxDomain.max + boxDomain.min) / 2)}</text><text x="24" y="${height - padding}" fill="#8290a6" font-size="16">${formatNumber(boxDomain.min)}</text>`
    const boxes = points.map((point, index) => {
      const stats = point.stats
      const x = padding + xStep * index + xStep / 2
      const color = colors[index % colors.length]
      const boxHeight = Math.max(8, toY(stats.q1) - toY(stats.q3))
      return `<line x1="${x}" y1="${toY(stats.max)}" x2="${x}" y2="${toY(stats.min)}" stroke="${color}" stroke-width="4"/><line x1="${x - 24}" y1="${toY(stats.max)}" x2="${x + 24}" y2="${toY(stats.max)}" stroke="${color}" stroke-width="2"/><line x1="${x - 24}" y1="${toY(stats.min)}" x2="${x + 24}" y2="${toY(stats.min)}" stroke="${color}" stroke-width="2"/><rect x="${x - 32}" y="${toY(stats.q3)}" width="64" height="${boxHeight}" rx="8" fill="${chartColorWithAlpha(color, 0.18)}" stroke="${color}" stroke-width="2"/><line x1="${x - 34}" y1="${toY(stats.median)}" x2="${x + 34}" y2="${toY(stats.median)}" stroke="${color}" stroke-width="5"/><text x="${x}" y="${toY(stats.median) - 12}" text-anchor="middle" fill="#50617c" font-size="16">${formatNumber(stats.median)}</text><text x="${x}" y="${height - 28}" text-anchor="middle" fill="#8290a6" font-size="15">${escape(point.label)}</text>`
    }).join('')
    body = `${axis}${boxes}`
  } else if (chartType === 'scatter') {
    const xValues = data.map((point, index) => point.x ?? index)
    const xDomain = getChartDomain(xValues)
    const yDomain = getChartDomain(data.map((point) => point.value))
    const xRange = Math.max(xDomain.max - xDomain.min, 1)
    const yRange = Math.max(yDomain.max - yDomain.min, 1)
    const scatterCoordinates = data.map((point, index) => [padding + 0.05 * (width - padding * 2) + ((xValues[index] - xDomain.min) / xRange) * 0.9 * (width - padding * 2), height - padding - 0.05 * (height - padding * 2) - ((point.value - yDomain.min) / yRange) * 0.9 * (height - padding * 2)] as const)
    const valueLabels = scatterCoordinates.map(([x, y], index) => `<circle cx="${x}" cy="${y}" r="14" fill="${colors[index % colors.length]}" fill-opacity=".82"/>`).join('')
    body = valueLabels
  } else if (chartType === 'bubble') {
    const xValues = data.map((point, index) => point.x ?? index + 1)
    const xDomain = getChartDomain(xValues)
    const yDomain = getChartDomain(data.map((point) => point.value))
    const sizeValues = data.map((point) => Math.max(0, point.size ?? Math.abs(point.value)))
    const sizeDomain = getChartDomain(sizeValues)
    const xRange = Math.max(xDomain.max - xDomain.min, 1)
    const yRange = Math.max(yDomain.max - yDomain.min, 1)
    const sizeRange = Math.max(sizeDomain.max - sizeDomain.min, 1)
    body = data.map((point, index) => {
      const x = padding + 0.05 * (width - padding * 2) + ((xValues[index] - xDomain.min) / xRange) * 0.9 * (width - padding * 2)
      const y = height - padding - 0.05 * (height - padding * 2) - ((point.value - yDomain.min) / yRange) * 0.9 * (height - padding * 2)
      const radius = 14 + ((sizeValues[index] - sizeDomain.min) / sizeRange) * 24
      return `<circle cx="${x}" cy="${y}" r="${radius}" fill="${colors[index % colors.length]}" fill-opacity=".78"/>`
    }).join('')
  } else if (chartType === 'histogram') {
    const values = data.map((point) => point.value)
    const histogramMin = Math.min(...values)
    const histogramMax = Math.max(...values)
    const binCount = Math.max(5, Math.min(12, Math.ceil(Math.sqrt(values.length))))
    const binStep = histogramMax === histogramMin ? 1 : (histogramMax - histogramMin) / binCount
    const counts = Array.from({ length: binCount }, (_, index) => values.filter((value) => index === binCount - 1 ? value >= histogramMin + index * binStep && value <= histogramMax : value >= histogramMin + index * binStep && value < histogramMin + (index + 1) * binStep).length)
    const histogramMaxCount = Math.max(...counts, 1)
    const histogramBarWidth = (width - padding * 2) / binCount * 0.78
    body = counts.map((count, index) => { const x = padding + index * ((width - padding * 2) / binCount) + histogramBarWidth * 0.14; const barHeight = Math.max(3, (count / histogramMaxCount) * (height - padding * 2)); return `<rect x="${x}" y="${height - padding - barHeight}" width="${histogramBarWidth}" height="${barHeight}" fill="${colors[index % colors.length]}"/><text x="${x + histogramBarWidth / 2}" y="${height - padding - barHeight - 10}" text-anchor="middle" fill="#50617c" font-size="16">${count}</text><text x="${x + histogramBarWidth / 2}" y="${height - 30}" text-anchor="middle" fill="#8290a6" font-size="13">${formatNumber(histogramMin + index * binStep)}</text>` }).join('')
  } else if (chartType === 'dumbbell') {
    const endpoints = data.flatMap((point) => [point.secondaryValue ?? point.value, point.value])
    const dumbbellDomain = getChartDomain(endpoints)
    const dumbbellRange = Math.max(dumbbellDomain.max - dumbbellDomain.min, 1)
    const rowHeight = (height - padding * 2) / Math.max(data.length, 1)
    body = data.map((point, index) => { const start = point.secondaryValue ?? point.value; const startX = padding + ((start - dumbbellDomain.min) / dumbbellRange) * (width - padding * 2); const endX = padding + ((point.value - dumbbellDomain.min) / dumbbellRange) * (width - padding * 2); const y = padding + index * rowHeight + rowHeight / 2; return `<line x1="${Math.min(startX, endX)}" y1="${y}" x2="${Math.max(startX, endX)}" y2="${y}" stroke="${colors[index % colors.length]}" stroke-width="5"/><circle cx="${startX}" cy="${y}" r="10" fill="#94a3b8"/><circle cx="${endX}" cy="${y}" r="10" fill="${colors[index % colors.length]}"/><text x="18" y="${y + 6}" fill="#50617c" font-size="16">${escape(point.label)}</text><text x="${width - 190}" y="${y + 6}" fill="#50617c" font-size="16">${formatNumber(start)} → ${formatNumber(point.value)}</text>` }).join('')
  } else if (chartType === 'correlation-heatmap') {
    const series = Array.from(new Set(data.map((point) => point.series).filter((value): value is string => Boolean(value))))
    const labels = Array.from(new Set(data.map((point) => point.label)))
    const getValue = (label: string, seriesName: string) => data.find((point) => point.label === label && point.series === seriesName)?.value ?? 0
    const cellWidth = Math.min(130, (width - padding * 2 - 170) / Math.max(series.length, 1))
    const rowHeight = Math.min(58, (height - padding * 2 - 70) / Math.max(labels.length, 1))
    const matrixLeft = padding + 170
    const matrixTop = padding + 28
    const negativeColor = colors[Math.min(3, colors.length - 1)]
    const header = `<text x="${padding}" y="${matrixTop + rowHeight * 0.58}" fill="#50617c" font-size="17">变量</text>${series.map((name, index) => `<text x="${matrixLeft + index * cellWidth + (cellWidth - 4) / 2}" y="${matrixTop + rowHeight * 0.58}" text-anchor="middle" fill="#50617c" font-size="16">${escape(name)}</text>`).join('')}`
    const rows = labels.map((label, rowIndex) => {
      const y = matrixTop + (rowIndex + 1) * rowHeight
      const cells = series.map((seriesName, columnIndex) => {
        const value = getValue(label, seriesName)
        const color = value < 0 ? negativeColor : colors[0]
        const textColor = readableInk(valueColor(palette.colors, value, -1, 1, true))
        return `<rect x="${matrixLeft + columnIndex * cellWidth}" y="${y}" width="${cellWidth - 4}" height="${rowHeight - 4}" rx="6" fill="${valueColor(palette.colors, value, -1, 1, true)}"/><text x="${matrixLeft + columnIndex * cellWidth + (cellWidth - 4) / 2}" y="${y + rowHeight * 0.58}" text-anchor="middle" fill="${textColor}" font-size="16">${value.toFixed(2)}</text>`
      }).join('')
      return `<text x="${padding}" y="${y + rowHeight * 0.58}" fill="#50617c" font-size="17">${escape(label)}</text>${cells}`
    }).join('')
    body = `${header}${rows}<text x="${padding}" y="${height - 26}" fill="#8290a6" font-size="15">蓝色：负相关　红色：正相关　数字：Pearson r</text>`
  } else if (chartType === 'radar') {
    const cx = width / 2
    const cy = height / 2 + 25
    const radius = 235
    const radarPoints = data.map((point, index) => { const angle = (Math.PI * 2 * index) / Math.max(data.length, 1) - Math.PI / 2; const r = radius * (point.value / max); return `${cx + Math.cos(angle) * r},${cy + Math.sin(angle) * r}` }).join(' ')
    const radarGradient = `<defs><linearGradient id="paperTRadarGradient" x1="0" y1="0" x2="1" y2="1">${colors.map((color, index) => `<stop offset="${(index / Math.max(colors.length - 1, 1)) * 100}%" stop-color="${color}" stop-opacity=".52"/>`).join('')}</linearGradient></defs>`
    body = `${radarGradient}${[0.33, 0.66, 1].map((scale) => `<circle cx="${cx}" cy="${cy}" r="${radius * scale}" fill="none" stroke="#e8eef8" stroke-width="2"/>`).join('')}<polygon points="${radarPoints}" fill="url(#paperTRadarGradient)" stroke="${accent}" stroke-width="7"/>${data.map((point, index) => { const angle = (Math.PI * 2 * index) / Math.max(data.length, 1) - Math.PI / 2; return `<text x="${cx + Math.cos(angle) * (radius + 36)}" y="${cy + Math.sin(angle) * (radius + 36)}" text-anchor="middle" fill="#50617c" font-size="17">${escape(point.label)}</text>` }).join('')}`
  } else if (chartType === 'matrix') {
    const series = Array.from(new Set(data.map((point) => point.series).filter((value): value is string => Boolean(value))))
    const labels = Array.from(new Set(data.map((point) => point.label)))
    const getValue = (label: string, seriesName: string) => data.find((point) => point.label === label && point.series === seriesName)?.value ?? 0
    const rowTotals = labels.map((label) => series.reduce((sum, seriesName) => sum + getValue(label, seriesName), 0))
    const columnTotals = series.map((seriesName) => labels.reduce((sum, label) => sum + getValue(label, seriesName), 0))
    const grandTotal = rowTotals.reduce((sum, value) => sum + value, 0)
    const cellWidth = Math.min(150, (width - padding * 2 - 170) / Math.max(series.length + 1, 1))
    const rowHeight = Math.min(54, (height - padding * 2 - 70) / Math.max(labels.length + 1, 1))
    const matrixLeft = padding + 170
    const matrixTop = padding + 28
    const matrixMax = Math.max(...data.map((point) => point.value), 1)
    const cell = (value: number, x: number, y: number, label: string) => {
      const alpha = value <= 0 ? 0.05 : 0.12 + (value / matrixMax) * 0.7
      const textColor = readableInk(valueColor(palette.colors, value, 0, matrixMax, false))
      return `<rect x="${x}" y="${y}" width="${cellWidth - 4}" height="${rowHeight - 4}" rx="6" fill="${valueColor(palette.colors, value, 0, Math.max(...data.map(p=>p.value),1), false)}"/><text x="${x + (cellWidth - 4) / 2}" y="${y + rowHeight * 0.58}" text-anchor="middle" fill="${textColor}" font-size="18">${escape(label)}</text>`
    }
    const header = `<text x="${padding}" y="${matrixTop + rowHeight * 0.58}" fill="#50617c" font-size="18">行 / 列</text>${series.map((seriesName, index) => `<text x="${matrixLeft + index * cellWidth + (cellWidth - 4) / 2}" y="${matrixTop + rowHeight * 0.58}" text-anchor="middle" fill="#50617c" font-size="18">${escape(seriesName)}</text>`).join('')}<text x="${matrixLeft + series.length * cellWidth + (cellWidth - 4) / 2}" y="${matrixTop + rowHeight * 0.58}" text-anchor="middle" fill="#50617c" font-size="18">合计</text>`
    const rows = labels.map((label, rowIndex) => {
      const y = matrixTop + (rowIndex + 1) * rowHeight
      return `<text x="${padding}" y="${y + rowHeight * 0.58}" fill="#50617c" font-size="18">${escape(label)}</text>${series.map((seriesName) => cell(getValue(label, seriesName), matrixLeft + series.indexOf(seriesName) * cellWidth, y, formatNumber(getValue(label, seriesName)))).join('')}${cell(rowTotals[rowIndex], matrixLeft + series.length * cellWidth, y, formatNumber(rowTotals[rowIndex]))}`
    }).join('')
    const totalsY = matrixTop + (labels.length + 1) * rowHeight
    const totals = `<text x="${padding}" y="${totalsY + rowHeight * 0.58}" fill="#50617c" font-size="18">合计</text>${columnTotals.map((value, index) => cell(value, matrixLeft + index * cellWidth, totalsY, formatNumber(value))).join('')}${cell(grandTotal, matrixLeft + series.length * cellWidth, totalsY, formatNumber(grandTotal))}`
    const legend = `<text x="${padding}" y="${height - 28}" fill="#8290a6" font-size="16">低</text><rect x="${padding + 26}" y="${height - 41}" width="150" height="14" rx="7" fill="url(#paperTMatrixGradient)"/><text x="${padding + 184}" y="${height - 28}" fill="#8290a6" font-size="16">高</text>`
    body = `<defs><linearGradient id="paperTMatrixGradient" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="${palette.colors[0]}"/><stop offset="100%" stop-color="${palette.colors[palette.colors.length-1]}"/></linearGradient></defs>${header}${rows}${totals}${legend}`
  } else if (chartType === 'bar' && data.some((point) => point.series)) {
    const series = Array.from(new Set(data.map((point) => point.series).filter((value): value is string => Boolean(value))))
    const labels = Array.from(new Set(data.map((point) => point.label)))
    const getValue = (label: string, seriesName: string) => data.find((point) => point.label === label && point.series === seriesName)?.value ?? 0
    const domain = getBarDomain(data.map((point) => point.value))
    const range = Math.max(domain.max - domain.min, 1)
    const plotHeight = height - padding * 2
    const zeroY = height - padding - ((0 - domain.min) / range) * plotHeight
    const groupWidth = (width - padding * 2) / Math.max(labels.length, 1)
    const barWidth = Math.max(12, Math.min(32, (groupWidth * 0.72) / Math.max(series.length, 1) - 5))
    const bars = labels.map((label, labelIndex) => {
      const groupLeft = padding + labelIndex * groupWidth
      const groupBarsWidth = series.length * (barWidth + 5) - 5
      const groupBars = series.map((seriesName, seriesIndex) => {
        const value = getValue(label, seriesName)
        const barHeight = Math.max(3, (Math.abs(value) / range) * plotHeight)
        const x = groupLeft + (groupWidth - groupBarsWidth) / 2 + seriesIndex * (barWidth + 5)
        const y = value >= 0 ? zeroY - barHeight : zeroY
        return `<rect x="${x}" y="${y}" width="${barWidth}" height="${barHeight}" rx="5" fill="${colors[seriesIndex % colors.length]}"/><text x="${x + barWidth / 2}" y="${value >= 0 ? y - 8 : y + barHeight + 17}" text-anchor="middle" fill="#50617c" font-size="14">${formatNumber(value)}</text>`
      }).join('')
      return `${groupBars}<text x="${groupLeft + groupWidth / 2}" y="${height - 32}" text-anchor="middle" fill="#8290a6" font-size="15">${escape(label)}</text>`
    }).join('')
    const legend = series.map((seriesName, index) => `<rect x="${padding + index * 150}" y="70" width="16" height="16" rx="4" fill="${colors[index % colors.length]}"/><text x="${padding + 24 + index * 150}" y="84" fill="#50617c" font-size="16">${escape(seriesName)}</text>`).join('')
    body = `<line x1="${padding}" y1="${zeroY}" x2="${width - padding}" y2="${zeroY}" stroke="#cbd7e8" stroke-width="2"/>${legend}${bars}`
  } else if (chartType === 'horizontal-bar') {
    const rowHeight = (height - padding * 2) / Math.max(data.length, 1)
    body = data.map((point, index) => { const y = padding + index * rowHeight + rowHeight * 0.2; const barWidth = (Math.max(point.value, 0) / max) * (width - padding * 2 - 180); return `<text x="${padding}" y="${y + rowHeight * 0.42}" fill="#50617c" font-size="18">${escape(point.label)}</text><rect x="${padding + 160}" y="${y}" width="${barWidth}" height="${rowHeight * 0.56}" rx="10" fill="${colors[index % colors.length]}"/><text x="${padding + 175 + barWidth}" y="${y + rowHeight * 0.42}" fill="#50617c" font-size="18">${formatNumber(point.value)}</text>` }).join('')
  } else if (chartType === 'lollipop') {
    const barWidth = (width - padding * 2) / Math.max(data.length, 1)
    body = data.map((point, index) => { const x = padding + index * barWidth + barWidth / 2; const y = height - padding - (point.value / max) * (height - padding * 2); return `<line x1="${x}" y1="${height - padding}" x2="${x}" y2="${y}" stroke="${colors[index % colors.length]}" stroke-width="8"/><circle cx="${x}" cy="${y}" r="15" fill="${colors[index % colors.length]}"/><text x="${x}" y="${y - 24}" text-anchor="middle" fill="#50617c" font-size="18">${formatNumber(point.value)}</text><text x="${x}" y="${height - 35}" text-anchor="middle" fill="#8290a6" font-size="16">${escape(point.label)}</text>` }).join('')
  } else if (chartType === 'funnel') {
    body = data.map((point, index) => { const rowHeight = (height - padding * 2) / Math.max(data.length, 1); const barWidth = (width - padding * 2) * Math.max(0.08, point.value / max); const x = (width - barWidth) / 2; const y = padding + index * rowHeight; return `<rect x="${x}" y="${y + 7}" width="${barWidth}" height="${rowHeight - 14}" rx="7" fill="${colors[index % colors.length]}"/><text x="${width / 2}" y="${y + rowHeight * 0.58}" text-anchor="middle" fill="#ffffff" font-size="18">${escape(point.label)} · ${formatNumber(point.value)}</text>` }).join('')
  } else if (chartType === 'gauge') {
    const percent = Math.max(0, Math.min(1, (data[0]?.value ?? 0) / 100))
    const cx = width / 2
    const cy = height - 125
    const radius = 220
    const endX = cx + radius * Math.cos(Math.PI - Math.PI * percent)
    const endY = cy - radius * Math.sin(Math.PI * percent)
    body = `<defs><linearGradient id="paperTGaugeGradient" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="${colors[0]}"/><stop offset="100%" stop-color="${colors[1 % colors.length]}"/></linearGradient></defs><path d="M ${cx - radius} ${cy} A ${radius} ${radius} 0 0 1 ${cx + radius} ${cy}" fill="none" stroke="#e8eef8" stroke-width="48"/><path d="M ${cx - radius} ${cy} A ${radius} ${radius} 0 0 1 ${endX} ${endY}" fill="none" stroke="url(#paperTGaugeGradient)" stroke-width="48"/><text x="${cx}" y="${cy - 25}" text-anchor="middle" fill="#172033" font-size="52">${Math.round(percent * 100)}%</text><text x="${cx}" y="${cy + 28}" text-anchor="middle" fill="#50617c" font-size="22">${escape(data[0]?.label ?? '当前值')}</text>`
  } else if (chartType === 'waterfall') {
    let cumulative = 0
    const steps = data.map((point) => { const start = cumulative; cumulative += point.value; return { ...point, start, end: cumulative } })
    const min = Math.min(0, ...steps.map((step) => Math.min(step.start, step.end)))
    const range = Math.max(1, Math.max(...steps.map((step) => Math.max(step.start, step.end))) - min)
    const barWidth = (width - padding * 2) / Math.max(data.length, 1) * 0.58
    body = steps.map((step, index) => { const x = padding + index * ((width - padding * 2) / data.length) + barWidth * 0.36; const low = Math.min(step.start, step.end); const high = Math.max(step.start, step.end); const y = height - padding - ((high - min) / range) * (height - padding * 2); const barHeight = Math.max(3, ((high - low) / range) * (height - padding * 2)); return `<rect x="${x}" y="${y}" width="${barWidth}" height="${barHeight}" rx="8" fill="${colors[index % colors.length]}"/><text x="${x + barWidth / 2}" y="${y - 14}" text-anchor="middle" fill="#50617c" font-size="18">${formatNumber(step.value)}</text><text x="${x + barWidth / 2}" y="${height - 35}" text-anchor="middle" fill="#8290a6" font-size="16">${escape(step.label)}</text>` }).join('')
  } else if (chartType === 'treemap') {
    const total = data.reduce((sum, point) => sum + Math.max(point.value, 0), 0) || 1
    let x = padding
    body = data.map((point, index) => { const cellWidth = Math.max(70, (Math.max(point.value, 0) / total) * (width - padding * 2)); const safeWidth = Math.min(cellWidth, width - padding - x); const cell = `<rect x="${x}" y="${padding}" width="${safeWidth - 5}" height="${height - padding * 2}" rx="10" fill="${colors[index % colors.length]}"/><text x="${x + (safeWidth - 5) / 2}" y="${height / 2 - 8}" text-anchor="middle" fill="#ffffff" font-size="18">${escape(point.label)}</text><text x="${x + (safeWidth - 5) / 2}" y="${height / 2 + 24}" text-anchor="middle" fill="#ffffff" font-size="17">${((Math.max(point.value, 0) / total) * 100).toFixed(1)}%</text>`; x += safeWidth; return cell }).join('')
  } else if (chartType === 'pareto') {
    const sorted = data
    const total = sorted.reduce((sum, point) => sum + Math.max(point.value, 0), 0) || 1
    let running = 0
    const barWidth = (width - padding * 2) / Math.max(sorted.length, 1) * 0.58
    const bars = sorted.map((point, index) => { const x = padding + index * ((width - padding * 2) / sorted.length) + barWidth * 0.36; const barHeight = (point.value / Math.max(...sorted.map((item) => item.value), 1)) * (height - padding * 2); running += Math.max(point.value, 0); return `<rect x="${x}" y="${height - padding - barHeight}" width="${barWidth}" height="${barHeight}" rx="8" fill="${colors[index % colors.length]}"/><text x="${x + barWidth / 2}" y="${height - padding - barHeight - 14}" text-anchor="middle" fill="#50617c" font-size="16">${formatNumber(point.value)}</text><text x="${x + barWidth / 2}" y="${height - 35}" text-anchor="middle" fill="#8290a6" font-size="15">${escape(point.label)}</text>` }).join('')
    running = 0
    const cumulative = sorted.map((point, index) => { running += Math.max(point.value, 0); const x = padding + index * ((width - padding * 2) / Math.max(sorted.length - 1, 1)); const y = height - padding - (running / total) * (height - padding * 2); return `${x},${y}` }).join(' ')
    body = `${bars}<polyline points="${cumulative}" fill="none" stroke="${colors[0]}" stroke-width="6" stroke-linejoin="round"/>${sorted.map((point, index) => { const runningValue = sorted.slice(0, index + 1).reduce((sum, item) => sum + Math.max(item.value, 0), 0); const x = padding + index * ((width - padding * 2) / Math.max(sorted.length - 1, 1)); const y = height - padding - (runningValue / total) * (height - padding * 2); return `<circle cx="${x}" cy="${y}" r="8" fill="${colors[0]}"/>` }).join('')}`
  } else if (chartType === 'polar') {
    const cx = 360
    const cy = height / 2
    const baseRadius = 42
    const maxRadius = 192
    const barWidth = Math.min(22, Math.max(10, 260 / Math.max(data.length, 1)))
    const rings = [0.33, 0.66, 1].map((scale) => `<circle cx="${cx}" cy="${cy}" r="${maxRadius * scale}" fill="none" stroke="#e8eef8" stroke-width="2"/>`).join('')
    const bars = data.map((point, index) => { const angle = (index / Math.max(data.length, 1)) * 360; const radius = baseRadius + (Math.max(point.value, 0) / max) * (maxRadius - baseRadius); return `<rect x="${cx - barWidth / 2}" y="${cy - radius}" width="${barWidth}" height="${radius}" rx="${barWidth / 2}" fill="${colors[index % colors.length]}" transform="rotate(${angle} ${cx} ${cy})"/>` }).join('')
    body = `${rings}${bars}<circle cx="${cx}" cy="${cy}" r="${baseRadius * 0.58}" fill="#ffffff"/>${data.map((point, index) => `<rect x="730" y="${78 + index * 43 - 15}" width="18" height="18" rx="4" fill="${colors[index % colors.length]}"/><text x="760" y="${78 + index * 43}" fill="#50617c" font-size="18">${escape(point.label)}</text>`).join('')}`
  } else {
    const barWidth = (width - padding * 2) / Math.max(data.length, 1) * 0.58
    body = data.map((point, index) => { const x = padding + index * ((width - padding * 2) / data.length) + barWidth * 0.36; const barHeight = (point.value / max) * (height - padding * 2); return `<rect x="${x}" y="${height - padding - barHeight}" width="${barWidth}" height="${barHeight}" rx="10" fill="${colors[index % colors.length]}"/><text x="${x + barWidth / 2}" y="${height - padding - barHeight - 14}" text-anchor="middle" fill="#50617c" font-size="18">${formatNumber(point.value)}</text><text x="${x + barWidth / 2}" y="${height - 35}" text-anchor="middle" fill="#8290a6" font-size="16">${escape(point.label)}</text>` }).join('')
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="#ffffff"/><text x="${padding}" y="48" fill="#172033" font-size="28" font-family="Arial, sans-serif">paperT 图表 · ${palette.label}</text>${body}</svg>`
}

const analysisGoalOptions: Array<{ id: AnalysisGoal; label: string; description: string }> = [
  { id: 'overview', label: '先看概览', description: '数据质量和下一步建议' },
  { id: 'quality', label: '检查质量', description: '缺失、重复和类型问题' },
  { id: 'compare', label: '比较分组', description: '不同组的指标差异' },
  { id: 'trend', label: '看时间趋势', description: '指标如何随时间变化' },
  { id: 'distribution', label: '看分布异常', description: '集中程度和异常值' },
  { id: 'relationship', label: '看变量关系', description: '两个数值字段的关系' },
  { id: 'pivot', label: '交叉汇总', description: '两个分类字段的组合' },
]

const analysisGoalGroups: Array<{ label: string; ids: AnalysisGoal[] }> = [
  { label: '先了解数据', ids: ['overview', 'quality'] },
  { label: '看分布与变化', ids: ['distribution', 'trend'] },
  { label: '比较与关系', ids: ['compare', 'relationship', 'pivot'] },
]

const analysisAggregationOptions: Array<{ id: AnalysisAggregation; label: string }> = [
  { id: 'mean', label: '均值' },
  { id: 'median', label: '中位数' },
  { id: 'sum', label: '总和' },
  { id: 'count', label: '计数' },
]

const analysisTypeLabels: Record<AnalysisColumnType, string> = { numeric: '数值', categorical: '分类', date: '时间', text: '文本' }

function AnalysisFieldPicker({ title, options, value, onChange, hint }: { title: string; options: Array<{ index: number; label: string }>; value: number | null; onChange: (index: number) => void; hint?: string }) {
  return <View className='analysis-control-group'>
    <View className='analysis-control-heading'><Text className='analysis-control-label'>{title}</Text>{hint && <Text className='analysis-control-hint'>{hint}</Text>}</View>
    {options.length ? <View className='analysis-field-options'>{options.map((option) => <View className={value === option.index ? 'analysis-field-option active' : 'analysis-field-option'} key={option.index} onClick={() => onChange(option.index)}><Text>{option.label}</Text></View>)}</View> : <Text className='analysis-control-empty'>没有识别到可用字段</Text>}
  </View>
}

function AnalysisAggregationPicker({ value, onChange }: { value: AnalysisAggregation; onChange: (value: AnalysisAggregation) => void }) {
  return <View className='analysis-control-group'>
    <Text className='analysis-control-label'>统计方式</Text>
    <View className='analysis-field-options'>{analysisAggregationOptions.map((option) => <View className={value === option.id ? 'analysis-field-option active' : 'analysis-field-option'} key={option.id} onClick={() => onChange(option.id)}><Text>{option.label}</Text></View>)}</View>
  </View>
}

function AnalysisFilterBar({ data, filters, onChange, onClear }: { data: AnalysisResult; filters: AnalysisFilters; onChange: (next: Partial<AnalysisFilters>) => void; onClear: () => void }) {
  const [categorySearch, setCategorySearch] = useState('')
  const [expanded, setExpanded] = useState(false)
  const categoryOptions = getAnalysisColumnIndexes(data, 'categorical')
  const numericOptions = getAnalysisColumnIndexes(data, 'numeric')
  const dateOptions = getAnalysisColumnIndexes(data, 'date')
  const categoryValues = filters.categoryIndex === null ? [] : getAnalysisCategoryValues(data, filters.categoryIndex)
  const visibleCategoryValues = categoryValues.filter((value) => value.toLocaleLowerCase().includes(categorySearch.trim().toLocaleLowerCase())).slice(0, 16)
  const isActive = filters.categoryValues.length > 0 || Boolean(filters.numericMin || filters.numericMax || filters.dateFrom || filters.dateTo) || filters.excludeMissing || filters.excludeDuplicates || filters.excludeInvalid || filters.excludeOutliers
  const toggleCategoryValue = (value: string) => {
    const nextValues = filters.categoryValues.includes(value)
      ? filters.categoryValues.filter((item) => item !== value)
      : [...filters.categoryValues, value]
    onChange({ categoryValues: nextValues })
  }
  const toggleCleaning = (key: keyof Pick<AnalysisFilters, 'excludeMissing' | 'excludeDuplicates' | 'excludeInvalid' | 'excludeOutliers'>) => onChange({ [key]: !filters[key] })
  return <View className={expanded ? 'analysis-filter-panel expanded' : 'analysis-filter-panel'}>
    <View className='analysis-filter-header' onClick={() => setExpanded((value) => !value)}>
      <View><Text className='analysis-section-title'>数据范围与清洗</Text><Text className='analysis-filter-subtitle'>{isActive ? '已设置范围，所有结果会同步重算' : '可选：先缩小范围，再查看更有意义的结果'}</Text></View>
      <View className='analysis-filter-header-actions'>{isActive && <View className='analysis-clear-filter' onClick={onClear}><Text>清除</Text></View>}<Text className='analysis-filter-toggle'>{expanded ? '收起筛选 ↑' : '展开筛选 ↓'}</Text></View>
    </View>
    {expanded && <View className='analysis-filter-body'><View className='analysis-filter-row'>
      <Text className='analysis-filter-label'>按分类筛选</Text>
      {categoryOptions.length ? <View className='analysis-filter-options'>{categoryOptions.map((index) => <View className={filters.categoryIndex === index ? 'analysis-filter-option active' : 'analysis-filter-option'} key={index} onClick={() => onChange({ categoryIndex: index, categoryValues: [] })}><Text>{data.columns[index].name}</Text></View>)}</View> : <Text className='analysis-filter-empty'>没有可筛选的分类字段</Text>}
    </View>
    {filters.categoryIndex !== null && categoryValues.length > 0 && <View className='analysis-filter-values'>{categoryValues.length > 8 && <Input className='analysis-filter-search' value={categorySearch} placeholder='搜索分类值' onInput={(event) => setCategorySearch(event.detail.value)} />}{visibleCategoryValues.map((value) => <View className={filters.categoryValues.includes(value) ? 'analysis-filter-value active' : 'analysis-filter-value'} key={value} onClick={() => toggleCategoryValue(value)}><Text>{value}</Text></View>)}{categoryValues.length >= 16 && <Text className='analysis-filter-more'>分类值较多，仅展示前 16 个，可用搜索定位。</Text>}</View>}
    <View className='analysis-filter-row'>
      <Text className='analysis-filter-label'>按数值范围</Text>
      {numericOptions.length ? <View className='analysis-filter-options'>{numericOptions.map((index) => <View className={filters.numericIndex === index ? 'analysis-filter-option active' : 'analysis-filter-option'} key={index} onClick={() => onChange({ numericIndex: filters.numericIndex === index ? null : index })}><Text>{data.columns[index].name}</Text></View>)}</View> : <Text className='analysis-filter-empty'>没有可筛选的数值字段</Text>}
    </View>
    {filters.numericIndex !== null && <View className='analysis-filter-inputs'><Input className='analysis-filter-input' value={filters.numericMin} placeholder='最小值' onInput={(event) => onChange({ numericMin: event.detail.value })} /><Text>至</Text><Input className='analysis-filter-input' value={filters.numericMax} placeholder='最大值' onInput={(event) => onChange({ numericMax: event.detail.value })} /></View>}
    {dateOptions.length > 0 && <View className='analysis-filter-row'>
      <Text className='analysis-filter-label'>按时间范围</Text>
      <View className='analysis-filter-options'>{dateOptions.map((index) => <View className={filters.dateIndex === index ? 'analysis-filter-option active' : 'analysis-filter-option'} key={index} onClick={() => onChange({ dateIndex: filters.dateIndex === index ? null : index })}><Text>{data.columns[index].name}</Text></View>)}</View>
    </View>}
    {filters.dateIndex !== null && <View className='analysis-filter-inputs'><Input className='analysis-filter-input' value={filters.dateFrom} placeholder='开始日期' onInput={(event) => onChange({ dateFrom: event.detail.value })} /><Text>至</Text><Input className='analysis-filter-input' value={filters.dateTo} placeholder='结束日期' onInput={(event) => onChange({ dateTo: event.detail.value })} /></View>}
    <View className='analysis-filter-row cleaning-row'>
      <Text className='analysis-filter-label'>本次分析排除</Text>
      <View className='analysis-filter-options'>
        <View className={filters.excludeMissing ? 'analysis-filter-option active' : 'analysis-filter-option'} onClick={() => toggleCleaning('excludeMissing')}><Text>空值行</Text></View>
        <View className={filters.excludeDuplicates ? 'analysis-filter-option active' : 'analysis-filter-option'} onClick={() => toggleCleaning('excludeDuplicates')}><Text>重复行</Text></View>
        <View className={filters.excludeInvalid ? 'analysis-filter-option active' : 'analysis-filter-option'} onClick={() => toggleCleaning('excludeInvalid')}><Text>无效值</Text></View>
        <View className={filters.excludeOutliers ? 'analysis-filter-option active' : 'analysis-filter-option'} onClick={() => toggleCleaning('excludeOutliers')}><Text>异常值</Text></View>
      </View>
    </View></View>}
  </View>
}

function AnalysisActionBar({ onSave, onLoad, onExport, onExportReport, hasSavedRecipe }: { onSave: () => void; onLoad: () => void; onExport: () => void; onExportReport: () => void; hasSavedRecipe: boolean }) {
  return <View className='analysis-action-bar'>
    <Text className='analysis-action-label'>把本次分析带走</Text>
    <View className='analysis-action-buttons'>
      <View className='analysis-action-button' onClick={onSave}><Text>保存方案</Text></View>
      <View className={hasSavedRecipe ? 'analysis-action-button' : 'analysis-action-button disabled'} onClick={hasSavedRecipe ? onLoad : undefined}><Text>恢复方案</Text></View>
      <View className='analysis-action-button primary' onClick={onExport}><Text>导出当前数据</Text></View>
      <View className='analysis-action-button primary' onClick={onExportReport}><Text>导出分析摘要</Text></View>
    </View>
  </View>
}

function getAnalysisGuardrails(data: AnalysisResult, goal: AnalysisGoal, groupIndex: number | null, valueIndex: number | null, dateIndex: number | null, leftIndex: number | null, rightIndex: number | null, rowIndex: number | null, columnIndex: number | null) {
  const warnings: string[] = []
  if (data.totalRows < 5) warnings.push(`当前只有 ${data.totalRows} 行数据，结论更适合作为初步观察。`)
  if (data.columns.some((column) => column.unique <= 1 && column.valid > 0)) warnings.push('有字段只有一个有效取值，无法形成有意义的变化或组间比较。')
  if (goal === 'compare' && groupIndex !== null) {
    const groupValues = Array.from(new Set(data.rows.map((row) => row[groupIndex] ?? '未填写')))
    if (groupValues.length < 2) warnings.push('当前分组只有一个取值，暂时不能比较组间差异。')
    const smallGroups = groupValues.filter((label) => data.rows.filter((row) => (row[groupIndex] ?? '未填写') === label).length < 5)
    if (smallGroups.length) warnings.push(`${smallGroups.length} 个分组少于 5 行，组间差异容易受个别记录影响。`)
  }
  if (goal === 'trend' && dateIndex !== null && valueIndex !== null && getAnalysisTrendValues(data, dateIndex, valueIndex, 'mean').length < 3) warnings.push('有效时间点少于 3 个，趋势只能作为方向提示。')
  if (goal === 'relationship' && leftIndex !== null && rightIndex !== null) {
    const correlation = getAnalysisCorrelation(data, leftIndex, rightIndex)
    if (correlation.count < 10) warnings.push(`两个变量只有 ${correlation.count} 对有效数据，相关系数稳定性有限。`)
  }
  if (goal === 'pivot' && rowIndex !== null && columnIndex !== null) {
    if (new Set(data.rows.map((row) => row[rowIndex] ?? '未填写')).size > 12 || new Set(data.rows.map((row) => row[columnIndex] ?? '未填写')).size > 8) warnings.push('分类取值较多，交叉表只展示前一部分类别，建议先用分类筛选。')
  }
  return warnings
}

function AnalysisMethodCard({ data, goal, groupIndex, valueIndex, dateIndex, leftIndex, rightIndex, aggregation }: { data: AnalysisResult; goal: AnalysisGoal; groupIndex: number | null; valueIndex: number | null; dateIndex: number | null; leftIndex: number | null; rightIndex: number | null; aggregation: AnalysisAggregation }) {
  const valueLabel = valueIndex === null ? '未选择指标' : data.columns[valueIndex]?.name
  const groupLabel = groupIndex === null ? '未选择分组' : data.columns[groupIndex]?.name
  const dateLabel = dateIndex === null ? '未选择时间' : data.columns[dateIndex]?.name
  const method = goal === 'quality'
    ? '逐列统计缺失、无效、唯一值和重复行，只提示问题，不修改原始数据。'
    : goal === 'compare'
      ? `按“${groupLabel}”分组，对“${valueLabel}”使用${analysisAggregationOptions.find((item) => item.id === aggregation)?.label ?? '均值'}汇总，并同时保留组内 N。`
      : goal === 'trend'
        ? `按“${dateLabel}”排序，对“${valueLabel}”按${analysisAggregationOptions.find((item) => item.id === aggregation)?.label ?? '均值'}汇总。`
        : goal === 'distribution'
          ? `对“${valueLabel}”计算均值、中位数、四分位数和 IQR 异常值，不把缺失值当作 0。`
          : goal === 'relationship'
            ? `对“${leftIndex === null ? '变量 1' : data.columns[leftIndex]?.name}”和“${rightIndex === null ? '变量 2' : data.columns[rightIndex]?.name}”使用 Pearson r，只描述线性关系。`
            : goal === 'pivot'
              ? '按两个分类字段进行交叉计数，每个单元格代表同时满足两个分类条件的记录数。'
              : '展示字段类型、有效行数、缺失和重复情况，并根据字段结构给出下一步建议。'
  return <View className='analysis-method-card'><Text className='analysis-method-title'>本次结果怎么算</Text><Text className='analysis-method-copy'>{method}</Text><Text className='analysis-method-footnote'>当前范围 {data.totalRows} 行 · 原始数据不会被修改 · 描述性结果不代表因果关系</Text></View>
}

function AnalysisChartAction({ spec, onOpenChart }: { spec: AnalysisChartSpec | null; onOpenChart: () => void }) {
  if (!spec) return null
  const chartLabel = spec.chartType === 'horizontal-bar' ? '横向柱状图' : spec.chartType === 'matrix' ? '矩阵热力图' : spec.chartType === 'correlation-heatmap' ? '相关性热图' : spec.chartType === 'boxplot' ? '箱线图' : spec.chartType === 'line' ? '折线图' : spec.chartType === 'scatter' ? '散点图' : '柱状图'
  return <View className='analysis-chart-action'>
    <View className='analysis-chart-action-copy'><Text className='analysis-chart-action-kicker'>辅助视图</Text><Text className='analysis-chart-action-title'>{chartLabel} · {spec.title}</Text><Text className='analysis-chart-action-reason'>{spec.reason}</Text></View>
    <View className='analysis-chart-action-button' onClick={onOpenChart}><Text>打开图表工作台 →</Text></View>
  </View>
}

function AnalysisRowInspector({ data, focus, onClear }: { data: AnalysisResult; focus: AnalysisRowFocus | null; onClear: () => void }) {
  if (!focus) return null
  const rows = getAnalysisFocusedRows(data, focus)
  const visibleColumns = data.columns.slice(0, 8)
  return <View className='analysis-row-inspector'>
    <View className='analysis-section-heading'><View><Text className='analysis-section-title'>原始记录定位</Text><Text className='analysis-section-note'>{focus.label} · {rows.length} 行</Text></View><View className='analysis-clear-filter' onClick={onClear}><Text>取消定位</Text></View></View>
    {rows.length ? <View className='analysis-table analysis-drill-table'><View className='analysis-table-row analysis-table-head'>{visibleColumns.map((column) => <Text key={column.name}>{column.name}</Text>)}</View>{rows.slice(0, 30).map((row, rowIndex) => <View className='analysis-table-row' key={`focus-${rowIndex}`}>{visibleColumns.map((column, columnIndex) => <Text key={`${rowIndex}-${column.name}`}>{row[columnIndex] ?? '—'}</Text>)}</View>)}</View> : <Text className='analysis-control-empty'>当前定位没有匹配记录。</Text>}
    {rows.length > 30 && <Text className='analysis-filter-subtitle'>仅展示前 30 行，导出当前数据可查看完整记录。</Text>}
  </View>
}

function AnalysisMetrics({ data }: { data: AnalysisResult }) {
  const metrics = [
    ['数据行', `${data.totalRows} 行`],
    ['字段数', `${data.columns.length} 列`],
    ['缺失单元格', `${data.missingCells} 个`],
    ['重复行', `${data.duplicateRows} 行`],
  ]
  return <View className='metrics'>{metrics.map(([label, value]) => <View className='metric' key={label}><Text className='metric-label'>{label}</Text><Text className='metric-value'>{value}</Text></View>)}</View>
}

function AnalysisQualityView({ data, onFocus }: { data: AnalysisResult; onFocus: (focus: AnalysisRowFocus) => void }) {
  const invalidCount = data.columns.reduce((sum, column) => sum + column.invalid, 0)
  const issueCount = data.columns.filter((column) => column.missing || column.invalid || column.unique <= 1).length
  const identifierColumns = data.columns.filter((column) => column.likelyId)
  const outlierDetails = getAnalysisOutlierDetails(data)
  const mainNumericIndex = data.mainNumericColumn
  const identifierIndex = data.columns.findIndex((column) => column.likelyId)
  const visibleWarnings = data.warnings.filter((warning) => !warning.includes('IQR 参考范围'))
  return <View>
    <AnalysisMetrics data={data} />
    <View className='analysis-insight-card'>
      <Text className='analysis-insight-title'>{issueCount ? `发现 ${issueCount} 个字段需要处理` : outlierDetails.length ? `发现 ${outlierDetails.length} 个可能异常值` : '暂未发现明显的数据质量问题'}</Text>
      <Text className='analysis-insight-copy'>{issueCount ? '下方字段表会标出缺失、无效或只有单一取值的字段。' : outlierDetails.length ? `“${mainNumericIndex === null ? '主数值列' : data.columns[mainNumericIndex].name}”有值落在 IQR 参考范围外，建议核对原始记录，但不应直接视为错误。` : '当前没有缺失值、无法解析的值、重复行或单一取值字段。'}</Text>
      {identifierColumns.length > 0 && <Text className='analysis-insight-meta'>已识别标识列：{identifierColumns.map((column) => column.name).join('、')}。仅用于定位记录，不参与统计。</Text>}
    </View>
    <View className='analysis-section'>
      <View className='analysis-section-heading'><Text className='analysis-section-title'>字段质量</Text><Text className='analysis-section-note'>无效值 {invalidCount} 个</Text></View>
      <View className='analysis-table analysis-quality-table'>
        <View className='analysis-table-row analysis-table-head'><Text>字段</Text><Text>类型</Text><Text>缺失</Text><Text>无效</Text><Text>唯一值</Text></View>
        {data.columns.map((column) => <View className='analysis-table-row' key={column.name}><Text>{column.name}</Text><Text>{analysisTypeLabels[column.type]}</Text><Text>{column.missing}</Text><Text>{column.invalid}</Text><Text>{column.unique}</Text></View>)}
      </View>
    </View>
    {outlierDetails.length > 0 && mainNumericIndex !== null && <View className='analysis-quality-outlier-box'>
      <View className='analysis-section-heading'><View><Text className='analysis-section-title'>可能异常值 · 可定位</Text><Text className='analysis-section-note'>IQR 参考范围 {formatNumber(outlierDetails[0].lower)} 至 {formatNumber(outlierDetails[0].upper)}</Text></View></View>
      <Text className='analysis-quality-outlier-note'>这是一条统计提示，不代表数据录入错误。点击记录可查看对应原始行。</Text>
      <View className='analysis-quality-outlier-list'>{outlierDetails.slice(0, 20).map((detail) => {
        const identifier = identifierIndex >= 0 ? data.rows[detail.rowIndex]?.[identifierIndex] : null
        const rowLabel = identifier ?? `第 ${detail.rowIndex + 1} 行`
        return <View className='analysis-quality-outlier-row analysis-clickable-row' key={`${detail.rowIndex}-${detail.value}`} onClick={() => onFocus({ columnIndex: mainNumericIndex, label: String(rowLabel), rowIndex: detail.rowIndex })}><View><Text className='analysis-quality-outlier-label'>{rowLabel}</Text><Text className='analysis-quality-outlier-value'>{data.columns[mainNumericIndex].name} = {formatNumber(detail.value)}</Text></View><Text className='analysis-quality-outlier-link'>查看原始行 →</Text></View>
      })}</View>
    </View>}
    {visibleWarnings.length > 0 && <View className='analysis-warning-box'>{visibleWarnings.map((warning) => <Text className='analysis-warning' key={warning}>! {warning}</Text>)}</View>}
  </View>
}

function AnalysisOverviewView({ data }: { data: AnalysisResult }) {
  const numericCount = data.columns.filter((column) => column.type === 'numeric' && !column.likelyId).length
  const categoricalCount = data.columns.filter((column) => column.type === 'categorical' && !column.likelyId).length
  const dateCount = data.columns.filter((column) => column.type === 'date').length
  const suggestedGoals = [
    numericCount && categoricalCount ? '比较分组' : '',
    numericCount && dateCount ? '看时间趋势' : '',
    numericCount ? '看分布异常' : '',
    numericCount > 1 ? '看变量关系' : '',
    categoricalCount > 1 ? '交叉汇总' : '',
  ].filter(Boolean)
  const qualityIssues = data.columns.filter((column) => column.missing || column.invalid || column.unique <= 1)
  return <View>
    <AnalysisMetrics data={data} />
    <View className='analysis-insight-card'>
      <Text className='analysis-insight-title'>{suggestedGoals.length ? `建议先从“${suggestedGoals[0]}”开始` : '建议先检查数据质量'}</Text>
      <Text className='analysis-insight-copy'>{data.headerDetected ? '已识别首行为表头。选择一个分析目的后，再指定字段，结果会更聚焦。' : '没有发现明确表头，当前使用默认列名；建议先确认字段识别是否正确。'}</Text>
    </View>
    <View className='analysis-section'>
      <View className='analysis-section-heading'><Text className='analysis-section-title'>当前数据结构</Text><Text className='analysis-section-note'>{numericCount} 个数值 · {categoricalCount} 个分类 · {dateCount} 个时间</Text></View>
      <View className='analysis-column-list'>{data.columns.map((column) => <View className={column.missing || column.invalid ? 'analysis-column-chip warning-chip' : 'analysis-column-chip'} key={column.name}><Text className='analysis-column-name'>{column.name}</Text><Text className='analysis-column-type'>{analysisTypeLabels[column.type]} · {column.valid}/{data.totalRows} 有效</Text></View>)}</View>
    </View>
    {qualityIssues.length > 0 && <View className='analysis-warning-box'><Text className='analysis-warning'>! 有 {qualityIssues.length} 个字段需要确认，建议先打开“检查质量”。</Text></View>}
    <View className='analysis-section'>
      <View className='analysis-section-heading'><Text className='analysis-section-title'>数据预览</Text><Text className='analysis-section-note'>前 {data.preview.length} 行</Text></View>
      <View className='analysis-table preview-table'><View className='analysis-table-row analysis-table-head'>{data.columns.map((column) => <Text key={column.name}>{column.name}</Text>)}</View>{data.preview.map((row, rowIndex) => <View className='analysis-table-row' key={`preview-${rowIndex}`}>{row.map((cell, cellIndex) => <Text key={`${rowIndex}-${cellIndex}`}>{cell || '—'}</Text>)}</View>)}</View>
    </View>
  </View>
}

function AnalysisCompareView({ data, groupIndex, valueIndex, aggregation, onGroupChange, onValueChange, onAggregationChange, groupOptions, numericOptions, onFocus }: { data: AnalysisResult; groupIndex: number | null; valueIndex: number | null; aggregation: AnalysisAggregation; onGroupChange: (index: number) => void; onValueChange: (index: number) => void; onAggregationChange: (value: AnalysisAggregation) => void; groupOptions: Array<{ index: number; label: string }>; numericOptions: Array<{ index: number; label: string }>; onFocus: (focus: AnalysisRowFocus) => void }) {
  const groups = groupIndex === null ? [] : getAnalysisGroupedValues(data, groupIndex, valueIndex, aggregation)
  const best = groups[0]
  const lowest = groups[groups.length - 1]
  const spread = best && lowest ? best.value - lowest.value : 0
  const relativeSpread = best && lowest && lowest.value !== 0 ? spread / Math.abs(lowest.value) * 100 : null
  const max = groups.reduce((maximum, group) => Math.max(maximum, Math.abs(group.value)), 1)
  return <View>
    <AnalysisFieldPicker title='按哪个字段分组？' options={groupOptions} value={groupIndex} onChange={onGroupChange} />
    <AnalysisFieldPicker title='比较哪个指标？' options={numericOptions} value={valueIndex} onChange={onValueChange} hint='选择“计数”时只看每组记录数' />
    <AnalysisAggregationPicker value={aggregation} onChange={onAggregationChange} />
    {groups.length < 2 ? <View className='analysis-empty-card'><Text>至少需要两个分组，且指标中有可计算的数值。</Text></View> : <View className='analysis-focus-result'>
      <View className='analysis-insight-card accent-card'><Text className='analysis-insight-title'>{best.label}的{analysisAggregationOptions.find((option) => option.id === aggregation)?.label}最高</Text><Text className='analysis-insight-copy'>为 {formatNumber(best.value)}；与最低组 {lowest.label} 相差 {formatNumber(spread)}{relativeSpread === null ? '' : `（${relativeSpread.toFixed(1)}%）`}。这里只表示描述性差异，不代表因果关系。</Text></View>
      <View className='analysis-bars'>{groups.slice(0, 12).map((group) => <View className='analysis-bar-row analysis-clickable-row' key={group.label} onClick={() => onFocus({ columnIndex: groupIndex as number, label: group.label })}><Text className='analysis-bar-label'>{group.label}</Text><View className='analysis-bar-track'><View className='analysis-bar-fill' style={{ width: `${Math.max(3, Math.abs(group.value) / max * 100)}%` }} /></View><Text className='analysis-bar-value'>{formatNumber(group.value)} · N={group.count}</Text></View>)}</View>
      <View className='analysis-table'><View className='analysis-table-row analysis-table-head'><Text>分组</Text><Text>N</Text><Text>结果</Text><Text>均值</Text></View>{groups.slice(0, 12).map((group) => <View className='analysis-table-row analysis-clickable-row' key={`compare-${group.label}`} onClick={() => onFocus({ columnIndex: groupIndex as number, label: group.label })}><Text>{group.label}</Text><Text>{group.count}</Text><Text>{formatNumber(group.value)}</Text><Text>{formatNumber(group.mean)}</Text></View>)}</View>
    </View>}
  </View>
}

function AnalysisTrendView({ data, dateIndex, valueIndex, aggregation, onDateChange, onValueChange, onAggregationChange, dateOptions, numericOptions, onFocus }: { data: AnalysisResult; dateIndex: number | null; valueIndex: number | null; aggregation: AnalysisAggregation; onDateChange: (index: number) => void; onValueChange: (index: number) => void; onAggregationChange: (value: AnalysisAggregation) => void; dateOptions: Array<{ index: number; label: string }>; numericOptions: Array<{ index: number; label: string }>; onFocus: (focus: AnalysisRowFocus) => void }) {
  const points = dateIndex !== null && valueIndex !== null ? getAnalysisTrendValues(data, dateIndex, valueIndex, aggregation) : []
  const first = points[0]
  const last = points[points.length - 1]
  const change = first && last && first.value !== 0 ? (last.value - first.value) / Math.abs(first.value) * 100 : null
  const min = points.reduce((minimum, point) => Math.min(minimum, point.value), Number.POSITIVE_INFINITY)
  const max = points.reduce((maximum, point) => Math.max(maximum, point.value), Number.NEGATIVE_INFINITY)
  return <View>
    <AnalysisFieldPicker title='哪个字段表示时间？' options={dateOptions} value={dateIndex} onChange={onDateChange} />
    <AnalysisFieldPicker title='观察哪个指标？' options={numericOptions} value={valueIndex} onChange={onValueChange} />
    <AnalysisAggregationPicker value={aggregation} onChange={onAggregationChange} />
    {points.length < 2 ? <View className='analysis-empty-card'><Text>至少需要两个时间点和一个数值字段，才能观察趋势。</Text></View> : <View className='analysis-focus-result'>
      <View className='analysis-insight-card accent-card'><Text className='analysis-insight-title'>{first.label} → {last.label}</Text><Text className='analysis-insight-copy'>从 {formatNumber(first.value)} 变为 {formatNumber(last.value)}{change === null ? '' : `，变化 ${change >= 0 ? '+' : ''}${change.toFixed(1)}%`}。时间标签按可识别的日期顺序排列。</Text></View>
      <View className='analysis-trend-visual'>{points.slice(0, 24).map((point) => <View className='analysis-trend-visual-row analysis-clickable-row' key={`${point.label}-${point.value}`} onClick={() => onFocus({ columnIndex: dateIndex as number, label: point.label })}><Text className='analysis-trend-visual-label'>{point.label}</Text><View className='analysis-bar-track'><View className='analysis-bar-fill' style={{ width: `${Math.max(3, (point.value - min) / Math.max(max - min, 1) * 100)}%` }} /></View><Text className='analysis-trend-visual-value'>{formatNumber(point.value)}</Text></View>)}</View>
    </View>}
  </View>
}

function AnalysisDistributionView({ data, valueIndex, onValueChange, numericOptions, onFocus }: { data: AnalysisResult; valueIndex: number | null; onValueChange: (index: number) => void; numericOptions: Array<{ index: number; label: string }>; onFocus: (focus: AnalysisRowFocus) => void }) {
  const values = valueIndex === null ? [] : getAnalysisNumericValues(data, valueIndex)
  const summary = valueIndex === null ? null : data.columns[valueIndex].summary
  const bins = getAnalysisDistribution(values)
  const outliers = getAnalysisOutliers(values)
  const distributionHint = summary && summary.mean > summary.median * 1.1 ? '均值高于中位数，数据可能受高值尾部影响。' : summary && summary.mean < summary.median * 0.9 ? '均值低于中位数，数据可能受低值尾部影响。' : '均值和中位数接近，整体没有明显偏斜信号。'
  return <View>
    <AnalysisFieldPicker title='查看哪个数值字段？' options={numericOptions} value={valueIndex} onChange={onValueChange} />
    {!summary ? <View className='analysis-empty-card'><Text>没有可计算的数值字段。</Text></View> : <View className='analysis-focus-result'>
      <View className='metrics analysis-stat-metrics'>{[['有效 N', formatNumber(summary.count)], ['均值', formatNumber(summary.mean)], ['中位数', formatNumber(summary.median)], ['标准差', formatNumber(summary.standardDeviation)], ['最小值', formatNumber(summary.min)], ['最大值', formatNumber(summary.max)]].map(([label, value]) => <View className='metric compact-metric' key={label}><Text className='metric-label'>{label}</Text><Text className='metric-value'>{value}</Text></View>)}</View>
      <View className='analysis-insight-card'><Text className='analysis-insight-title'>分布判断</Text><Text className='analysis-insight-copy'>{distributionHint} 四分位数范围为 {formatNumber(summary.q1)}–{formatNumber(summary.q3)}，按 IQR 规则发现 {outliers.length} 个可能异常值。</Text></View>
      <View className='analysis-section'><View className='analysis-section-heading'><Text className='analysis-section-title'>数值分布</Text><Text className='analysis-section-note'>共 {bins.length} 个区间 · 点击查看原始行</Text></View><View className='analysis-bars'>{bins.map((bin) => <View className='analysis-bar-row analysis-clickable-row' key={bin.label} onClick={() => onFocus({ columnIndex: valueIndex as number, label: bin.label, min: bin.min, max: bin.max })}><Text className='analysis-bar-label'>{bin.label}</Text><View className='analysis-bar-track'><View className='analysis-bar-fill' style={{ width: `${Math.max(3, bin.percent)}%` }} /></View><Text className='analysis-bar-value'>{bin.count} · {bin.percent.toFixed(1)}%</Text></View>)}</View></View>
    </View>}
  </View>
}

function AnalysisRelationshipView({ data, leftIndex, rightIndex, onLeftChange, onRightChange, numericOptions, onOpenCorrelationMatrix }: { data: AnalysisResult; leftIndex: number | null; rightIndex: number | null; onLeftChange: (index: number) => void; onRightChange: (index: number) => void; numericOptions: Array<{ index: number; label: string }>; onOpenCorrelationMatrix: () => void }) {
  const correlation = leftIndex !== null && rightIndex !== null && leftIndex !== rightIndex ? getAnalysisCorrelation(data, leftIndex, rightIndex) : null
  return <View>
    <AnalysisFieldPicker title='第一个变量' options={numericOptions} value={leftIndex} onChange={onLeftChange} />
    <AnalysisFieldPicker title='第二个变量' options={numericOptions} value={rightIndex} onChange={onRightChange} />
    {!correlation || correlation.count < 3 ? <View className='analysis-empty-card'><Text>请选择两个不同的数值字段，且至少需要 3 对有效数据。</Text></View> : <View className='analysis-focus-result'>
      <View className='analysis-correlation-card'><Text className='analysis-correlation-number'>{correlation.value.toFixed(2)}</Text><Text className='analysis-correlation-label'>{getAnalysisCorrelationLabel(correlation.value)}</Text><Text className='analysis-correlation-note'>Pearson r · 配对有效 N={correlation.count}</Text></View>
      <View className='analysis-insight-card'><Text className='analysis-insight-title'>如何理解</Text><Text className='analysis-insight-copy'>相关系数只描述两个变量的线性同向或反向变化，不能证明因果关系。建议结合分组、时间和原始记录继续检查。</Text></View>
      {numericOptions.length >= 3 && <View className='analysis-secondary-action' onClick={onOpenCorrelationMatrix}><Text className='analysis-secondary-action-title'>查看全部数值字段的相关性热图 →</Text><Text className='analysis-secondary-action-copy'>把多个变量放在同一张矩阵中，颜色表示相关方向和强度，单元格保留系数。</Text></View>}
    </View>}
  </View>
}

function AnalysisPivotView({ data, rowIndex, columnIndex, onRowChange, onColumnChange, categoryOptions, onFocus }: { data: AnalysisResult; rowIndex: number | null; columnIndex: number | null; onRowChange: (index: number) => void; onColumnChange: (index: number) => void; categoryOptions: Array<{ index: number; label: string }>; onFocus: (focus: AnalysisRowFocus) => void }) {
  const pivot = rowIndex !== null && columnIndex !== null && rowIndex !== columnIndex ? getAnalysisPivot(data, rowIndex, columnIndex) : null
  return <View>
    <AnalysisFieldPicker title='行字段' options={categoryOptions} value={rowIndex} onChange={onRowChange} />
    <AnalysisFieldPicker title='列字段' options={categoryOptions} value={columnIndex} onChange={onColumnChange} />
    {!pivot || pivot.rowLabels.length < 1 || pivot.columnLabels.length < 1 ? <View className='analysis-empty-card'><Text>请选择两个不同的分类字段，生成交叉计数。</Text></View> : <View className='analysis-focus-result'><View className='analysis-insight-card accent-card'><Text className='analysis-insight-title'>交叉计数</Text><Text className='analysis-insight-copy'>每个单元格表示同时满足该行分类和列分类的记录数；点击行标签可定位原始记录。</Text></View><View className='analysis-pivot-table'><View className='analysis-pivot-row analysis-pivot-head'><Text className='analysis-pivot-cell'>字段</Text>{pivot.columnLabels.map((label) => <Text className='analysis-pivot-cell' key={label}>{label}</Text>)}</View>{pivot.rowLabels.map((label, rowPosition) => <View className='analysis-pivot-row analysis-clickable-row' key={label} onClick={() => onFocus({ columnIndex: rowIndex as number, label })}><Text className='analysis-pivot-cell'>{label}</Text>{pivot.columnLabels.map((column) => <Text className='analysis-pivot-cell' key={column}>{pivot.counts[rowPosition][pivot.columnLabels.indexOf(column)]}</Text>)}</View>)}</View></View>}
  </View>
}

function AnalysisResultView({ data, viewState, onViewStateChange, onNotify, onOpenChart }: { data: AnalysisResult | null; viewState: AnalysisViewState | null; onViewStateChange: (state: AnalysisViewState) => void; onNotify: (message: string) => void; onOpenChart: (data: ChartPoint[], chartType: ChartType) => void }) {
  const [goal, setGoal] = useState<AnalysisGoal>(viewState?.goal ?? 'overview')
  const [groupIndex, setGroupIndex] = useState<number | null>(viewState?.groupIndex ?? null)
  const [valueIndex, setValueIndex] = useState<number | null>(viewState?.valueIndex ?? null)
  const [dateIndex, setDateIndex] = useState<number | null>(viewState?.dateIndex ?? null)
  const [leftIndex, setLeftIndex] = useState<number | null>(viewState?.leftIndex ?? null)
  const [rightIndex, setRightIndex] = useState<number | null>(viewState?.rightIndex ?? null)
  const [rowIndex, setRowIndex] = useState<number | null>(viewState?.rowIndex ?? null)
  const [columnIndex, setColumnIndex] = useState<number | null>(viewState?.columnIndex ?? null)
  const [aggregation, setAggregation] = useState<AnalysisAggregation>(viewState?.aggregation ?? 'mean')
  const [filters, setFilters] = useState<AnalysisFilters>(() => viewState?.filters ?? ({ categoryIndex: null, categoryValues: [], numericIndex: null, numericMin: '', numericMax: '', dateIndex: null, dateFrom: '', dateTo: '', excludeMissing: false, excludeDuplicates: false, excludeInvalid: false, excludeOutliers: false }))
  const [rowFocus, setRowFocus] = useState<AnalysisRowFocus | null>(null)
  const [hasSavedRecipe, setHasSavedRecipe] = useState(false)

  useEffect(() => {
    if (!data) return
    const numericIndexes = getAnalysisColumnIndexes(data, 'numeric')
    const categoryIndexes = getAnalysisColumnIndexes(data, 'categorical')
    const dateIndexes = getAnalysisColumnIndexes(data, 'date')
    const defaultValue = data.mainNumericColumn ?? numericIndexes[0] ?? null
    const hasQualityIssue = data.missingCells > 0 || data.duplicateRows > 0 || data.columns.some((column) => column.invalid > 0)
    const defaultGoal: AnalysisGoal = hasQualityIssue
      ? 'quality'
      : data.mainGroupColumn !== null && data.mainNumericColumn !== null
        ? 'compare'
        : data.dateColumn !== null && data.mainNumericColumn !== null
          ? 'trend'
          : numericIndexes.length
            ? 'distribution'
            : 'overview'
    if (viewState) {
      setGoal(viewState.goal)
      setGroupIndex(viewState.groupIndex)
      setValueIndex(viewState.valueIndex)
      setDateIndex(viewState.dateIndex)
      setLeftIndex(viewState.leftIndex)
      setRightIndex(viewState.rightIndex)
      setRowIndex(viewState.rowIndex)
      setColumnIndex(viewState.columnIndex)
      setAggregation(viewState.aggregation)
      setFilters(viewState.filters)
    } else {
      setGoal(defaultGoal)
      setGroupIndex(data.mainGroupColumn ?? categoryIndexes[0] ?? null)
      setValueIndex(defaultValue)
      setDateIndex(data.dateColumn ?? dateIndexes[0] ?? null)
      setLeftIndex(numericIndexes[0] ?? null)
      setRightIndex(numericIndexes[1] ?? null)
      setRowIndex(categoryIndexes[0] ?? null)
      setColumnIndex(categoryIndexes[1] ?? null)
      setAggregation('mean')
      setFilters({ categoryIndex: null, categoryValues: [], numericIndex: null, numericMin: '', numericMax: '', dateIndex: null, dateFrom: '', dateTo: '', excludeMissing: false, excludeDuplicates: false, excludeInvalid: false, excludeOutliers: false })
    }
    setRowFocus(null)
    try {
      const saved = Taro.getStorageSync(analysisRecipeStorageKey)
      setHasSavedRecipe(Boolean(saved && Array.isArray(saved.columnNames)))
    } catch {
      setHasSavedRecipe(false)
    }
  }, [data])

  useEffect(() => {
    if (!data) return
    onViewStateChange({ goal, groupIndex, valueIndex, dateIndex, leftIndex, rightIndex, rowIndex, columnIndex, aggregation, filters })
  }, [aggregation, columnIndex, data, dateIndex, filters, goal, groupIndex, leftIndex, onViewStateChange, rightIndex, rowIndex, valueIndex])

  if (!data) return <EmptyResult text='上传或粘贴数据后，点击“开始分析”查看统计摘要' />
  const numericIndexes = getAnalysisColumnIndexes(data, 'numeric')
  const categoryIndexes = getAnalysisColumnIndexes(data, 'categorical')
  const dateIndexes = getAnalysisColumnIndexes(data, 'date')
  const numericOptions = numericIndexes.map((index) => ({ index, label: data.columns[index].name }))
  const categoryOptions = categoryIndexes.map((index) => ({ index, label: data.columns[index].name }))
  const dateOptions = dateIndexes.map((index) => ({ index, label: data.columns[index].name }))
  const filteredIndexes = getAnalysisFilteredRowIndexes(data, filters)
  const filteredData = createAnalysisViewData(data, filteredIndexes.map((index) => data.rows[index]))
  const availableGoals = getAvailableAnalysisGoals(filteredData)
  const activeGoal = availableGoals.has(goal) ? goal : 'overview'
  const changeFilters = (next: Partial<AnalysisFilters>) => {
    setFilters((current) => ({ ...current, ...next }))
    setRowFocus(null)
  }
  const clearFilters = () => {
    setFilters({ categoryIndex: null, categoryValues: [], numericIndex: null, numericMin: '', numericMax: '', dateIndex: null, dateFrom: '', dateTo: '', excludeMissing: false, excludeDuplicates: false, excludeInvalid: false, excludeOutliers: false })
    setRowFocus(null)
  }
  const saveRecipe = () => {
    const recipe: AnalysisRecipe = { columnNames: data.columns.map((column) => column.name), goal: activeGoal, groupIndex, valueIndex, dateIndex, leftIndex, rightIndex, rowIndex, columnIndex, aggregation, filters, savedAt: new Date().toISOString() }
    try {
      Taro.setStorageSync(analysisRecipeStorageKey, recipe)
      setHasSavedRecipe(true)
      onNotify('已保存本次分析方案，仅保存在当前设备。')
    } catch {
      onNotify('保存方案失败，但当前分析仍可继续使用。')
    }
  }
  const loadRecipe = () => {
    try {
      const saved = Taro.getStorageSync(analysisRecipeStorageKey) as Partial<AnalysisRecipe>
      if (!saved || !Array.isArray(saved.columnNames) || saved.columnNames.join('\u0001') !== data.columns.map((column) => column.name).join('\u0001')) {
        onNotify('上次方案对应的是另一份数据，未恢复。')
        return
      }
      if (saved.goal) setGoal(saved.goal)
      if (saved.groupIndex !== undefined) setGroupIndex(saved.groupIndex)
      if (saved.valueIndex !== undefined) setValueIndex(saved.valueIndex)
      if (saved.dateIndex !== undefined) setDateIndex(saved.dateIndex)
      if (saved.leftIndex !== undefined) setLeftIndex(saved.leftIndex)
      if (saved.rightIndex !== undefined) setRightIndex(saved.rightIndex)
      if (saved.rowIndex !== undefined) setRowIndex(saved.rowIndex)
      if (saved.columnIndex !== undefined) setColumnIndex(saved.columnIndex)
      if (saved.aggregation) setAggregation(saved.aggregation)
      if (saved.filters) setFilters(saved.filters)
      setRowFocus(null)
      onNotify('已恢复上次保存的分析方案。')
    } catch {
      onNotify('没有可恢复的分析方案。')
    }
  }
  const exportCurrentData = () => exportAnalysisCsv(filteredData, `papert-analysis-${new Date().toISOString().slice(0, 10)}.csv`, onNotify)
  const exportSummary = () => {
    const goalLabel = analysisGoalOptions.find((option) => option.id === activeGoal)?.label ?? '分析'
    const summaryRows: string[][] = [
      ['项目', '值'],
      ['分析目的', goalLabel],
      ['当前数据行', String(filteredData.totalRows)],
      ['原始数据行', String(data.totalRows)],
      ['字段数', String(filteredData.columns.length)],
      ['缺失单元格', String(filteredData.missingCells)],
      ['重复行', String(filteredData.duplicateRows)],
      ['分析指标', valueIndex === null ? '未选择' : filteredData.columns[valueIndex]?.name ?? '未选择'],
      ['统计方式', analysisAggregationOptions.find((option) => option.id === aggregation)?.label ?? '均值'],
    ]
    if (activeGoal === 'compare' && groupIndex !== null) getAnalysisGroupedValues(filteredData, groupIndex, valueIndex, aggregation).slice(0, 20).forEach((group) => summaryRows.push([group.label, `${formatNumber(group.value)} (N=${group.count})`]))
    if (activeGoal === 'trend' && dateIndex !== null && valueIndex !== null) getAnalysisTrendValues(filteredData, dateIndex, valueIndex, aggregation).slice(0, 30).forEach((point) => summaryRows.push([point.label, formatNumber(point.value)]))
    const csv = `\uFEFF${summaryRows.map((row) => row.map(escapeAnalysisCsvCell).join(',')).join('\n')}`
    exportAnalysisText(csv, `papert-analysis-summary-${new Date().toISOString().slice(0, 10)}.csv`, onNotify)
  }
  const templateOptions: Array<{ id: string; label: string; description: string; apply: () => void }> = [
    { id: 'experiment', label: '实验组对照', description: '按组比较数值', apply: () => { setGoal('compare'); setGroupIndex(data.mainGroupColumn ?? categoryIndexes[0] ?? null); setValueIndex(data.mainNumericColumn ?? numericIndexes[0] ?? null); setAggregation('mean') } },
    { id: 'timeline', label: '时间变化', description: '按日期看趋势', apply: () => { setGoal('trend'); setDateIndex(data.dateColumn ?? dateIndexes[0] ?? null); setValueIndex(data.mainNumericColumn ?? numericIndexes[0] ?? null); setAggregation('mean') } },
    { id: '问卷分布', label: '问卷/频数', description: '看分类频数和交叉', apply: () => { setGoal(availableGoals.has('pivot') ? 'pivot' : 'overview'); setRowIndex(categoryIndexes[0] ?? null); setColumnIndex(categoryIndexes[1] ?? null) } },
    { id: 'quality', label: '提交前质检', description: '先检查缺失和异常', apply: () => setGoal('quality') },
  ].filter((template) => template.id === 'experiment' ? availableGoals.has('compare') : template.id === 'timeline' ? availableGoals.has('trend') : template.id === '问卷分布' ? categoryIndexes.length > 0 : true)
  const recommendation = filteredData.missingCells > 0 || filteredData.duplicateRows > 0 || filteredData.columns.some((column) => column.invalid > 0)
    ? { goal: 'quality' as AnalysisGoal, reason: '发现缺失、重复或无效值，先确认数据质量更稳妥。' }
    : availableGoals.has('compare') && filteredData.mainGroupColumn !== null && filteredData.mainNumericColumn !== null
      ? { goal: 'compare' as AnalysisGoal, reason: `检测到“${filteredData.columns[filteredData.mainGroupColumn].name}”和“${filteredData.columns[filteredData.mainNumericColumn].name}”，适合先比较分组差异。` }
      : availableGoals.has('trend') && filteredData.dateColumn !== null && filteredData.mainNumericColumn !== null
        ? { goal: 'trend' as AnalysisGoal, reason: `检测到时间字段和数值字段，适合先查看变化趋势。` }
        : availableGoals.has('distribution')
          ? { goal: 'distribution' as AnalysisGoal, reason: '目前有可计算的数值字段，先查看分布和异常值。' }
          : { goal: 'overview' as AnalysisGoal, reason: '当前字段较少，建议先确认字段识别和数据质量。' }
  const guardrails = getAnalysisGuardrails(filteredData, activeGoal, groupIndex, valueIndex, dateIndex, leftIndex, rightIndex, rowIndex, columnIndex)
  const chartableGoals: AnalysisGoal[] = ['compare', 'trend', 'distribution', 'relationship', 'pivot']
  const chartSpec = chartableGoals.includes(activeGoal)
    ? getAnalysisChartSpec(filteredData, activeGoal, groupIndex, valueIndex, dateIndex, leftIndex, rightIndex, rowIndex, columnIndex, aggregation)
    : null
  const openLinkedChart = () => {
    if (!chartSpec) {
      onNotify('当前结果还没有足够的数据生成合适的图表。')
      return
    }
    onOpenChart(chartSpec.data, chartSpec.chartType)
    onNotify(`已将“${chartSpec.title}”带入图表工作台。`)
  }
  const openCorrelationMatrix = () => {
    const points = getAnalysisCorrelationMatrix(filteredData)
    if (points.length < 4) {
      onNotify('当前至少需要两个可计算的数值字段，才能生成相关性热图。')
      return
    }
    onOpenChart(points, 'correlation-heatmap')
    onNotify('已将全部数值字段的相关性热图带入图表工作台。')
  }
  const filterDescription = [
    filters.categoryValues.length ? `分类 ${filters.categoryValues.length} 项` : '',
    filters.numericMin || filters.numericMax ? '数值范围' : '',
    filters.dateFrom || filters.dateTo ? '时间范围' : '',
    filters.excludeMissing ? '排除空值' : '',
    filters.excludeDuplicates ? '排除重复' : '',
    filters.excludeInvalid ? '排除无效值' : '',
    filters.excludeOutliers ? '排除异常值' : '',
  ].filter(Boolean).join(' · ')
  return <View className='result-content analysis-workbench'>
    <View className='analysis-guide-header'><Text className='analysis-result-kicker'>分析向导</Text><Text className='analysis-guide-title'>先限定数据，再选择你要回答的问题</Text><Text className='analysis-guide-copy'>所有统计都在当前设备完成。你可以随时切换范围，下面的结果会同步重算。</Text></View>
    <View className='analysis-scope-strip'><Text>当前使用 <Text className='analysis-scope-number'>{filteredData.totalRows}</Text> / {data.totalRows} 行</Text><Text>{data.totalRows - filteredData.totalRows > 0 ? `已排除 ${data.totalRows - filteredData.totalRows} 行` : '未缩小数据范围'}{filterDescription ? ` · ${filterDescription}` : ''}</Text></View>
    <AnalysisFilterBar data={data} filters={filters} onChange={changeFilters} onClear={clearFilters} />
    <AnalysisActionBar onSave={saveRecipe} onLoad={loadRecipe} onExport={exportCurrentData} onExportReport={exportSummary} hasSavedRecipe={hasSavedRecipe} />
    <View className='analysis-recommendation'><Text className='analysis-recommendation-label'>推荐起点：{analysisGoalOptions.find((option) => option.id === recommendation.goal)?.label}</Text><Text className='analysis-recommendation-copy'>{recommendation.reason}</Text><View className='analysis-recommendation-button' onClick={() => setGoal(recommendation.goal)}><Text>去看看</Text></View></View>
    {templateOptions.length > 0 && <View className='analysis-template-panel'><Text className='analysis-template-title'>常用分析模板</Text><View className='analysis-template-list'>{templateOptions.map((template) => <View className='analysis-template-card' key={template.id} onClick={template.apply}><Text className='analysis-template-label'>{template.label}</Text><Text className='analysis-template-description'>{template.description}</Text></View>)}</View></View>}
    <View className='analysis-goal-groups'>{analysisGoalGroups.map((group) => { const availableOptions = group.ids.filter((id) => availableGoals.has(id)); return availableOptions.length ? <View className='analysis-goal-group' key={group.label}><Text className='analysis-goal-group-title'>{group.label}</Text><View className='analysis-goal-grid'>{availableOptions.map((id) => { const option = analysisGoalOptions.find((item) => item.id === id)!; return <View className={activeGoal === option.id ? 'analysis-goal-card active' : 'analysis-goal-card'} key={option.id} onClick={() => setGoal(option.id)}><Text className='analysis-goal-label'>{option.label}</Text><Text className='analysis-goal-description'>{option.description}</Text></View> })}</View></View> : null })}</View>
    <AnalysisMethodCard data={filteredData} goal={activeGoal} groupIndex={groupIndex} valueIndex={valueIndex} dateIndex={dateIndex} leftIndex={leftIndex} rightIndex={rightIndex} aggregation={aggregation} />
    {guardrails.length > 0 && <View className='analysis-guardrail-box'><Text className='analysis-guardrail-title'>这组结果需要谨慎解读</Text>{guardrails.map((warning) => <Text className='analysis-warning' key={warning}>! {warning}</Text>)}</View>}
    {activeGoal === 'overview' && <AnalysisOverviewView data={filteredData} />}
    {activeGoal === 'quality' && <AnalysisQualityView data={filteredData} onFocus={setRowFocus} />}
    {activeGoal === 'compare' && <AnalysisCompareView data={filteredData} groupIndex={groupIndex} valueIndex={valueIndex} aggregation={aggregation} onGroupChange={setGroupIndex} onValueChange={setValueIndex} onAggregationChange={setAggregation} groupOptions={categoryOptions} numericOptions={numericOptions} onFocus={setRowFocus} />}
    {activeGoal === 'trend' && <AnalysisTrendView data={filteredData} dateIndex={dateIndex} valueIndex={valueIndex} aggregation={aggregation} onDateChange={setDateIndex} onValueChange={setValueIndex} onAggregationChange={setAggregation} dateOptions={dateOptions} numericOptions={numericOptions} onFocus={setRowFocus} />}
    {activeGoal === 'distribution' && <AnalysisDistributionView data={filteredData} valueIndex={valueIndex} onValueChange={setValueIndex} numericOptions={numericOptions} onFocus={setRowFocus} />}
    {activeGoal === 'relationship' && <AnalysisRelationshipView data={filteredData} leftIndex={leftIndex} rightIndex={rightIndex} onLeftChange={setLeftIndex} onRightChange={setRightIndex} numericOptions={numericOptions} onOpenCorrelationMatrix={openCorrelationMatrix} />}
    {activeGoal === 'pivot' && <AnalysisPivotView data={filteredData} rowIndex={rowIndex} columnIndex={columnIndex} onRowChange={setRowIndex} onColumnChange={setColumnIndex} categoryOptions={categoryOptions} onFocus={setRowFocus} />}
    <AnalysisChartAction spec={chartSpec} onOpenChart={openLinkedChart} />
    <AnalysisRowInspector data={filteredData} focus={rowFocus} onClear={() => setRowFocus(null)} />
    <Text className='result-hint'>本次统计在设备端完成；结果是描述性分析，不自动推断显著性或因果关系。点击比较、趋势或分布中的条目，可定位到对应原始记录。</Text>
  </View>
}

function CitationRecordCard({ record, index, duplicateIndex, onRecordChange, onDeleteRecord }: {
  record: CitationRecord
  index: number
  duplicateIndex: number
  onRecordChange: (id: string, patch: Partial<CitationRecord>) => void
  onDeleteRecord: (id: string) => void
}) {
  const [expanded, setExpanded] = useState(!record.title || !record.authors)
  const kindLabel = citationKindOptions.find((option) => option.id === record.kind)?.label ?? '其他'
  return <View className={record.duplicateOf ? 'citation-record duplicate' : 'citation-record'}>
    <View className='citation-record-heading'>
      <Text className='citation-index'>{index + 1}</Text>
      <View className='citation-record-copy'>
        <Text className='citation-record-title'>{record.title || '未识别题名'}</Text>
        <Text className='citation-record-meta'>{[record.authors, record.year, record.source, kindLabel].filter(Boolean).join(' · ')}</Text>
      </View>
      <Button className='citation-edit-toggle' onClick={() => setExpanded((value) => !value)}>{expanded ? '收起' : '编辑'}</Button>
      <Button className='citation-delete-button' onClick={() => onDeleteRecord(record.id)}>删除</Button>
    </View>
    {record.duplicateOf && <Text className='citation-duplicate-note'>与第 {duplicateIndex + 1} 条的 DOI 或题名信息相同，请人工确认是否删除。</Text>}
    {expanded && <View className='citation-record-editor'>
      <View className='citation-kind-row'>
        {citationKindOptions.map((option) => <View className={record.kind === option.id ? 'citation-kind-chip active' : 'citation-kind-chip'} key={option.id} onClick={() => onRecordChange(record.id, { kind: option.id })}><Text>{option.label}</Text></View>)}
      </View>
      <View className='citation-edit-grid'>
        <Input className='citation-edit-input citation-edit-wide' value={record.authors} placeholder='作者（多个作者用分号分隔）' onInput={(event) => onRecordChange(record.id, { authors: event.detail.value })} />
        <Input className='citation-edit-input citation-edit-wide' value={record.title} placeholder='题名' onInput={(event) => onRecordChange(record.id, { title: event.detail.value })} />
        <Input className='citation-edit-input' value={record.year} placeholder='年份' onInput={(event) => onRecordChange(record.id, { year: event.detail.value })} />
        <Input className='citation-edit-input citation-edit-wide' value={record.source} placeholder='期刊、出版社或会议名称' onInput={(event) => onRecordChange(record.id, { source: event.detail.value })} />
        <Input className='citation-edit-input' value={record.volume} placeholder='卷' onInput={(event) => onRecordChange(record.id, { volume: event.detail.value })} />
        <Input className='citation-edit-input' value={record.issue} placeholder='期' onInput={(event) => onRecordChange(record.id, { issue: event.detail.value })} />
        <Input className='citation-edit-input' value={record.pages} placeholder='页码' onInput={(event) => onRecordChange(record.id, { pages: event.detail.value })} />
        <Input className='citation-edit-input citation-edit-wide' value={record.doi} placeholder='DOI（可选）' onInput={(event) => onRecordChange(record.id, { doi: event.detail.value })} />
        <Input className='citation-edit-input citation-edit-wide' value={record.url} placeholder='网址（可选）' onInput={(event) => onRecordChange(record.id, { url: event.detail.value })} />
      </View>
      {record.raw && <Text className='citation-original-text'>导入内容：{record.raw}</Text>}
    </View>}
    {record.warnings.length > 0 && <View className='citation-warning-list'>{record.warnings.map((warning) => <Text className='citation-warning' key={warning}>! {warning}</Text>)}</View>}
  </View>
}

function CitationResultView({
  data,
  style,
  onStyleChange,
  onRecordChange,
  onAddRecord,
  onDeleteRecord,
  onRemoveDuplicates,
  onCopyOutput,
  onExport,
}: {
  data: CitationResult | null
  style: CitationStyle
  onStyleChange: (style: CitationStyle) => void
  onRecordChange: (id: string, patch: Partial<CitationRecord>) => void
  onAddRecord: () => void
  onDeleteRecord: (id: string) => void
  onRemoveDuplicates: () => void
  onCopyOutput: () => void
  onExport: (format: 'ris' | 'bibtex' | 'csv') => void
}) {
  if (!data) return <View className='result-content citation-empty-state'><EmptyResult text='导入或粘贴题录后，可在这里检查字段、编辑记录和导出。' /><Button className='citation-add-button' onClick={onAddRecord}>＋ 手工新增一条引用</Button></View>
  const visibleRecords = data.records.slice(0, 40)
  const formattedOutput = formatCitationList(data.records, style)
  const formatName = data.inputFormat === 'ris' ? 'RIS' : data.inputFormat === 'bibtex' ? 'BibTeX' : data.inputFormat === 'csv' ? 'CSV' : '文本题录'
  const isWeapp = Taro.getEnv() === Taro.ENV_TYPE.WEAPP
  return (
    <View className='result-content citation-workbench'>
      <View className='citation-summary'>
        <View><Text className='summary-number'>{data.records.length}</Text><Text className='citation-summary-label'> 条记录</Text></View>
        <Text className={data.duplicates ? 'warning-text' : 'success-text'}>{data.duplicates ? `发现 ${data.duplicates} 条疑似重复` : '未发现明显重复'}</Text>
      </View>
      <Text className='citation-import-label'>输入类型：{formatName} · 本机处理</Text>
      <View className='citation-actions'>
        <Button className='citation-add-button' onClick={onAddRecord}>＋ 新增条目</Button>
        {data.duplicates > 0 && <Button className='citation-remove-duplicates' onClick={onRemoveDuplicates}>移除重复项</Button>}
      </View>
      <View className='citation-format-panel'>
        <Text className='citation-format-title'>输出格式</Text>
        <View className='citation-format-options'>
          <View className={style === 'gbt' ? 'citation-format-option active' : 'citation-format-option'} onClick={() => onStyleChange('gbt')}><Text>GB/T 7714—2025 基础预览</Text></View>
          <View className={style === 'original' ? 'citation-format-option active' : 'citation-format-option'} onClick={() => onStyleChange('original')}><Text>保留原样</Text></View>
        </View>
        <Text className='citation-format-note'>按可识别字段生成基础格式预览。学校模板优先；缺失内容不会自动补造，请按学校要求核对。</Text>
      </View>
      {visibleRecords.length > 0 && <View className='citation-record-list'>
        {visibleRecords.map((record, index) => <CitationRecordCard key={record.id} record={record} index={index} duplicateIndex={data.records.findIndex((item) => item.id === record.duplicateOf)} onRecordChange={onRecordChange} onDeleteRecord={onDeleteRecord} />)}
        {data.records.length > visibleRecords.length && <Text className='citation-more-note'>当前显示前 {visibleRecords.length} 条；整理和导出会包含全部 {data.records.length} 条。</Text>}
      </View>}
      <View className='citation-output-panel'>
        <Text className='citation-output-title'>格式预览</Text>
        <Text className='citation-output-text'>{formattedOutput || '补充题录字段后，这里会显示格式化结果。'}</Text>
        <View className='citation-export-actions'>
          <Button className='citation-primary-action' onClick={onCopyOutput}>复制格式化列表</Button>
          <Button className='citation-export-action' onClick={() => onExport('ris')}>{isWeapp ? '复制 RIS' : '下载 RIS'}</Button>
          <Button className='citation-export-action' onClick={() => onExport('bibtex')}>{isWeapp ? '复制 BibTeX' : '下载 BibTeX'}</Button>
          <Button className='citation-export-action' onClick={() => onExport('csv')}>{isWeapp ? '复制 CSV' : '下载 CSV'}</Button>
        </View>
      </View>
      <Text className='result-hint'>引用格式仅按已提供字段排版，不代表文献已核验或真实存在。原文和题录保存在本机；本工具不会联网找来源。</Text>
    </View>
  )
}

function DocumentResultView({ data, onCopy }: { data: DocumentResult | null; onCopy: () => void }) {
  if (!data) return <EmptyResult text='粘贴包含参考文献部分的正文，或上传 DOCX，检查引用编号能否对应到文末条目。' />
  const errors = data.issues.filter((issue) => issue.severity === 'error').length
  const warnings = data.issues.filter((issue) => issue.severity === 'warning').length
  const information = data.issues.filter((issue) => issue.severity === 'info').length
  return (
    <View className='result-content document-check-result'>
      {data.sourceName && <Text className='document-source-name'>文件：{data.sourceName}</Text>}
      <View className='metrics document-metrics'>
        <View className='metric'><Text className='metric-label'>引用标记</Text><Text className='metric-value'>{data.citationOccurrences}</Text></View>
        <View className='metric'><Text className='metric-label'>不同编号</Text><Text className='metric-value'>{data.citedNumbers.length}</Text></View>
        <View className='metric'><Text className='metric-label'>文末条目</Text><Text className='metric-value'>{data.referenceEntryCount}</Text></View>
      </View>
      <View className={errors || warnings ? 'document-check-summary has-issues' : 'document-check-summary'}>
        <Text className='document-check-summary-title'>{errors || warnings ? '请先核对以下提示' : information ? '有一些提醒供你确认' : data.referenceSectionFound ? '未发现明显编号对应问题' : '当前结果不完整'}</Text>
        <Text className='document-check-summary-counts'>{errors} 项需优先核对 · {warnings} 项警告 · {information} 项提醒</Text>
      </View>
      {data.issues.length > 0 && <View className='document-issue-list'>
        {data.issues.map((issue, index) => <View className={`document-issue ${issue.severity}`} key={`${issue.code}-${issue.referenceNumber ?? ''}-${issue.paragraph ?? ''}-${index}`}>
          <View className='document-issue-heading'>
            <Text className='document-issue-label'>{documentIssueLabel(issue.code)}</Text>
            {issue.paragraph && <Text className='document-issue-location'>第 {issue.paragraph} {data.sourceName ? '段' : '行'}</Text>}
          </View>
          <Text className='document-issue-message'>{issue.message}</Text>
          {issue.excerpt && <Text className='document-issue-excerpt'>{issue.excerpt}</Text>}
        </View>)}
      </View>}
      <Button className='document-report-button' onClick={onCopy}>导出 / 复制检查清单</Button>
      <Text className='result-hint'>当前支持顺序编码制的数字引用（如 [1]、[1,3]、[2–4]）；文末编号需是正文文字，Word 自动编号或自定义列表可能无法识别。段落号供定位线索；不会修改原文，也不判断文献真实性或引用内容是否支持正文。脚注、尾注和作者—年份制暂未纳入。</Text>
    </View>
  )
}

function EmptyResult({ text }: { text: string }) {
  return <View className='empty-result'><Text className='empty-icon'>✦</Text><Text>{text}</Text><Text className='empty-subtitle'>结果只在本设备处理，AI 需要手动开启</Text></View>
}

export default IndexPage
