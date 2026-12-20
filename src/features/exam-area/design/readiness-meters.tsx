import { useTranslations } from 'next-intl'

import { Meter } from '@/components/ds'
import { germanReadinessAreas } from '../readiness/german-areas'
import type { AreaReadiness } from '../readiness/readiness'
import { areaClass, AreaTile } from './areas'

const inPercent = (area: AreaReadiness['area']) => area === 'hoeren' || area === 'lesen'

/**
 * How ready the learner is per area (#161) as meters with the lines of the exam as marks; an area without enough data
 * says so and shows no bar. Never one number for all areas. The numbers are those of the Results page.
 */
export function ReadinessMeters({ areas }: { areas: readonly AreaReadiness[] }) {
  const t = useTranslations('ExamArea.readiness')
  const marks = useTranslations('ExamHome.readiness')
  return (
    <ul className="ed-ready">
      {areas.map(({ area, lines, now }) => {
        const name = t(`areas.${area}`)
        const german = germanReadinessAreas[area]
        const value = now ? Math.min(100, (now.points * 100) / lines.max) : null
        const shown = now ? (inPercent(area) ? t('percent', { points: now.points }) : t('points', { max: lines.max, points: now.points })) : null
        const scale = (points: number) => (points * 100) / lines.max
        return (
          <li className={`ed-ready-row ${areaClass(area)}`} key={area}>
            <AreaTile area={area} />
            <div>
              <div className="ed-ready-top">
                <span lang="de">{german}</span>
                <span className="ed-ready-state">
                  {now ? <><strong>{t(`levels.${now.level}`)}</strong>{' · '}{shown}</> : t('notEnough')}
                </span>
              </div>
              <Meter
                label={`${name} (${german})`}
                marks={[
                  ...(lines.A2 === null ? [] : [{ at: scale(lines.A2), label: marks('markA2') }]),
                  { at: scale(lines.B1), label: marks(lines.A2 === null ? 'markPass' : 'markB1') },
                ]}
                noDataLabel={name}
                value={value}
              />
            </div>
          </li>
        )
      })}
    </ul>
  )
}
