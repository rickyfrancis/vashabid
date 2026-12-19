'use client'

import { Cloud, CloudAlert, CloudCheck } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useState } from 'react'

/**
 * Whether what was given is kept; null shows nothing. A screen reader is not told of every save: only that an answer
 * was not sent, and then that it is kept after all.
 */
export function SaveState({ state }: { state: 'saved' | 'saving' | 'unsent' | null }) {
  const t = useTranslations('Player.save')
  const Icon = state === 'saved' ? CloudCheck : state === 'unsent' ? CloudAlert : Cloud
  const [told, setTold] = useState<'saved' | 'unsent' | null>(null)
  if (state === 'unsent' && told !== 'unsent') setTold('unsent')
  if (state === 'saved' && told === 'unsent') setTold('saved')
  if (state === 'saving' && told === 'saved') setTold(null)
  return (
    <>
      {state ? (
        <span className="ds-pl-save" data-state={state}>
          <Icon aria-hidden="true" />
          <span>{t(state)}</span>
        </span>
      ) : null}
      <span className="ds-sr-only" role="status">{told ? t(told) : ''}</span>
    </>
  )
}
