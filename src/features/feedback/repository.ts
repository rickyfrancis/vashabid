import type { RequiredDataFromCollectionSlug } from 'payload'

import type { SessionUser } from '@/features/auth/types'
import { createDocument, createDocumentAs } from '@/lib/payload'

/** Who is signed in while a report is sent. */
export type FeedbackSender = Pick<SessionUser, 'accountStatus' | 'id' | 'role'>

type FeedbackCreateData = RequiredDataFromCollectionSlug<'feedback'>

/**
 * What a public submission is allowed to contain.
 *
 * The moderation fields are `Omit`ted rather than merely left unset, so the
 * compiler rejects any attempt to send `status`, `adminNotes`, `handledBy` or
 * `handledAt` from the public path; so is the sender, which comes from the
 * session. Field access and the `beforeValidate` hooks enforce the same thing at runtime for callers that are not typed, such as
 * a direct REST request.
 */
export type FeedbackSubmissionData = Omit<
  FeedbackCreateData,
  'adminNotes' | 'handledAt' | 'handledBy' | 'sender' | 'status'
>

/**
 * Writes to the `feedback` collection.
 *
 * It injects the `createDocument` helpers rather than a Payload instance, the
 * same seam every read repository uses, so tests assert on the exact call.
 */
export class FeedbackRepository {
  constructor(
    private readonly create = createDocument,
    private readonly createAs = createDocumentAs,
  ) {}

  async createSubmission(
    data: FeedbackSubmissionData,
    headers?: Headers,
    sender?: FeedbackSender | null,
  ): Promise<void> {
    // Safe by construction: `status` is the only omitted required field, and the
    // collection supplies it through `defaultValue` plus a `beforeValidate` hook
    // that pins every new submission to `new`.
    if (sender) {
      const user = { ...sender, collection: 'users' } as never
      await this.createAs('feedback', data as FeedbackCreateData, { headers, user })
    } else {
      await this.create('feedback', data as FeedbackCreateData, { headers })
    }
  }
}
