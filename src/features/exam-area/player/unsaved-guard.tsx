'use client'

import { useTranslations } from 'next-intl'

import { LeaveDialog } from '@/components/player/leave-dialog'
import { useInPlayer } from '@/components/player/task-player'
import { useLeaveGuard } from '../mock/leave-guard'

/**
 * In the player (#178): while `active`, something recorded or typed is only on this page, and leaving asks first. Today's
 * pages ask nothing.
 */
export function UnsavedGuard({ active, what }: { active: boolean; what: Waiting }) {
  return useInPlayer() ? <Guard active={active} what={what} /> : null
}

/** What would be lost, so that the question can name it. */
type Waiting = 'letter' | 'message' | 'photo' | 'recording'

function Guard({ active, what }: { active: boolean; what: Waiting }) {
  const t = useTranslations('Player.unsaved')
  const { dialog, leave, onClose, stay } = useLeaveGuard(active)
  return <LeaveDialog leaveLabel={t('leave')} onClose={onClose} onLeave={leave} ref={dialog} stayLabel={t('stay')} stayRef={stay} text={t(what)} title={t('title')} />
}
