import { NextIntlClientProvider } from 'next-intl'
import { beforeEach, describe, expect, test, vi } from 'vitest'

import enMessages from '../../../messages/en.json'
import { SupportModeProvider } from '@/features/i18n/support-mode-provider'
import type { GenderImageView, MemoryHookView } from '@/features/memory-hooks/types'
import { fireEvent, render, screen, within } from '@/test/render'
import type { ReviewCardView } from './review-view-model'

const { answerReviewCard, startReview } = vi.hoisted(() => ({ answerReviewCard: vi.fn(), startReview: vi.fn() }))
vi.mock('./review-actions', () => ({ answerReviewCard, startReview }))
vi.mock('./retired-words-actions', () => ({ moveRetiredWord: vi.fn(), removeRetiredWord: vi.fn() }))
vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => (
    <a href={String(href)} {...props}>
      {children}
    </a>
  ),
}))

import { ReviewPageContent } from './review-screen'

// The memory hook and gender image on the review screen (#86): with the
// answer, and before it neither shown nor announced.

const genderImage: GenderImageView = {
  bangla: 'ফেটে যায়',
  english: 'It explodes.',
  gender: 'masculine',
  image: { alt: 'A bursting thing', credit: null, height: 240, src: '/gender-images/masculine.svg', width: 320 },
}
const memoryHook: MemoryHookView = {
  image: {
    alt: 'A gentle man',
    credit: { attribution: 'Maria Beispiel', licenseName: 'CC0 1.0', licenseUrl: null, sourceUrl: null },
    height: 4,
    src: '/api/media/file/man.png',
    width: 6,
  },
  keyword: 'manners',
  kind: 'own',
  scene: 'A man with good manners holds the door.',
}
const base = { genderImage, id: 1, memoryHook, reps: 0, slug: 'der-mann', wordId: 40 }
const cards: Record<string, ReviewCardView> = {
  'gender-and-plural': { ...base, cardType: 'gender-and-plural', gender: 'der Mann', lemma: 'Mann', plural: 'die Männer' },
  meaning: { ...base, cardType: 'meaning', example: null, headword: 'der Mann', meanings: ['man'] },
  'principal-parts': { ...base, cardType: 'principal-parts', infinitive: 'gehen', partizip2: 'ist gegangen', praeteritum: 'ging', present3sg: 'geht' },
}

async function startWith(shown: ReviewCardView[]) {
  startReview.mockResolvedValueOnce({ cards: shown, status: 'started' })
  const { container } = render(
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <SupportModeProvider initialMode="en">
        <ReviewPageContent preview={{ dueCards: 1, newWords: 0 }} />
      </SupportModeProvider>
    </NextIntlClientProvider>,
  )
  fireEvent.click(screen.getByRole('button', { name: 'Start review' }))
  await screen.findByTestId('review-card')
  return container
}

/** Nothing of the hook or the gender image anywhere in the page, hidden or not. */
function expectNothingYet(container: HTMLElement) {
  const html = container.innerHTML
  for (const part of ['manners', 'A gentle man', 'man.png', 'Maria Beispiel', 'It explodes', 'A bursting thing', 'masculine']) {
    expect(html).not.toContain(part)
  }
  expect(screen.queryAllByRole('img', { hidden: true })).toEqual([])
}

beforeEach(() => {
  answerReviewCard.mockReset().mockResolvedValue({ status: 'answered' })
  startReview.mockReset()
})

describe('the memory hook and gender image in review', () => {
  test('a gender-and-plural card gives away neither its gender image nor its memory hook before the answer, on screen or to a screen reader', async () => {
    const container = await startWith([cards['gender-and-plural']])
    expectNothingYet(container)

    fireEvent.click(screen.getByRole('button', { name: 'Show answer' }))

    const answer = within(screen.getByTestId('review-answer'))
    expect(answer.getByText('It explodes.')).toBeInTheDocument()
    expect(answer.getByText('manners')).toBeInTheDocument()
  })

  test.each(['meaning', 'principal-parts'])('a %s card shows them with the answer only', async (cardType) => {
    const container = await startWith([cards[cardType]])
    expectNothingYet(container)

    fireEvent.click(screen.getByRole('button', { name: 'Show answer' }))

    const answer = within(screen.getByTestId('review-answer'))
    expect(answer.getByText('A man with good manners holds the door.')).toBeInTheDocument()
    expect(answer.getByRole('img', { name: 'A gentle man' })).toBeInTheDocument()
    expect(answer.getByText(/Maria Beispiel, CC0 1.0/)).toBeInTheDocument()
  })

  test('the next card hides them again', async () => {
    const container = await startWith([cards.meaning, { ...cards['gender-and-plural'], id: 2 } as ReviewCardView])
    fireEvent.click(screen.getByRole('button', { name: 'Show answer' }))
    fireEvent.click(screen.getByRole('button', { name: 'Good' }))

    await screen.findByText('Mann')
    expectNothingYet(container)
  })
})
