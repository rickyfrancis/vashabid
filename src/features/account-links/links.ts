import { createHash, randomBytes } from 'node:crypto'
import type { Payload, PayloadRequest, Where } from 'payload'

import { lockUser } from '@/lib/payload/deleted-users'
import { inTransaction } from '@/lib/payload/transaction'
import type { AccountLink, User } from '@payload-types'
import { linkLife, type LinkKind } from './kinds'
import type { InvitationState } from './types'

/** What the database keeps of a token. It is random and long, so a plain hash cannot be guessed back. */
const hashOf = (token: string) => createHash('sha256').update(token).digest('hex')

/** Longer than the mail server may keep the app waiting. Who has not heard by then will not hear any more. */
const SENDING_MS = 2 * 60_000

/**
 * Makes, checks and uses up the links Vashabid emails. Whoever changes an account's links locks the account first, so
 * of two requests at once the second sees what the first left.
 */
export class AccountLinks {
  constructor(private readonly payload: Payload) {}

  /** A new link for an account that may have one, as its token; an older one of the same kind stops working. */
  issue(kind: LinkKind, userId: number, mayHave: (user: User) => boolean): Promise<{ token: string; user: User } | null> {
    return inTransaction(this.payload, async (req) => {
      const user = await this.lockedUser(req, userId)
      return user && mayHave(user) ? this.issueWithin(req, kind, user) : null
    })
  }

  /** The same in the transaction of a request that has the account locked, or is just making it. */
  async issueWithin(req: PayloadRequest, kind: LinkKind, user: User): Promise<{ token: string; user: User }> {
    const token = randomBytes(32).toString('base64url')
    await this.payload.db.deleteMany({ collection: 'account-links', req, where: ofUser(user.id, kind) })
    await this.payload.db.create({
      collection: 'account-links',
      data: { expiresAt: new Date(Date.now() + linkLife[kind]).toISOString(), kind, tokenHash: hashOf(token), user: user.id },
      req,
    })
    return { token, user }
  }

  /** Writes down that the mail server took the email with this link, or that it did not, which ends the link. */
  async noteDelivery(token: string, delivery: 'refused' | 'sent'): Promise<void> {
    await this.payload.db.updateMany({
      collection: 'account-links',
      data: delivery === 'refused' ? { delivery, expiresAt: new Date().toISOString() } : { delivery },
      where: { tokenHash: { equals: hashOf(token) } },
    })
  }

  /** How the last invitation of an account stands, for the admin who sent it. */
  async invitationOf(userId: number): Promise<InvitationState> {
    const link = await this.payload.db.findOne<AccountLink>({ collection: 'account-links', where: ofUser(userId, 'invitation') })
    if (!link) return { kind: 'none' }
    if (link.delivery === 'refused') return { kind: 'refused' }
    if (link.delivery !== 'sent') return { kind: Date.now() - Date.parse(link.createdAt) < SENDING_MS ? 'sending' : 'interrupted' }
    return Date.parse(link.expiresAt) > Date.now() ? { kind: 'sent', until: link.expiresAt } : { kind: 'over' }
  }

  /** The address of the account a working link is for; null otherwise. Changes nothing. */
  async addressOf(kind: LinkKind, token: string): Promise<string | null> {
    const userId = await this.ownerOf(kind, token)
    if (userId === null) return null
    const user = await this.payload.findByID({ collection: 'users', depth: 0, disableErrors: true, id: userId, overrideAccess: true })
    return user?.email ?? null
  }

  /** Whether a link would work now. Changes nothing. */
  async works(kind: LinkKind, token: string): Promise<boolean> {
    return (await this.ownerOf(kind, token)) !== null
  }

  /**
   * Uses a link up and does what it is for, in one transaction: the account, or null when the link does not work. If
   * `change` fails, the link still works.
   */
  redeem(
    kind: LinkKind,
    token: string,
    mayUse: (user: User) => boolean,
    change: (user: User, req: PayloadRequest) => Promise<unknown>,
  ): Promise<User | null> {
    return inTransaction(this.payload, async (req) => {
      const userId = await this.ownerOf(kind, token, req)
      if (userId === null) return null
      const user = await this.lockedUser(req, userId)
      // Asked again: another request may have used or replaced the link while this one waited for the account.
      if (!user || !mayUse(user) || (await this.ownerOf(kind, token, req)) === null) return null

      await this.payload.db.deleteMany({ collection: 'account-links', req, where: ofUser(userId, kind) })
      await change(user, req)
      return user
    })
  }

  private async ownerOf(kind: LinkKind, token: string, req?: PayloadRequest): Promise<number | null> {
    const link = await this.payload.db.findOne<{ id: number; user: number }>({
      collection: 'account-links',
      req,
      where: {
        and: [
          { tokenHash: { equals: hashOf(token) } },
          { kind: { equals: kind } },
          { expiresAt: { greater_than: new Date().toISOString() } },
        ],
      },
    })
    return link?.user ?? null
  }

  private async lockedUser(req: PayloadRequest, id: number): Promise<User | null> {
    if (!(await lockUser(req, id, 'update'))) return null
    return this.payload.findByID({ collection: 'users', depth: 0, disableErrors: true, id, overrideAccess: true, req })
  }
}

const ofUser = (userId: number, kind: LinkKind): Where => ({ and: [{ user: { equals: userId } }, { kind: { equals: kind } }] })
