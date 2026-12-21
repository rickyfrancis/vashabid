import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import { z } from 'zod'

import { canonicalJson } from '../worter-import/fingerprint'

/**
 * `audio/manifest.json` of an exam bundle (#146): what `pnpm exam:audio` made for each listening task, with what, and how
 * it was checked. The checker and the exam import read it; nobody writes it but the command, except `heard`.
 */

export const AUDIO_FOLDER = 'audio'
export const MANIFEST_FILE = `${AUDIO_FOLDER}/manifest.json`

const hash = z.string().regex(/^[0-9a-f]{64}$/, 'must be a SHA-256 hash')

const check = z.strictObject({
  /** 1: mono. */
  channels: z.number().int().positive().optional(),
  /** The share of the words that differ, 0 to 1. */
  difference: z.number().min(0),
  differences: z.array(z.string()),
  /** What speech-to-text heard. */
  heard: z.string(),
  /** Words it heard in the silence after the last word, which nobody says: not compared. */
  ignored: z.string().optional(),
  /** Integrated loudness in LUFS and true peak in dBTP of the file. */
  loudness: z.number(),
  missing: z.array(z.string()),
  passed: z.boolean(),
  peak: z.number(),
})
export type AudioCheck = z.infer<typeof check>

const clip = z.strictObject({
  check,
  file: z.string().regex(/^audio\/(tasks|dictation|study)\/[a-z0-9_-]+\.mp3$/, 'must be an .mp3 in audio/tasks, audio/dictation or audio/study'),
  seconds: z.number().positive(),
  sha256: hash,
})
export type AudioClip = z.infer<typeof clip>

/** `voice`: a clip made once more with another variant of its speaker's voice, after the first failed its check. */
const sentence = clip.extend({ text: z.string().min(1), voice: z.string().optional() })
export type DictationClip = z.infer<typeof sentence>

const taskAudio = z.strictObject({
  /** A hash of all that the files are made from: transcript, voices, model and settings. */
  made: hash,
  model: z.string(),
  recording: clip,
  /** Hören 1 and 2: the sentences with a number, time, date, price or name, each in a clip of its own. */
  sentences: z.array(sentence),
  /** A hash of what is said: the speakers and their turns (`transcriptHash`). */
  transcript: hash,
  transcriber: z.string(),
  /** Voice by speaker. */
  voices: z.record(z.string(), z.string()),
})
export type TaskAudio = z.infer<typeof taskAudio>

/**
 * A study letter's recordings (#197): one clip a sentence, all in one voice. `voice` of a sentence: a clip made once more
 * with another variant of that voice, after the first failed its check.
 */
const studySentence = clip.extend({
  /** A hash of all the clip is made from: text, voice, model and settings. */
  made: hash,
  /** A hash of the sentence (`sha256` of its German). */
  text: hash,
  voice: z.string().optional(),
})
export type StudyClip = z.infer<typeof studySentence>

const studyAudio = z.strictObject({
  model: z.string(),
  /** Clip by sentence id. */
  sentences: z.record(z.string(), studySentence),
  transcriber: z.string(),
  voice: z.string(),
})
export type StudyAudio = z.infer<typeof studyAudio>

const voice = z.strictObject({
  gender: z.enum(['female', 'male']),
  licence: z.strictObject({ name: z.string(), source: z.string(), url: z.string() }),
  model: z.string(),
  semitones: z.number(),
  tempo: z.number(),
})

const sample = z.strictObject({
  /** Whether a person has listened to it, since it last changed. */
  heard: z.boolean(),
  kind: z.enum(['failed', 'voice']),
  /** A voice's sample: a hash of what it is made from. */
  made: hash.optional(),
  /** The voice, or the task of a failed file. */
  of: z.string(),
  sha256: hash,
})

const manifestSchema = z.strictObject({
  samples: z.record(z.string(), sample),
  /** By study letter key. */
  study: z.record(z.string(), studyAudio).optional(),
  tasks: z.record(z.string(), taskAudio),
  version: z.literal(1),
  voices: z.record(z.string(), voice),
})
export type AudioManifest = z.infer<typeof manifestSchema>

export const emptyManifest = (): AudioManifest => ({ samples: {}, tasks: {}, version: 1, voices: {} })

export const sha256 = (data: Buffer | string): string => createHash('sha256').update(data).digest('hex')
export const hashOf = (value: unknown): string => sha256(canonicalJson(value))

/** What is said in a task: the transcript without its place, which nobody hears. */
export const transcriptHash = (transcript: { speakers: { ageGroup: string; gender: string; key: string }[]; turns: { speaker: string; text: string }[] }): string =>
  hashOf({
    speakers: transcript.speakers.map(({ ageGroup, gender, key }) => ({ ageGroup, gender, key })),
    turns: transcript.turns.map(({ speaker, text }) => ({ speaker, text })),
  })

export type ManifestResult = { manifest: AudioManifest } | { problems: { field: string; message: string }[] } | null

/** The manifest of a bundle with its problems; null when there is none. */
export function checkAudioManifest(directory: string): ManifestResult {
  const file = path.join(directory, MANIFEST_FILE)
  if (!existsSync(file)) return null
  let json: unknown
  try {
    json = JSON.parse(readFileSync(file, 'utf8'))
  } catch (cause) {
    return { problems: [{ field: '', message: `is not valid JSON: ${(cause as Error).message}` }] }
  }
  const result = manifestSchema.safeParse(json)
  if (result.success) return { manifest: result.data }
  return { problems: result.error.issues.map(({ message, path: at }) => ({ field: at.join('.'), message })) }
}

/** The manifest, or null when there is none; an error when it is broken. */
export function readAudioManifest(directory: string): AudioManifest | null {
  const result = checkAudioManifest(directory)
  if (result && 'problems' in result) throw new Error(`${MANIFEST_FILE} is broken: ${result.problems.map(({ field, message }) => `${field} ${message}`).join('; ')}`)
  return result?.manifest ?? null
}

/** Whole or not at all: written beside it, then put in its place, so that a stopped run leaves a manifest that holds. */
export function writeAudioManifest(directory: string, manifest: AudioManifest): void {
  mkdirSync(path.join(directory, AUDIO_FOLDER), { recursive: true })
  const file = path.join(directory, MANIFEST_FILE)
  writeFileSync(`${file}.tmp`, `${JSON.stringify(manifest, null, 2)}\n`)
  renameSync(`${file}.tmp`, file)
}
