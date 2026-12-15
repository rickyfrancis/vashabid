import { z } from 'zod'

import { hookText, MAX_KEYWORD_LENGTH, MAX_SCENE_LENGTH } from './limits'
import type { LearnerId, HookWord, MemoryHooksPort, WordHooks, WordId } from './types'
import { hasGenderImage, toGenderImageView, toHookImage, toMemoryHookView, toOwnHook } from './view-model'

export type HookProblem = 'keyword-missing' | 'keyword-too-long' | 'scene-too-long'

export type SaveHookResult =
  | { problem: HookProblem; status: 'invalid' }
  | { status: 'error' | 'not-in-vocabulary' | 'saved' | 'visitor' }

export type RemoveHookResult = { status: 'error' | 'removed' | 'visitor' }

const wordSchema = z.object({ slug: z.string().min(1) })
const hookSchema = wordSchema.extend({
  keepEditorsImage: z.boolean().default(false),
  keyword: z.string().default(''),
  scene: z.string().default(''),
})

/**
 * Memory hooks and gender images as the word page and the review show them,
 * and the learner's own hook as they write it. The learner comes from the
 * session, never from the form.
 */
export class MemoryHookService {
  constructor(private readonly hooks: MemoryHooksPort) {}

  /** The hooks of these words, by word id, for a learner or a visitor (null); read together, however many words. */
  async forWords(
    words: readonly HookWord[],
    learner: { id: LearnerId } | null,
    { genderImages }: { genderImages: boolean },
  ): Promise<Map<string, WordHooks>> {
    if (words.length === 0) return new Map()
    const ids = [...new Map(words.map((word) => [String(word.id), word.id])).values()]
    const showsGender = genderImages && words.some(hasGenderImage)
    const [editors, own, scheme] = await Promise.all([
      this.hooks.findEditorsHooks(ids),
      learner ? this.hooks.findOwnHooks(learner.id, ids) : [],
      showsGender ? this.hooks.findGenderScheme() : null,
    ])
    const editorsOf = new Map(editors.map((hook) => [String(hook.word), hook]))
    const ownOf = new Map(own.map((hook) => [String(hook.word), hook]))

    return new Map(
      words.map((word) => {
        const key = String(word.id)
        const ownHook = toOwnHook(ownOf.get(key))
        return [
          key,
          {
            editorsImage: toHookImage(editorsOf.get(key)?.image),
            genderImage: scheme ? toGenderImageView(word, scheme) : null,
            own: ownHook,
            shown: toMemoryHookView(ownHook, editorsOf.get(key)),
          },
        ]
      }),
    )
  }

  /** The published, active word a page's slug names; null for none. */
  findWordId(slug: string): Promise<null | WordId> {
    return this.hooks.findWordId(slug)
  }

  /** Adds or changes the learner's own hook on a word of their vocabulary. */
  async save(input: unknown, learner: { id: LearnerId } | null): Promise<SaveHookResult> {
    if (!learner) return { status: 'visitor' }
    const parsed = hookSchema.safeParse(input)
    if (!parsed.success) return { status: 'error' }

    const keyword = hookText(parsed.data.keyword)
    const scene = hookText(parsed.data.scene)
    if (!keyword) return { problem: 'keyword-missing', status: 'invalid' }
    if (keyword.length > MAX_KEYWORD_LENGTH) return { problem: 'keyword-too-long', status: 'invalid' }
    if (scene && scene.length > MAX_SCENE_LENGTH) return { problem: 'scene-too-long', status: 'invalid' }

    const wordId = await this.hooks.findWordId(parsed.data.slug)
    if (wordId === null) return { status: 'error' }
    if (!(await this.hooks.isInVocabulary(learner.id, wordId))) return { status: 'not-in-vocabulary' }

    await this.hooks.saveOwnHook(learner.id, wordId, {
      keepEditorsImage: parsed.data.keepEditorsImage,
      keyword,
      scene,
    })
    return { status: 'saved' }
  }

  /** Removes the learner's own hook; with none there, nothing changes. */
  async remove(input: unknown, learner: { id: LearnerId } | null): Promise<RemoveHookResult> {
    if (!learner) return { status: 'visitor' }
    const parsed = wordSchema.safeParse(input)
    const wordId = parsed.success ? await this.hooks.findWordId(parsed.data.slug) : null
    if (wordId === null) return { status: 'error' }

    await this.hooks.removeOwnHook(learner.id, wordId)
    return { status: 'removed' }
  }
}
