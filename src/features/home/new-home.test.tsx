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
vi.mock('@/features/auth/signup-link', () => ({
  // eslint-disable-next-line @next/next/no-html-link-for-pages
  SignupLink: ({ children }: { children: React.ReactNode }) => <a href="/signup">{children}</a>,
}))

vi.mock('@/features/words/support-snippet', () => ({ SupportSnippet: ({ support }: { support: { english: string } }) => <p>{support.english}</p> }))

import { PersonalHomeContent } from './personal-home-content'
import { PublicStartContent } from './public-start-content'
import type { PersonalHome } from './personal-home'

const wrap = (ui: React.ReactNode) => render(<NextIntlClientProvider locale="en" messages={messages}>{ui}</NextIntlClientProvider>)

const home = (over: Partial<PersonalHome> = {}): PersonalHome => ({
  continue: { kind: 'review', count: 12 },
  today: { done: false, due: 12, new: 5 },
  activity: { last7: 30, streak: 4 },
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
    wrap(<PersonalHomeContent home={home({ continue: { kind: 'browse', count: 0 }, today: { done: true, due: 0, new: 0 } })} name="T" />)
    expect(screen.getByRole('link', { name: 'Browse batches' })).toHaveAttribute('href', '/batches')
    expect(screen.getByText('You are done for today.')).toBeInTheDocument()
  })

  it('links to the sections of the site', () => {
    wrap(<PersonalHomeContent home={home()} name="T" />)
    const section = screen.getByRole('region', { name: 'Go to' })
    for (const href of ['/words', '/batches', '/phrases', '/grammar', '/scenarios', '/progress']) {
      expect(section.querySelector(`a[href="${href}"]`)).not.toBeNull()
    }
  })

  it('says so when there is no activity yet', () => {
    wrap(<PersonalHomeContent home={home({ activity: { last7: 0, streak: 0 } })} name="T" />)
    expect(screen.getByText('No reviews yet. Your first review will show here.')).toBeInTheDocument()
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
})
