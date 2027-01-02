/**
 * The two shapes a strategy page may use beyond headings, paragraphs and lists (#282): what the checker accepts and
 * the page shows is read by the same rules.
 */

/** `## + Title`: a section that stays folded. The title is the first group; none, or only spaces, is no title. */
export const foldedHeading = /^## \+(?:\s+(.*?))?\s*$/

/** A line of a table starts with a pipe. */
export const isTableLine = (line: string) => line.startsWith('|')

/** The cells of a table's line, without the outer pipes; null where the line does not end with one. */
export function tableCells(line: string): null | string[] {
  const row = line.trimEnd()
  if (row.length < 2 || !row.startsWith('|') || !row.endsWith('|')) return null
  return row.slice(1, -1).split('|').map((cell) => cell.trim())
}

/** The line of dashes under a header row. Alignment colons are allowed and mean nothing. */
export const isTableRule = (cells: readonly string[]) => cells.every((cell) => /^:?-+:?$/.test(cell))
