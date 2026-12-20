import { BookOpen, Headphones, Landmark, MessageSquare, PencilLine, Sparkles } from 'lucide-react'
import type { ReactNode } from 'react'

import type { PlanKind } from '../plan'
import type { ReadinessArea } from '../readiness/readiness'

export type DesignArea = 'hoeren' | 'lesen' | 'lid' | 'neutral' | 'schreiben' | 'sprechen'

const icons: Record<DesignArea, typeof BookOpen> = { hoeren: Headphones, lesen: BookOpen, lid: Landmark, neutral: Sparkles, schreiben: PencilLine, sprechen: MessageSquare }

/** The area colour a plan entry is drawn in: the exam's areas have their own, the rest are neutral. */
export const areaOfKind = (kind: PlanKind): DesignArea =>
  kind === 'hoeren' ? 'hoeren' : kind === 'lesen' ? 'lesen' : kind === 'writing' ? 'schreiben' : kind === 'speaking' ? 'sprechen' : kind === 'lid' ? 'lid' : 'neutral'

export const areaOfReadiness = (area: ReadinessArea): DesignArea => area

export const areaClass = (area: DesignArea) => `ds-a-${area}`

/** The tile with an area's icon (shown by the theme's flag: Quiet has none). */
export function AreaTile({ area }: { area: DesignArea }): ReactNode {
  const Icon = icons[area]
  return (
    <span aria-hidden="true" className="ed-area-tile">
      <Icon className="ds-icon" />
    </span>
  )
}
