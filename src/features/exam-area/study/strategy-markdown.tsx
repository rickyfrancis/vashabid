import type { ReactNode } from 'react'

/** `**bold**` and `*italic*`; every other character is text, so nothing in the body becomes markup or a link. */
function inline(text: string): ReactNode[] {
  return text.split(/(\*\*.+?\*\*|\*[^*\s][^*]*\*)/g).map((part, index) => {
    if (index % 2 === 0) return part
    return part.startsWith('**') ? <strong key={index}>{part.slice(2, -2)}</strong> : <em key={index}>{part.slice(1, -1)}</em>
  })
}

/**
 * The limited Markdown of a strategy page (#193, #195): `##` headings (level 2, under the page's own title),
 * paragraphs, bold, italic and bulleted or numbered lists. A first heading that says the title again is left out.
 */
export function StrategyMarkdown({ body, title }: { body: string; title?: string }) {
  const blocks = body.trim().split(/\n{2,}/)
  if (title && blocks[0].replace(/^#+\s+/, '').trim() === title) blocks.shift()
  return (
    <div className="study-prose">
      {blocks.map((block, index) => {
        const lines = block.split('\n')
        const heading = /^##?\s+(.*)$/.exec(lines[0])
        if (heading && lines.length === 1) return <h2 key={index}>{inline(heading[1])}</h2>
        if (lines.every((line) => /^-\s+/.test(line))) {
          return <ul key={index}>{lines.map((line, at) => <li key={at}>{inline(line.replace(/^-\s+/, ''))}</li>)}</ul>
        }
        if (lines.every((line) => /^\d+\.\s+/.test(line))) {
          return <ol key={index}>{lines.map((line, at) => <li key={at}>{inline(line.replace(/^\d+\.\s+/, ''))}</li>)}</ol>
        }
        return <p key={index}>{inline(lines.join(' '))}</p>
      })}
    </div>
  )
}
