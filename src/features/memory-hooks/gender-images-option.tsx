'use client'

import { useTranslations } from 'next-intl'
import { useId } from 'react'

/** The settings page's switch for the gender images on nouns (#86), for a learner. */
export function GenderImagesOption({ defaultChecked }: { defaultChecked: boolean }) {
  const t = useTranslations('MemoryHooks')
  const id = useId()

  return (
    <label
      className="flex cursor-pointer items-start gap-3 rounded-xl border border-border bg-surface-muted p-4 transition hover:border-brand-300 dark:hover:border-brand-700"
      htmlFor={id}
    >
      <input
        aria-describedby={`${id}-description`}
        className="mt-1 size-4 shrink-0 accent-brand-700"
        data-testid="gender-images-option"
        defaultChecked={defaultChecked}
        id={id}
        name="genderImages"
        type="checkbox"
      />
      <span className="min-w-0">
        <span className="block text-sm font-semibold text-foreground">{t('genderOption')}</span>
        <span className="mt-1 block text-sm text-muted" id={`${id}-description`}>
          {t('genderOptionDescription')}
        </span>
      </span>
    </label>
  )
}
