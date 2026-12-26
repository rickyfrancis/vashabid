import { NextIntlClientProvider } from 'next-intl'
import { beforeEach, describe, expect, test, vi } from 'vitest'

import { AppShell } from '@/components/layout'
import type { Session } from '@/features/auth/types'
import { exams, type ExamKey } from '@/features/exams/registry'
import { SupportModeProvider } from '@/features/i18n/support-mode-provider'
import { render, screen, within } from '@/test/render'
import bnMessages from '../../../messages/bn.json'
import enMessages from '../../../messages/en.json'

const { pathname } = vi.hoisted(() => ({ pathname: vi.fn() }))
vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => (
    <a href={String(href)} {...props}>
      {children}
    </a>
  ),
  usePathname: pathname,
  useRouter: () => ({ replace: vi.fn() }),
}))
const { searchParams } = vi.hoisted(() => ({ searchParams: { current: '' } }))
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(searchParams.current) }))
vi.mock('@/features/auth/actions', () => ({ logout: vi.fn() }))

const session = (exams: ExamKey[]): Session => ({
  profile: null,
  user: {
    accountStatus: 'active', addressConfirmed: true, displayName: 'Learner', email: 'learner@example.com', exams, features: [], startPage: 'home', id: 7,
    role: 'learner', supportMode: 'en', uiLocale: 'en',
  },
})

function show(at: string, who: null | Session, locale: 'bn' | 'en' = 'en', home = '/') {
  pathname.mockReturnValue(at)
  render(
    <NextIntlClientProvider locale={locale} messages={locale === 'en' ? enMessages : bnMessages} timeZone="UTC">
      <SupportModeProvider initialMode="en">
        <AppShell home={home} session={who}>the page</AppShell>
      </SupportModeProvider>
    </NextIntlClientProvider>,
  )
}
const linksIn = (element: HTMLElement) => within(element).getAllByRole('link').map((link) => [link.textContent?.trim(), link.getAttribute('href')])
const linksToExam = () => screen.queryAllByRole('link').filter((link) => link.getAttribute('href')?.startsWith('/exams'))

beforeEach(() => {
  vi.clearAllMocks()
  searchParams.current = ''
})

describe('the navigation of the exam area (#136)', () => {
  test.each([
    ['en', 'Exam practice', ['Today', 'Practise', 'Words', 'Results', 'Exams'], 'All of Vashabid'],
    ['bn', 'পরীক্ষার প্রস্তুতি', ['আজ', 'অনুশীলন', 'শব্দ', 'ফলাফল', 'পরীক্ষা'], 'পুরো ভাষাবিদ'],
  ] as const)('holds the tabs of the DTZ, the hub and one link to the rest of the site (%s)', (locale, label, names, rest) => {
    show('/exams/dtz-b1', session(['dtz-b1', 'lid']), locale)

    expect(linksIn(screen.getByRole('navigation', { name: label }))).toEqual([
      [names[0], '/exams/dtz-b1'],
      [names[1], '/exams/dtz-b1/practise'],
      [names[2], '/exams/dtz-b1/words'],
      [names[3], '/exams/dtz-b1/results'],
      [names[4], '/exams'],
    ])
    expect(screen.getByRole('link', { name: rest })).toHaveAttribute('href', '/')
    // It stands in the place of the site's own header.
    expect(screen.queryByTestId('site-header')).toBeNull()
  })

  test('the tabs of "Leben in Deutschland" keep the way back to Today (#216)', () => {
    searchParams.current = 'from=today'
    show('/exams/lid', session(['dtz-b1', 'lid']))

    expect(linksIn(screen.getByRole('navigation', { name: 'Exam practice' })).map(([, href]) => href)).toEqual([
      '/exams/lid?from=today', '/exams/lid/cards?from=today', '/exams/lid?from=today#quiz', '/exams/lid?from=today#test', '/exams',
    ])
  })

  test('says which exam this is and switches to the others, where the header stands (#216)', () => {
    show('/exams/lid', session(['dtz-b1', 'lid']))

    const header = within(screen.getByTestId('exam-header'))
    expect(header.getByText('Leben in Deutschland')).toHaveAttribute('lang', 'de')
    expect(header.getByRole('button', { name: 'Switch exam' })).toBeInTheDocument()
  })

  test('holds the tabs of "Leben in Deutschland" on its pages (#216)', () => {
    show('/exams/lid/cards', session(['dtz-b1', 'lid']))

    expect(linksIn(screen.getByRole('navigation', { name: 'Exam practice' }))).toEqual([
      ['Overview', '/exams/lid'], ['Cards', '/exams/lid/cards'], ['Quiz', '/exams/lid#quiz'], ['Test', '/exams/lid#test'], ['Exams', '/exams'],
    ])
  })

  test.each([
    ['dtz-b1', ['/exams/dtz-b1', '/exams/dtz-b1/practise', '/exams/dtz-b1/words', '/exams/dtz-b1/results']],
    ['lid', ['/exams/lid', '/exams/lid/cards', '/exams/lid#quiz', '/exams/lid#test']],
  ] as const)('leads an account with only %s to nothing of the other exam, and has no tab for the hub (#213)', (exam, hrefs) => {
    show(exams[exam].home, session([exam]))

    expect(linksIn(screen.getByRole('navigation', { name: 'Exam practice' })).map(([, href]) => href)).toEqual(hrefs)
  })

  test('the link from the rest of the site leads to "Leben in Deutschland" for an account with only that (#213)', () => {
    show('/words', session(['lid']))

    expect(linksToExam().map((link) => link.getAttribute('href'))).toEqual(['/exams/lid'])
  })

  test.each([
    ['/exams/dtz-b1', 'Today'],
    ['/exams/dtz-b1/practise', 'Practise'],
    ['/exams/dtz-b1/practise/speaking/12', 'Practise'],
    ['/exams/dtz-b1/words/wohnen', 'Words'],
    ['/exams/dtz-b1/results', 'Results'],
    ['/exams/lid/quiz/staat', 'Quiz'],
    ['/exams/lid/test/4', 'Test'],
  ])('marks where one is: %s', (at, name) => {
    show(at, session(['dtz-b1', 'lid']))

    const current = within(screen.getByRole('navigation', { name: 'Exam practice' })).getAllByRole('link').filter((link) => link.hasAttribute('aria-current'))
    expect(current.map((link) => link.textContent?.trim())).toEqual([name])
  })

  test('one link leads back from the rest of the site', () => {
    show('/words', session(['dtz-b1', 'lid']))

    expect(screen.getByTestId('site-header')).toBeInTheDocument()
    // With more than one exam it is to the hub, which lists them (#215).
    expect(linksToExam().map((link) => [link.textContent?.trim(), link.getAttribute('href')])).toEqual([['Exams', '/exams']])
  })

  test('that link leads straight to the exam of an account with one (#215)', () => {
    show('/words', session(['dtz-b1']))

    expect(linksToExam().map((link) => [link.textContent?.trim(), link.getAttribute('href')])).toEqual([['Exam practice', '/exams/dtz-b1']])
  })

  test('that link is "Exams" in Bangla too (#216)', () => {
    show('/words', session(['dtz-b1', 'lid']), 'bn')

    expect(linksToExam().map((link) => link.textContent?.trim())).toEqual(['পরীক্ষা'])
  })

  test('the hub belongs to no exam: it stands in the site’s frame (#215)', () => {
    show('/exams', session(['dtz-b1', 'lid']))

    expect(screen.getByTestId('site-header')).toBeInTheDocument()
    expect(screen.queryByTestId('exam-header')).toBeNull()
  })

  test.each(['/exams/dtz-b1', '/exams/lid'])('the logo leads to the start page %s of an account that chose an exam (#213)', (home) => {
    show('/words', session(['dtz-b1', 'lid']), 'en', home)
    expect(within(screen.getByTestId('site-header')).getByRole('link', { name: 'Vashabid. Exam overview' })).toHaveAttribute('href', home)
  })

  test('the logo leads to the regular home for everybody else', () => {
    show('/words', session(['dtz-b1', 'lid']))
    expect(within(screen.getByTestId('site-header')).getByRole('link', { name: 'Vashabid. Home' })).toHaveAttribute('href', '/')
  })

  test.each(['/review', '/grammar/dative', '/shadowing'])('%s opened from the plan of the exam stands in the exam frame, and elsewhere in the site\'s (#170)', (at) => {
    searchParams.current = 'from=exam'
    show(at, session(['dtz-b1', 'lid']))
    expect(screen.getByTestId('exam-header')).toBeInTheDocument()
    expect(screen.queryByTestId('site-header')).toBeNull()

    for (const other of ['', 'from=elsewhere', 'from=exam&from=x']) {
      document.body.innerHTML = ''
      searchParams.current = other
      show(at, session(['dtz-b1', 'lid']))
      expect(screen.getByTestId('site-header')).toBeInTheDocument()
    }
  })

  test('another page of the site does not take the exam frame with the same word', () => {
    searchParams.current = 'from=exam'
    show('/words', session(['dtz-b1', 'lid']))
    expect(screen.getByTestId('site-header')).toBeInTheDocument()
  })

  test.each([
    ['a visitor', null],
    ['an account without any exam', session([])],
  ])('%s sees the normal site everywhere, and no link', (_who, who) => {
    for (const at of ['/words', '/exams/dtz-b1']) {
      document.body.innerHTML = ''
      show(at, who)
      expect(screen.getByTestId('site-header')).toBeInTheDocument()
      expect(linksToExam()).toEqual([])
    }
  })
})
