import { useTranslations } from 'next-intl'
import type { ReactNode } from 'react'

import { Badge } from '@/components/ui'
import { levelAreas, type LevelArea } from '@/features/exam/parts'
import type { PaperResult } from './paper'
import { germanAreaNames } from './paper-form-values'

/**
 * A result in the official form: the overall result, points and level of each level area with what is missing for the
 * next level, and the shortest way to B1. An area without points says why, if `open` names it, or that it was not done.
 */
export function LevelsTable({ id, open = {}, result }: { id: string; open?: Partial<Record<LevelArea, ReactNode>>; result: PaperResult }) {
  const t = useTranslations('ExamArea.results')
  const { areas, missingForB1, overall } = result
  return (
    <>
      <p className="text-xl font-semibold text-foreground">{overall ? t('overall', { level: t(`levels.${overall}`) }) : t('noOverall')}</p>
      <table className="w-full text-left">
        <tbody className="divide-y divide-border">
          {levelAreas.map((area) => {
            const each = areas[area]
            return (
              <tr className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2" key={area}>
                <th className="w-full font-semibold text-foreground" scope="row">
                  {t(`areas.${area}`)}
                  <span className="ml-2 text-sm font-normal text-muted" lang="de">{germanAreaNames[area]}</span>
                </th>
                {each ? (
                  <>
                    <td className="tabular-nums">{t('points', { max: each.max, points: each.points })}</td>
                    <td><Badge tone={each.level === 'B1' ? 'success' : 'neutral'}>{t(`levels.${each.level}`)}</Badge></td>
                    <td className="text-sm text-muted">
                      {each.missing ? t('toNext', { level: t(`levels.${each.missing.level}`), points: each.missing.points }) : null}
                    </td>
                  </>
                ) : (
                  <td className="text-muted">{open[area] ?? t('notDone')}</td>
                )}
              </tr>
            )
          })}
        </tbody>
      </table>
      {missingForB1 && missingForB1.length > 0 ? (
        <div>
          <p className="font-semibold text-foreground" id={`${id}-way`}>{t('missingTitle')}</p>
          <ul aria-labelledby={`${id}-way`} className="list-disc pl-5">
            {missingForB1.map(({ area, level, points }) => (
              <li key={area}>{t('missing', { area: t(`areas.${area}`), level: t(`levels.${level}`), points })}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </>
  )
}
