import 'server-only'

import { readFile } from 'node:fs/promises'
import path from 'node:path'

import type { Payload } from 'payload'

import { examAudioFolder } from '@/lib/exam-audio/load-audio'
import { getPayloadClient } from '@/lib/payload/getPayload'

export interface StoredAudio {
  recording: { file: string; seconds: number }
  /** Hören 1 and 2: sentences for dictation, each with its clip. */
  sentences: { file: string; seconds: number; text: string }[]
}

/** The audio the exam import brought (#146): which tasks have a recording, and the sound of a file. */
export class ExamAudioRepository {
  private lengthsOnce: Promise<ReadonlyMap<number, number>> | null = null

  constructor(private readonly payload: () => Promise<Payload> = getPayloadClient) {}

  /** The length in seconds of every task's recording, by task; read once for each repository. */
  lengths(): Promise<ReadonlyMap<number, number>> {
    this.lengthsOnce ??= (async () => {
      const { docs } = await (await this.payload()).find({ collection: 'exam-audio', depth: 0, overrideAccess: true, pagination: false, select: { recording: true, task: true } })
      return new Map(docs.flatMap(({ recording, task }) => (typeof task === 'number' && recording?.seconds ? [[task, recording.seconds]] : [])))
    })()
    return this.lengthsOnce
  }

  async of(task: number): Promise<null | StoredAudio> {
    const { docs } = await (await this.payload()).find({ collection: 'exam-audio', depth: 0, limit: 1, overrideAccess: true, where: { task: { equals: task } } })
    const row = docs[0]
    if (!row?.recording?.file || !row.recording.seconds) return null
    return {
      recording: { file: row.recording.file, seconds: row.recording.seconds },
      sentences: (row.sentences ?? []).map(({ file, seconds, text }) => ({ file, seconds, text })),
    }
  }

  /** The sound of a file of the folder; null when it is not there. */
  async sound(file: string): Promise<Buffer | null> {
    return readFile(path.join(examAudioFolder(), path.basename(file))).catch(() => null)
  }
}
