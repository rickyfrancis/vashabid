'use client'

import { usePathname } from '@/features/i18n/navigation'

/** Pages of signing in and signing up have no navigation: the frame shows only their own centred card (SignedOutFrame). */
const bare = ['/login', '/signup', '/forgot-password', '/reset-password', '/invitation', '/confirm-address', '/onboarding']

export function FrameBody({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const isBare = bare.some((path) => pathname === path || pathname.startsWith(`${path}/`))
  return (
    <div className="ds-root ds-frame" data-shell={isBare ? 'auth' : 'app'}>
      {children}
    </div>
  )
}
