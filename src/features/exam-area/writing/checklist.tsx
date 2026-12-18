import { useTranslations } from 'next-intl'

import { Card } from '@/components/ui'

const checks = ['points', 'frame', 'address', 'verb', 'link', 'capitals', 'endings'] as const

/** What to look for in one's own letter where nobody else has. */
export function Checklist() {
  const t = useTranslations('ExamWriting.checklist')
  return (
    <Card aria-label={t('title')} className="p-5" role="region">
      <h2 className="font-display text-2xl font-semibold text-foreground">{t('title')}</h2>
      <ul className="mt-2 divide-y divide-border">
        {checks.map((check) => (
          <li key={check}>
            <label className="flex min-h-12 items-start gap-3 py-3 leading-7">
              <input className="mt-1 size-5 shrink-0 accent-brand-700 dark:accent-brand-300" type="checkbox" />
              {t(`items.${check}`)}
            </label>
          </li>
        ))}
      </ul>
    </Card>
  )
}
