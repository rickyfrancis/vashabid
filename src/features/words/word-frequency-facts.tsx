import { useFormatter, useTranslations } from 'next-intl'

import type { CoverageViewModel } from '@/features/batches/types'
import { Link } from '@/features/i18n/navigation'
import { cn } from '@/lib/cn'
import { commonnessLevels, type Commonness, type UsedInViewModel } from './commonness'
import type { WordFrequencyViewModel } from './types'

/** Percent figures (Wörter stores percent), to two decimals. */
export function useCoveragePercent(fractionDigits = 2) {
  const format = useFormatter()
  return (percent: number) =>
    format.number(percent / 100, {
      maximumFractionDigits: fractionDigits,
      minimumFractionDigits: fractionDigits,
      style: 'percent',
    })
}

function Fact({ children, label }: { children: React.ReactNode; label: string }) {
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <dt className="text-muted">{label}</dt>
      <dd className="text-right font-semibold tabular-nums text-foreground">{children}</dd>
    </div>
  )
}

/** How common a word is, in words, with a bar of four steps beside it. */
function CommonnessFact({ commonness, label }: { commonness: Commonness; label: string }) {
  const t = useTranslations('WordFigures.commonness')
  const level = commonnessLevels.indexOf(commonness) + 1
  return (
    <Fact label={label}>
      <span className="flex items-center justify-end gap-2 whitespace-nowrap">
        {t(commonness)}
        <span aria-hidden="true" className="flex shrink-0 gap-0.5" data-level={level}>
          {commonnessLevels.map((step, index) => (
            <span
              className={cn('h-3 w-2 rounded-sm border border-brand-700 dark:border-brand-300', index < level && 'bg-brand-700 dark:bg-brand-300')}
              key={step}
            />
          ))}
        </span>
      </span>
    </Fact>
  )
}

/**
 * A word's measured figures at a glance: rank, batch (linking to the batch
 * page), the coverage of the words up to it, how common it is in speech and in
 * writing and, for a flagged word, in which it is more common. Rows of a
 * `<dl>`.
 */
export function WordFrequencyFacts({
  coverage,
  frequency,
  moreCommonIn = null,
  usedIn = null,
}: {
  coverage: CoverageViewModel | null
  frequency: WordFrequencyViewModel | null
  moreCommonIn?: 'spoken' | 'written' | null
  usedIn?: null | UsedInViewModel
}) {
  const t = useTranslations('WordFigures')
  const percent = useCoveragePercent()

  return (
    <>
      {frequency ? (
        <>
          <Fact label={t('rankLabel')}>{frequency.rank}</Fact>
          <Fact label={t('batchLabel')}>
            <Link
              className="rounded-md underline underline-offset-4 hover:text-brand-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:hover:text-brand-200"
              href={`/batches/${frequency.batch}`}
            >
              {frequency.batch}
            </Link>
          </Fact>
        </>
      ) : null}
      {coverage ? (
        <>
          <Fact label={t('coverageSpokenLabel')}>{percent(coverage.spoken)}</Fact>
          <Fact label={t('coverageWrittenLabel')}>{percent(coverage.written)}</Fact>
        </>
      ) : null}
      {usedIn ? (
        <>
          <CommonnessFact commonness={usedIn.spoken} label={t('usedInSpeech')} />
          <CommonnessFact commonness={usedIn.written} label={t('usedInWriting')} />
        </>
      ) : null}
      {moreCommonIn ? (
        <div className="py-3">
          <dt className="font-semibold text-foreground">
            {t(moreCommonIn === 'spoken' ? 'moreCommonInSpeech' : 'moreCommonInWriting')}
          </dt>
          <dd className="mt-1 text-muted">{t('moreCommonInSource')}</dd>
        </div>
      ) : null}
    </>
  )
}
