// @vitest-environment node
import { describe, expect, test, vi } from 'vitest'

const { getSession } = vi.hoisted(() => ({ getSession: vi.fn() }))
vi.mock('@/features/auth/session.server', () => ({ getSession }))
vi.mock('next-intl/server', () => ({ getTranslations: async () => (key: string) => key }))

import ExamNotFoundPage from '../../../app/(frontend)/[locale]/exam/not-found'
import SiteNotFoundPage from '../../../app/(frontend)/[locale]/not-found'

/** Where the way back of a missing page of the exam area leads (#213). */
describe('a page that is not there in the exam area', () => {
  const session = (exams: string[]) => ({ profile: null, user: { accountStatus: 'active', exams, features: [], id: 7 } })

  test.each([
    [['dtz-b1', 'lid'], '/exam'],
    [['dtz-b1'], '/exam'],
    [['lid'], '/exam/lid'],
  ])('leads an account with %j back to %s', async (granted, home) => {
    getSession.mockResolvedValue(session(granted))

    const shown = (await ExamNotFoundPage()) as unknown as { props: { children: { props: { href: string } } } }

    expect(shown.props.children.props.href).toBe(home)
  })

  test('is the site’s own for an account without any exam', async () => {
    getSession.mockResolvedValue(session([]))

    expect(((await ExamNotFoundPage()) as { type: unknown }).type).toBe(SiteNotFoundPage)
  })
})
