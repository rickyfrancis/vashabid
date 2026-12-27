'use client'

import { useRouter } from 'next/navigation'
import type { ComponentProps } from 'react'

import { SupportModeProvider } from './support-mode-provider'

/** The support mode of the app's pages, which are fetched again when Bangla becomes wanted (#43). */
export function PageSupportModeProvider(props: Omit<ComponentProps<typeof SupportModeProvider>, 'fetchAgain'>) {
  const router = useRouter()

  return <SupportModeProvider {...props} fetchAgain={router.refresh} />
}
