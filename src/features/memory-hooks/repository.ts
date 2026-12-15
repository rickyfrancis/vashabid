import { getPayloadClient } from '@/lib/payload/getPayload'
import type {
  LearnerId,
  MemoryHooksPort,
  OwnHook,
  StoredEditorsHook,
  StoredGenderScheme,
  StoredOwnHook,
  WordId,
} from './types'

/** What shows of an image: no file sizes or usage notes. `url` is made from the file name. */
const imageFields = {
  alt: true,
  filename: true,
  height: true,
  source: { attribution: true, licenseName: true, licenseUrl: true, sourceUrl: true },
  url: true,
  width: true,
} as const

/**
 * Memory hooks in Payload, for one signed-in learner or a visitor (null).
 * Editors' hooks and the gender images are read as the public sees them, so
 * field access already leaves out unreviewed Bangla. A learner's own hooks
 * are read and written under that learner's access, refusing any other id.
 */
export class PayloadMemoryHooks implements MemoryHooksPort {
  constructor(
    private readonly user: { id: LearnerId } | null,
    private readonly payload = getPayloadClient,
  ) {}

  private own(learnerId: LearnerId): void {
    if (!this.user || String(learnerId) !== String(this.user.id)) {
      throw new Error("Refusing to touch another learner's memory hooks")
    }
  }

  async findEditorsHooks(wordIds: readonly WordId[]): Promise<StoredEditorsHook[]> {
    if (wordIds.length === 0) return []
    const payload = await this.payload()
    const { docs } = await payload.find({
      collection: 'memory-hooks',
      depth: 1,
      overrideAccess: false,
      pagination: false,
      populate: { media: imageFields },
      // The review flag decides whether the Bangla fields may be read at all.
      select: { bangla: true, english: true, image: true, review: true, word: true },
      where: { and: [{ word: { in: [...wordIds] } }, { _status: { equals: 'published' } }] },
    })
    return docs.map(({ bangla, english, image, review, word }) => ({
      bangla,
      english,
      image,
      review,
      word: typeof word === 'object' ? word.id : word,
    }))
  }

  async findGenderScheme(): Promise<StoredGenderScheme> {
    const payload = await this.payload()
    return payload.findGlobal({
      depth: 1,
      overrideAccess: false,
      populate: { media: imageFields },
      slug: 'gender-images',
    })
  }

  private async findDocuments(learnerId: LearnerId, wordIds: readonly WordId[]) {
    this.own(learnerId)
    if (wordIds.length === 0) return []
    const payload = await this.payload()
    const { docs } = await payload.find({
      collection: 'learner-hooks',
      depth: 0,
      overrideAccess: false,
      pagination: false,
      user: this.user as never,
      where: { and: [{ learner: { equals: learnerId } }, { word: { in: [...wordIds] } }] },
    })
    return docs
  }

  async findOwnHooks(learnerId: LearnerId, wordIds: readonly WordId[]): Promise<StoredOwnHook[]> {
    return (await this.findDocuments(learnerId, wordIds)).map(({ keepEditorsImage, keyword, scene, word }) => ({
      keepEditorsImage,
      keyword,
      scene,
      word: typeof word === 'object' ? word.id : word,
    }))
  }

  async findWordId(slug: string): Promise<null | WordId> {
    const payload = await this.payload()
    const { docs } = await payload.find({
      collection: 'words',
      depth: 0,
      limit: 1,
      overrideAccess: false,
      pagination: false,
      select: { slug: true },
      where: {
        and: [{ slug: { equals: slug } }, { _status: { equals: 'published' } }, { lifecycleStatus: { equals: 'active' } }],
      },
    })
    return docs[0]?.id ?? null
  }

  async isInVocabulary(learnerId: LearnerId, wordId: WordId): Promise<boolean> {
    this.own(learnerId)
    const payload = await this.payload()
    const { totalDocs } = await payload.count({
      collection: 'vocabulary',
      overrideAccess: false,
      user: this.user as never,
      where: { and: [{ learner: { equals: learnerId } }, { word: { equals: wordId } }] },
    })
    return totalDocs > 0
  }

  async removeOwnHook(learnerId: LearnerId, wordId: WordId): Promise<void> {
    this.own(learnerId)
    const payload = await this.payload()
    const { errors } = await payload.delete({
      collection: 'learner-hooks',
      depth: 0,
      overrideAccess: false,
      user: this.user as never,
      where: { and: [{ learner: { equals: learnerId } }, { word: { equals: wordId } }] },
    })
    if (errors.length > 0) throw new Error(errors[0].message)
  }

  async saveOwnHook(learnerId: LearnerId, wordId: WordId, hook: OwnHook): Promise<void> {
    if (await this.updateOwnHook(learnerId, wordId, hook)) return
    const payload = await this.payload()
    try {
      await payload.create({
        collection: 'learner-hooks',
        // `learner` is left out on purpose: the collection stamps the requester.
        data: { ...hook, word: wordId } as never,
        depth: 0,
        overrideAccess: false,
        user: this.user as never,
      })
    } catch (error) {
      // A second submit may have added it meanwhile (one hook per learner and word): then this one changes it.
      if (!(await this.updateOwnHook(learnerId, wordId, hook))) throw error
    }
  }

  /** Changes the learner's hook for the word; false when there is none. */
  private async updateOwnHook(learnerId: LearnerId, wordId: WordId, hook: OwnHook): Promise<boolean> {
    const [document] = await this.findDocuments(learnerId, [wordId])
    if (!document) return false
    const payload = await this.payload()
    await payload.update({
      collection: 'learner-hooks',
      data: hook,
      depth: 0,
      id: document.id,
      overrideAccess: false,
      user: this.user as never,
    })
    return true
  }
}
