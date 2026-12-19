'use client'

import { useLocale, useTranslations } from 'next-intl'
import { useSearchParams } from 'next/navigation'
import { useId, useTransition } from 'react'
import { Select } from '@/components/ui'
import { leaveWith } from '@/lib/leave-question'
import { inLanguage, RETURN_PARAMETER, returnAddress } from '@/lib/private-installation/return-address'
import { usePathname, useRouter } from './navigation'
import { locales, type Locale } from './types'

export function LanguageSwitcher() {
  const selectId = useId()
  const currentLocale = useLocale()
  const pathname = usePathname()
  const router = useRouter()
  const searchParams = useSearchParams()
  const t = useTranslations('Languages')
  const [isPending, startTransition] = useTransition()

  function changeLocale(nextLocale: Locale) {
    if (nextLocale === currentLocale) return

    const search = new URLSearchParams(searchParams)
    // The sign-in page leads on to a page, which is to be in the new language too.
    const next = returnAddress(search.get(RETURN_PARAMETER))
    if (next) search.set(RETURN_PARAMETER, inLanguage(next, nextLocale))
    const query = search.toString()
    const hash = window.location.hash
    const href = `${pathname}${query ? `?${query}` : ''}${hash}`

    // A page may ask first, as for any way out of it (#166).
    leaveWith(() =>
      startTransition(() => {
        router.replace(href, { locale: nextLocale })
      }),
    )
  }

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <label className="text-sm font-semibold text-foreground" htmlFor={selectId}>
        {t('label')}
      </label>
      <Select
        aria-busy={isPending}
        disabled={isPending}
        id={selectId}
        onChange={(event) => changeLocale(event.target.value as Locale)}
        value={currentLocale}
      >
        {locales.map((locale) => (
          <option key={locale} value={locale}>
            {t(locale)}
          </option>
        ))}
      </Select>
    </div>
  )
}
