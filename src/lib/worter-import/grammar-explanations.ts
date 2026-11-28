import {
  convertMarkdownToLexical,
  editorConfigFactory,
} from '@payloadcms/richtext-lexical'
import type { SanitizedConfig } from 'payload'

import {
  grammarExplanationRichTextFeatures,
  richTextParagraphs,
  type RichTextValue,
} from '@/lib/payload/fields/rich-text'

/**
 * The grammar explanation editor's features, sanitised without a Payload
 * config: prepare runs without Payload. Markdown has no internal links, so
 * the link feature needs no collections here.
 */
const editorConfig = await editorConfigFactory.fromFeatures({
  config: { collections: [], globals: [] } as unknown as SanitizedConfig,
  features: grammarExplanationRichTextFeatures([]),
})

interface Node {
  children?: Node[]
  text?: string
  type: string
}

const DELIMITER_ROW = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/

/** A table row with no text in any cell (`| | |`), which the converter leaves out. */
function isEmptyRow(line: string): boolean {
  return line.replace(/[|\s]/g, '') === ''
}

/**
 * Rows with text of each GFM table in the Markdown (header and body rows; an
 * empty header row is left out by the converter and loses nothing).
 */
function markdownTableRows(markdown: string): number[] {
  const lines = markdown.split('\n')
  const tables: number[] = []
  for (let index = 1; index < lines.length; index += 1) {
    if (!lines[index - 1].includes('|') || !DELIMITER_ROW.test(lines[index]) || !lines[index].includes('-')) {
      continue
    }
    let end = index + 1
    while (end < lines.length && lines[end].trim() !== '' && lines[end].includes('|')) end += 1
    const rows = [lines[index - 1], ...lines.slice(index + 1, end)]
    tables.push(rows.filter((row) => !isEmptyRow(row)).length)
    index = end
  }
  return tables
}

function richTextTableRows(nodes: Node[], into: number[] = []): number[] {
  for (const node of nodes) {
    if (node.type === 'table') into.push((node.children ?? []).filter((row) => row.type === 'tablerow').length)
    else richTextTableRows(node.children ?? [], into)
  }
  return into
}

/** The text of each block (paragraph, heading, list item, table cell). */
function blockTexts(nodes: Node[], into: string[] = []): string[] {
  for (const node of nodes) {
    const children = node.children ?? []
    if (children.some((child) => child.type === 'text' || child.type === 'linebreak')) {
      into.push(children.map((child) => child.text ?? (child.type === 'linebreak' ? '\n' : '')).join(''))
    }
    blockTexts(children.filter((child) => child.children), into)
  }
  return into
}

/** Markdown the converter left as text: emphasis that never closed, unsupported blocks. */
const LEFT_AS_TEXT = /\*\*|__|!\[|^\s*(#{1,6}\s|>\s|```)/m

function excerpt(text: string, at: number): string {
  const start = Math.max(0, at - 14)
  const end = Math.min(text.length, at + 31)
  return `${start > 0 ? '…' : ''}${text.slice(start, end).trim()}${end < text.length ? '…' : ''}`
}

function describeTables(rows: number[]): string {
  return `${rows.length} ${rows.length === 1 ? 'table' : 'tables'}${rows.length > 0 ? ` (${rows.join(', ')} rows)` : ''}`
}

/** What did not convert cleanly from the Markdown into the rich text. */
function conversionProblems(markdown: string, explanation: RichTextValue): string[] {
  const nodes = explanation.root.children as unknown as Node[]
  const problems: string[] = []
  const expected = markdownTableRows(markdown)
  const converted = richTextTableRows(nodes)
  if (expected.join() !== converted.join()) {
    problems.push(`the Markdown has ${describeTables(expected)}, the rich text ${describeTables(converted)}`)
  }
  for (const text of blockTexts(nodes)) {
    const match = LEFT_AS_TEXT.exec(text)
    if (match) {
      problems.push(`Markdown left as text: "${excerpt(text, match.index + match[0].search(/\S/))}"`)
      break
    }
  }
  return problems
}

export interface ConvertedExplanation {
  explanation: RichTextValue
  /** What did not convert cleanly; empty when it did. */
  problems: string[]
}

/**
 * Wörter's Markdown → Lexical rich text with tables. The value goes through
 * JSON so it is exactly what a bundle file or the database gives back.
 */
export function convertExplanation(markdown: string): ConvertedExplanation {
  try {
    const state = convertMarkdownToLexical({ editorConfig, markdown })
    const explanation = JSON.parse(JSON.stringify(state)) as RichTextValue
    return { explanation, problems: conversionProblems(markdown, explanation) }
  } catch (error) {
    // Kept as plain paragraphs, never dropped; the run lists it.
    return {
      explanation: richTextParagraphs(...markdown.split(/\n{2,}/).filter((part) => part.trim())),
      problems: [`could not be converted (${error instanceof Error ? error.message : String(error)}), kept as plain text`],
    }
  }
}
