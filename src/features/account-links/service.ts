import { newPasswordError, parseEmail, type AuthErrorMessageKey } from '@/features/auth/validation'
import { isLocale } from '@/features/i18n/types'
import { parseEmailSettings } from '@/lib/email'
import { getPayloadClient } from '@/lib/payload'
import type { User } from '@payload-types'
import { accountEmail, type AccountEmailKind } from './emails'
import type { LinkKind } from './kinds'
import { AccountLinks } from './links'

/** Where an email goes, and in which language. */
export type Recipient = Pick<User, 'email' | 'uiLocale'>

export type ResetPasswordResult =
  | { account: Recipient; kind: 'reset' }
  | { error: AuthErrorMessageKey; kind: 'invalid' }
  | { kind: 'dead-link' }

/** Only an account whose address is confirmed: anyone can sign up with somebody else's. */
const mayReset = (user: User) => user.accountStatus === 'active' && user.addressConfirmed === true

/** What an account does by email: a new password and the confirmation of its address (#107). */
export class AccountLinkService {
  constructor(
    private readonly getPayload = getPayloadClient,
    private readonly settings = parseEmailSettings,
  ) {}

  /** Sends a link for a new password if the address has an account that may have one. */
  async requestPasswordReset(address: string, _visitor: string): Promise<void> {
    const email = parseEmail(address)
    if (!email) return
    const payload = await this.getPayload()
    const { docs } = await payload.find({
      collection: 'users',
      depth: 0,
      limit: 1,
      overrideAccess: true,
      where: { email: { equals: email } },
    })
    if (!docs[0]) return

    const issued = await new AccountLinks(payload).issue('reset-password', docs[0].id, mayReset)
    if (issued) await this.sendLink('reset-password', issued.user, issued.token)
  }

  /** Whether a link would work now. Asking changes nothing: mail scanners open links. */
  async linkWorks(kind: LinkKind, token: string): Promise<boolean> {
    return new AccountLinks(await this.getPayload()).works(kind, token)
  }

  /** Sets a new password with the token of a link. Every session of the account ends, and so does a login lock. */
  async resetPassword(token: string, password: string): Promise<ResetPasswordResult> {
    const error = newPasswordError(password)
    if (error) return { error, kind: 'invalid' }

    const payload = await this.getPayload()
    const user = await new AccountLinks(payload).redeem('reset-password', token, mayReset, async ({ id }, req) => {
      // Payload ends the sessions with every new password.
      await payload.update({
        collection: 'users',
        data: { lockUntil: null, loginAttempts: 0, password },
        id,
        overrideAccess: true,
        req,
      })
    })
    return user ? { account: { email: user.email, uiLocale: user.uiLocale }, kind: 'reset' } : { kind: 'dead-link' }
  }

  /** Tells the account holder that a link set a new password, in case it was somebody else. */
  async sendPasswordChanged(account: Recipient): Promise<void> {
    await this.send('password-changed', account, 'forgot-password')
  }

  private sendLink(kind: LinkKind, user: User, token: string) {
    return this.send(kind, user, `${kind}?token=${token}`)
  }

  private async send(kind: AccountEmailKind, { email, uiLocale }: Recipient, page: string): Promise<void> {
    const settings = this.settings()
    if (!settings) return
    const locale = isLocale(uiLocale) ? uiLocale : 'en'
    const payload = await this.getPayload()
    await payload.sendEmail({
      ...accountEmail(kind, locale, `${settings.siteUrl}/${locale}/${page}`),
      headers: { 'Auto-Submitted': 'auto-generated' },
      // As an object, so that nothing in it is read as a second address.
      to: { address: email, name: '' },
    })
  }
}
