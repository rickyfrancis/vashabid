import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, test, vi } from 'vitest'

import bnMessages from '../../../../messages/bn.json'
import enMessages from '../../../../messages/en.json'
import { render, screen } from '@/test/render'
import { WordExamListBadge } from './word-exam-list-badge'
import type { WordExamList } from './word-exam-lists.server'

vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, prefetch, ...props }: React.ComponentProps<'a'> & { prefetch?: boolean }) => (
    <a data-prefetch={String(prefetch ?? 'auto')} href={String(href)} {...props}>
      {children}
    </a>
  ),
}))

const show = (lists: WordExamList[], locale: 'bn' | 'en' = 'en') =>
  render(
    <NextIntlClientProvider locale={locale} messages={locale === 'en' ? enMessages : bnMessages}>
      <WordExamListBadge lists={lists} />
    </NextIntlClientProvider>,
  )

describe('the exam word list badge of a word page', () => {
  test('names the exam in German and links to where its list shows the word', () => {
    show([{ exam: 'dtz-b1', href: '/exams/dtz-b1/words/wohnen' }])

    const link = screen.getByRole('link', { name: 'On the DTZ B1 word list' })
    expect(link).toHaveAttribute('href', '/exams/dtz-b1/words/wohnen')
    expect(screen.getByText('DTZ B1')).toHaveAttribute('lang', 'de')
  })

  test('does not prefetch the list: a word page that is only read must not load it', () => {
    show([{ exam: 'dtz-b1', href: '/exams/dtz-b1/words/wohnen' }])

    expect(screen.getByRole('link')).toHaveAttribute('data-prefetch', 'false')
  })

  test('shows one badge per exam, without a link for an exam that has no words page', () => {
    show([
      { exam: 'dtz-b1', href: '/exams/dtz-b1/words/other' },
      { exam: 'lid', href: null },
    ])

    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'On the DTZ B1 word list',
      'On the Leben in Deutschland word list',
    ])
    expect(screen.getAllByRole('link')).toHaveLength(1)
  })

  test('is in Bangla on a Bangla page, the exam name still German', () => {
    show([{ exam: 'dtz-b1', href: '/exams/dtz-b1/words/wohnen' }], 'bn')

    expect(screen.getByRole('link', { name: 'DTZ B1 শব্দতালিকায় আছে' })).toBeVisible()
    expect(screen.getByText('DTZ B1')).toHaveAttribute('lang', 'de')
  })
})
