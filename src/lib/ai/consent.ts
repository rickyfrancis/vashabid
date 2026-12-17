import { sql } from '@payloadcms/db-postgres/drizzle'
import type { Payload } from 'payload'

import { databaseOf } from './spending'
import type { AiAccount } from './types'

/** Since when the account agrees that its data goes to this provider; null when it doesn't. */
export async function consentSince(payload: Payload, account: AiAccount, provider: string): Promise<Date | null> {
  const { docs } = await payload.find({
    collection: 'ai-consents',
    depth: 0,
    limit: 1,
    overrideAccess: true,
    pagination: false,
    sort: 'givenAt',
    where: { learner: { equals: account.id }, provider: { equals: provider }, withdrawnAt: { exists: false } },
  })
  return docs[0] ? new Date(docs[0].givenAt) : null
}

/** Whether the account agrees that its data goes to any provider, also to one that is not used here any more. */
export async function hasConsent(payload: Payload, account: AiAccount): Promise<boolean> {
  const { totalDocs } = await payload.count({
    collection: 'ai-consents',
    overrideAccess: true,
    where: { learner: { equals: account.id }, withdrawnAt: { exists: false } },
  })
  return totalDocs > 0
}

export async function giveConsent(payload: Payload, account: AiAccount, provider: string): Promise<void> {
  if (await consentSince(payload, account, provider)) return
  await payload.create({
    collection: 'ai-consents',
    data: { givenAt: new Date().toISOString(), learner: Number(account.id), provider },
    overrideAccess: true,
  })
}

/**
 * Withdraws the consent to every provider: whoever withdraws doesn't want their data to go to another one either. One
 * statement, which throws when it fails: Payload's update of many only lists its errors.
 */
export async function withdrawConsent(payload: Payload, account: AiAccount): Promise<void> {
  await databaseOf(payload).execute(
    sql`UPDATE "ai_consents" SET "withdrawn_at" = now(), "updated_at" = now() WHERE "learner_id" = ${account.id} AND "withdrawn_at" IS NULL`,
  )
}
