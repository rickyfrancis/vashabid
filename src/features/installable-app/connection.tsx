'use client'

import { createContext, useContext } from 'react'

/** Whether the site can be reached, as the installable app knows it (`AppRuntime`); taken to be so without it. */
export const ConnectionContext = createContext(true)

export const useConnected = () => useContext(ConnectionContext)
