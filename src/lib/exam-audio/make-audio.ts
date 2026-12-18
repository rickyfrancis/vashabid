import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import { formatFindings, readExamBundle, type ExamBundle } from '../exam-import/bundle'
import type { ExamTaskFile } from '../exam-import/schema'
import { checkTranscription, keyWordsOf } from './compare'
import {
  AUDIO_FOLDER,
  emptyManifest,
  hashOf,
  readAudioManifest,
  sha256,
  transcriptHash,
  writeAudioManifest,
  type AudioCheck,
  type AudioClip,
  type AudioManifest,
  type DictationClip,
} from './manifest'
import { spokenGerman } from './spoken-german'
import { assignVoices, voiceById, type SpeakingTask, type Voice, type VoiceAssignment } from './voices'

/**
 * `pnpm exam:audio` (#146): turns the transcripts of an exam bundle's listening tasks into audio, once, before release.
 * A speech tool on this computer speaks and transcribes again; nothing is sent anywhere. What it makes goes into the
 * bundle's `audio` folder with a manifest, and a file is only made again when what it is made from changes.
 */

/** What the speech tool is asked to make: the turns one after the other, with a pause between them. */
export interface SpeechJob {
  /** Absolute; an MP3 file. */
  output: string
  pauseMs: number
  turns: { text: string; voice: Voice }[]
}

/** What the tool made, measured and heard again. */
export interface SpokenFile {
  channels: number
  /** What speech-to-text heard in the file. */
  heard: string
  /** Integrated loudness, LUFS. */
  loudness: number
  /** True peak, dBTP. */
  peak: number
  seconds: number
}

export interface SpeechTool {
  /** The speech model and the speech-to-text model, with their versions. */
  about(): Promise<{ model: string; transcriber: string }>
  close(): Promise<void>
  speak(job: SpeechJob): Promise<SpokenFile>
}

/** How the files are made; a change here makes them all again. */
export const audioSettings = {
  /** Loudness that every file is brought to, LUFS, and how far it may be off. */
  loudness: { target: -18, tolerance: 1.5 },
  /** Highest true peak, dBTP: no clipping. */
  maxPeak: -1,
  pauseMs: 700,
  /** Raise when the reading of numbers (`spokenGerman`) changes what is said. */
  version: 1,
} as const

/** What a person hears in the sample of a voice. */
const SAMPLE_TEXT = 'Guten Tag. Mein Termin ist am Montag, dem dritten Mai, um neun Uhr dreißig. Das kostet zwölf Euro fünfzig.'

type ListeningTask = Extract<ExamTaskFile, { transcript: unknown }>

export interface FailedFile {
  differences: string[]
  file: string
  missing: string[]
  task: string
}

export interface AudioReport {
  failed: FailedFile[]
  /** The tasks whose audio was made now. */
  made: string[]
  model: string
  standIns: VoiceAssignment['standIns']
  /** Samples nobody has heard yet. */
  toHear: string[]
  transcriber: string
  unchanged: number
  unfitting: VoiceAssignment['unfitting']
}

const isListening = (task: ExamTaskFile): task is ListeningTask => 'transcript' in task

/** The listening tasks in the order of their forms, then the ones for practice: voices vary in that order. */
function inFormOrder({ forms, tasks }: ExamBundle): ListeningTask[] {
  const listening = tasks.filter(isListening)
  const inForms = forms.toSorted((a, b) => a.key.localeCompare(b.key)).flatMap((form) => form.tasks.flatMap((key) => listening.filter((task) => task.key === key)))
  return [...inForms, ...listening.filter((task) => !inForms.includes(task)).toSorted((a, b) => a.key.localeCompare(b.key))]
}

const sentenceEnd = /(?<!\b(?:Dr|Nr|Str|ca|bzw|usw|vgl|Hr|Fr|z\. B|d\. h)\.)(?<!\d\.)(?<=[.!?])\s+(?=[\p{Lu}"„])/u

/** The sentences of a turn that hold a number, time, date, price or name: what can be practised as dictation. */
export function dictationSentences(task: ListeningTask): { speaker: string; text: string }[] {
  if (task.part !== 'hoeren-1' && task.part !== 'hoeren-2') return []
  return task.transcript.turns.flatMap(({ speaker, text }) =>
    text.split(sentenceEnd).flatMap((sentence) => (keyWordsOf(sentence).length > 0 ? [{ speaker, text: sentence.trim() }] : [])),
  )
}

/** Within the limits for loudness, peak and channels: a problem as a difference, or none. */
function soundProblems({ channels, loudness, peak }: Pick<SpokenFile, 'channels' | 'loudness' | 'peak'>): string[] {
  const { target, tolerance } = audioSettings.loudness
  return [
    ...(channels === 1 ? [] : [`${channels} channels, not mono`]),
    ...(Math.abs(loudness - target) <= tolerance ? [] : [`loudness ${loudness} LUFS, not ${target}`]),
    ...(peak <= audioSettings.maxPeak ? [] : [`peak ${peak} dBTP, above ${audioSettings.maxPeak}`]),
  ]
}

export async function makeExamAudio(directory: string, { limit, only, speech }: { limit: number; only?: readonly string[]; speech: SpeechTool }): Promise<AudioReport> {
  const bundle = readExamBundle(directory)
  // Old or missing audio is what this command is for; anything else must be right first.
  const errors = bundle.findings.filter(({ file, severity }) => severity === 'error' && !file.startsWith(`${AUDIO_FOLDER}/`))
  if (errors.length > 0) throw new Error(`The exam bundle has errors:\n${formatFindings({ ...bundle, findings: errors })}`)
  const unknown = only?.filter((key) => !bundle.tasks.some((task) => task.key === key && isListening(task))) ?? []
  if (unknown.length > 0) throw new Error(`No listening tasks of this folder: ${unknown.join(', ')}`)

  const manifest = readAudioManifest(directory) ?? emptyManifest()
  const tasks = inFormOrder(bundle)
  const { model, transcriber } = await speech.about()
  const speaking: SpeakingTask[] = tasks.map(({ key, pool, transcript }) => ({ key, pool, speakers: transcript.speakers }))
  const kept = Object.fromEntries(Object.entries(manifest.tasks).map(([key, { voices }]) => [key, voices]))
  const assignment = assignVoices(speaking, kept)
  const report: AudioReport = { failed: [], made: [], model, standIns: assignment.standIns, toHear: [], transcriber, unchanged: 0, unfitting: assignment.unfitting }

  const at = (file: string) => path.join(directory, file)
  /** Checks a file by what was heard in it and how it sounds; a failed one goes to a person. */
  function judge(file: string, task: string, transcript: string, spoken: Omit<SpokenFile, 'seconds'>, sha: string): AudioCheck {
    const compared = checkTranscription(transcript, spoken.heard, limit)
    const problems = soundProblems(spoken)
    const check: AudioCheck = { ...compared, channels: spoken.channels, differences: [...compared.differences, ...problems], heard: spoken.heard, loudness: spoken.loudness, passed: compared.passed && problems.length === 0, peak: spoken.peak }
    if (!check.passed) {
      report.failed.push({ differences: check.differences, file, missing: check.missing, task })
      manifest.samples[file] = { heard: manifest.samples[file]?.sha256 === sha && manifest.samples[file].heard, kind: 'failed', of: task, sha256: sha }
    } else {
      delete manifest.samples[file]
    }
    return check
  }

  async function speakAndCheck(file: string, task: string, turns: SpeechJob['turns'], transcript: string): Promise<AudioClip> {
    mkdirSync(path.dirname(at(file)), { recursive: true })
    const spoken = await speech.speak({ output: at(file), pauseMs: audioSettings.pauseMs, turns: turns.map(({ text, voice }) => ({ text: spokenGerman(text), voice })) })
    const sha = sha256(readFileSync(at(file)))
    return { check: judge(file, task, transcript, spoken, sha), file, seconds: Math.round(spoken.seconds * 100) / 100, sha256: sha }
  }

  /** The same file, checked again by the rules and the limit of now. */
  const checkedAgain = (clip: AudioClip, task: string, transcript: string): AudioClip => ({ ...clip, check: judge(clip.file, task, transcript, { ...clip.check, channels: clip.check.channels ?? 1 }, clip.sha256) })

  const fileIsThere = ({ file, sha256: sha }: AudioClip) => existsSync(at(file)) && sha256(readFileSync(at(file))) === sha

  for (const task of tasks) {
    const voices = assignment.assigned[task.key]
    if (!voices) {
      removeTaskAudio(directory, manifest, task.key)
      continue
    }
    if (only && !only.includes(task.key)) continue
    const transcript = transcriptHash(task.transcript)
    const made = hashOf({ model, settings: audioSettings, transcript, voices: Object.fromEntries(Object.entries(voices).map(([speaker, id]) => [speaker, voiceById(id)])) })
    const before = manifest.tasks[task.key]
    if (before?.made === made && [before.recording, ...before.sentences].every(fileIsThere)) {
      before.recording = checkedAgain(before.recording, task.key, task.transcript.turns.map(({ text }) => text).join(' '))
      before.sentences = before.sentences.map((clip) => ({ ...checkedAgain(clip, task.key, clip.text), text: clip.text }))
      report.unchanged++
      continue
    }
    removeTaskAudio(directory, manifest, task.key)
    const turns = task.transcript.turns.map(({ speaker, text }) => ({ text, voice: voiceById(voices[speaker])! }))
    const recording = await speakAndCheck(`${AUDIO_FOLDER}/tasks/${task.key}.mp3`, task.key, turns, turns.map(({ text }) => text).join(' '))
    const sentences: DictationClip[] = []
    for (const [index, { speaker, text }] of dictationSentences(task).entries()) {
      const clip = await speakAndCheck(`${AUDIO_FOLDER}/dictation/${task.key}-${index + 1}.mp3`, task.key, [{ text, voice: voiceById(voices[speaker])! }], text)
      sentences.push({ ...clip, text })
    }
    manifest.tasks[task.key] = { made, model, recording, sentences, transcript, transcriber, voices }
    report.made.push(task.key)
  }

  // Tasks that left the folder take their audio with them.
  for (const key of Object.keys(manifest.tasks)) if (!tasks.some((task) => task.key === key)) removeTaskAudio(directory, manifest, key)

  await makeVoiceSamples(directory, manifest, speech, model)
  report.toHear = Object.entries(manifest.samples).flatMap(([file, { heard }]) => (heard ? [] : [file]))
  writeAudioManifest(directory, manifest)
  writeLicences(directory, manifest)
  return report
}

function removeTaskAudio(directory: string, manifest: AudioManifest, key: string) {
  const before = manifest.tasks[key]
  if (!before) return
  for (const { file } of [before.recording, ...before.sentences]) {
    rmSync(path.join(directory, file), { force: true })
    delete manifest.samples[file]
  }
  delete manifest.tasks[key]
}

/** A short sample of every voice in use, made again when the voice or the model changes. */
async function makeVoiceSamples(directory: string, manifest: AudioManifest, speech: SpeechTool, model: string) {
  const inUse = new Set(Object.values(manifest.tasks).flatMap(({ voices }) => Object.values(voices)))
  manifest.voices = {}
  for (const [file, { kind, of }] of Object.entries(manifest.samples)) {
    if (kind === 'voice' && !inUse.has(of)) {
      rmSync(path.join(directory, file), { force: true })
      delete manifest.samples[file]
    }
  }
  for (const id of [...inUse].toSorted()) {
    const { gender, licence, model: voiceModel, semitones, tempo } = voiceById(id)!
    manifest.voices[id] = { gender, licence, model: voiceModel, semitones, tempo }
    const file = `${AUDIO_FOLDER}/samples/voice-${id}.mp3`
    const made = hashOf({ model, settings: audioSettings, voice: voiceById(id) })
    const before = manifest.samples[file]
    if (before?.made === made && existsSync(path.join(directory, file))) continue
    mkdirSync(path.join(directory, AUDIO_FOLDER, 'samples'), { recursive: true })
    await speech.speak({ output: path.join(directory, file), pauseMs: audioSettings.pauseMs, turns: [{ text: SAMPLE_TEXT, voice: voiceById(id)! }] })
    const sha = sha256(readFileSync(path.join(directory, file)))
    manifest.samples[file] = { heard: before?.sha256 === sha && before.heard, kind: 'voice', made, of: id, sha256: sha }
  }
}

/** The licences of the voices, next to the audio. */
function writeLicences(directory: string, manifest: AudioManifest) {
  const lines = [
    '# Licences of the voices',
    '',
    'The audio in this folder was made with Piper (https://github.com/OHF-Voice/piper1-gpl) and these voices:',
    '',
    ...Object.entries(manifest.voices).map(([id, { licence, model, semitones, tempo }]) => `- ${id}: ${model}, ${semitones} semitones, tempo ${tempo}. ${licence.source}, ${licence.name} (${licence.url})`),
    '',
  ]
  writeFileSync(path.join(directory, AUDIO_FOLDER, 'LICENCES.md'), lines.join('\n'))
}

/** Records that a person has listened to these samples. Returns them; an error for a file that is no sample. */
export function markHeard(directory: string, files: readonly string[]): string[] {
  const manifest = readAudioManifest(directory)
  const unknown = files.filter((file) => !manifest?.samples[file])
  if (!manifest || unknown.length > 0) throw new Error(`Not a sample of ${path.join(directory, 'audio/manifest.json')}: ${unknown.join(', ')}`)
  for (const file of files) manifest.samples[file].heard = true
  writeAudioManifest(directory, manifest)
  return [...files]
}
