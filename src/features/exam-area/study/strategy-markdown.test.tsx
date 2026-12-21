import { describe, expect, test } from 'vitest'

import { render, screen } from '@/test/render'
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
