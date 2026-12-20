'use client'

import { createContext, useContext } from 'react'

import type { Outbox } from './outbox/outbox'

export interface OutboxContext {
  /** The marker of the signed-in account: what waits is kept under it. */
  account: string
  /** Made when first used, in the browser. */
  readonly outbox: Outbox
}

export const OutboxContext = createContext<OutboxContext | null>(null)

/** The outbox of the app, or null where the page is shown without the app around it. */
export const useOutbox = () => useContext(OutboxContext)
