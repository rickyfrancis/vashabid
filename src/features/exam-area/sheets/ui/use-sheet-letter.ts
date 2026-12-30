'use client'

import { useEffect, useState, useSyncExternalStore } from 'react'

import { useConnected } from '@/features/installable-app/connection'
import { useOutbox } from '@/features/installable-app/outbox-context'
import { LetterKeeper } from '../../writing/letter-keeper'
import type { SheetWriting } from '../types'
import { sheetLetterConnection } from './save'

const nothing = () => () => {}
const none = () => null

/**
 * The letter of a sheet that is answered (#260), kept as every letter of the site is: saved as it is typed, held in this
 * browser while it can't be, and met with what another device saved. Null for a sheet without Schreiben.
 */
export function useSheetLetter(sheet: number, writing: SheetWriting | undefined) {
  /** The text the server has, once nothing is taken any more. */
  const [closedText, setClosedText] = useState<null | string>(null)
  const [keeper] = useState(() => {
    if (!writing) return null
    const connection = sheetLetterConnection(writing.account, sheet)
    return new LetterKeeper(writing.letter, { account: writing.account, task: 0 }, {
      closed: (view) => setClosedText(view?.first?.text ?? null),
      ...connection,
    })
  })
  const state = useSyncExternalStore(keeper?.subscribe ?? nothing, keeper?.current ?? none, keeper?.current ?? none)
  useEffect(() => {
    if (!keeper) return
    keeper.start()
    return () => keeper.stop()
  }, [keeper])

  // What can't be saved now also waits in the outbox of the app (#169), which sends it though this page is gone by then.
  const inApp = useOutbox()
  const connected = useConnected()
  const [wasQueued, setWasQueued] = useState(false)
  const isStuck = Boolean(state?.isUnsaved && state.isKept && (!connected || state.status === 'offline' || state.status === 'unreachable'))
  const account = writing?.account
  const letter = writing?.letter.id
  useEffect(() => {
    if (!inApp || !isStuck || account === undefined || letter === undefined) return
    const payload = { account, id: letter, sheet, task: 0 }
    void inApp.outbox.add({ account: inApp.account, kind: 'text', payload, task: `letter:${letter}` }).then(() => setWasQueued(true), () => {})
  }, [account, inApp, isStuck, letter, sheet])

  return keeper && state ? { closedText, keeper, state, wasQueued } : null
}
