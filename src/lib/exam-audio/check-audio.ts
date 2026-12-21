import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'

import type { ExamTaskFile } from '../exam-import/schema'
import { everySentence, type StudyLetterFile } from '../exam-import/study-schema'
import { checkAudioManifest, emptyManifest, MANIFEST_FILE, sha256, transcriptHash, type AudioCheck, type AudioManifest } from './manifest'

interface AudioFinding {
  field?: string
  file: string
  message: string
  severity: 'error' | 'warning'
  task?: string
}

/**
 * What the checker says about a bundle's audio (#146). Audio from an older transcript, or a file that isn't the one that
 * was checked, is an error. A bundle without audio has none: its listening tasks are just not offered. The same holds for
 * the recordings a study letter names (#197).
 */
export function audioFindings(directory: string, tasks: readonly ExamTaskFile[], letters: readonly { file: string; letter: StudyLetterFile }[] = []): AudioFinding[] {
  const result = checkAudioManifest(directory) ?? { manifest: emptyManifest() }
  if ('problems' in result) return result.problems.map(({ field, message }) => ({ field: field || undefined, file: MANIFEST_FILE, message, severity: 'error' }))

  const findings: AudioFinding[] = []
  const finding = (severity: AudioFinding['severity'], task: string, field: string, message: string) => findings.push({ field, file: MANIFEST_FILE, message, severity, task })
  /** The file of a clip is the one that was checked. */
  const checkFile = (task: string, field: string, { check, file, sha256: sha }: { check: AudioCheck; file: string; sha256: string }) => {
    const at = path.join(directory, file)
    if (!existsSync(at)) finding('error', task, field, `${file} does not exist`)
    else if (sha256(readFileSync(at)) !== sha) finding('error', task, field, `${file} is not the file that was checked`)
    else if (!check.passed) finding('warning', task, field, 'failed its check, so it is not imported')
  }
  studyFindings(result.manifest, letters, finding, checkFile)
  for (const [key, audio] of Object.entries(result.manifest.tasks).toSorted(([a], [b]) => a.localeCompare(b))) {
    const task = tasks.find((each) => each.key === key)
    if (!task || !('transcript' in task)) {
      finding('warning', key, `tasks.${key}`, 'is audio for a listening task this folder does not have')
      continue
    }
    if (audio.transcript !== transcriptHash(task.transcript)) {
      finding('error', key, `tasks.${key}`, 'was made from an older transcript: run pnpm exam:audio')
      continue
    }
    checkFile(key, `tasks.${key}.recording`, audio.recording)
    audio.sentences.forEach((clip, index) => checkFile(key, `tasks.${key}.sentences[${index}]`, clip))
  }
  return findings
}

function studyFindings(
  manifest: AudioManifest,
  letters: readonly { file: string; letter: StudyLetterFile }[],
  finding: (severity: AudioFinding['severity'], key: string, field: string, message: string) => void,
  checkFile: (key: string, field: string, clip: { check: AudioCheck; file: string; sha256: string }) => void,
) {
  for (const { file, letter } of letters) {
    const made = manifest.study?.[letter.key]?.sentences ?? {}
    const known = new Set(everySentence(letter).map(({ sentence }) => sentence.id))
    for (const id of Object.keys(made)) {
      if (!known.has(id)) finding('warning', letter.key, `study.${letter.key}.${id}`, 'is a recording for a sentence this letter does not have: run pnpm exam:audio')
    }
    for (const { sentence } of everySentence(letter)) {
      if (!sentence.audio) {
        // The import takes the names from the letter: a letter made again without them would lose its audio unnoticed.
        if (made[sentence.id]) finding('warning', letter.key, `study.${letter.key}.${sentence.id}`, 'has a recording that its sentence does not name: run pnpm exam:audio')
        continue
      }
      const field = `study.${letter.key}.${sentence.id}`
      const clip = manifest.study?.[letter.key]?.sentences[sentence.id]
      if (!clip || path.basename(clip.file) !== sentence.audio) finding('error', letter.key, field, `${file} names ${sentence.audio}, which was not made for this sentence: run pnpm exam:audio`)
      else if (clip.text !== sha256(sentence.german)) finding('error', letter.key, field, 'was made from an older text: run pnpm exam:audio')
      else checkFile(letter.key, field, clip)
    }
  }
  const keys = new Set(letters.map(({ letter }) => letter.key))
  for (const key of Object.keys(manifest.study ?? {}).toSorted()) {
    if (!keys.has(key)) finding('warning', key, `study.${key}`, 'is audio for a study letter this folder does not have')
  }
}
