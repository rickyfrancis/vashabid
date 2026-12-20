import { describe, expect, test } from 'vitest'

import { render, screen } from '@/test/render'
import { StrategyMarkdown } from './strategy-markdown'

describe('the strategy page text (#195)', () => {
  test('shows headings, paragraphs, bold text and lists, and nothing else', () => {
    render(<StrategyMarkdown body={'## Plan\n\nWrite **one letter**.\n\n- Greet\n- Close\n\n1. First\n2. Second\n\n<script>x</script> [a](http://x)'} />)
    expect(screen.getByRole('heading', { level: 3, name: 'Plan' })).toBeVisible()
    expect(screen.getByText('one letter').tagName).toBe('STRONG')
    expect(screen.getAllByRole('list')).toHaveLength(2)
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual(['Greet', 'Close', 'First', 'Second'])
    expect(document.querySelector('script, a')).toBeNull()
    expect(screen.getByText(/<script>x<\/script>/)).toBeVisible()
  })
})
