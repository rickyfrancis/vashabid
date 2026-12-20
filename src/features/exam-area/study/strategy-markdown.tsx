import type { ReactNode } from 'react'

/** `**bold**` only; every other character is text, so nothing in the body becomes markup or a link. */
function inline(text: string): ReactNode[] {
  return text.split(/\*\*(.+?)\*\*/g).map((part, index) => (index % 2 === 1 ? <strong key={index}>{part}</strong> : part))
}

/**
 * The limited Markdown of a strategy page (#195): headings (`#` is a level 2 heading under the page's own title),
 * paragraphs, bold, and bulleted or numbered lists.
 */
export function StrategyMarkdown({ body }: { body: string }) {
  const blocks = body.trim().split(/\n{2,}/)
  return (
    <div className="study-prose">
      {blocks.map((block, index) => {
        const lines = block.split('\n')
        const heading = /^(#{1,3})\s+(.*)$/.exec(lines[0])
        if (heading && lines.length === 1) {
          const Tag = (['h2', 'h3', 'h4'] as const)[heading[1].length - 1]
          return <Tag key={index}>{inline(heading[2])}</Tag>
        }
        if (lines.every((line) => /^[-*]\s+/.test(line))) {
          return <ul key={index}>{lines.map((line, at) => <li key={at}>{inline(line.replace(/^[-*]\s+/, ''))}</li>)}</ul>
        }
        if (lines.every((line) => /^\d+\.\s+/.test(line))) {
          return <ol key={index}>{lines.map((line, at) => <li key={at}>{inline(line.replace(/^\d+\.\s+/, ''))}</li>)}</ol>
        }
        return <p key={index}>{inline(lines.join(' '))}</p>
      })}
    </div>
  )
}
