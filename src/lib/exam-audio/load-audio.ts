import { copyFileSync, existsSync, mkdirSync, renameSync } from 'node:fs'
import path from 'node:path'

import type { Payload } from 'payload'

import type { ExamKey } from '../../features/exams/registry'
import { EXAM_AUDIO_FOLDER } from '../../../collections/media/exam-audio-folder'
import { mediaDirectory } from '../../../collections/media/directory'
import { canonicalJson } from '../worter-import/fingerprint'
import { importWrite } from '../worter-import/update-rules'
import { everySentence, type StudyLetterFile } from '../exam-import/study-schema'
import { checkAudioManifest, sha256, transcriptHash, type AudioClip } from './manifest'
import { studyAudioName } from './study-audio-name'

/** What the import did with the audio. */
export interface AudioImport {
  removed: number
  stored: number
  unchanged: number
  /** Listening tasks that have audio now. */
  withAudio: number
}

/** The folder the site reads the audio of listening tasks from. */
export const examAudioFolder = (): string => path.resolve(mediaDirectory(), EXAM_AUDIO_FOLDER)

/** A file of the bundle in the private folder, named by its hash: the same file is never written twice. */
function keep(directory: string, { file, sha256 }: Pick<AudioClip, 'file' | 'sha256'>, name = `${sha256}.mp3`): string {
  const target = path.join(examAudioFolder(), name)
  if (!existsSync(target)) {
    mkdirSync(examAudioFolder(), { mode: 0o700, recursive: true })
    const half = `${target}.${process.pid}.part`
    copyFileSync(path.join(directory, file), half)
    renameSync(half, target)
  }
  return name
}

type Row = { recording: { file: string; seconds: number }; sentences: { file: string; place: number; seconds: number; text: string }[]; task: number; transcript: string }

/**
 * Brings the audio of a bundle in (#146): for each listening task whose recording passed its check and was made from the
 * transcript that is stored now, the recording and the dictation clips that passed. A task without that has no audio, so
 * it is not offered. What is the same already is left as it is.
 */
export async function loadBundleAudio(payload: Payload, directory: string, taskIds: ReadonlyMap<string, number>, exam: ExamKey): Promise<AudioImport> {
  const result = checkAudioManifest(directory)
  const manifest = result && 'manifest' in result ? result.manifest : null
  const { docs: stored } = await payload.find({
    collection: 'exam-tasks',
    depth: 0,
    overrideAccess: true,
    pagination: false,
    select: { transcript: true },
    where: { id: { in: [...taskIds.values()] } },
  })
  const storedHash = new Map(stored.flatMap(({ id, transcript }) => (transcript?.turns?.length ? [[id, transcriptHash({ speakers: transcript.speakers ?? [], turns: transcript.turns })]] : [])))

  const wanted = new Map<number, Row>()
  for (const [key, audio] of Object.entries(manifest?.tasks ?? {})) {
    const task = taskIds.get(key)
    if (task === undefined || !audio.recording.check.passed || storedHash.get(task) !== audio.transcript) continue
    wanted.set(task, {
      recording: { file: keep(directory, audio.recording), seconds: audio.recording.seconds },
      sentences: audio.sentences.flatMap((clip, place) => (clip.check.passed ? [{ file: keep(directory, clip), place, seconds: clip.seconds, text: clip.text }] : [])),
      task,
      transcript: audio.transcript,
    })
  }

  const counts: AudioImport = { removed: 0, stored: 0, unchanged: 0, withAudio: wanted.size }
  const { docs: existing } = await payload.find({ collection: 'exam-audio', depth: 0, overrideAccess: true, pagination: false, where: { exam: { equals: exam } } })
  for (const row of existing) {
    const task = typeof row.task === 'number' ? row.task : null
    const want = task === null ? undefined : wanted.get(task)
    if (!want) {
      await payload.delete({ ...importWrite, collection: 'exam-audio', id: row.id })
      counts.removed++
      continue
    }
    wanted.delete(task!)
    const now: Row = {
      recording: { file: row.recording?.file ?? '', seconds: row.recording?.seconds ?? 0 },
      sentences: (row.sentences ?? []).map(({ file, place, seconds, text }) => ({ file, place, seconds, text })),
      task: task!,
      transcript: row.transcript,
    }
    if (canonicalJson(now) === canonicalJson(want)) {
      counts.unchanged++
      continue
    }
    await payload.update({ ...importWrite, collection: 'exam-audio', data: want, id: row.id })
    counts.stored++
  }
  for (const row of wanted.values()) {
    await payload.create({ ...importWrite, collection: 'exam-audio', data: { ...row, exam } })
    counts.stored++
  }
  return counts
}

/**
 * The study letters as they are stored (#197): each sentence's `audio` names the stored recording, brought into the
 * private folder. A sentence whose recording is missing, failed its check or was made from another text has none.
 */
export function withStoredStudyAudio(directory: string, letters: readonly StudyLetterFile[]): { letters: StudyLetterFile[]; sentences: number } {
  const result = checkAudioManifest(directory)
  const manifest = result && 'manifest' in result ? result.manifest : null
  let sentences = 0
  const stored = letters.map((letter) => {
    const copy = structuredClone(letter)
    for (const { sentence } of everySentence(copy)) {
      const clip = sentence.audio ? manifest?.study?.[letter.key]?.sentences[sentence.id] : undefined
      delete sentence.audio
      if (!clip?.check.passed || clip.text !== sha256(sentence.german)) continue
      sentence.audio = keep(directory, clip, studyAudioName(sentence.german, clip.sha256))
      sentences++
    }
    return copy
  })
  return { letters: stored, sentences }
}
