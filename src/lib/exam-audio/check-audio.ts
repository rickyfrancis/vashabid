import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'

import type { ExamTaskFile } from '../exam-import/schema'
import { checkAudioManifest, MANIFEST_FILE, sha256, transcriptHash, type AudioClip } from './manifest'

interface AudioFinding {
  field?: string
  file: string
  message: string
  severity: 'error' | 'warning'
  task?: string
}

/**
 * What the checker says about a bundle's audio (#146). Audio from an older transcript, or a file that isn't the one that
 * was checked, is an error. A bundle without audio has none: its listening tasks are just not offered.
 */
export function audioFindings(directory: string, tasks: readonly ExamTaskFile[]): AudioFinding[] {
  const result = checkAudioManifest(directory)
  if (!result) return []
  if ('problems' in result) return result.problems.map(({ field, message }) => ({ field: field || undefined, file: MANIFEST_FILE, message, severity: 'error' }))

  const findings: AudioFinding[] = []
  const finding = (severity: AudioFinding['severity'], task: string, field: string, message: string) => findings.push({ field, file: MANIFEST_FILE, message, severity, task })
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
    const clips: [string, AudioClip][] = [['recording', audio.recording], ...audio.sentences.map((clip, index): [string, AudioClip] => [`sentences[${index}]`, clip])]
    for (const [field, { check, file, sha256: sha }] of clips) {
      const at = path.join(directory, file)
      if (!existsSync(at)) finding('error', key, `tasks.${key}.${field}`, `${file} does not exist`)
      else if (sha256(readFileSync(at)) !== sha) finding('error', key, `tasks.${key}.${field}`, `${file} is not the file that was checked`)
      else if (!check.passed) finding('warning', key, `tasks.${key}.${field}`, 'failed its check, so it is not imported')
    }
  }
  return findings
}
