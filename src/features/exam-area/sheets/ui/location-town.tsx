'use client'

import { MapPin } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useState } from 'react'

import { Button } from '@/components/ui'
import { townAt } from '../actions'

type Answer = 'denied' | 'failed' | 'looking' | 'none' | null

/** Some 1 km: enough for a town, and no more than that leaves the device. */
const twoPlaces = (degrees: number) => Math.round(degrees * 100) / 100

/**
 * The town from the device's location, for the town in the head of the sheet (#257). The location is asked for at the
 * tap alone; the server gives back the town's name and keeps nothing. Where it does not work, the learner types it.
 */
export function LocationTown({ onFound, town }: { onFound: (found: string, before: string) => void; town: string }) {
  const t = useTranslations('ExamSheets.location')
  const [answer, setAnswer] = useState<Answer>(null)
  const isLooking = answer === 'looking'

  function look() {
    if (isLooking) return
    if (!navigator.geolocation) return setAnswer('failed')
    setAnswer('looking')
    navigator.geolocation.getCurrentPosition(
      ({ coords }) =>
        void townAt(twoPlaces(coords.latitude), twoPlaces(coords.longitude))
          .then((found) => {
            if (found) onFound(found, town)
            setAnswer(found ? null : 'none')
          })
          .catch(() => setAnswer('failed')),
      (error) => setAnswer(error.code === error.PERMISSION_DENIED ? 'denied' : 'failed'),
      { maximumAge: 10 * 60_000, timeout: 15_000 },
    )
  }

  return (
    <div className="space-y-1">
      {/* Not `disabled`, which would drop the focus from the button just pressed. */}
      <Button aria-disabled={isLooking || undefined} onClick={look} variant="secondary">
        <MapPin aria-hidden="true" size={16} />
        {t(isLooking ? 'looking' : 'use')}
      </Button>
      <p className="text-sm text-muted">{t('hint')}</p>
      <div aria-label={t('title')} role="status">
        {answer && answer !== 'looking' ? <p className="text-sm font-semibold text-foreground">{t(answer)}</p> : null}
      </div>
    </div>
  )
}
