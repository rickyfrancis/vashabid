import 'server-only'

import { readFile } from 'node:fs/promises'
import path from 'node:path'

import type { LidQuestion } from '@payload-types'
import type { Payload, Where } from 'payload'

import { isFederalState, lidAnswers, type FederalState, type LidAnswer } from '@/features/exam/lid'
import type { ExamKey } from '@/features/exams/registry'
import { isPictureFileName, lidPicturesFolder } from '@/lib/lid-import/pictures'
import { getPayloadClient } from '@/lib/payload/getPayload'
import type { ListedQuestion, QuestionView } from './types'

/** What only checking an answer reads: the right option and the explanation. */
export interface QuestionKey {
  answer: LidAnswer
  explanation: { english: string; german: string } | null
  id: number
}

const offered: Where = { and: [{ _status: { equals: 'published' } }, { lifecycleStatus: { equals: 'active' } }] }

/** The general questions, and those of the state where there is one. */
const forState = (state: FederalState | null): Where =>
  state ? { or: [{ state: { exists: false } }, { state: { equals: state } }] } : { state: { exists: false } }

const listed = (doc: LidQuestion): ListedQuestion => ({ id: doc.id, number: doc.number, state: isFederalState(doc.state) ? doc.state : null, topic: doc.topic })

/**
 * The question catalogue as learners get it (#152): published and not retired, the general questions and those of the
 * learner's state. Learners can't read it through the API, so it is read here. Its normal reads leave the right option and
 * the explanation out: only `keys` has them, for checking an answer.
 */
export class PayloadLidCatalogue {
  constructor(
    private readonly payload: () => Promise<Payload> = getPayloadClient,
    private readonly exam: ExamKey = 'lid',
  ) {}

  private async find(where: Where, select: Record<string, unknown>): Promise<LidQuestion[]> {
    const { docs } = await (await this.payload()).find({
      collection: 'lid-questions',
      depth: 0,
      overrideAccess: true,
      pagination: false,
      select: { number: true, state: true, topic: true, ...select } as never,
      sort: ['state', 'number'],
      where: { and: [{ exam: { equals: this.exam } }, where] },
    })
    return docs as LidQuestion[]
  }

  /** The questions a learner of this state is asked, general ones first, each by its number. */
  async list(state: FederalState | null): Promise<ListedQuestion[]> {
    return (await this.find({ and: [offered, forState(state)] }, {})).map(listed)
  }

  /** These questions, as they are asked, where a learner of this state is asked them; `retired` also those no longer asked. */
  async views(ids: readonly number[], state: FederalState | null, { retired = false } = {}): Promise<QuestionView[]> {
    if (ids.length === 0) return []
    const docs = await this.find(
      { and: [{ id: { in: [...ids] } }, ...(retired ? [] : [offered, forState(state)])] },
      { options: { text: true }, picture: { alt: true, credit: true, file: true }, question: true },
    )
    return docs.map((doc) => ({
      ...listed(doc),
      options: (doc.options ?? []).map(({ text }) => text),
      picture: doc.picture?.file ? { alt: doc.picture.alt ?? '', credit: doc.picture.credit ?? null } : null,
      question: doc.question,
    }))
  }

  /** The right options and explanations of these questions, under the same conditions as `views`. */
  async keys(ids: readonly number[], state: FederalState | null, { retired = false } = {}): Promise<Map<number, QuestionKey>> {
    if (ids.length === 0) return new Map()
    const docs = await this.find({ and: [{ id: { in: [...ids] } }, ...(retired ? [] : [offered, forState(state)])] }, { answer: true, explanation: true })
    return new Map(
      docs.flatMap((doc) =>
        (lidAnswers as readonly string[]).includes(doc.answer)
          ? [
              [
                doc.id,
                {
                  answer: doc.answer,
                  explanation: doc.explanation?.english && doc.explanation.german ? { english: doc.explanation.english, german: doc.explanation.german } : null,
                  id: doc.id,
                },
              ] as const,
            ]
          : [],
      ),
    )
  }

  /** The picture of a question a learner of this state is asked; null without one. */
  async picture(id: number, state: FederalState | null, { asked = false } = {}): Promise<{ bytes: Buffer; type: string } | null> {
    const [doc] = await this.find({ and: [{ id: { equals: id } }, ...(asked ? [] : [offered, forState(state)])] }, { picture: { file: true, mimeType: true } })
    const file = doc?.picture?.file
    if (!file || !isPictureFileName(file) || !doc.picture?.mimeType) return null
    return { bytes: await readFile(path.join(lidPicturesFolder(), file)), type: doc.picture.mimeType }
  }
}
