'use client'

import { useEffect, useState, useSyncExternalStore } from 'react'

import { useConnected } from '@/features/installable-app/connection'
import { useOutbox } from '@/features/installable-app/outbox-context'
import { letterBackup } from '../../writing/letter-backup'
import { LetterKeeper } from '../../writing/letter-keeper'
import type { LetterView } from '../../writing/types'
import type { LetterChoice } from '../letter-task'
import type { SheetWriting } from '../types'
import { sheetLetterConnection } from './save'

const nothing = () => () => {}
const none = () => null

/**
 * The letter of a sheet that is answered (#260), kept as every letter of the site is: saved as it is typed, held in this
 * browser while it can't be, and met with what another device saved. Null for a sheet without Schreiben. `onChosen`: every
 * time the letter is about to be read; what it returns is told which box stands on the server.
 */
export function useSheetLetter(sheet: number, writing: SheetWriting | undefined, onChosen: () => (choice: LetterChoice | null) => void) {
  /** The letter as the server has it, once nothing is taken any more. */
  const [closed, setClosed] = useState<LetterView | null>(null)
  const [connection] = useState(() => (writing ? sheetLetterConnection(writing.account, sheet) : null))
  const [keeper] = useState(() => {
    if (!writing || !connection) return null
    return new LetterKeeper(writing.letter, { account: writing.account, task: 0 }, {
      closed: (view) => setClosed(view?.first ?? null),
      load: async () => {
        const take = onChosen()
        const view = await connection.load()
        if (view?.chosen !== undefined) take(view.chosen)
        return view
      },
      save: connection.save,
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

  if (!keeper || !connection || !state || account === undefined) return null
  return {
    closed,
    /** Whether this browser has words of the letter that the server does not: asked once the letter is closed. */
    hasUnsent: () => letterBackup.find(account, { id: letter }).length > 0,
    keeper,
    /** Which box stands on the server now, as another device may have crossed it. */
    readChosen: async () => (await connection.load())?.chosen,
    state,
    wasQueued,
  }
}
