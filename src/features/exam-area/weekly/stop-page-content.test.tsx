import { NextIntlClientProvider } from 'next-intl'
import { beforeEach, describe, expect, test, vi } from 'vitest'

import { act, fireEvent, render, screen } from '@/test/render'
import bnMessages from '../../../../messages/bn.json'
import enMessages from '../../../../messages/en.json'
import { StopPageContent } from './stop-page-content'

const { actions } = vi.hoisted(() => ({ actions: { stopWeeklyEmail: vi.fn() } }))
vi.mock('./actions', () => actions)

const show = (locale: 'bn' | 'en' = 'en') =>
  render(
    <NextIntlClientProvider locale={locale} messages={locale === 'en' ? enMessages : bnMessages} timeZone="UTC">
      <StopPageContent account="7" token="abc" />
    </NextIntlClientProvider>,
  )

beforeEach(() => actions.stopWeeklyEmail.mockReset())

describe('stopping the weekly email from its link (#161)', () => {
  test('opening the link changes nothing; the button stops it', async () => {
    actions.stopWeeklyEmail.mockResolvedValue({ status: 'stopped' })
    show()
    expect(screen.getByRole('heading', { level: 1, name: 'Weekly email' })).toBeVisible()
    expect(actions.stopWeeklyEmail).not.toHaveBeenCalled()
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Stop the weekly email' })))
    const sent = actions.stopWeeklyEmail.mock.calls[0][1] as FormData
    expect([sent.get('account'), sent.get('token')]).toEqual(['7', 'abc'])
    expect(await screen.findByText(/The weekly email is off\./)).toBeVisible()
  })

  test('a link that does not work says so', async () => {
    actions.stopWeeklyEmail.mockResolvedValue({ status: 'dead-link' })
    show()
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Stop the weekly email' })))
    expect(await screen.findByText(/This link does not work/)).toBeVisible()
  })

  test('in Bangla', () => {
    show('bn')
    expect(screen.getByRole('button', { name: 'সাপ্তাহিক ইমেইল বন্ধ করুন' })).toBeVisible()
  })
})
