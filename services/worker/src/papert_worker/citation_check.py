from __future__ import annotations

import io
import re
import unicodedata
import zipfile
from typing import Any
from xml.etree import ElementTree


MAX_DOCX_BYTES = 10 * 1024 * 1024
MAX_DOCUMENT_XML_BYTES = 40 * 1024 * 1024
MAX_EXPANDED_DOCX_BYTES = 80 * 1024 * 1024
MAX_DOCX_ENTRIES = 3000

W_NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
REFERENCE_HEADING = re.compile(r"^(?:主要)?(?:参考文献|引用文献|参考资料|bibliography|references)(?:\s*[:：].*)?$", re.I)
REFERENCE_ENTRY = re.compile(r"^\s*[\[［【]?\s*(\d{1,3})\s*[\]］】.)、．]\s*(\S.*)$")
INLINE_CITATION = re.compile(r"[\[［【]\s*(\d+(?:\s*[-–—]\s*\d+)?(?:\s*[,，、]\s*\d+(?:\s*[-–—]\s*\d+)?)*)\s*[\]］】]")


class CitationCheckError(ValueError):
    def __init__(self, message: str, status: int = 400) -> None:
        super().__init__(message)
        self.status = status


def extract_docx_paragraphs(filename: str, content: bytes) -> list[str]:
    if not filename.lower().endswith(".docx"):
        raise CitationCheckError("请上传 .docx 格式的 Word 文档。")
    if not content:
        raise CitationCheckError("上传文件为空。")
    if len(content) > MAX_DOCX_BYTES:
        raise CitationCheckError("DOCX 文件超过 10 MB，请先压缩或拆分文档。", 413)

    try:
        with zipfile.ZipFile(io.BytesIO(content)) as archive:
            entries = archive.infolist()
            if len(entries) > MAX_DOCX_ENTRIES:
                raise CitationCheckError("DOCX 内部文件数量异常，已停止解析。")
            expanded_size = sum(entry.file_size for entry in entries)
            if expanded_size > MAX_EXPANDED_DOCX_BYTES:
                raise CitationCheckError("DOCX 解压后的内容过大，已停止解析。", 413)
            names = {entry.filename for entry in entries}
            if "word/vbaProject.bin" in names:
                raise CitationCheckError("不支持包含宏的 Word 文档。")
            if "word/document.xml" not in names:
                raise CitationCheckError("文件不是有效的 DOCX 文档。")
            document_entry = archive.getinfo("word/document.xml")
            if document_entry.file_size > MAX_DOCUMENT_XML_BYTES:
                raise CitationCheckError("DOCX 正文内容过大，已停止解析。", 413)
            xml_content = archive.read(document_entry)
    except zipfile.BadZipFile as error:
        raise CitationCheckError("文件不是有效的 DOCX 文档。") from error

    try:
        root = ElementTree.fromstring(xml_content)
    except ElementTree.ParseError as error:
        raise CitationCheckError("DOCX 正文结构无法读取，请在 Word 或 WPS 中另存为 .docx 后重试。") from error

    paragraphs: list[str] = []
    for paragraph in root.iter(f"{{{W_NS}}}p"):
        pieces: list[str] = []
        for element in paragraph.iter():
            if element.tag == f"{{{W_NS}}}t":
                pieces.append(element.text or "")
            elif element.tag == f"{{{W_NS}}}tab":
                pieces.append("\t")
            elif element.tag in {f"{{{W_NS}}}br", f"{{{W_NS}}}cr"}:
                pieces.append("\n")
        paragraphs.append("".join(pieces).strip())
    if not paragraphs:
        raise CitationCheckError("文档中没有可读取的正文段落。")
    return paragraphs


def _normalize_heading(value: str) -> str:
    return re.sub(r"[\s　]+", "", value.strip()).rstrip("：:。．.")


def _parse_citation_numbers(group: str) -> list[int]:
    numbers: list[int] = []
    for part in re.split(r"[,，、]", group):
        range_match = re.fullmatch(r"(\d+)\s*[-–—]\s*(\d+)", part.strip())
        if range_match:
            start, end = int(range_match.group(1)), int(range_match.group(2))
            if end >= start and end - start <= 100:
                numbers.extend(range(start, end + 1))
            continue
        try:
            number = int(part.strip())
        except ValueError:
            continue
        if 0 < number <= 999:
            numbers.append(number)
    return numbers


def _normalize_reference(value: str) -> str:
    value = re.sub(r"^\s*[\[［【]?\s*\d{1,3}\s*[\]］】.)、．]\s*", "", value)
    value = re.sub(r"https?://doi\.org/|doi\s*:\s*", "", value, flags=re.I)
    return "".join(char.lower() for char in value if not char.isspace() and unicodedata.category(char)[0] not in {"P", "S"})


def analyze_citation_paragraphs(paragraphs: list[str], source_name: str) -> dict[str, Any]:
    reference_heading_index = -1
    for index, paragraph in enumerate(paragraphs):
        if REFERENCE_HEADING.fullmatch(_normalize_heading(paragraph)):
            reference_heading_index = index

    body_paragraphs = paragraphs[:reference_heading_index] if reference_heading_index >= 0 else paragraphs
    reference_paragraphs = paragraphs[reference_heading_index + 1 :] if reference_heading_index >= 0 else []
    citations: dict[int, list[int]] = {}
    citation_excerpts: dict[int, str] = {}
    citation_occurrences = 0
    for paragraph_index, paragraph in enumerate(body_paragraphs, start=1):
        for match in INLINE_CITATION.finditer(paragraph):
            numbers = _parse_citation_numbers(match.group(1))
            if not numbers:
                continue
            citation_occurrences += 1
            for number in numbers:
                locations = citations.setdefault(number, [])
                if len(locations) < 5:
                    locations.append(paragraph_index)
                citation_excerpts.setdefault(number, paragraph.strip()[:180])

    references: list[dict[str, Any]] = []
    if reference_heading_index >= 0:
        for offset, paragraph in enumerate(reference_paragraphs, start=reference_heading_index + 2):
            match = REFERENCE_ENTRY.match(paragraph)
            if match and int(match.group(1)) > 0:
                references.append({"number": int(match.group(1)), "paragraph": offset, "raw": match.group(2).strip()})

    issues: list[dict[str, Any]] = []
    cited_numbers = sorted(citations)
    reference_numbers = sorted({reference["number"] for reference in references})
    reference_number_set = set(reference_numbers)
    cited_number_set = set(cited_numbers)

    if reference_heading_index < 0:
        issues.append({
            "code": "reference_section_not_found", "severity": "warning",
            "message": "未识别到“参考文献”标题，无法核对正文编号与文末条目。请确认标题，或粘贴包含该标题的全文。",
        })
    elif not references:
        issues.append({
            "code": "reference_entries_not_found", "severity": "warning",
            "paragraph": reference_heading_index + 1,
            "message": "识别到参考文献标题，但没有找到形如 [1]、1. 或 1、 的编号条目。当前仅统计到正文引用编号，未判定其缺项。",
        })
    else:
        for number in cited_numbers:
            if number not in reference_number_set:
                issues.append({
                    "code": "citation_without_reference", "severity": "error",
                    "referenceNumber": number, "paragraph": citations[number][0],
                    "message": f"正文引用了 [{number}]，但文末没有找到对应的 [{number}] 条目。",
                    "excerpt": citation_excerpts[number],
                })

        for reference in references:
            if reference["number"] not in cited_number_set:
                issues.append({
                    "code": "reference_not_cited", "severity": "info",
                    "referenceNumber": reference["number"], "paragraph": reference["paragraph"],
                    "message": f"文末第 {reference['number']} 条未在正文中检测到引用。请确认是否应保留。",
                    "excerpt": reference["raw"][:180],
                })

        grouped: dict[int, list[dict[str, Any]]] = {}
        for reference in references:
            grouped.setdefault(reference["number"], []).append(reference)
        for number, entries in grouped.items():
            if len(entries) < 2:
                continue
            for entry in entries[1:]:
                issues.append({
                    "code": "duplicate_reference_number", "severity": "error",
                    "referenceNumber": number, "paragraph": entry["paragraph"],
                    "relatedParagraph": entries[0]["paragraph"],
                    "message": f"文末编号 [{number}] 出现了 {len(entries)} 次，请确认编号是否重复。",
                    "excerpt": entry["raw"][:180],
                })

        if reference_numbers:
            for number in range(1, max(reference_numbers) + 1):
                if number not in reference_number_set:
                    issues.append({"code": "reference_number_gap", "severity": "warning", "referenceNumber": number, "message": f"文末编号缺少 [{number}]。"})

        first_by_content: dict[str, dict[str, Any]] = {}
        for reference in references:
            normalized = _normalize_reference(reference["raw"])
            if not normalized:
                continue
            previous = first_by_content.get(normalized)
            if previous:
                issues.append({
                    "code": "possible_duplicate_reference", "severity": "warning",
                    "referenceNumber": reference["number"], "paragraph": reference["paragraph"],
                    "relatedParagraph": previous["paragraph"],
                    "message": f"文末第 {reference['number']} 条与第 {previous['number']} 条内容完全相同，可能是重复记录。",
                    "excerpt": reference["raw"][:180],
                })
            else:
                first_by_content[normalized] = reference

    if citation_occurrences == 0:
        issues.append({
            "code": "no_numeric_citations", "severity": "info",
            "message": "正文中没有识别到方括号数字引用；本次只支持顺序编码制，如 [1]、[1,3]、[2–4]。",
        })

    return {
        "sourceName": source_name,
        "paragraphCount": len(paragraphs),
        "referenceSectionFound": reference_heading_index >= 0,
        "detectedStyle": "numeric-bracket" if citation_occurrences else "unknown",
        "citationOccurrences": citation_occurrences,
        "citedNumbers": cited_numbers,
        "referenceEntryCount": len(references),
        "referenceNumbers": reference_numbers,
        "issues": issues,
    }


def check_docx(filename: str, content: bytes) -> dict[str, Any]:
    paragraphs = extract_docx_paragraphs(filename, content)
    return analyze_citation_paragraphs(paragraphs, filename)
