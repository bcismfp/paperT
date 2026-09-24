export type CitationKind = 'journal' | 'book' | 'thesis' | 'conference' | 'report' | 'web' | 'other'
export type CitationStyle = 'original' | 'gbt'

export type CitationRecord = {
  id: string
  kind: CitationKind
  authors: string
  title: string
  year: string
  source: string
  volume: string
  issue: string
  pages: string
  doi: string
  url: string
  raw: string
  duplicateOf: string | null
  warnings: string[]
}

export type CitationResult = {
  records: CitationRecord[]
  duplicates: number
  warnings: string[]
  inputFormat: 'text' | 'ris' | 'bibtex' | 'csv'
}

export const citationKindOptions: Array<{ id: CitationKind; label: string; marker: string }> = [
  { id: 'journal', label: '期刊', marker: 'J' },
  { id: 'book', label: '图书', marker: 'M' },
  { id: 'thesis', label: '学位论文', marker: 'D' },
  { id: 'conference', label: '会议论文', marker: 'C' },
  { id: 'report', label: '报告', marker: 'R' },
  { id: 'web', label: '网络资源', marker: 'EB/OL' },
  { id: 'other', label: '其他', marker: 'Z' },
]

const emptyFields = () => ({ authors: '', title: '', year: '', source: '', volume: '', issue: '', pages: '', doi: '', url: '' })

function hashText(value: string) {
  let hash = 2166136261
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0).toString(36)
}

function cleanValue(value: unknown) {
  return String(value ?? '').replace(/\s+/g, ' ').trim()
}

function detectKind(value: string, fallback: CitationKind = 'other'): CitationKind {
  const marker = value.toUpperCase().replace(/\s/g, '')
  if (/\[J\]|\bJOUR\b|\bJOURNAL\b|\bARTICLE\b/.test(marker)) return 'journal'
  if (/\[M\]|\bBOOK\b/.test(marker)) return 'book'
  if (/\[D\]|\bTHES\b|\bTHESIS\b|\bPHDTHESIS\b|\bMASTERSTHESIS\b/.test(marker)) return 'thesis'
  if (/\[C\]|\bCPAPER\b|\bINPROCEEDINGS\b|\bCONFERENCE\b/.test(marker)) return 'conference'
  if (/\[R\]|\bRPRT\b|\bTECHREPORT\b|\bREPORT\b/.test(marker)) return 'report'
  if (/\[EB\/OL\]|\bELEC\b|\bONLINE\b|\bELECTRONIC\b/.test(marker)) return 'web'
  return fallback
}

function makeRecord(fields: Partial<CitationRecord>, index: number, raw = ''): CitationRecord {
  const merged = { ...emptyFields(), ...fields }
  const original = cleanValue(raw || fields.raw || '')
  return {
    id: 'ref-' + (index + 1) + '-' + hashText(original + '|' + index),
    kind: fields.kind ?? detectKind(original, 'other'),
    authors: cleanValue(merged.authors),
    title: cleanValue(merged.title),
    year: cleanValue(merged.year),
    source: cleanValue(merged.source),
    volume: cleanValue(merged.volume),
    issue: cleanValue(merged.issue),
    pages: cleanValue(merged.pages),
    doi: cleanValue(merged.doi).replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '').replace(/^doi\s*:\s*/i, ''),
    url: cleanValue(merged.url),
    raw: original,
    duplicateOf: null,
    warnings: [],
  }
}

function parseRis(source: string) {
  const records: CitationRecord[] = []
  let fields: Record<string, string[]> | null = null
  let type = 'JOUR'
  let rawLines: string[] = []
  const finish = () => {
    if (!fields) return
    const get = (...keys: string[]) => keys.flatMap((key) => fields?.[key] ?? []).join('; ')
    const year = (get('PY', 'Y1').match(/(?:19|20)\d{2}/) ?? [''])[0]
    records.push(makeRecord({
      kind: detectKind(type, 'journal'),
      authors: get('AU', 'A1', 'A2'),
      title: get('TI', 'T1'),
      year,
      source: get('JO', 'JF', 'JA', 'T2', 'BT'),
      volume: get('VL'),
      issue: get('IS'),
      pages: [get('SP'), get('EP')].filter(Boolean).join('-') || get('SP'),
      doi: get('DO'),
      url: get('UR'),
    }, records.length, rawLines.join('\n')))
    fields = null
    rawLines = []
  }
  source.split(/\r?\n/).forEach((line) => {
    const match = line.match(/^\s*([A-Z0-9]{2})\s+-\s?(.*)$/i)
    if (!match) return
    const key = match[1].toUpperCase()
    const value = match[2].trim()
    if (key === 'TY') {
      finish()
      fields = {}
      type = value.toUpperCase()
    }
    if (!fields) return
    rawLines.push(line)
    if (key !== 'ER' && key !== 'TY') fields[key] = [...(fields[key] ?? []), value]
    if (key === 'ER') finish()
  })
  finish()
  return records
}

function readBibEntry(source: string, start: number) {
  const typeMatch = source.slice(start).match(/^@([\w-]+)\s*([({])/)
  if (!typeMatch) return null
  const opening = start + typeMatch[0].lastIndexOf(typeMatch[2])
  const closingChar = typeMatch[2] === '{' ? '}' : ')'
  let depth = 0
  let quoted = false
  let escaped = false
  for (let index = opening; index < source.length; index += 1) {
    const char = source[index]
    if (escaped) { escaped = false; continue }
    if (char === '\\') { escaped = true; continue }
    if (char === '"') { quoted = !quoted; continue }
    if (quoted) continue
    if (char === typeMatch[2]) depth += 1
    if (char === closingChar) {
      depth -= 1
      if (depth === 0) return { type: typeMatch[1], body: source.slice(opening + 1, index), raw: source.slice(start, index + 1) }
    }
  }
  return null
}

function parseBibFields(body: string) {
  const comma = body.indexOf(',')
  if (comma < 0) return {}
  const fields: Record<string, string> = {}
  let index = comma + 1
  while (index < body.length) {
    while (index < body.length && /[\s,]/.test(body[index])) index += 1
    const nameStart = index
    while (index < body.length && /[\w-]/.test(body[index])) index += 1
    const name = body.slice(nameStart, index).toLowerCase()
    while (index < body.length && /\s/.test(body[index])) index += 1
    if (!name || body[index] !== '=') { index += 1; continue }
    index += 1
    while (index < body.length && /\s/.test(body[index])) index += 1
    const opener = body[index]
    let value = ''
    if (opener === '{' || opener === '"') {
      const closer = opener === '{' ? '}' : '"'
      index += 1
      let depth = opener === '{' ? 1 : 0
      let quoted = opener === '"'
      let escaped = false
      const valueStart = index
      while (index < body.length) {
        const char = body[index]
        if (escaped) { escaped = false; index += 1; continue }
        if (char === '\\') { escaped = true; index += 1; continue }
        if (opener === '{' && char === '{') depth += 1
        if (opener === '{' && char === '}') depth -= 1
        if (opener === '"' && char === '"') quoted = !quoted
        if ((opener === '{' && depth === 0) || (opener === '"' && !quoted)) break
        index += 1
      }
      value = body.slice(valueStart, index)
      index += 1
    } else {
      const valueStart = index
      while (index < body.length && body[index] !== ',') index += 1
      value = body.slice(valueStart, index).trim()
    }
    fields[name] = value.replace(/\\([%_&#{}])/g, '$1').replace(/[{}]/g, '').trim()
    while (index < body.length && body[index] !== ',') index += 1
  }
  return fields
}

function parseBibtex(source: string) {
  const records: CitationRecord[] = []
  let cursor = 0
  while (cursor < source.length) {
    const start = source.indexOf('@', cursor)
    if (start < 0) break
    const entry = readBibEntry(source, start)
    if (!entry) { cursor = start + 1; continue }
    cursor = start + entry.raw.length
    if (/^(comment|preamble|string)$/i.test(entry.type)) continue
    const fields = parseBibFields(entry.body)
    const year = (fields.year ?? '').match(/(?:19|20)\d{2}/)?.[0] ?? ''
    records.push(makeRecord({
    kind: detectKind(entry.type, 'other'),
      authors: (fields.author ?? fields.editor ?? '').replace(/\s+and\s+/gi, '; '),
      title: fields.title ?? '',
      year,
      source: fields.journal ?? fields.booktitle ?? fields.publisher ?? fields.institution ?? fields.school ?? '',
      volume: fields.volume ?? '',
      issue: fields.number ?? '',
      pages: fields.pages ?? '',
      doi: fields.doi ?? '',
      url: fields.url ?? '',
    }, records.length, entry.raw))
  }
  return records
}

function splitCsv(source: string) {
  const firstLine = source.split(/\r?\n/, 1)[0] ?? ''
  const separators = [',', '\t', ';']
  const delimiter = separators.sort((a, b) => firstLine.split(b).length - firstLine.split(a).length)[0]
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index]
    if (char === '"') {
      if (quoted && source[index + 1] === '"') { cell += '"'; index += 1 }
      else quoted = !quoted
    } else if (char === delimiter && !quoted) {
      row.push(cell.trim()); cell = ''
    } else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && source[index + 1] === '\n') index += 1
      row.push(cell.trim()); cell = ''
      if (row.some(Boolean)) rows.push(row)
      row = []
    } else cell += char
  }
  row.push(cell.trim())
  if (row.some(Boolean)) rows.push(row)
  return rows
}

function normalizeHeader(value: string) {
  return value.toLowerCase().replace(/[\s_\-()[\]（）]/g, '')
}

const csvAliases: Record<string, keyof ReturnType<typeof emptyFields>> = {
  author: 'authors', authors: 'authors', 作者: 'authors', 作者姓名: 'authors', creator: 'authors',
  title: 'title', 题名: 'title', 标题: 'title', 文献标题: 'title',
  year: 'year', date: 'year', publicationyear: 'year', 年份: 'year', 出版年: 'year', 日期: 'year',
  source: 'source', journal: 'source', booktitle: 'source', publisher: 'source', 来源: 'source', 期刊: 'source', 出版物: 'source', 出版社: 'source',
  volume: 'volume', 卷: 'volume', 卷号: 'volume',
  issue: 'issue', number: 'issue', 期: 'issue', 期号: 'issue',
  pages: 'pages', page: 'pages', 页码: 'pages', 起止页: 'pages',
  doi: 'doi', doi号: 'doi',
  url: 'url', link: 'url', 链接: 'url', 网址: 'url',
}

function parseCsvRecords(source: string) {
  const rows = splitCsv(source)
  if (!rows.length) return []
  const headers = rows[0].map(normalizeHeader)
  const mapped = headers.map((header) => csvAliases[header])
  const hasHeader = mapped.filter(Boolean).length >= 2
  const dataRows = hasHeader ? rows.slice(1) : rows
  const columns = hasHeader ? mapped : ['authors', 'title', 'year', 'source', 'doi'].map((value) => value as keyof ReturnType<typeof emptyFields>)
  return dataRows.map((row, index) => {
    const values: Partial<CitationRecord> = {}
    row.forEach((value, columnIndex) => {
      const field = columns[columnIndex]
      if (field) Object.assign(values, { [field]: value })
    })
    return makeRecord({ ...values, kind: detectKind(row.join(' ')) }, index, row.join(', '))
  }).filter((record) => record.raw || record.title || record.authors)
}

function parsePlainLine(line: string, index: number) {
  const raw = line.trim()
  const clean = raw.replace(/^\s*(?:\[\s*\d+\s*\]|\d+\s*[.)、])\s*/, '')
  const marker = clean.match(/\[(J|M|D|C|R|EB\s*\/\s*OL|Z)\]/i)
  const yearMatch = clean.match(/\b(?:19|20)\d{2}\b/)
  const doi = (clean.match(/\b10\.\d{4,9}\/[\w.()/:;-]+/i) ?? [''])[0].replace(/[.,;]+$/, '')
  const url = (clean.match(/https?:\/\/\S+/i) ?? [''])[0].replace(/[),.;，。]+$/, '')
  let authors = ''
  let title = ''
  let source = ''
  if (marker) {
    const before = clean.slice(0, marker.index).trim()
    const after = clean.slice((marker.index ?? 0) + marker[0].length).replace(/^\s*[.。]\s*/, '').trim()
    const firstDot = before.search(/[.。]/)
    if (firstDot >= 0) {
      authors = before.slice(0, firstDot).trim()
      title = before.slice(firstDot + 1).trim()
    } else title = before
    if (yearMatch && yearMatch.index !== undefined) source = after.slice(0, Math.max(0, yearMatch.index - (marker.index ?? 0) - marker[0].length)).replace(/[,，;；\s]+$/, '').trim()
    else source = after.split(/[.。]/)[0].trim()
  } else {
    const firstDot = clean.search(/[.。]/)
    if (firstDot > 0) authors = clean.slice(0, firstDot).trim()
    if (yearMatch && yearMatch.index !== undefined) {
      const beforeYear = clean.slice(firstDot + 1, yearMatch.index).replace(/[,，;；\s]+$/, '').trim()
      title = beforeYear
    }
  }
  const suffix = yearMatch && yearMatch.index !== undefined ? clean.slice(yearMatch.index + yearMatch[0].length) : ''
  const volumeMatch = suffix.match(/[,，\s]*(\d+)\s*(?:\(([^)]+)\))?\s*[:：,，]?\s*([\d-]+(?:\s*,\s*[\d-]+)?)/)
  return makeRecord({
    kind: marker ? detectKind(marker[0], 'other') : detectKind(clean, 'other'),
    authors,
    title: title.replace(/[.。,，;；]+$/, ''),
    year: yearMatch?.[0] ?? '',
    source,
    volume: volumeMatch?.[1] ?? '',
    issue: volumeMatch?.[2] ?? '',
    pages: volumeMatch?.[3] ?? '',
    doi,
    url,
  }, index, raw)
}

function splitPlainLines(source: string) {
  const trimmed = source.trim()
  if (!trimmed) return []
  const blocks = trimmed.split(/\r?\n(?=\s*(?:\[\s*\d+\s*\]|\d+\s*[.)、])\s*)/)
  if (blocks.length > 1) return blocks.map((line) => line.trim()).filter(Boolean)
  return trimmed.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
}

function normalizeMatch(value: string) {
  return value.toLocaleLowerCase().replace(/[\s.,，。;；:：、()[\]{}<>《》"'“”‘’\-_/\\]+/g, '')
}

function recordKey(record: CitationRecord) {
  const doi = record.doi.toLowerCase().replace(/^https?:\/\/(?:dx\.)?doi\.org\//, '').replace(/^doi:/, '')
  if (doi) return 'doi:' + doi
  const title = normalizeMatch(record.title)
  const author = normalizeMatch(record.authors)
  if (title && author && record.year) return 'text:' + title + '|' + author + '|' + record.year
  return ''
}

function warningsFor(record: CitationRecord) {
  const warnings: string[] = []
  if (!record.authors) warnings.push('缺少作者')
  if (!record.title) warnings.push('题名未能识别')
  if (!record.year) warnings.push('缺少出版年')
  if (record.kind === 'journal' && !record.source) warnings.push('缺少期刊来源')
  if (!record.raw && (!record.authors || !record.title)) warnings.push('字段尚未整理完成')
  return warnings
}

export function reviewCitationRecords(records: CitationRecord[], inputFormat: CitationResult['inputFormat'] = 'text'): CitationResult {
  const firstByKey = new Map<string, string>()
  const reviewed = records.map((record) => ({ ...record, duplicateOf: null as string | null, warnings: [] as string[] }))
  reviewed.forEach((record) => {
    const key = recordKey(record)
    if (key && firstByKey.has(key)) record.duplicateOf = firstByKey.get(key) ?? null
    else if (key) firstByKey.set(key, record.id)
    record.warnings = warningsFor(record)
  })
  const duplicates = reviewed.filter((record) => record.duplicateOf).length
  const warnings = reviewed.flatMap((record, index) => record.warnings.map((warning) => '第 ' + (index + 1) + ' 条：' + warning))
  return { records: reviewed, duplicates, warnings: Array.from(new Set(warnings)), inputFormat }
}

export function createCitationRecord(index: number, kind: CitationKind = 'journal'): CitationRecord {
  const record = makeRecord({ kind, raw: '' }, index, '')
  record.id = 'ref-new-' + Date.now().toString(36) + '-' + Math.floor(Math.random() * 0xffffff).toString(36)
  return record
}

export function parseCitationInput(source: string): CitationResult {
  const text = source.replace(/^\uFEFF/, '').trim()
  if (!text) return reviewCitationRecords([], 'text')
  let records: CitationRecord[] = []
  let inputFormat: CitationResult['inputFormat'] = 'text'
  if (/^\s*TY\s+-/im.test(text)) {
    records = parseRis(text)
    inputFormat = 'ris'
  } else if (/@[\w-]+\s*[({]/.test(text)) {
    records = parseBibtex(text)
    inputFormat = 'bibtex'
  } else if (/[,\t;]/.test(text.split(/\r?\n/)[0] ?? '') && /(?:作者|author|title|题名|year|年份|doi)/i.test(text.split(/\r?\n/)[0] ?? '')) {
    records = parseCsvRecords(text)
    inputFormat = 'csv'
  }
  if (!records.length && inputFormat !== 'text') {
    records = splitPlainLines(text).map(parsePlainLine)
    inputFormat = 'text'
  } else if (inputFormat === 'text') records = splitPlainLines(text).map(parsePlainLine)
  return reviewCitationRecords(records)
}

function safePunctuation(value: string) {
  return value.trim().replace(/[.。;；,，]+$/, '')
}

export function formatCitation(record: CitationRecord, style: CitationStyle) {
  if (style === 'original' || !record.authors || !record.title || !record.year) return record.raw || [record.authors, record.title, record.year, record.source].filter(Boolean).join('. ')
  const authors = safePunctuation(record.authors)
  const title = safePunctuation(record.title)
  const source = safePunctuation(record.source)
  const kind = citationKindOptions.find((option) => option.id === record.kind)?.marker ?? 'Z'
  if (record.kind === 'book') {
    const publication = [record.source, record.year].filter(Boolean).join(', ')
    return authors + '. ' + title + '[M]. ' + publication + (record.pages ? ': ' + record.pages : '') + '.'
  }
  if (record.kind === 'thesis') return authors + '. ' + title + '[D]. ' + [source, record.year].filter(Boolean).join(', ') + '.'
  if (record.kind === 'web') return authors + '. ' + title + '[EB/OL]. ' + [source, record.year].filter(Boolean).join(', ') + (record.url ? ' [' + record.url + ']' : '') + '.'
  const publication = [source, record.year].filter(Boolean).join(', ')
  const issue = record.volume ? record.volume + (record.issue ? '(' + record.issue + ')' : '') : ''
  const tail = [issue, record.pages].filter(Boolean).join(': ')
  return authors + '. ' + title + '[' + kind + ']. ' + publication + (tail ? ', ' + tail : '') + (record.doi ? '. DOI: ' + record.doi : '') + '.'
}

export function formatCitationList(records: CitationRecord[], style: CitationStyle) {
  return records.filter((record) => !record.duplicateOf).map((record, index) => {
    const citation = formatCitation(record, style).replace(/^\s*(?:\[\s*\d+\s*\]|\d+\s*[.)、])\s*/, '')
    return '[' + (index + 1) + '] ' + citation
  }).join('\n')
}

function risTag(tag: string, value: string) {
  return value ? tag + '  - ' + value + '\n' : ''
}

export function exportCitationsRis(records: CitationRecord[]) {
  return records.filter((record) => !record.duplicateOf).map((record) => {
    const type = record.kind === 'journal' ? 'JOUR' : record.kind === 'book' ? 'BOOK' : record.kind === 'thesis' ? 'THES' : record.kind === 'conference' ? 'CPAPER' : record.kind === 'report' ? 'RPRT' : record.kind === 'web' ? 'ELEC' : 'GEN'
    const authors = record.authors.split(/[;；]/).map((value) => risTag('AU', value.trim())).join('')
    return 'TY  - ' + type + '\n' + authors + risTag('TI', record.title) + risTag('PY', record.year) + risTag('JO', record.source) + risTag('VL', record.volume) + risTag('IS', record.issue) + risTag('SP', record.pages) + risTag('DO', record.doi) + risTag('UR', record.url) + 'ER  -\n'
  }).join('\n')
}

function escapeBib(value: string) {
  return value.replace(/([%&#])/g, '\\$1').replace(/[{}]/g, '')
}

export function exportCitationsBibtex(records: CitationRecord[]) {
  return records.filter((record) => !record.duplicateOf).map((record, index) => {
    const kind = record.kind === 'journal' ? 'article' : record.kind === 'book' ? 'book' : record.kind === 'thesis' ? 'thesis' : record.kind === 'conference' ? 'inproceedings' : record.kind === 'report' ? 'techreport' : 'misc'
    const authorKey = (record.authors.split(/[;；,，]/)[0] ?? 'reference').replace(/[^\p{L}\p{N}]/gu, '') || 'reference'
    const key = authorKey + (record.year || 'nd') + (index + 1)
    const fields: Array<[string, string]> = [
      ['author', record.authors.replace(/\s*;\s*/g, ' and ')], ['title', record.title], ['year', record.year],
      [record.kind === 'book' ? 'publisher' : record.kind === 'conference' ? 'booktitle' : 'journal', record.source],
      ['volume', record.volume], ['number', record.issue], ['pages', record.pages], ['doi', record.doi], ['url', record.url],
    ]
    return '@' + kind + '{' + key + ',\n' + fields.filter(([, value]) => value).map(([field, value]) => '  ' + field + ' = {' + escapeBib(value) + '}').join(',\n') + '\n}'
  }).join('\n\n')
}

export function exportCitationsCsv(records: CitationRecord[]) {
  const quote = (value: string) => /[",\r\n]/.test(value) ? '"' + value.replace(/"/g, '""') + '"' : value
  const header = ['type', 'authors', 'title', 'year', 'source', 'volume', 'issue', 'pages', 'doi', 'url']
  const rows = records.filter((record) => !record.duplicateOf).map((record) => [record.kind, record.authors, record.title, record.year, record.source, record.volume, record.issue, record.pages, record.doi, record.url])
  return '\uFEFF' + [header, ...rows].map((row) => row.map(quote).join(',')).join('\r\n')
}
