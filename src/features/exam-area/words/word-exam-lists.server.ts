import 'server-only'

import type { Payload } from 'payload'

import { examsOf } from '@/features/account-features/features'
import type { ExamKey } from '@/features/exams/registry'
import { getPayloadClient } from '@/lib/payload/getPayload'
import { listPlaceOf } from './list-places'
import { PayloadExamWords } from './repository'

/** An exam of the account whose word list has the word, and where the list shows it; no link without such a page. */
export interface WordExamList {
  exam: ExamKey
  href: null | string
}

/**
 * The badges of a word page (#229). Membership of a list is private (ADR 0008): it is read only for the exams of the
 * account, so a visitor or an account without one causes no query. Null when there is nothing to show.
 */
export async function wordExamListsFor(
  user: Parameters<typeof examsOf>[0],
  slug: string,
  payload: () => Promise<Payload> = getPayloadClient,
): Promise<null | WordExamList[]> {
  const found = await Promise.all(
    examsOf(user).map(async (exam) => {
      const topics = await new PayloadExamWords(payload, exam).findTopicsOf(slug)
      return topics ? { exam, href: listPlaceOf(exam, topics) } : null
    }),
  )
  const lists = found.filter((each) => each !== null)
  return lists.length > 0 ? lists : null
}
