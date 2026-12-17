import { NextIntlClientProvider } from 'next-intl'
import { beforeEach, describe, expect, test, vi } from 'vitest'

import { fireEvent, render, screen } from '@/test/render'
import bnMessages from '../../../messages/bn.json'
import enMessages from '../../../messages/en.json'
import { AiConsentForm } from './ai-consent-form'

const { withdrawAiConsent } = vi.hoisted(() => ({ withdrawAiConsent: vi.fn() }))
vi.mock('./ai-consent-action', () => ({ withdrawAiConsent }))

const show = (locale: 'bn' | 'en' = 'en') =>
  render(
    <NextIntlClientProvider locale={locale} messages={locale === 'en' ? enMessages : bnMessages} timeZone="UTC">
      <AiConsentForm />
    </NextIntlClientProvider>,
  )

describe('withdrawing the agreement to AI in the settings (#140)', () => {
  beforeEach(() => void withdrawAiConsent.mockReset())

  test('says what follows, withdraws, and says that nothing is sent any more', async () => {
    withdrawAiConsent.mockResolvedValue({ kind: 'withdrawn' })
    show()
    expect(screen.getByText(/You agreed that an AI reads your letters/)).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Withdraw agreement' }))
    expect(await screen.findByText(/^Withdrawn\. /)).toBeVisible()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  test.each([
    ['fails', () => withdrawAiConsent.mockResolvedValue({ kind: 'failed' })],
    ['never arrives', () => withdrawAiConsent.mockRejectedValue(new TypeError('Failed to fetch'))],
  ])('says that the agreement still holds when it %s', async (_how, set) => {
    set()
    show()
    fireEvent.click(screen.getByRole('button', { name: 'Withdraw agreement' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/still holds/)
    expect(screen.getByRole('button', { name: 'Withdraw agreement' })).toBeEnabled()
  })

  test('is there in Bangla', () => {
    show('bn')
    expect(screen.getByRole('button', { name: 'সম্মতি ফিরিয়ে নিন' })).toBeVisible()
  })
})
