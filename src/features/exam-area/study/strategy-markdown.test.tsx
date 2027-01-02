import { describe, expect, test } from 'vitest'

import { fireEvent, render, screen, within } from '@/test/render'
import { StrategyMarkdown } from './strategy-markdown'

describe('the strategy page text (#195)', () => {
  test('shows headings, paragraphs, bold text and lists, and nothing else', () => {
    render(<StrategyMarkdown body={'## Plan\n\nWrite **one letter**.\n\n- Greet\n- Close\n\n1. First\n2. Second\n\n<script>x</script> [a](http://x)'} />)
    expect(screen.getByRole('heading', { level: 2, name: 'Plan' })).toBeVisible()
    expect(screen.getByText('one letter').tagName).toBe('STRONG')
    expect(screen.getAllByRole('list')).toHaveLength(2)
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual(['Greet', 'Close', 'First', 'Second'])
    expect(document.querySelector('script, a')).toBeNull()
    expect(screen.getByText(/<script>x<\/script>/)).toBeVisible()
  })

  test('shows italic text, and leaves out a first heading that repeats the page title', () => {
    render(<StrategyMarkdown body={'## How it works\n\nUse *Sie*, not **du**.\n\n## How it works'} title="How it works" />)
    expect(screen.getByText('Sie').tagName).toBe('EM')
    expect(screen.getAllByRole('heading', { name: 'How it works' })).toHaveLength(1)
  })

  test('a heading is its own block, also straight before or after a line of text', () => {
    render(<StrategyMarkdown body={'## First\nText under it.\nMore text.\n## Second\nLast.'} />)
    expect(screen.getAllByRole('heading', { level: 2 }).map((each) => each.textContent)).toEqual(['First', 'Second'])
    expect(screen.getByText('Text under it. More text.')).toBeVisible()
  })

  test('a list marker starts a list, also straight after a line of text, and an indented line continues the item', () => {
    render(<StrategyMarkdown body={'Rules:\n- one\n  goes on\n- two\nThen:\n1. a\n2. b'} />)
    expect(screen.getByText('Rules:').tagName).toBe('P')
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual(['one goes on', 'two', 'a', 'b'])
    expect(screen.getByText('Then:').tagName).toBe('P')
  })
})

describe('tables, folded sections and German in a strategy page (#282)', () => {
  const table = '## Words\n\n| German | English |\n| --- | :--: |\n| **weil** | *because* |\n| dann |  |'

  test('a table has column headers, its cells keep bold and italic, and it is a named region when it scrolls', () => {
    render(<StrategyMarkdown body={table} />)
    const shown = screen.getByRole('table')
    expect(within(shown).getAllByRole('columnheader').map((cell) => [cell.textContent, cell.getAttribute('scope')])).toEqual([['German', 'col'], ['English', 'col']])
    expect(within(shown).getAllByRole('row').slice(1).map((row) => within(row).getAllByRole('cell').map((cell) => cell.textContent))).toEqual([['weil', 'because'], ['dann', '']])
    expect(within(shown).getByText('weil').tagName).toBe('STRONG')
    expect(within(shown).getByText('because').tagName).toBe('EM')
    expect(shown).toHaveAccessibleName('German English')
    expect(screen.getByRole('region', { name: 'German English' })).toHaveAttribute('tabindex', '0')
    expect(screen.queryByText(/\|/)).toBeNull()
  })

  test('a folded section is closed at first, holds all up to the next heading, and opens with its summary', () => {
    render(<StrategyMarkdown body={'Do it.\n\n## + Answers\n\n1. weil\n\n| a |\n| - |\n| b |\n## Next\n\nAfter.'} />)
    const summary = screen.getByText('Answers')
    const details = summary.closest('details')!
    expect(summary.closest('summary')).not.toBeNull()
    expect(details.open).toBe(false)
    expect(details).toContainElement(screen.getByText('weil'))
    expect(details.querySelector('table')).not.toBeNull()
    expect(details).not.toContainElement(screen.getByText('After.'))
    expect(screen.getAllByRole('heading').map((heading) => heading.textContent)).toEqual(['Next'])
    fireEvent.click(summary)
    expect(details.open).toBe(true)
  })

  test('italic text in an English page is German; a German page needs no mark', () => {
    const { unmount } = render(<StrategyMarkdown body={'Use *Sie*.\n\n| *du* |\n| - |\n| x |'} language="en" />)
    expect(screen.getByText('Sie')).toHaveAttribute('lang', 'de')
    expect(screen.getByText('du')).toHaveAttribute('lang', 'de')
    unmount()
    render(<StrategyMarkdown body="Nehmen Sie *Sie*." language="de" />)
    expect(screen.getByText('Sie', { selector: 'em' })).not.toHaveAttribute('lang')
  })
})

describe('bold and italic together (#282)', () => {
  const line = '*Deshalb* ***war*** *ich zu spät.*'

  test.each([['a paragraph', line], ['a list', `- ${line}`], ['a table cell', `| a |\n| - |\n| ${line} |`]])('***word*** in %s is strong inside em, between italic runs, and German in an English page', (_where, body) => {
    render(<StrategyMarkdown body={body} language="en" />)
    const word = screen.getByText('war')
    expect(word.tagName).toBe('STRONG')
    expect(word.parentElement!.tagName).toBe('EM')
    expect(word.parentElement).toHaveAttribute('lang', 'de')
    expect([...document.querySelectorAll('em')].map((em) => em.textContent)).toEqual(['Deshalb', 'war', 'ich zu spät.'])
    expect(document.body.textContent).not.toContain('*')
  })
})
