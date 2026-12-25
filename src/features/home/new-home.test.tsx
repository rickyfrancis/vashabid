// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, it, vi } from 'vitest'

import messages from '../../../messages/en.json'

vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => (
    <a href={String(href)} {...props}>
      {children}
    </a>
  ),
}))

vi.mock('@/features/words/support-snippet', () => ({ SupportSnippet: ({ support }: { support: { english: string } }) => <p>{support.english}</p> }))

import { SignupProvider } from '@/features/auth/signup-link'
import { PersonalHomeContent } from './personal-home-content'
import { PublicStartContent } from './public-start-content'
import type { PersonalHome } from './personal-home'

const wrap = (ui: React.ReactNode) => render(<NextIntlClientProvider locale="en" messages={messages}>{ui}</NextIntlClientProvider>)

const home = (over: Partial<PersonalHome> = {}): PersonalHome => ({
  continue: { count: 12, kind: 'review' },
  figures: { due: 12, last7: 30, streak: 4 },
  ...over,
})

describe('PersonalHomeContent', () => {
  it('greets the learner and leads to the review when cards are due', () => {
    wrap(<PersonalHomeContent home={home()} name="Test Learner" />)
    expect(screen.getByRole('heading', { level: 1, name: 'Welcome back, Test Learner' })).toBeInTheDocument()
    expect(screen.getByText('12 cards are waiting in your review.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Start the review' })).toHaveAttribute('href', '/review')
    expect(screen.getByText('4 days in a row')).toBeInTheDocument()
  })

  it('leads to the batches when nothing is due', () => {
    wrap(<PersonalHomeContent home={home({ continue: { kind: 'browse' }, figures: { due: 0, last7: 0, streak: 0 } })} name="T" />)
    expect(screen.getByRole('link', { name: 'Browse batches' })).toHaveAttribute('href', '/batches')
    expect(screen.getByText('No reviews are due.')).toBeInTheDocument()
    expect(screen.getByText('No reviews yet. Your first review will show here.')).toBeInTheDocument()
  })

  it('points to the review as well when nothing is due: new words arrive there (#184)', () => {
    wrap(<PersonalHomeContent home={home({ continue: { kind: 'browse' }, figures: { due: 0, last7: 0, streak: 0 } })} name="T" />)
    const hero = within(screen.getByRole('region', { name: 'Continue where you left off' }))
    expect(hero.getByText(/New words may be ready in your review/)).toBeInTheDocument()
    expect(hero.getByRole('link', { name: 'Open the review' })).toHaveAttribute('href', '/review')
    expect(hero.getByRole('link', { name: 'Browse batches' })).toHaveAttribute('href', '/batches')
  })

  it('leads an exam account to Today', () => {
    wrap(<PersonalHomeContent home={home({ continue: { kind: 'today' } })} name="T" />)
    expect(screen.getByRole('link', { name: 'Open Today' })).toHaveAttribute('href', '/exams/dtz-b1')
  })

  it('keeps its way on and its sections when the figures are missing, and claims nothing about them', () => {
    wrap(<PersonalHomeContent home={home({ continue: { kind: 'browse' }, figures: null })} name="T" />)
    expect(screen.queryByRole('heading', { name: 'Today\u2019s review' })).toBeNull()
    expect(screen.queryByText(/Nothing is due|No reviews/)).toBeNull()
    expect(screen.getByRole('link', { name: 'Browse batches' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Go to' })).toBeInTheDocument()
  })

  it('links to the sections of the site', () => {
    wrap(<PersonalHomeContent home={home()} name="T" />)
    const section = screen.getByRole('region', { name: 'Go to' })
    for (const href of ['/words', '/batches', '/phrases', '/grammar', '/scenarios', '/progress']) {
      expect(section.querySelector(`a[href="${href}"]`)).not.toBeNull()
    }
  })
})

describe('PublicStartContent', () => {
  const word = (slug: string, headword: string) => ({
    cefrLevel: 'A1' as const, headword, slug, support: { bangla: null, english: `${headword} in English` }, wordType: 'noun' as const,
  })
  const full = {
    beginnerWords: [word('das-haus', 'das Haus')],
    featuredWord: word('der-baum', 'der Baum'),
    topics: [{ description: { bangla: null, english: 'About food' }, name: 'Essen', slug: 'essen' }],
  }

  it('keeps every part of today’s start page', () => {
    wrap(<PublicStartContent home={full} />)
    for (const key of ['featuredTitle', 'beginnerTitle', 'topicsTitle', 'nextTitle'] as const) {
      expect(screen.getByRole('heading', { level: 2, name: messages.Home[key] })).toBeInTheDocument()
    }
    for (const key of ['beginnerDescription', 'topicsDescription', 'searchDescription', 'roadmapNote', 'grammarDescription', 'scenariosDescription'] as const) {
      expect(screen.getByText(messages.Home[key])).toBeInTheDocument()
    }
    const featured = within(screen.getByTestId('featured-word-der-baum'))
    expect(featured.getByText(messages.Home.newestBadge)).toBeInTheDocument()
    expect(featured.getByText('A1')).toBeInTheDocument()
    expect(featured.getByText(messages.WordTypes.noun)).toBeInTheDocument()
    expect(featured.getByRole('link', { name: messages.Home.openWord })).toHaveAttribute('href', '/words/der-baum')
    expect(screen.getByRole('link', { name: messages.Home.grammarTitle })).toHaveAttribute('href', '/grammar')
    expect(screen.getByRole('link', { name: messages.Home.scenariosTitle })).toHaveAttribute('href', '/scenarios')
  })

  it('searches in the language of the page', () => {
    wrap(<PublicStartContent home={full} />)
    expect(screen.getByRole('search')).toHaveAttribute('action', '/en/search')
  })

  const start = { beginnerWords: [], featuredWord: null, topics: [] }
  it('keeps the start page text and offers sign in, sign up and the words', () => {
    wrap(<PublicStartContent home={start} />)
    expect(screen.getByRole('heading', { level: 1, name: messages.Home.title })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login')
    expect(screen.getByRole('link', { name: 'Create an account' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Browse words' })).toHaveAttribute('href', '/words')
  })

  it('offers no sign up, and sign in once, where accounts are by invitation', () => {
    wrap(
      <SignupProvider open={false}>
        <PublicStartContent home={start} />
      </SignupProvider>,
    )
    expect(screen.getAllByRole('link', { name: 'Sign in' })).toHaveLength(1)
  })
})
