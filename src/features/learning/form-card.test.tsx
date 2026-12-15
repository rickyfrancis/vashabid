import { NextIntlClientProvider } from 'next-intl'
import { beforeEach, describe, expect, test, vi } from 'vitest'

import bnMessages from '../../../messages/bn.json'
import enMessages from '../../../messages/en.json'
import { fireEvent, render, screen, waitFor, within } from '@/test/render'
import type { ReviewPreviewCounts } from './review-screen'
import type { ReviewCardView } from './review-view-model'

// Form cards on the review screen (#93): two typed forms, the server's
// verdict, then a rating (right) or the next card (wrong).

const { answerReviewCard, checkFormCard, startReview } = vi.hoisted(() => ({
  answerReviewCard: vi.fn(),
  checkFormCard: vi.fn(),
  startReview: vi.fn(),
}))

vi.mock('./review-actions', () => ({ answerReviewCard, checkFormCard, startReview }))
vi.mock('./retired-words-actions', () => ({ moveRetiredWord: vi.fn(), removeRetiredWord: vi.fn() }))
vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => (
    <a href={String(href)} {...props}>
      {children}
    </a>
  ),
}))

import { ReviewPageContent } from './review-screen'

const wachsen: ReviewCardView = {
  cardType: 'present-forms',
  id: 41,
  infinitive: 'wachsen',
  meanings: ['grow', 'increase'],
  reps: 3,
  slug: 'wachsen',
  wordId: 9,
}

const forms = (du: boolean, erSieEs: boolean) => [
  { accepted: ['wächst', 'wachst'], right: du },
  { accepted: ['wächst', 'wachst'], right: erSieEs },
]

function renderPage(preview: ReviewPreviewCounts, locale: 'bn' | 'en' = 'en') {
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === 'bn' ? bnMessages : enMessages}>
      <ReviewPageContent preview={preview} retiredWords={[]} />
    </NextIntlClientProvider>,
  )
}

async function startWith(cards: ReviewCardView[], locale: 'bn' | 'en' = 'en') {
  startReview.mockResolvedValueOnce({ cards, status: 'started' })
  renderPage({ dueCards: 1, newWords: 0 }, locale)
  fireEvent.click(screen.getByRole('button', { name: locale === 'bn' ? 'রিভিউ শুরু করুন' : 'Start review' }))
  return screen.findByTestId('review-card')
}

const duField = () => screen.getByRole<HTMLInputElement>('textbox', { name: 'du' })
const erField = () => screen.getByRole<HTMLInputElement>('textbox', { name: 'er/sie/es' })

function type(du: string, erSieEs: string) {
  fireEvent.change(duField(), { target: { value: du } })
  fireEvent.change(erField(), { target: { value: erSieEs } })
}

beforeEach(() => {
  for (const action of [answerReviewCard, checkFormCard, startReview]) action.mockReset()
  answerReviewCard.mockResolvedValue({ status: 'answered' })
})

describe('asking', () => {
  test('the new form cards a session brings count as something to review', () => {
    renderPage({ dueCards: 0, newFormCards: 2, newWords: 0 })

    expect(screen.getByTestId('review-preview')).toHaveTextContent('No cards due · no new words today · 2 new form cards today')
    expect(screen.getByRole('button', { name: 'Start review' })).toBeInTheDocument()
  })

  test('the infinitive with its English, and two German fields without the browser’s help, the first focused', async () => {
    const card = await startWith([wachsen])

    expect(within(card).getByText('wachsen')).toHaveAttribute('lang', 'de')
    expect(within(card).getByText('grow; increase')).toBeInTheDocument()
    for (const field of [duField(), erField()]) {
      expect(field).toHaveAttribute('lang', 'de')
      expect(field).toHaveAttribute('autocorrect', 'off')
      expect(field).toHaveAttribute('autocapitalize', 'off')
      expect(field).toHaveAttribute('autocomplete', 'off')
      expect(field).toHaveAttribute('spellcheck', 'false')
    }
    expect(duField()).toHaveFocus()
    expect(screen.queryByRole('button', { name: 'Show answer' })).toBeNull()
  })

  test('a letter button writes at the cursor of its field and keeps the focus there', async () => {
    await startWith([wachsen])
    type('wchst', 'w')
    duField().focus()
    duField().setSelectionRange(1, 1)

    const letters = screen.getByRole('toolbar', { name: 'German letters for du' })
    expect(within(letters).getAllByRole('button').map((button) => button.textContent)).toEqual(['ä', 'ö', 'ü', 'ß'])
    // The press itself must not take the focus from the field.
    expect(fireEvent.mouseDown(within(letters).getByRole('button', { name: 'ä' }))).toBe(false)
    fireEvent.click(within(letters).getByRole('button', { name: 'ä' }))

    expect(duField()).toHaveValue('wächst')
    expect(duField()).toHaveFocus()
    expect(duField().selectionStart).toBe(2)
    expect(erField()).toHaveValue('w')
  })

  test('the letters are one tab stop, the arrow keys move along them', async () => {
    await startWith([wachsen])
    const letters = within(screen.getByRole('toolbar', { name: 'German letters for er/sie/es' })).getAllByRole('button')
    expect(letters.map((letter) => letter.tabIndex)).toEqual([0, -1, -1, -1])

    letters[0].focus()
    fireEvent.keyDown(letters[0], { key: 'ArrowRight' })
    expect(letters[1]).toHaveFocus()
    expect(letters.map((letter) => letter.tabIndex)).toEqual([-1, 0, -1, -1])
    fireEvent.keyDown(letters[1], { key: 'ArrowLeft' })
    fireEvent.keyDown(letters[0], { key: 'ArrowLeft' })
    expect(letters[3]).toHaveFocus()
  })

  test('a space or a digit typed in a field does nothing else', async () => {
    const card = await startWith([wachsen])

    expect(fireEvent.keyDown(duField(), { code: 'Space', key: ' ' })).toBe(true)
    expect(fireEvent.keyDown(duField(), { key: '3' })).toBe(true)

    expect(within(card).queryByTestId('review-answer')).toBeNull()
    expect(answerReviewCard).not.toHaveBeenCalled()
  })
})

describe('a right answer', () => {
  test('is checked as typed, then rated hard, good or easy with the typed forms', async () => {
    checkFormCard.mockResolvedValue({ forms: forms(true, true), status: 'right' })
    await startWith([wachsen])
    type('wächst', 'wachst')
    fireEvent.submit(duField().form!)

    const answer = await screen.findByTestId('review-answer')
    expect(checkFormCard).toHaveBeenCalledWith({ cardId: 41, reps: 3, typed: ['wächst', 'wachst'], wordId: 9 })
    expect(within(answer).getByText('Both right')).toBeInTheDocument()
    expect(within(answer).getByText('grow; increase')).toBeInTheDocument()
    expect(within(answer).getByRole('link', { name: 'Open the word page' })).toHaveAttribute('href', '/words/wachsen')
    expect(screen.queryByRole('button', { name: 'Again' })).toBeNull()
    for (const rating of ['Hard', 'Good', 'Easy']) expect(screen.getByRole('button', { name: rating })).toBeInTheDocument()

    // 1 is no rating here; 3 is good.
    fireEvent.keyDown(window, { key: '1' })
    expect(answerReviewCard).not.toHaveBeenCalled()
    fireEvent.keyDown(window, { key: '3' })

    await screen.findByTestId('review-summary')
    expect(answerReviewCard).toHaveBeenCalledExactlyOnceWith({
      cardId: 41,
      rating: 'good',
      reps: 3,
      typed: ['wächst', 'wachst'],
      wordId: 9,
    })
    expect(screen.getByTestId('review-summary-ratings')).toHaveTextContent('Again 0 · Hard 0 · Good 1 · Easy 0')
  })
})

test('a key pressed the moment the answer shows is not lost', async () => {
  checkFormCard.mockResolvedValue({ forms: forms(true, true), status: 'right' })
  await startWith([wachsen])
  // Told of the answer before React's ordinary effects have run.
  const observer = new MutationObserver(() => {
    if (!screen.queryByTestId('review-answer')) return
    observer.disconnect()
    fireEvent.keyDown(window, { key: '3' })
  })
  observer.observe(document.body, { childList: true, subtree: true })

  fireEvent.submit(duField().form!)

  await screen.findByTestId('review-summary')
  expect(answerReviewCard).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ rating: 'good' }))
})

describe('a wrong answer', () => {
  test('shows the right forms, the wrong one marked, and goes on without a rating, counted as again', async () => {
    checkFormCard.mockResolvedValue({ forms: forms(false, true), status: 'wrong' })
    await startWith([wachsen, { ...wachsen, id: 42 }])
    type('wachsst', 'wächst')
    fireEvent.click(screen.getByRole('button', { name: 'Check' }))

    const answer = await screen.findByTestId('review-answer')
    const [du, er] = within(answer).getAllByRole('definition')
    expect(du).toHaveTextContent('Not right')
    expect(du).toHaveTextContent('wächst')
    expect(du).toHaveTextContent('also wachst')
    expect(du).toHaveTextContent('You wrote: wachsst')
    expect(er).toHaveTextContent('Right')
    expect(er).not.toHaveTextContent('Not right')
    expect(within(answer).getByText(/recorded as Again/)).toBeInTheDocument()
    for (const rating of ['Again', 'Hard', 'Good', 'Easy']) expect(screen.queryByRole('button', { name: rating })).toBeNull()
    fireEvent.keyDown(window, { key: '3' })
    expect(answerReviewCard).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Next card' }))

    expect(await screen.findByText('Card 2 of 2')).toBeInTheDocument()
    // The next card starts empty, its first field focused.
    expect(duField()).toHaveValue('')
    expect(duField()).toHaveFocus()
    expect(answerReviewCard).not.toHaveBeenCalled()
  })

  test('both fields empty can be checked; Space goes on', async () => {
    checkFormCard.mockResolvedValue({ forms: forms(false, false), status: 'wrong' })
    await startWith([wachsen])
    fireEvent.click(screen.getByRole('button', { name: 'Check' }))

    const answer = await screen.findByTestId('review-answer')
    expect(checkFormCard).toHaveBeenCalledWith({ cardId: 41, reps: 3, typed: ['', ''], wordId: 9 })
    expect(within(answer).getAllByText('You left this empty')).toHaveLength(2)
    fireEvent.keyDown(window, { code: 'Space', key: ' ' })

    await screen.findByTestId('review-summary')
    expect(screen.getByTestId('review-summary-ratings')).toHaveTextContent('Again 1 · Hard 0 · Good 0 · Easy 0')
  })
})

test('after a wrong answer Enter goes on while the answer has the focus, but not while it is held from submitting, nor on the word page link', async () => {
  checkFormCard.mockResolvedValue({ forms: forms(false, false), status: 'wrong' })
  await startWith([wachsen, { ...wachsen, id: 42 }])
  fireEvent.submit(duField().form!)
  const answer = await screen.findByTestId('review-answer')
  const shown = document.activeElement!
  expect(shown).toContainElement(answer)

  fireEvent.keyDown(shown, { key: 'Enter', repeat: true })
  expect(fireEvent.keyDown(within(answer).getByRole('link'), { key: 'Enter' })).toBe(true)
  expect(screen.getByText('Card 1 of 2')).toBeInTheDocument()

  fireEvent.keyDown(shown, { key: 'Enter' })
  expect(await screen.findByText('Card 2 of 2')).toBeInTheDocument()
})

test('English that two meanings share is shown once', async () => {
  await startWith([{ ...wachsen, infinitive: 'sein', meanings: ['be', 'be', 'be, exist'] }])

  expect(screen.getByText('be; be, exist')).toBeInTheDocument()
})

describe('when checking fails', () => {
  test('the typed forms stay for another try', async () => {
    checkFormCard.mockResolvedValueOnce({ status: 'error' })
    checkFormCard.mockRejectedValueOnce(new Error('offline'))
    await startWith([wachsen])
    type('wächst', 'wächst')

    fireEvent.click(screen.getByRole('button', { name: 'Check' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('could not be saved')
    expect(duField()).toHaveValue('wächst')

    fireEvent.click(screen.getByRole('button', { name: 'Check' }))
    await waitFor(() => expect(checkFormCard).toHaveBeenCalledTimes(2))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(erField()).toHaveValue('wächst')
  })

  test('a card already answered, or gone, is passed over', async () => {
    checkFormCard.mockResolvedValue({ status: 'already-answered' })
    await startWith([wachsen, { ...wachsen, id: 42 }])

    fireEvent.click(screen.getByRole('button', { name: 'Check' }))

    expect(await screen.findByText('Card 2 of 2')).toBeInTheDocument()
  })

  test('a second press while it is checked sends nothing more', async () => {
    checkFormCard.mockReturnValue(new Promise(() => {}))
    await startWith([wachsen])

    fireEvent.submit(duField().form!)
    fireEvent.submit(duField().form!)

    expect(checkFormCard).toHaveBeenCalledTimes(1)
  })
})

test('in Bangla', async () => {
  checkFormCard.mockResolvedValue({ forms: forms(true, true), status: 'right' })
  const card = await startWith([wachsen], 'bn')

  expect(within(card).getByText(bnMessages.Review.askPresentForms)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: bnMessages.Review.checkForms }))
  expect(await screen.findByText(bnMessages.Review.formsRight)).toBeInTheDocument()
})
