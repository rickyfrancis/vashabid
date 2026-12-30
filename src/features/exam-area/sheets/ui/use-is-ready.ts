'use client'

import { useSyncExternalStore } from 'react'

const neverChanges = () => () => {}

/**
 * Whether React has taken over the server's page. Before that a tap is lost, so what would take one is disabled until
 * then (#257).
 */
export const useIsReady = () => useSyncExternalStore(neverChanges, () => true, () => false)
