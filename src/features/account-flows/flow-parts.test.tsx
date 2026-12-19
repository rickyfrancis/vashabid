import { NextIntlClientProvider } from 'next-intl'
import { expect, test, vi } from 'vitest'

import bn from '../../../messages/bn.json'
import en from '../../../messages/en.json'
import { render, screen } from '@/test/render'

vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, locale, ...rest }: { children: React.ReactNode; href: string; locale?: string }) => (
    <a href={locale ? `/${locale}${href}` : href} {...rest}>{children}</a>
  ),
  usePathname: () => '/reset-password',
}))
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams('token=abc') }))

import { DeletedNotice, FlowCard } from './flow-parts'

function show(ui: React.ReactElement, locale: 'bn' | 'en' = 'en') {
  return render(<NextIntlClientProvider locale={locale} messages={{ bn, en }[locale]}>{ui}</NextIntlClientProvider>)
}

test('the card stands in the design system root, with the legal links and the other language below', () => {
  const { container } = show(<FlowCard title="Sign in">x</FlowCard>)
  expect(container.querySelector('.flow-auth.ds-root .flow-card')).not.toBeNull()
  expect(screen.getByRole('link', { name: 'Privacy policy' }).getAttribute('href')).toBe('/privacy')
  expect(screen.getByRole('link', { name: 'Legal notice (Impressum)' }).getAttribute('href')).toBe('/legal-notice')
  expect(screen.getByRole('link', { name: 'Terms of use' }).getAttribute('href')).toBe('/terms')
  // The token stays: switching the language must not lose the link somebody is using.
  expect(screen.getByRole('link', { name: 'বাংলা' }).getAttribute('href')).toBe('/bn/reset-password?token=abc')
  expect(screen.queryByRole('complementary')).toBeNull()
})

test('the side panel is there where asked for, with a German line marked as German', () => {
  show(<FlowCard side title="Sign in">x</FlowCard>, 'bn')
  const side = screen.getByRole('complementary', { name: bn.AccountFlow.sideLabel })
  expect(side.querySelector('[lang="de"]')).not.toBeNull()
  expect(screen.getByRole('link', { name: 'English' }).getAttribute('href')).toBe('/en/reset-password?token=abc')
})

test('a deleted account is said in the card, by the focus', () => {
  show(<DeletedNotice />)
  expect(document.activeElement).toBe(screen.getByTestId('account-deleted'))
  expect(screen.getByTestId('account-deleted').textContent).toBe(en.Account.deleted)
  expect(screen.getByTestId('account-deleted').querySelector('.ds-notice')).not.toBeNull()
})
