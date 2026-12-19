'use client'

import { Cloud, CloudAlert, CloudCheck } from 'lucide-react'
import { useTranslations } from 'next-intl'

/** Whether what was given is kept. Null says nothing, but stays the place that is read out. */
export function SaveState({ state }: { state: 'saved' | 'saving' | 'unsent' | null }) {
  const t = useTranslations('Player.save')
  const Icon = state === 'saved' ? CloudCheck : state === 'unsent' ? CloudAlert : Cloud
  return (
    <span className="ds-pl-save" data-state={state ?? undefined} role="status">
      {state ? (
        <>
          <Icon aria-hidden="true" />
          <span>{t(state)}</span>
        </>
      ) : null}
    </span>
  )
}
