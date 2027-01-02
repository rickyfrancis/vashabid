import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, test, vi } from 'vitest'

import enMessages from '../../../messages/en.json'
import { render, screen } from '@/test/render'
import { WordFrequencyFacts } from './word-frequency-facts'

vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => (
    <a href={String(href)} {...props}>
      {children}
    </a>
  ),
}))

function renderFacts(props: React.ComponentProps<typeof WordFrequencyFacts>) {
  return render(
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <dl>
        <WordFrequencyFacts {...props} />
      </dl>
    </NextIntlClientProvider>,
  )
}

describe('WordFrequencyFacts', () => {
  test('shows the rank, the batch linking to its page and the coverage up to the word', () => {
    renderFacts({
      coverage: { spoken: 10.0441, written: 12.4602 },
      frequency: { batch: 1, rank: 2 },
    })

    expect(screen.getByText('Rank').nextSibling).toHaveTextContent('2')
    expect(screen.getByRole('link', { name: '1' })).toHaveAttribute('href', '/batches/1')
    expect(screen.getByText('Coverage of film and TV German').nextSibling).toHaveTextContent('10.04%')
    expect(screen.getByText('Coverage of the news').nextSibling).toHaveTextContent('12.46%')
  })

  test('shows nothing for a word without Wörter figures', () => {
    const { container } = renderFacts({ coverage: null, frequency: null })

    expect(container.querySelector('dl')).toBeEmptyDOMElement()
  })

  test.each([
    ['spoken', 'More common in speech'],
    ['written', 'More common in writing'],
  ] as const)('says a word flagged %s is "%s", after the coverage rows', (moreCommonIn, line) => {
    const { container } = renderFacts({
      coverage: { spoken: 10, written: 12 },
      frequency: { batch: 1, rank: 2 },
      moreCommonIn,
    })

    const term = screen.getByText(line)
    expect(term.tagName).toBe('DT')
    expect(term.nextSibling).toHaveTextContent(
      'Measured by comparing film and TV subtitles with the news.',
    )
    expect(container.querySelector('dl')?.lastElementChild).toBe(term.parentElement)
  })

  test('says nothing about speech or writing for a word without a flag', () => {
    renderFacts({
      coverage: { spoken: 10, written: 12 },
      frequency: { batch: 1, rank: 2 },
      moreCommonIn: null,
    })

    expect(screen.queryByText(/More common in/)).not.toBeInTheDocument()
  })

  test('says in words how common a word is in speech and in writing; the bars are decoration', () => {
    const { container } = renderFacts({
      coverage: null,
      frequency: null,
      usedIn: { spoken: 'very-common', written: 'rare' },
    })

    expect(screen.getByText('In speech (film and TV)').nextSibling).toHaveTextContent('Very common')
    expect(screen.getByText('In writing (news)').nextSibling).toHaveTextContent('Rare')
    const bars = [...container.querySelectorAll('[data-level]')]
    expect(bars.map((bar) => [bar.getAttribute('data-level'), bar.getAttribute('aria-hidden')])).toEqual([
      ['4', 'true'],
      ['1', 'true'],
    ])
  })
})
