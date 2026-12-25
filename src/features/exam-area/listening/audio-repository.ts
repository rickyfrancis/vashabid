import 'server-only'

import { readFile } from 'node:fs/promises'
import path from 'node:path'

import type { Payload } from 'payload'

import type { ExamKey } from '@/features/exams/registry'
import { examAudioFolder } from '@/lib/exam-audio/load-audio'
import { transcriptHash } from '@/lib/exam-audio/manifest'
import { getPayloadClient } from '@/lib/payload/getPayload'
import { listeningParts } from './types'

export interface StoredAudio {
  recording: { file: string; seconds: number }
  /** Hören 1 and 2: sentences for dictation, each with its clip and its place among the task's sentences. */
  sentences: { file: string; place: number; seconds: number; text: string }[]
}

/**
 * The audio the exam import brought (#146), by task. Audio belongs to the transcript it was made from: a task whose
 * transcript was changed since has none, and a copy of a task with the same transcript has the same.
 */
export class ExamAudioRepository {
  private byTaskOnce: Promise<ReadonlyMap<number, StoredAudio>> | null = null

  constructor(
    private readonly payload: () => Promise<Payload> = getPayloadClient,
    private readonly exam: ExamKey = 'dtz-b1',
  ) {}

  /** Read once for each repository. */
  private byTask(): Promise<ReadonlyMap<number, StoredAudio>> {
    this.byTaskOnce ??= (async () => {
      const payload = await this.payload()
      const [{ docs: rows }, { docs: tasks }] = await Promise.all([
        payload.find({ collection: 'exam-audio', depth: 0, overrideAccess: true, pagination: false, select: { recording: true, sentences: true, transcript: true }, where: { exam: { equals: this.exam } } }),
        payload.find({
          collection: 'exam-tasks',
          depth: 0,
          overrideAccess: true,
          pagination: false,
          select: { transcript: true },
          where: { and: [{ exam: { equals: this.exam } }, { part: { in: [...listeningParts] } }] },
        }),
      ])
      const byTranscript = new Map<string, StoredAudio>()
      for (const { recording, sentences, transcript } of rows) {
        if (!recording?.file || !recording.seconds) continue
        byTranscript.set(transcript, {
          recording: { file: recording.file, seconds: recording.seconds },
          sentences: (sentences ?? []).map(({ file, place, seconds, text }) => ({ file, place, seconds, text })),
        })
      }
      return new Map(
        tasks.flatMap(({ id, transcript }) => {
          const audio = transcript?.turns?.length ? byTranscript.get(transcriptHash({ speakers: transcript.speakers ?? [], turns: transcript.turns })) : undefined
          return audio ? [[id, audio]] : []
        }),
      )
    })()
    return this.byTaskOnce
  }

  /** The length in seconds of every task's recording, by task. */
  async lengths(): Promise<ReadonlyMap<number, number>> {
    return new Map([...(await this.byTask())].map(([task, { recording }]) => [task, recording.seconds]))
  }

  async of(task: number): Promise<null | StoredAudio> {
    return (await this.byTask()).get(task) ?? null
  }

  /** The sound of a file of the folder; null when it is not there. */
  async sound(file: string): Promise<Buffer | null> {
    return readFile(path.join(examAudioFolder(), path.basename(file))).catch(() => null)
  }
}
