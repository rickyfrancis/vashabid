import { NextIntlClientProvider } from 'next-intl'
import { expect, test, vi } from 'vitest'

import en from '../../../messages/en.json'
import { render, screen } from '@/test/render'
import { DeadLink } from './dead-link'
import type { LinkKind } from './kinds'

vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, ...props }: React.ComponentProps<'a'>) => <a {...props}>{children}</a>,
}))

test.each<[LinkKind, string[]]>([
  // Whoever has accepted an invitation and forgotten the password has no use for another invitation.
  ['invitation', ['/login', '/forgot-password']],
  ['confirm-address', ['/login']],
  ['reset-password', ['/forgot-password']],
])('a dead link says where to go on: %s', (kind, hrefs) => {
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <DeadLink kind={kind} />
    </NextIntlClientProvider>,
  )

  expect(screen.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(hrefs)
})
