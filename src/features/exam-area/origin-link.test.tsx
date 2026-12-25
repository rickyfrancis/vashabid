import { NextIntlClientProvider } from 'next-intl'
import { beforeEach, expect, test, vi } from 'vitest'

import { render, screen } from '@/test/render'
import { ShadowingLink } from '@/features/shadowing/shadowing-link'
import { OriginLink } from './origin-link'

const at = vi.hoisted(() => ({ path: '', query: '' }))
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(at.query) }))
vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => <a href={String(href)} {...props}>{children}</a>,
}))

beforeEach(() => Object.assign(at, { path: '', query: 'from=exam' }))

test.each([
  ['/grammar/perfekt', '/grammar/passiv', '/grammar/passiv?from=exam'],
  ['/grammar/perfekt', '/grammar/passiv#exercises', '/grammar/passiv?from=exam#exercises'],
  ['/review', '/shadowing', '/shadowing?from=exam'],
  ['/shadowing', '/review', '/review?from=exam'],
  ['/exams/lid', '/exams/lid/cards', '/exams/lid/cards?from=exam'],
  ['/grammar/perfekt', '/grammar', '/grammar'],
  ['/review', '/words/haus', '/words/haus'],
])('on %s, opened from the exam plan, a link to %s leads to %s', (path, href, expected) => {
  at.path = path
  render(<OriginLink href={href}>on</OriginLink>)

  expect(screen.getByRole('link', { name: 'on' })).toHaveAttribute('href', expected)
})

test.each(['', 'from=elsewhere', 'from=exam&from=exam'])('with the query "%s" a link stays as it is', (query) => {
  Object.assign(at, { path: '/review', query })
  render(<OriginLink href="/grammar/passiv">on</OriginLink>)

  expect(screen.getByRole('link', { name: 'on' })).toHaveAttribute('href', '/grammar/passiv')
})

test.each([
  ['from=exam', '/en/shadowing?sentence=example-12&from=exam'],
  ['', '/en/shadowing?sentence=example-12'],
])('the link to shadow a sentence keeps the origin of the page (query "%s")', (query, href) => {
  Object.assign(at, { path: '/grammar/passiv', query })
  render(
    <NextIntlClientProvider locale="en" messages={{}}>
      <ShadowingLink sentence="example-12">shadow</ShadowingLink>
    </NextIntlClientProvider>,
  )

  expect(screen.getByRole('link', { name: 'shadow' })).toHaveAttribute('href', href)
})
