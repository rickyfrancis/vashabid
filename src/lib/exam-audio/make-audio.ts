import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import { formatFindings, readExamBundle, type ExamBundle } from '../exam-import/bundle'
import type { ExamTaskFile } from '../exam-import/schema'
import { everySentence, type StudyLetterFile } from '../exam-import/study-schema'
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
  type StudyClip,
} from './manifest'
import { spokenGerman } from './spoken-german'
import { withAudioNames } from './study-file'
import { assignVoices, otherVoices, studyVoiceOf, voiceById, voices as allVoices, type SpeakingTask, type Voice, type VoiceAssignment } from './voices'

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
  /** What speech-to-text heard in the file, up to where the speech ends. */
  heard: string
  /** What it heard after that, in the silence at the end: speech-to-text invents words there. */
  inSilence?: string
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
  /** Raise when how a file is made changes. 2: loudness by measured gain; once more with other voices; VAD. */
  version: 2,
} as const

/** What a person hears in the sample of a voice. */
const SAMPLE_TEXT = 'Guten Tag. Mein Termin ist am Montag, dem dritten Mai, um neun Uhr dreißig. Das kostet zwölf Euro fünfzig.'

type ListeningTask = Extract<ExamTaskFile, { transcript: unknown }>

export interface FailedFile {
  /** How it failed when made once more with other voices; the first file is kept. */
  again?: { differences: string[]; missing: string[]; voices: string }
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
  /** The study letters of which a sentence was made now (#197). */
  studyMade: string[]
  studyUnchanged: number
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

export async function makeExamAudio(
  directory: string,
  {
    limit,
    only,
    say = spokenGerman,
    speech,
  }: {
    limit: number
    only?: readonly string[]
    /** What the speech model is given for a text: German as it is said. */
    say?: (text: string) => string
    speech: SpeechTool
  },
): Promise<AudioReport> {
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
  const report: AudioReport = { failed: [], made: [], model, standIns: assignment.standIns, studyMade: [], studyUnchanged: 0, toHear: [], transcriber, unchanged: 0, unfitting: assignment.unfitting }

  const at = (file: string) => path.join(directory, file)

  /** A file checked by what was heard in it and how it sounds. */
  function evaluate(transcript: string, spoken: Omit<SpokenFile, 'seconds'>): AudioCheck {
    const compared = checkTranscription(transcript, spoken.heard, limit)
    const problems = soundProblems(spoken)
    return {
      ...compared,
      channels: spoken.channels,
      differences: [...compared.differences, ...problems],
      heard: spoken.heard,
      ...(spoken.inSilence ? { ignored: spoken.inSilence } : {}),
      loudness: spoken.loudness,
      passed: compared.passed && problems.length === 0,
      peak: spoken.peak,
    }
  }

  /** A failed file goes to a person, with how it failed once more. */
  function record(file: string, task: string, check: AudioCheck, sha: string, again?: FailedFile['again']) {
    if (!check.passed) {
      report.failed.push({ ...(again ? { again } : {}), differences: check.differences, file, missing: check.missing, task })
      manifest.samples[file] = { heard: manifest.samples[file]?.sha256 === sha && manifest.samples[file].heard, kind: 'failed', of: task, sha256: sha }
    } else {
      delete manifest.samples[file]
    }
  }

  async function speakTo(file: string, turns: SpeechJob['turns'], transcript: string): Promise<AudioClip> {
    mkdirSync(path.dirname(at(file)), { recursive: true })
    const spoken = await speech.speak({ output: at(file), pauseMs: audioSettings.pauseMs, turns: turns.map(({ text, voice }) => ({ text: say(text), voice })) })
    return { check: evaluate(transcript, spoken), file, seconds: Math.round(spoken.seconds * 100) / 100, sha256: sha256(readFileSync(at(file))) }
  }

  /**
   * Speaks and checks a file. One that fails is made once more with the other voices given, if any: the second is kept
   * when it passes, the first otherwise. Returns the voices of the one kept.
   */
  async function speakAndCheck<V>(file: string, task: string, turns: SpeechJob['turns'], transcript: string, other: { turns: SpeechJob['turns']; voices: V } | null): Promise<{ clip: AudioClip; other?: V }> {
    const first = await speakTo(file, turns, transcript)
    if (first.check.passed || !other) {
      record(file, task, first.check, first.sha256)
      return { clip: first }
    }
    const spare = file.replace(/\.mp3$/, '_again.mp3')
    const second = await speakTo(spare, other.turns, transcript)
    if (second.check.passed) {
      renameSync(at(spare), at(file))
      record(file, task, second.check, second.sha256)
      return { clip: { ...second, file }, other: other.voices }
    }
    rmSync(at(spare), { force: true })
    const voicesOf = [...new Set(other.turns.map(({ voice }) => voice.id))].join(', ')
    record(file, task, first.check, first.sha256, { differences: second.check.differences, missing: second.check.missing, voices: voicesOf })
    return { clip: first }
  }

  /** The same file, checked again by the rules and the limit of now. */
  const checkedAgain = (clip: AudioClip, task: string, transcript: string): AudioClip => {
    const check = evaluate(transcript, { ...clip.check, channels: clip.check.channels ?? 1, inSilence: clip.check.ignored })
    record(clip.file, task, check, clip.sha256)
    return { ...clip, check }
  }

  const fileIsThere = ({ file, sha256: sha }: AudioClip) => existsSync(at(file)) && sha256(readFileSync(at(file))) === sha

  for (const task of tasks) {
    const voices = assignment.assigned[task.key]
    if (!voices) {
      removeTaskAudio(directory, manifest, task.key)
      writeAudioManifest(directory, manifest)
      continue
    }
    if (only && !only.includes(task.key)) continue
    const transcript = transcriptHash(task.transcript)
    // What the speech model is given, so that new reading rules make again exactly the tasks they read otherwise.
    const spoken = hashOf({ dictation: dictationSentences(task).map(({ text }) => say(text)), turns: task.transcript.turns.map(({ text }) => say(text)) })
    const before = manifest.tasks[task.key]
    if (before?.made === hashOf({ model, settings: audioSettings, spoken, transcript, voices: Object.fromEntries(Object.entries(voices).map(([speaker, id]) => [speaker, voiceById(id)])) }) && [before.recording, ...before.sentences].every(fileIsThere)) {
      before.recording = checkedAgain(before.recording, task.key, task.transcript.turns.map(({ text }) => text).join(' '))
      before.sentences = before.sentences.map((clip) => ({ ...clip, ...checkedAgain(clip, task.key, clip.text) }))
      report.unchanged++
      continue
    }
    removeTaskAudio(directory, manifest, task.key)
    // The files are gone: so must the manifest's word of them be, before anything else can stop the run.
    writeAudioManifest(directory, manifest)
    const turnsWith = (chosen: Record<string, string>) => task.transcript.turns.map(({ speaker, text }) => ({ text, voice: voiceById(chosen[speaker])! }))
    const others = otherVoices(task.transcript.speakers, voices)
    const said = task.transcript.turns.map(({ text }) => text).join(' ')
    const { clip: recording, other } = await speakAndCheck(`${AUDIO_FOLDER}/tasks/${task.key}.mp3`, task.key, turnsWith(voices), said, others && { turns: turnsWith(others), voices: others })
    const kept = other ?? voices
    const sentences: DictationClip[] = []
    for (const [index, { speaker, text }] of dictationSentences(task).entries()) {
      const variant = otherVoices(task.transcript.speakers.filter(({ key }) => key === speaker), { [speaker]: kept[speaker] })?.[speaker]
      const { clip, other: voice } = await speakAndCheck(`${AUDIO_FOLDER}/dictation/${task.key}-${index + 1}.mp3`, task.key, [{ text, voice: voiceById(kept[speaker])! }], text, variant ? { turns: [{ text, voice: voiceById(variant)! }], voices: variant } : null)
      sentences.push({ ...clip, text, ...(voice ? { voice } : {}) })
    }
    const made = hashOf({ model, settings: audioSettings, spoken, transcript, voices: Object.fromEntries(Object.entries(kept).map(([speaker, id]) => [speaker, voiceById(id)])) })
    manifest.tasks[task.key] = { made, model, recording, sentences, transcript, transcriber, voices: kept }
    report.made.push(task.key)
    writeAudioManifest(directory, manifest)
  }

  /**
   * A study letter's sentences, each a clip of its own, in the letter's one voice (#197). Only what changed is made again,
   * and the names of the clips are written into the letter's file.
   */
  async function makeStudyLetter(letter: StudyLetterFile, file: string) {
    const sentences = everySentence(letter).map(({ sentence }) => sentence)
    const before = manifest.study?.[letter.key]
    const voice = voiceById(before?.voice ?? '') ?? studyVoiceOf(letter.key)
    const variant = allVoices.find(({ id, model: speaker }) => speaker === voice.model && id !== voice.id)
    const study = { model, sentences: { ...before?.sentences }, transcriber, voice: voice.id }
    manifest.study = { ...manifest.study, [letter.key]: study }
    let madeNow = false
    for (const id of Object.keys(study.sentences)) {
      if (!sentences.some((sentence) => sentence.id === id)) removeStudyClip(directory, manifest, letter.key, id)
    }
    for (const { german, id } of sentences) {
      const made = hashOf({ model, settings: audioSettings, spoken: say(german), text: sha256(german), voice })
      const old = study.sentences[id]
      if (old?.made === made && fileIsThere(old)) {
        study.sentences[id] = { ...old, ...checkedAgain(old, letter.key, german) }
        continue
      }
      if (old) removeStudyClip(directory, manifest, letter.key, id)
      writeAudioManifest(directory, manifest)
      const { clip, other } = await speakAndCheck(`${AUDIO_FOLDER}/study/${letter.key}_${id}.mp3`, letter.key, [{ text: german, voice }], german, variant ? { turns: [{ text: german, voice: variant }], voices: variant.id } : null)
      study.sentences[id] = { ...clip, made, text: sha256(german), ...(other ? { voice: other } : {}) } satisfies StudyClip
      madeNow = true
      writeAudioManifest(directory, manifest)
    }
    // In reading order, however they were made.
    study.sentences = Object.fromEntries(sentences.map(({ id }) => [id, study.sentences[id]]))
    writeAudioManifest(directory, manifest)
    const source = readFileSync(at(file), 'utf8')
    const named = withAudioNames(source, new Map(sentences.map(({ id }) => [id, path.basename(study.sentences[id].file)])))
    if (named !== source) {
      writeFileSync(`${at(file)}.tmp`, named)
      renameSync(`${at(file)}.tmp`, at(file))
    }
    if (madeNow) report.studyMade.push(letter.key)
    else report.studyUnchanged++
  }

  if (!only) {
    for (const { file, letter } of studyFiles(directory, bundle)) await makeStudyLetter(letter, file)
    for (const [key, { sentences }] of Object.entries(manifest.study ?? {})) {
      if (bundle.studyLetters.some((letter) => letter.key === key)) continue
      for (const id of Object.keys(sentences)) removeStudyClip(directory, manifest, key, id)
      delete manifest.study![key]
    }
  }

  // Tasks that left the folder take their audio with them.
  for (const key of Object.keys(manifest.tasks)) if (!tasks.some((task) => task.key === key)) removeTaskAudio(directory, manifest, key)

  await makeVoiceSamples(directory, manifest, speech, model)
  report.toHear = Object.entries(manifest.samples).flatMap(([file, { heard }]) => (heard ? [] : [file]))
  writeAudioManifest(directory, manifest)
  writeLicences(directory, manifest)
  return report
}

/** The study letters of the bundle with the file of each, relative to the folder. */
function studyFiles(directory: string, { studyLetters }: ExamBundle): { file: string; letter: StudyLetterFile }[] {
  if (studyLetters.length === 0) return []
  const files = new Map(
    readdirSync(path.join(directory, 'study'), { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith('.json'))
      .map((entry) => path.join(entry.parentPath, entry.name))
      .filter((file) => !path.relative(directory, file).split(path.sep).some((part) => part.startsWith('.')))
      .map((file) => [(JSON.parse(readFileSync(file, 'utf8')) as { key: string }).key, path.relative(directory, file)]),
  )
  return studyLetters.toSorted((a, b) => a.key.localeCompare(b.key)).map((letter) => ({ file: files.get(letter.key)!, letter }))
}

function removeStudyClip(directory: string, manifest: AudioManifest, key: string, id: string) {
  const sentences = manifest.study?.[key]?.sentences
  const clip = sentences?.[id]
  if (!clip) return
  rmSync(path.join(directory, clip.file), { force: true })
  delete manifest.samples[clip.file]
  delete sentences[id]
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
  const inUse = new Set([
    ...Object.values(manifest.tasks).flatMap(({ sentences, voices }) => [...Object.values(voices), ...sentences.flatMap(({ voice }) => (voice ? [voice] : []))]),
    ...Object.values(manifest.study ?? {}).flatMap(({ sentences, voice }) => [voice, ...Object.values(sentences).flatMap((clip) => (clip.voice ? [clip.voice] : []))]),
  ])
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
