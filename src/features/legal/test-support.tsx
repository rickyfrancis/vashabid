import { NextIntlClientProvider } from 'next-intl'

import bnMessages from '../../../messages/bn.json'
import enMessages from '../../../messages/en.json'
import type { Locale } from '@/features/i18n/types'
import type { Operator } from '@/lib/operator'
import { render } from '@/test/render'

export const operator: Operator = {
  address: ['Example Street 1', '12345 Example Town', 'Germany'],
  email: 'contact@example.com',
  name: 'Erika Mustermann',
}

export function renderIn(locale: Locale, page: React.ReactElement) {
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === 'en' ? enMessages : bnMessages} timeZone="UTC">
      {page}
    </NextIntlClientProvider>,
  )
}
