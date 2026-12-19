'use client'

import { useLocale, useTranslations } from 'next-intl'
import { useSearchParams } from 'next/navigation'
import { useTransition } from 'react'

import { SegmentedControl } from '@/components/ds'
import { usePathname, useRouter } from '@/features/i18n/navigation'
import { locales, type Locale } from '@/features/i18n/types'
import { leaveWith } from '@/lib/leave-question'
import { inLanguage, RETURN_PARAMETER, returnAddress } from '@/lib/private-installation/return-address'

/** The interface language, English or Bangla, as a switch. The page stays where it is (and may ask first, #166). */
export function FrameLanguage({ name = 'frame-language' }: { name?: string }) {
  const locale = useLocale()
  const t = useTranslations('Frame')
  const languages = useTranslations('Languages')
  const pathname = usePathname()
  const router = useRouter()
  const searchParams = useSearchParams()
  const [pending, startTransition] = useTransition()

  function change(next: string) {
    if (next === locale) return
    const search = new URLSearchParams(searchParams)
    const back = returnAddress(search.get(RETURN_PARAMETER))
    if (back) search.set(RETURN_PARAMETER, inLanguage(back, next as Locale))
    const query = search.toString()
    const href = `${pathname}${query ? `?${query}` : ''}${window.location.hash}`
    leaveWith(() => startTransition(() => router.replace(href, { locale: next as Locale })))
  }

  return (
    <SegmentedControl
      className={pending ? 'ds-busy' : undefined}
      label={t('account.language')}
      name={name}
      onValueChange={change}
      // Not a span around the name: the control styles every span inside it, which would give it the unchosen colour.
      options={locales.map((value) => ({ label: <bdi lang={value}>{languages(value)}</bdi>, value }))}
      value={locale}
    />
  )
}
