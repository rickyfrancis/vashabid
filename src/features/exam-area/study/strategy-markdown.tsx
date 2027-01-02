import { ChevronDown } from 'lucide-react'
import { useId, type ReactNode } from 'react'

import { ScrollRegion } from '@/components/ui/scroll-region'
import { foldedHeading, isTableLine, tableCells } from '@/features/exam/strategy-markdown'

/** `**bold**`, `*italic*` and `***both***`; every other character is text, so nothing in the body becomes markup or a link. */
function inline(text: string, italic: 'de' | undefined): ReactNode[] {
  return text.split(/(\*\*\*[^*\s][^*]*\*\*\*|\*\*.+?\*\*|\*[^*\s][^*]*\*)/g).map((part, index) => {
    if (index % 2 === 0) return part
    if (part.startsWith('***')) return <em key={index} lang={italic}><strong>{part.slice(3, -3)}</strong></em>
    return part.startsWith('**') ? <strong key={index}>{part.slice(2, -2)}</strong> : <em key={index} lang={italic}>{part.slice(1, -1)}</em>
  })
}

type Block =
  | { blocks: Block[]; kind: 'fold'; title: string }
  | { header: string[]; kind: 'table'; rows: string[][] }
  | { items: string[]; kind: 'ol' | 'ul' }
  | { kind: 'h2' | 'p'; text: string }

/**
 * Line by line: a heading is its own block, a list marker starts a list, an indented line goes on with the item or the
 * paragraph, and lines that start with a pipe are a table. What follows a folded heading, up to the next heading, is
 * inside it.
 */
function blocksOf(body: string): Block[] {
  const top: Block[] = []
  let blocks = top
  const lines = body.trim().split('\n')
  for (let at = 0; at < lines.length; at += 1) {
    const line = lines[at]
    const folded = foldedHeading.exec(line)
    const heading = /^##?\s+(.*)$/.exec(line)
    const bullet = /^-\s+(.*)$/.exec(line)
    const numbered = /^\d+\.\s+(.*)$/.exec(line)
    const tail = blocks[blocks.length - 1]
    if (folded?.[1]) {
      const fold: Block = { blocks: [], kind: 'fold', title: folded[1] }
      top.push(fold)
      blocks = fold.blocks
    } else if (heading) {
      blocks = top
      blocks.push({ kind: 'h2', text: heading[1] })
    } else if (isTableLine(line)) {
      let end = at + 1
      while (end < lines.length && isTableLine(lines[end])) end += 1
      // The second line is the line of dashes.
      const [header, , ...rows] = lines.slice(at, end).map((row) => tableCells(row) ?? [row])
      blocks.push({ header, kind: 'table', rows })
      at = end - 1
    } else if (line.trim() === '') blocks.push({ kind: 'p', text: '' })
    else if (bullet || numbered) {
      const kind = bullet ? 'ul' : 'ol'
      const text = (bullet ?? numbered)![1]
      if (tail && 'items' in tail && tail.kind === kind) tail.items.push(text)
      else blocks.push({ items: [text], kind })
    } else if (/^\s+\S/.test(line) && tail && 'items' in tail) tail.items[tail.items.length - 1] += ` ${line.trim()}`
    else if (tail && tail.kind === 'p' && tail.text !== '') tail.text += ` ${line.trim()}`
    else if (tail && tail.kind === 'p') tail.text = line.trim()
    else blocks.push({ kind: 'p', text: line.trim() })
  }
  const filled = (list: Block[]): Block[] =>
    list.filter((block) => !('text' in block) || block.text !== '').map((block) => (block.kind === 'fold' ? { ...block, blocks: filled(block.blocks) } : block))
  return filled(top)
}

/**
 * The limited Markdown of a strategy page (#193, #195, #282): `##` headings (level 2, under the page's own title),
 * folded sections, paragraphs, bold, italic, bulleted or numbered lists and tables. A first heading that says the title
 * again is left out. In an English page (`language`) italic text is German.
 */
export function StrategyMarkdown({ body, language, title }: { body: string; language?: 'de' | 'en'; title?: string }) {
  const id = useId()
  const italic = language === 'en' ? 'de' : undefined
  const blocks = blocksOf(body)
  if (title && blocks[0]?.kind === 'h2' && blocks[0].text.trim() === title) blocks.shift()

  const shown = (list: Block[], path: string): ReactNode =>
    list.map((block, index) => {
      const key = `${path}-${index}`
      if (block.kind === 'fold') {
        return (
          <details className="study-fold" key={key}>
            <summary><span>{inline(block.title, italic)}</span><ChevronDown aria-hidden="true" className="ds-icon" /></summary>
            <div className="study-fold-body">{shown(block.blocks, key)}</div>
          </details>
        )
      }
      if (block.kind === 'table') {
        // The columns name the table, and the box around it where that scrolls.
        const columns = block.header.map((_cell, column) => `${key}-${column}`)
        return (
          <ScrollRegion key={key} labelledBy={columns.join(' ')}>
            <table aria-labelledby={columns.join(' ')} className="study-table">
              <thead><tr>{block.header.map((cell, column) => <th id={columns[column]} key={column} scope="col">{inline(cell, italic)}</th>)}</tr></thead>
              <tbody>
                {block.rows.map((row, at) => <tr key={at}>{row.map((cell, column) => <td key={column}>{inline(cell, italic)}</td>)}</tr>)}
              </tbody>
            </table>
          </ScrollRegion>
        )
      }
      if ('items' in block) {
        const Tag = block.kind
        return <Tag key={key}>{block.items.map((item, at) => <li key={at}>{inline(item, italic)}</li>)}</Tag>
      }
      return block.kind === 'h2' ? <h2 key={key}>{inline(block.text, italic)}</h2> : <p key={key}>{inline(block.text, italic)}</p>
    })

  return <div className="study-prose">{shown(blocks, id)}</div>
}
