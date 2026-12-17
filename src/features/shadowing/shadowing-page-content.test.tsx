import { NextIntlClientProvider } from 'next-intl'
import { expect, test, vi } from 'vitest'

import { SupportModeProvider } from '@/features/i18n/support-mode-provider'
import { render, screen } from '@/test/render'
import bnMessages from '../../../messages/bn.json'
import enMessages from '../../../messages/en.json'
import type { ShadowingPage } from './types'

vi.mock('./shadowing-actions', () => ({ keepShadowedSentence: vi.fn(), moreShadowingSentences: vi.fn() }))
vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => (
    <a href={String(href)} {...props}>
      {children}
    </a>
  ),
}))

const { ShadowingPageContent } = await import('./shadowing-page-content')

const empty: ShadowingPage = { more: false, readingHref: '/batches/3/reading', sentences: [], signedIn: true }

function open(page: ShadowingPage, locale: 'bn' | 'en' = 'en') {
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === 'en' ? enMessages : bnMessages} timeZone="UTC">
      <SupportModeProvider initialMode="en">
        <ShadowingPageContent page={page} />
      </SupportModeProvider>
    </NextIntlClientProvider>,
  )
}

test('without a recorded sentence the page says so and links to reading', () => {
  const { unmount } = open(empty)
  expect(screen.getByRole('heading', { level: 1, name: 'Shadowing' })).toBeInTheDocument()
  expect(screen.getByRole('heading', { level: 2, name: 'No recorded sentences yet' })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Go to reading' })).toHaveAttribute('href', '/batches/3/reading')
  expect(screen.queryByRole('button', { name: 'Start shadowing' })).toBeNull()
  unmount()

  open(empty, 'bn')
  expect(screen.getByRole('link', { name: 'পড়তে যান' })).toBeInTheDocument()
})

test('with sentences it explains the four steps, how many sentences there are and that a voice is never sent', () => {
  open({
    ...empty,
    sentences: [
      {
        germanSentence: 'Es regnet.',
        recordingCredit: null,
        recordingUrl: 'https://tatoeba.org/audio/download/1',
        ref: 'reading-1',
        translation: { bangla: null, english: 'It is raining.' },
      },
    ],
  })
  expect(screen.getAllByRole('listitem').map((item) => item.querySelector('p')?.textContent)).toEqual([
    'Listen',
    'Repeat',
    'Speak along',
    'Repeat from memory',
  ])
  expect(screen.getByText('1 sentence in this session')).toBeInTheDocument()
  expect(screen.getByText(/never sent or stored/)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Start shadowing' })).toBeInTheDocument()
})
