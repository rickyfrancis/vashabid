import { useTranslations } from 'next-intl'

import { Badge } from '@/components/ui'
import type { CefrLevel } from '@/lib/content/cefr'

/** The CEFR level, with a discreet mark when Wörter estimated it from the rank. */
export function CefrBadge({
  estimated,
  level,
}: {
  estimated: boolean
  level: CefrLevel
}) {
  const t = useTranslations('WordFigures')

  return (
    <Badge tone="brand">
      {level}
      {estimated ? (
        <abbr
          className="ml-1 text-[0.7em] font-medium no-underline opacity-75"
          title={t('cefrEstimatedTitle')}
        >
          {t('cefrEstimatedShort')}
        </abbr>
      ) : null}
    </Badge>
  )
}
