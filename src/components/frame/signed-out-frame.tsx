import { Logo } from '@/components/ds'

/** The page of someone who is not in yet (sign in, sign up, forgotten password): the logo above one centred card. */
export function SignedOutFrame({ children }: { children: React.ReactNode }) {
  return (
    <div className="ds-signed-out">
      <Logo className="ds-signed-out-logo" size={44} />
      <div className="ds-signed-out-card">{children}</div>
    </div>
  )
}
