import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, test, vi } from 'vitest'

import bnMessages from '../../../messages/bn.json'
import enMessages from '../../../messages/en.json'
import { fireEvent, render, screen, waitFor, within } from '@/test/render'
import { ReadingPageContent } from './reading-page-content'
import type { ReadingPageViewModel } from './types'

const { setSentenceRead } = vi.hoisted(() => ({ setSentenceRead: vi.fn() }))

vi.mock('./read-marks-actions', () => ({ setSentenceRead }))
vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => (
    <a href={String(href)} {...props}>
      {children}
    </a>
  ),
}))

const base = { englishTranslation: null, kind: 'learner-sentence' as const, recordingCredit: null, recordingUrl: null }

/** A learner's reading page with comprehensible input on: sorted, marked, read states. */
const page: ReadingPageViewModel = {
  batch: 10,
  batchListed: true,
  comprehensibleInput: true,
  hidden: 0,
  learner: true,
  readCount: 1,
  sentences: [
    {
      ...base,
      comprehension: { comprehensible: true, unknownWords: 0 },
      germanSentence: 'Ich schenkte mir.',
      id: 21,
      read: false,
      segments: [
        { headword: 'ich', slug: 'ich', text: 'Ich' },
        { text: ' ' },
        { headword: 'schenken', mark: 'new-word', slug: 'schenken', text: 'schenkte' },
        { text: ' mir.' },
      ],
    },
    {
      ...base,
      comprehension: { comprehensible: false, unknownWords: 2 },
      germanSentence: 'Ich schenkte Bücher.',
      id: 22,
      read: true,
      segments: [
        { headword: 'ich', slug: 'ich', text: 'Ich' },
        { text: ' ' },
        { headword: 'schenken', mark: 'unknown', slug: 'schenken', text: 'schenkte' },
        { text: ' ' },
        { mark: 'unknown', text: 'Bücher' },
        { text: '.' },
      ],
    },
  ],
}

function renderPage(viewModel: ReadingPageViewModel, locale: 'bn' | 'en' = 'en') {
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === 'en' ? enMessages : bnMessages} timeZone="UTC">
      <ReadingPageContent page={viewModel} />
    </NextIntlClientProvider>,
  )
}

const items = () => within(screen.getByTestId('reading-sentences')).getAllByRole('listitem')

describe('the reading page with comprehensible input on', () => {
  test('says how many sentences are read, which are comprehensible, and marks the new and unknown words', () => {
    renderPage(page)

    expect(screen.getByTestId('reading-read-count')).toHaveTextContent('1 of 2 sentences read')
    expect(screen.getByTestId('comprehensible-input-note')).toBeInTheDocument()
    expect(items()[0]).toHaveTextContent('Comprehensible')
    expect(items()[1]).toHaveTextContent('2 unknown words')
    expect(within(items()[0]).getByRole('link', { name: /^schenkte ?\(new word\)$/ })).toHaveAttribute(
      'data-mark',
      'new-word',
    )
    expect(within(items()[1]).getByText('Bücher')).toHaveAttribute('data-mark', 'unknown')
  })

  test('in Bangla', () => {
    renderPage(page, 'bn')

    expect(screen.getByTestId('reading-read-count')).toHaveTextContent('২টির মধ্যে ১টি বাক্য পড়া হয়েছে')
  })
})

describe('marking a sentence read', () => {
  test('a learner has a toggle button per sentence that announces its state', () => {
    renderPage(page)

    const [unread, read] = items().map((item) => within(item).getByRole('button', { name: /^Read/ }))
    expect(unread).toHaveAttribute('aria-pressed', 'false')
    expect(read).toHaveAttribute('aria-pressed', 'true')
    expect(unread).toHaveAccessibleDescription(/^Ich schenkte ?\(new word\) mir\.$/)
  })

  test('pressing it saves the mark and the button shows the new state', async () => {
    setSentenceRead.mockResolvedValueOnce({ status: 'read' })
    renderPage(page)

    const toggle = within(items()[0]).getByRole('button', { name: /^Read/ })
    fireEvent.click(toggle)

    await waitFor(() => expect(toggle).toHaveAttribute('aria-pressed', 'true'))
    const sent = setSentenceRead.mock.calls[0][1] as FormData
    expect([sent.get('sentence'), sent.get('read')]).toEqual(['21', 'true'])
  })

  test('a failed save says so and keeps the old state; an expired session asks to sign in', async () => {
    setSentenceRead.mockResolvedValueOnce({ status: 'error' })
    renderPage(page)
    const toggle = within(items()[0]).getByRole('button', { name: /^Read/ })
    fireEvent.click(toggle)
    expect(await within(items()[0]).findByRole('alert')).toHaveTextContent('could not be saved')
    expect(toggle).toHaveAttribute('aria-pressed', 'false')

    setSentenceRead.mockResolvedValueOnce({ status: 'visitor' })
    const other = within(items()[1]).getByRole('button', { name: /^Read/ })
    fireEvent.click(other)
    expect(await within(items()[1]).findByRole('alert')).toHaveTextContent('Your session has ended')
    expect(within(items()[1]).getByRole('link', { name: /Sign in/ })).toHaveAttribute('href', '/login')
  })

  test('a visitor sees a sign-in prompt instead of toggles', () => {
    renderPage({
      ...page,
      learner: false,
      readCount: null,
      sentences: page.sentences.map((entry) => ({ ...entry, read: undefined })),
    })

    expect(screen.queryByRole('button', { name: /^Read/ })).not.toBeInTheDocument()
    expect(screen.getByTestId('reading-sign-in')).toHaveTextContent('Sign in to mark sentences as read')
    expect(screen.queryByTestId('reading-read-count')).not.toBeInTheDocument()
  })
})
