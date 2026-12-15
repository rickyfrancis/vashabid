import { newPasswordError, parseEmail, type AuthErrorMessageKey } from '@/features/auth/validation'
import { isLocale } from '@/features/i18n/types'
import { parseEmailSettings } from '@/lib/email'
import { getPayloadClient } from '@/lib/payload'
import type { User } from '@payload-types'
import { accountEmail, type AccountEmailKind } from './emails'
import type { LinkKind } from './kinds'
import { EmailLimits } from './limits'
import { AccountLinks } from './links'

/** Where an email goes, and in which language. */
export type Recipient = Pick<User, 'email' | 'uiLocale'>

export type ResetPasswordResult =
  | { account: Recipient; kind: 'reset' }
  | { error: AuthErrorMessageKey; kind: 'invalid' }
  | { kind: 'dead-link' }

export interface ConfirmAddressResult {
  kind: 'confirmed' | 'dead-link'
}

/** Only an account whose address is confirmed: anyone can sign up with somebody else's. */
const mayReset = (user: User) => user.accountStatus === 'active' && user.addressConfirmed === true
const mayConfirm = (user: User) => user.accountStatus === 'active' && user.addressConfirmed !== true

/** Shared by the process. */
const sharedLimits = new EmailLimits()

/**
 * What an account does by email: a new password and the confirmation of its address (#107).
 *
 * The methods that send never fail and say nothing about the account. Call them after the answer to the visitor: they
 * take longer for an address that has one, and as long as the mail server likes.
 */
export class AccountLinkService {
  constructor(
    private readonly getPayload = getPayloadClient,
    private readonly settings = parseEmailSettings,
    private readonly limits = sharedLimits,
  ) {}

  /** Sends a link for a new password if the address has an account that may have one. */
  async requestPasswordReset(address: string, visitor: string): Promise<void> {
    await this.quietly(() => this.sendLink('reset-password', address, visitor, mayReset))
  }

  /** Sends a link to confirm the address of an account, unless it is confirmed already. */
  async requestConfirmation(address: string, visitor: string): Promise<void> {
    await this.quietly(() => this.sendLink('confirm-address', address, visitor, mayConfirm))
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
      // On its own and first: the update below writes a copy of the user, which has to be one from after the reset.
      await payload.db.updateOne({ collection: 'users', data: { passwordResetAt: new Date().toISOString() }, id, req })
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

  /** Marks the address of an account as confirmed, with the token of a link sent to it. */
  async confirmAddress(token: string): Promise<ConfirmAddressResult> {
    const payload = await this.getPayload()
    const user = await new AccountLinks(payload).redeem('confirm-address', token, mayConfirm, ({ id }, req) =>
      payload.update({ collection: 'users', data: { addressConfirmed: true }, id, overrideAccess: true, req }),
    )
    return { kind: user ? 'confirmed' : 'dead-link' }
  }

  /** Tells the account holder that a link set a new password, in case it was somebody else. */
  async sendPasswordChanged(account: Recipient): Promise<void> {
    await this.quietly(async () => {
      await this.limits.countNotice(await this.getPayload())
      await this.send('password-changed', account, 'forgot-password')
    })
  }

  /**
   * Nobody is waiting for an email's outcome, so a failure only goes to the log, as its kind: the messages of the mail
   * server and the database name the address.
   */
  private async quietly(sending: () => Promise<void>): Promise<void> {
    try {
      await sending()
    } catch (error) {
      console.error(`An email could not be sent (${kindOf(error)}).`)
    }
  }

  private async sendLink(kind: LinkKind, address: string, visitor: string, mayHave: (user: User) => boolean): Promise<void> {
    const email = parseEmail(address)
    if (!email || !this.limits.allowVisitor(visitor)) return

    const payload = await this.getPayload()
    const { docs } = await payload.find({
      collection: 'users',
      depth: 0,
      limit: 1,
      overrideAccess: true,
      where: { email: { equals: email } },
    })
    // The limits come before the new link: a request over them must not end the link of the last email.
    if (!docs[0] || !mayHave(docs[0]) || !(await this.limits.allowEmail(payload, email))) return

    const issued = await new AccountLinks(payload).issue(kind, docs[0].id, mayHave)
    if (issued) await this.send(kind, issued.user, `${kind}?token=${issued.token}`)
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

/** The codes of an error, such as `EENVELOPE 550`, or its name. */
export function kindOf(error: unknown): string {
  const { cause, code, name, responseCode } = (error ?? {}) as Record<string, unknown>
  const codes = [code, responseCode, (cause as { code?: unknown } | undefined)?.code].filter((part) => /^\w+$/.test(String(part ?? '')))
  return codes.length > 0 ? codes.join(' ') : String(name ?? 'unknown')
}
