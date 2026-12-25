import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, test, vi } from 'vitest'

import { render, screen, within } from '@/test/render'
import bnMessages from '../../../../messages/bn.json'
import enMessages from '../../../../messages/en.json'
import { LearningPageContent, LearningScreen } from './learning-screens'
import type { LearningMaterial } from './parts'

vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => <a href={String(href)} {...props}>{children}</a>,
}))

const material = (studied: number, total: number, strategy = true): LearningMaterial => ({ schreiben: { letters: { studied, total }, strategy } })

test('the redesigned Learning tab has the settings button, as Practise does (#206)', () => {
  render(
    <NextIntlClientProvider locale="en" messages={enMessages} timeZone="UTC">
      <LearningScreen material={material(1, 3)} settings={<button type="button">Settings</button>} />
    </NextIntlClientProvider>,
  )
  expect(screen.getByRole('button', { name: 'Settings' })).toBeVisible()
})

describe.each([['the design', LearningScreen], ['the older page', LearningPageContent]])('the Learning tab (#206) in %s', (_name, Page) => {
  const show = (given: LearningMaterial, locale: 'bn' | 'en' = 'en') =>
    render(
      <NextIntlClientProvider locale={locale} messages={locale === 'en' ? enMessages : bnMessages} timeZone="UTC">
        <Page material={given} />
      </NextIntlClientProvider>,
    )

  test('is the other side of the switch', () => {
    show(material(1, 3))
    expect(screen.getByRole('heading', { level: 1, name: 'Learning' })).toBeVisible()
    const nav = screen.getByRole('navigation', { name: 'Practise or Learning' })
    expect(within(nav).getByRole('link', { name: 'Learning' })).toHaveAttribute('aria-current', 'page')
    expect(within(nav).getByRole('link', { name: 'Practise' })).not.toHaveAttribute('aria-current')
  })

  test('lists Schreiben with what is in it', () => {
    show(material(1, 3))
    const row = screen.getByRole('link', { name: /Schreiben/ })
    expect(row).toHaveAttribute('href', '/exams/dtz-b1/practise/learning/writing')
    expect(row).toHaveTextContent('Letters · 1 of 3 studied')
    expect(row).toHaveTextContent('How the writing part works')
  })

  test('names only what the part has', () => {
    show(material(0, 2, false))
    expect(screen.getByRole('link', { name: /Schreiben/ })).not.toHaveTextContent('How the writing part works')
  })

  test('does not show a part without material', () => {
    show(material(0, 0, false))
    expect(screen.queryByRole('link', { name: /Schreiben/ })).toBeNull()
    expect(screen.getByText('There is no learning material yet.')).toBeVisible()
  })

  test('speaks Bangla', () => {
    show(material(1, 3), 'bn')
    expect(screen.getByRole('heading', { level: 1, name: 'শেখা' })).toBeVisible()
    expect(screen.getByRole('link', { name: /Schreiben/ })).toHaveTextContent('চিঠি · 3টির মধ্যে 1টি পড়া হয়েছে')
  })
})
