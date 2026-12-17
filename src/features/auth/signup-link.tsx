'use client'

import { useTranslations } from 'next-intl'
import { createContext, use } from 'react'

import { Link } from '@/features/i18n/navigation'

const SignupOpen = createContext(true)

/** Tells the page whether visitors can sign up by themselves (#130); the layout reads it from the settings. */
export function SignupProvider({ children, open }: { children: React.ReactNode; open: boolean }) {
  return <SignupOpen value={open}>{children}</SignupOpen>
}

/** Whether visitors can sign up by themselves. */
export const useSignupOpen = () => use(SignupOpen)

/** Shows its content while the site takes sign-ups, and `otherwise` when accounts are by invitation. */
export function WhenSignupOpen({ children, otherwise = null }: { children: React.ReactNode; otherwise?: React.ReactNode }) {
  return useSignupOpen() ? children : otherwise
}

/** A link to the sign-up page; to the sign-in page when accounts are by invitation. */
export function SignupLink({ children, className }: { children: React.ReactNode; className: string }) {
  const t = useTranslations('Auth')

  return (
    <WhenSignupOpen otherwise={<Link className={className} href="/login">{t('loginLink')}</Link>}>
      <Link className={className} href="/signup">
        {children}
      </Link>
    </WhenSignupOpen>
  )
}
