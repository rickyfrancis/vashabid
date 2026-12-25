import { NextIntlClientProvider } from 'next-intl'
import { beforeEach, describe, expect, test, vi } from 'vitest'

import { render, screen } from '@/test/render'
import enMessages from '../../../messages/en.json'

const { getSession } = vi.hoisted(() => ({ getSession: vi.fn() }))
vi.mock('@/features/auth/session.server', () => ({ getSession }))
vi.mock('@/features/i18n/navigation', () => ({ Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => <a href={String(href)} {...props}>{children}</a> }))

import { BackToExamFrom } from './back-to-exam-from'

const show = async (from: unknown) =>
  render(<NextIntlClientProvider locale="en" messages={enMessages} timeZone="UTC">{await BackToExamFrom({ from })}</NextIntlClientProvider>)

beforeEach(() => getSession.mockResolvedValue({ profile: null, user: { accountStatus: 'active', exams: ['dtz-b1', 'lid'], features: [], id: 7 } }))

describe('the way back from a page that the exam plan opened (#170)', () => {
  test('leads to the exam overview', async () => {
    await show('exam')
    expect(screen.getByRole('link', { name: 'Back to the exam overview' })).toHaveAttribute('href', '/exams/dtz-b1')
  })

  test.each([undefined, 'elsewhere', ['exam', 'exam'], 'https://example.org'])('is not there for %j', async (from) => {
    await show(from)
    expect(screen.queryByTestId('back-to-exam')).toBeNull()
  })

  test.each([['a visitor', null], ['an account without the exam feature', { profile: null, user: { features: ['ai'], id: 7 } }]])('is not there for %s', async (_who, session) => {
    getSession.mockResolvedValue(session)
    await show('exam')
    expect(screen.queryByTestId('back-to-exam')).toBeNull()
  })
})
