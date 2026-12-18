import { NextIntlClientProvider } from 'next-intl'
import { beforeEach, describe, expect, test, vi } from 'vitest'

import bnMessages from '../../../messages/bn.json'
import enMessages from '../../../messages/en.json'
import { fireEvent, render, screen, waitFor, within } from '@/test/render'
import type { RetiredWordView } from './retired-words-service'

const { moveRetiredWord, removeRetiredWord } = vi.hoisted(() => ({
  moveRetiredWord: vi.fn(),
  removeRetiredWord: vi.fn(),
}))

vi.mock('./retired-words-actions', () => ({ moveRetiredWord, removeRetiredWord }))

import { RetiredWordsNotice } from './retired-words-notice'

const erfahren: RetiredWordView = {
  headword: 'erfahren',
  successor: { headword: 'erfahren', slug: 'erfahren' },
  wordId: 101,
}
const ohWeh: RetiredWordView = { headword: 'oh weh', successor: null, wordId: 301 }

function renderIn(locale: 'bn' | 'en', words: RetiredWordView[]) {
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === 'bn' ? bnMessages : enMessages}>
      <RetiredWordsNotice words={words} />
    </NextIntlClientProvider>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('RetiredWordsNotice', () => {
  test('lists each retired word in German, with Remove, and Move where a successor can be told', () => {
    renderIn('en', [erfahren, ohWeh])

    const notice = screen.getByRole('region', { name: 'Retired words' })
    const [first, second] = within(notice).getAllByRole('listitem')
    expect(within(first).getByText('erfahren', { selector: 'strong' })).toHaveAttribute('lang', 'de')
    expect(within(first).getByRole('button', { name: 'Remove' })).toBeInTheDocument()
    const move = within(first).getByRole('button', { name: 'Move to erfahren' })
    expect(within(move).getByText('erfahren')).toHaveAttribute('lang', 'de')
    expect(within(second).getByText('oh weh')).toHaveAttribute('lang', 'de')
    expect(within(second).getByRole('button', { name: 'Remove' })).toBeInTheDocument()
    expect(within(second).queryByRole('button', { name: /Move/ })).not.toBeInTheDocument()
  })

  test('shows nothing without retired words', () => {
    renderIn('en', [])

    expect(screen.queryByRole('region', { name: 'Retired words' })).not.toBeInTheDocument()
  })

  test('removing a word takes it off the list and says so', async () => {
    removeRetiredWord.mockResolvedValue({ status: 'removed' })
    renderIn('en', [erfahren, ohWeh])

    fireEvent.click(within(screen.getAllByRole('listitem')[1]).getByRole('button', { name: 'Remove' }))

    await waitFor(() => expect(screen.getAllByRole('listitem')).toHaveLength(1))
    expect(removeRetiredWord).toHaveBeenCalledWith({ wordId: 301 })
    expect(screen.getByRole('status')).toHaveTextContent('oh weh was removed from your vocabulary.')
  })

  test('moving a word takes it off the list and names its successor', async () => {
    moveRetiredWord.mockResolvedValue({ status: 'moved' })
    renderIn('en', [erfahren])

    fireEvent.click(screen.getByRole('button', { name: 'Move to erfahren' }))

    await waitFor(() => expect(screen.queryByRole('listitem')).not.toBeInTheDocument())
    expect(moveRetiredWord).toHaveBeenCalledWith({ wordId: 101 })
    expect(screen.getByRole('status')).toHaveTextContent('Your cards for erfahren now review erfahren.')
  })

  test('a failed save keeps the word and asks to try again', async () => {
    removeRetiredWord.mockResolvedValue({ status: 'error' })
    renderIn('en', [ohWeh])

    fireEvent.click(screen.getByRole('button', { name: 'Remove' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('could not be saved')
    expect(screen.getAllByRole('listitem')).toHaveLength(1)
  })

  test.each([
    ['has ended on the server', () => Promise.reject(new Error('session-ended'))],
    ['is a visitor\'s', () => Promise.resolve({ status: 'visitor' })],
  ])('a save refused because the session %s says so and offers signing in in a new tab', async (_, answer) => {
    removeRetiredWord.mockImplementation(answer)
    renderIn('en', [ohWeh])

    fireEvent.click(screen.getByRole('button', { name: 'Remove' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('You are not signed in any more, so this change was not saved.')
    expect(screen.getByRole('link', { name: /^Sign in/ })).toHaveAttribute('target', '_blank')
    expect(screen.getAllByRole('listitem')).toHaveLength(1)
  })

  test('speaks Bangla', () => {
    renderIn('bn', [erfahren])

    expect(screen.getByRole('region', { name: 'অবসরপ্রাপ্ত শব্দ' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'সরিয়ে দিন' })).toBeInTheDocument()
  })
})
