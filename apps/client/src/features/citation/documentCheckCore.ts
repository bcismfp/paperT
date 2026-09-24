export type CitationIssueSeverity = 'error' | 'warning' | 'info'

export type CitationIssue = {
  code: string
  severity: CitationIssueSeverity
  message: string
  paragraph?: number
  referenceNumber?: number
  relatedParagraph?: number
  excerpt?: string
}

export type CitationDocumentCheck = {
  sourceName?: string
  paragraphCount: number
  referenceSectionFound: boolean
  detectedStyle: 'numeric-bracket' | 'unknown'
  citationOccurrences: number
  citedNumbers: number[]
  referenceEntryCount: number
  referenceNumbers: number[]
  issues: CitationIssue[]
}

type ReferenceEntry = {
  number: number
  paragraph: number
  raw: string
}

const referenceHeadingPattern = /^(?:主要)?(?:参考文献|引用文献|参考资料|bibliography|references)(?:\s*[:：].*)?$/i
const referenceEntryPattern = /^\s*[\[［【]?\s*(\d{1,3})\s*[\]］】.)、．]\s*(\S.*)$/
const inlineCitationPattern = /[\[［【]\s*(\d+(?:\s*[-–—]\s*\d+)?(?:\s*[,，、]\s*\d+(?:\s*[-–—]\s*\d+)?)*)\s*[\]］】]/g

function normalizeHeading(value: string) {
  return value.trim().replace(/[\s　]+/g, '').replace(/[：:。．.]+$/, '')
}

function parseCitationNumbers(group: string) {
  const numbers: number[] = []
  for (const part of group.split(/[,，、]/)) {
    const range = part.trim().match(/^(\d+)\s*[-–—]\s*(\d+)$/)
    if (range) {
      const start = Number(range[1])
      const end = Number(range[2])
      if (end >= start && end - start <= 100) {
        for (let number = start; number <= end; number += 1) numbers.push(number)
      }
      continue
    }
    const number = Number(part.trim())
    if (Number.isInteger(number) && number > 0 && number <= 999) numbers.push(number)
  }
  return numbers
}

function normalizeReference(raw: string) {
  return raw
    .toLowerCase()
    .replace(/^\s*[\[［【]?\s*\d{1,3}\s*[\]］】.)、．]\s*/, '')
    .replace(/https?:\/\/doi\.org\//g, '')
    .replace(/doi\s*:\s*/g, '')
    .replace(/[\s　.,，。:：;；!?！？"“”‘’'()（）\[\]{}<>《》【】·、—–\-_/\\]+/g, '')
}

/**
 * Compares numeric bracket citations in the document body with numbered entries
 * after a recognizable references heading. It reports findings only; it never
 * edits source text or renumbers references.
 */
export function checkCitationDocument(source: string, sourceName?: string): CitationDocumentCheck {
  const paragraphs = source.split(/\r?\n/)
  let referenceHeadingIndex = -1
  paragraphs.forEach((paragraph, index) => {
    if (referenceHeadingPattern.test(normalizeHeading(paragraph))) referenceHeadingIndex = index
  })

  const bodyParagraphs = referenceHeadingIndex >= 0 ? paragraphs.slice(0, referenceHeadingIndex) : paragraphs
  const referenceParagraphs = referenceHeadingIndex >= 0 ? paragraphs.slice(referenceHeadingIndex + 1) : []
  const citations = new Map<number, number[]>()
  const citationExcerpts = new Map<number, string>()
  let citationOccurrences = 0

  bodyParagraphs.forEach((paragraph, paragraphIndex) => {
    inlineCitationPattern.lastIndex = 0
    for (const match of paragraph.matchAll(inlineCitationPattern)) {
      const numbers = parseCitationNumbers(match[1])
      if (!numbers.length) continue
      citationOccurrences += 1
      numbers.forEach((number) => {
        const locations = citations.get(number) ?? []
        if (locations.length < 5) locations.push(paragraphIndex + 1)
        citations.set(number, locations)
        if (!citationExcerpts.has(number)) citationExcerpts.set(number, paragraph.trim().slice(0, 180))
      })
    }
  })

  const references: ReferenceEntry[] = []
  if (referenceHeadingIndex >= 0) {
    referenceParagraphs.forEach((paragraph, index) => {
      const match = paragraph.match(referenceEntryPattern)
      if (!match || Number(match[1]) < 1) return
      references.push({ number: Number(match[1]), paragraph: referenceHeadingIndex + index + 2, raw: match[2].trim() })
    })
  }

  const issues: CitationIssue[] = []
  const citedNumbers = Array.from(citations.keys()).sort((a, b) => a - b)
  const referenceNumbers = Array.from(new Set(references.map((reference) => reference.number))).sort((a, b) => a - b)
  const referenceNumberSet = new Set(referenceNumbers)
  const citedNumberSet = new Set(citedNumbers)

  if (referenceHeadingIndex < 0) {
    issues.push({ code: 'reference_section_not_found', severity: 'warning', message: '未识别到“参考文献”标题，无法核对正文编号与文末条目。请确认标题，或粘贴包含该标题的全文。' })
  } else if (!references.length) {
    issues.push({ code: 'reference_entries_not_found', severity: 'warning', paragraph: referenceHeadingIndex + 1, message: '识别到参考文献标题，但没有找到形如 [1]、1. 或 1、 的编号条目。当前仅统计到正文引用编号，未判定其缺项。' })
  } else {
    citedNumbers.filter((number) => !referenceNumberSet.has(number)).forEach((number) => {
      issues.push({
        code: 'citation_without_reference', severity: 'error', referenceNumber: number,
        paragraph: citations.get(number)?.[0],
        message: `正文引用了 [${number}]，但文末没有找到对应的 [${number}] 条目。`,
        excerpt: citationExcerpts.get(number),
      })
    })

    references.filter((reference) => !citedNumberSet.has(reference.number)).forEach((reference) => {
      issues.push({
        code: 'reference_not_cited', severity: 'info', referenceNumber: reference.number,
        paragraph: reference.paragraph,
        message: `文末第 ${reference.number} 条未在正文中检测到引用。请确认是否应保留。`,
        excerpt: reference.raw.slice(0, 180),
      })
    })

    const groupedReferences = new Map<number, ReferenceEntry[]>()
    references.forEach((reference) => groupedReferences.set(reference.number, [...(groupedReferences.get(reference.number) ?? []), reference]))
    groupedReferences.forEach((entries, number) => {
      if (entries.length < 2) return
      entries.slice(1).forEach((entry) => issues.push({
        code: 'duplicate_reference_number', severity: 'error', referenceNumber: number,
        paragraph: entry.paragraph, relatedParagraph: entries[0].paragraph,
        message: `文末编号 [${number}] 出现了 ${entries.length} 次，请确认编号是否重复。`,
        excerpt: entry.raw.slice(0, 180),
      }))
    })

    const maximum = Math.max(...referenceNumbers)
    for (let number = 1; number <= maximum; number += 1) {
      if (!referenceNumberSet.has(number)) issues.push({
        code: 'reference_number_gap', severity: 'warning', referenceNumber: number,
        message: `文末编号缺少 [${number}]。`,
      })
    }

    const firstReferenceByContent = new Map<string, ReferenceEntry>()
    references.forEach((reference) => {
      const normalized = normalizeReference(reference.raw)
      if (!normalized) return
      const previous = firstReferenceByContent.get(normalized)
      if (previous) issues.push({
        code: 'possible_duplicate_reference', severity: 'warning', referenceNumber: reference.number,
        paragraph: reference.paragraph, relatedParagraph: previous.paragraph,
        message: `文末第 ${reference.number} 条与第 ${previous.number} 条内容完全相同，可能是重复记录。`,
        excerpt: reference.raw.slice(0, 180),
      })
      else firstReferenceByContent.set(normalized, reference)
    })
  }

  if (!citationOccurrences) issues.push({ code: 'no_numeric_citations', severity: 'info', message: '正文中没有识别到方括号数字引用；本次只支持顺序编码制，如 [1]、[1,3]、[2–4]。' })

  return {
    ...(sourceName ? { sourceName } : {}),
    paragraphCount: paragraphs.length,
    referenceSectionFound: referenceHeadingIndex >= 0,
    detectedStyle: citationOccurrences ? 'numeric-bracket' : 'unknown',
    citationOccurrences,
    citedNumbers,
    referenceEntryCount: references.length,
    referenceNumbers,
    issues,
  }
}
