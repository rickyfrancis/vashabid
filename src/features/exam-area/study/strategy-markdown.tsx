import type { ReactNode } from 'react'

/** `**bold**` and `*italic*`; every other character is text, so nothing in the body becomes markup or a link. */
function inline(text: string): ReactNode[] {
  return text.split(/(\*\*.+?\*\*|\*[^*\s][^*]*\*)/g).map((part, index) => {
    if (index % 2 === 0) return part
    return part.startsWith('**') ? <strong key={index}>{part.slice(2, -2)}</strong> : <em key={index}>{part.slice(1, -1)}</em>
  })
}

type Block = { items: string[]; kind: 'ol' | 'ul' } | { kind: 'h2' | 'p'; text: string }

/** Line by line: a heading is its own block, a list marker starts a list, an indented line goes on with the item or the paragraph. */
function blocksOf(body: string): Block[] {
  const blocks: Block[] = []
  const last = () => blocks[blocks.length - 1]
  for (const line of body.trim().split('\n')) {
    const heading = /^##?\s+(.*)$/.exec(line)
    const bullet = /^-\s+(.*)$/.exec(line)
    const numbered = /^\d+\.\s+(.*)$/.exec(line)
    const tail = last()
    if (line.trim() === '') blocks.push({ kind: 'p', text: '' })
    else if (heading) blocks.push({ kind: 'h2', text: heading[1] })
    else if (bullet || numbered) {
      const kind = bullet ? 'ul' : 'ol'
      const text = (bullet ?? numbered)![1]
      if (tail && 'items' in tail && tail.kind === kind) tail.items.push(text)
      else blocks.push({ items: [text], kind })
    } else if (/^\s+\S/.test(line) && tail && 'items' in tail) tail.items[tail.items.length - 1] += ` ${line.trim()}`
    else if (tail && tail.kind === 'p' && 'text' in tail && tail.text !== '') tail.text += ` ${line.trim()}`
    else if (tail && tail.kind === 'p' && 'text' in tail && tail.text === '') tail.text = line.trim()
    else blocks.push({ kind: 'p', text: line.trim() })
  }
  return blocks.filter((block) => !('text' in block) || block.text !== '')
}

/**
 * The limited Markdown of a strategy page (#193, #195): `##` headings (level 2, under the page's own title),
 * paragraphs, bold, italic and bulleted or numbered lists. A first heading that says the title again is left out.
 */
export function StrategyMarkdown({ body, title }: { body: string; title?: string }) {
  const blocks = blocksOf(body)
  if (title && blocks[0]?.kind === 'h2' && 'text' in blocks[0] && blocks[0].text.trim() === title) blocks.shift()
  return (
    <div className="study-prose">
      {blocks.map((block, index) => {
        if ('items' in block) {
          const Tag = block.kind
          return <Tag key={index}>{block.items.map((item, at) => <li key={at}>{inline(item)}</li>)}</Tag>
        }
        return block.kind === 'h2' ? <h2 key={index}>{inline(block.text)}</h2> : <p key={index}>{inline(block.text)}</p>
      })}
    </div>
  )
}
