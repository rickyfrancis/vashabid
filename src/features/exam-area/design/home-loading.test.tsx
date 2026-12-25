import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, test, vi } from 'vitest'

import { render, screen } from '@/test/render'
import enMessages from '../../../../messages/en.json'
import { ExamHomeLoading, ExamHomeLook } from './home-loading'

vi.mock('@/features/i18n/navigation', () => ({ Link: (props: React.ComponentProps<'a'>) => <a {...props} />, usePathname: () => '/exams/dtz-b1' }))

const show = (newLook: boolean) =>
  render(
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <ExamHomeLook newLook={newLook}><ExamHomeLoading cards={6} /></ExamHomeLook>
    </NextIntlClientProvider>,
  )

/** The loading state of the three pages takes the look the page will have (#174, G16). */
describe('the loading state of Today, Practise and Progress', () => {
  test('is the new design’s where the page will be', () => {
    const { container } = show(true)
    expect(screen.getByRole('status', { name: enMessages.Common.loading })).toBeVisible()
    expect(container.querySelector('.ds-root .ds-skeleton')).not.toBeNull()
    // As many cards as the page asks for: a shorter one shows the site's footer, which then jumps away.
    expect(container.querySelectorAll('.ed-stack')).toHaveLength(6)
  })

  test('stays today’s where the page is today’s', () => {
    const { container } = show(false)
    expect(screen.getByRole('status', { name: enMessages.Common.loading })).toBeTruthy()
    expect(container.querySelector('.ds-root')).toBeNull()
  })
})
