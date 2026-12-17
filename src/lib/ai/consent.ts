import type { Payload, Where } from 'payload'

import type { AiAccount } from './types'

const current = (account: AiAccount, provider?: string): Where => ({
  and: [
    { learner: { equals: account.id } },
    { withdrawnAt: { exists: false } },
    ...(provider === undefined ? [] : [{ provider: { equals: provider } }]),
  ],
})

/** Since when the account agrees that its data goes to this provider; null when it doesn't. */
export async function consentSince(payload: Payload, account: AiAccount, provider: string): Promise<Date | null> {
  const { docs } = await payload.find({
    collection: 'ai-consents',
    depth: 0,
    limit: 1,
    overrideAccess: true,
    pagination: false,
    sort: 'givenAt',
    where: current(account, provider),
  })
  return docs[0] ? new Date(docs[0].givenAt) : null
}

export async function giveConsent(payload: Payload, account: AiAccount, provider: string): Promise<void> {
  if (await consentSince(payload, account, provider)) return
  await payload.create({
    collection: 'ai-consents',
    data: { givenAt: new Date().toISOString(), learner: Number(account.id), provider },
    overrideAccess: true,
  })
}

/** Withdraws the consent to every provider: whoever withdraws doesn't want their data to go to another one either. */
export async function withdrawConsent(payload: Payload, account: AiAccount): Promise<void> {
  await payload.update({
    collection: 'ai-consents',
    data: { withdrawnAt: new Date().toISOString() },
    overrideAccess: true,
    where: current(account),
  })
}
