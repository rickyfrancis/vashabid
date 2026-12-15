import 'server-only'

import { getSession } from '@/features/auth/session.server'
import { actingUser } from '@/features/learning/learner-state.server'
import type { WordDetailPageViewModel } from '@/features/words/types'
import { PayloadMemoryHooks } from './repository'
import { MemoryHookService } from './service'
import type { LearnerId, WordHooks } from './types'

/** The memory hooks of whoever is reading: the signed-in learner, or a visitor (`learner` null). */
export async function memoryHooksForSession(): Promise<{
  learner: { id: LearnerId } | null
  service: MemoryHookService
}> {
  const session = await getSession()
  const learner = session ? actingUser(session) : null
  return { learner, service: new MemoryHookService(new PayloadMemoryHooks(learner)) }
}

/**
 * What a word page shows of the word's memory hooks and gender image. A
 * visitor sees what the editors made; a learner their own hook first, and
 * the gender images unless they switched them off.
 */
export async function getWordHooks(
  word: Pick<WordDetailPageViewModel, 'article' | 'noun' | 'slug' | 'wordType'>,
): Promise<null | WordHooks> {
  const [session, { learner, service }] = await Promise.all([getSession(), memoryHooksForSession()])
  const id = await service.findWordId(word.slug)
  if (id === null) return null

  const hooks = await service.forWords(
    [{ gender: word.article, id, pluralOnly: word.noun?.pluralOnly === true, wordType: word.wordType }],
    learner,
    { genderImages: session?.profile?.genderImages !== false },
  )
  return hooks.get(String(id)) ?? null
}
