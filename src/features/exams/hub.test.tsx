import { NextIntlClientProvider } from 'next-intl'
import { beforeEach, describe, expect, test, vi } from 'vitest'

import { render, screen } from '@/test/render'
import bnMessages from '../../../messages/bn.json'
import enMessages from '../../../messages/en.json'

const { findExam, findLid, getSession } = vi.hoisted(() => ({ findExam: vi.fn(), findLid: vi.fn(), getSession: vi.fn() }))
vi.mock('@/features/auth/session.server', () => ({ getSession }))
vi.mock('@/features/exam-area/profile-repository', () => ({
  PayloadExamProfiles: class {
    find = findExam
    findLid = findLid
  },
}))
vi.mock('next-intl/server', () => ({ getTranslations: async () => (key: string) => key }))
vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => (
    <a href={String(href)} {...props}>
      {children}
    </a>
  ),
}))

import ExamsHubPage, { generateMetadata } from '../../../app/(frontend)/[locale]/exams/(hub)/page'
import HubGate from '../../../app/(frontend)/[locale]/exams/(hub)/layout'

const session = (exams: string[]) => ({ profile: null, user: { accountStatus: 'active', exams, features: [], id: 7 } })
const params = Promise.resolve({ locale: 'en' as const })

async function show(locale: 'bn' | 'en' = 'en') {
  const page = await ExamsHubPage()
  render(
    <NextIntlClientProvider locale={locale} messages={locale === 'en' ? enMessages : bnMessages} timeZone="Europe/Berlin">
      {page}
    </NextIntlClientProvider>,
  )
}
const rows = () => screen.queryAllByRole('link').map((link) => [link.getAttribute('href'), link.textContent])

const isNotFound = (work: () => Promise<unknown>) => expect(work()).rejects.toMatchObject({ digest: 'NEXT_HTTP_ERROR_FALLBACK;404' })

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers({ now: new Date('2027-01-10T12:00:00Z'), toFake: ['Date'] })
  findExam.mockResolvedValue(null)
  findLid.mockResolvedValue({ date: null, state: null })
})

describe('the exams hub (#215)', () => {
  test('lists the exams of the account in the order of the registry, each with what is next and a link to its home', async () => {
    getSession.mockResolvedValue(session(['lid', 'dtz-b1']))
    findExam.mockResolvedValue({ examDate: '2027-03-05' })

    await show()

    expect(screen.getByRole('heading', { level: 1, name: 'Your exams' })).toBeInTheDocument()
    expect(rows()).toEqual([
      ['/exams/dtz-b1', 'DTZ B1Exam on March 5, 2027'],
      ['/exams/lid', 'Leben in DeutschlandNo date yet'],
    ])
    expect(screen.getByText('Leben in Deutschland')).toHaveAttribute('lang', 'de')
    expect(screen.getByText('DTZ B1')).toHaveAttribute('lang', 'de')
  })

  test('takes the date of each exam from its own field; a date that has passed is not next', async () => {
    getSession.mockResolvedValue(session(['dtz-b1', 'lid']))
    findExam.mockResolvedValue({ examDate: '2027-01-09' })
    findLid.mockResolvedValue({ date: '2027-01-10', state: null })

    await show()

    expect(rows().map(([, text]) => text)).toEqual(['DTZ B1No date yet', 'Leben in DeutschlandTest on January 10, 2027'])
  })

  test('is there with one exam too, and reads nothing of the other', async () => {
    getSession.mockResolvedValue(session(['lid']))

    await show()

    expect(rows().map(([href]) => href)).toEqual(['/exams/lid'])
    expect(findExam).not.toHaveBeenCalled()
  })

  test('speaks Bangla, the names stay German', async () => {
    getSession.mockResolvedValue(session(['dtz-b1']))

    await show('bn')

    expect(screen.getByRole('heading', { level: 1, name: 'আপনার পরীক্ষাগুলো' })).toBeInTheDocument()
    expect(rows()).toEqual([['/exams/dtz-b1', 'DTZ B1এখনও তারিখ নেই']])
  })

  test.each([
    ['a visitor', null],
    ['an account without any exam', session([])],
  ])('is not found for %s, its title neither', async (_who, found) => {
    getSession.mockResolvedValue(found)

    await isNotFound(() => ExamsHubPage())
    await isNotFound(() => generateMetadata({ params }))
  })
})

describe('the gate of the hub, which decides before its loading state', () => {
  const gate = () => HubGate({ children: 'the hub' })

  test('lets an account with an exam through, and nobody else', async () => {
    getSession.mockResolvedValue(session(['lid']))
    expect(await gate()).toBe('the hub')

    for (const found of [null, session([])]) {
      getSession.mockResolvedValue(found)
      await isNotFound(gate)
    }
  })
})
