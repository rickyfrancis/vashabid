import { makeExamAudio, markHeard, type AudioReport, type SpeechTool } from './make-audio'

/** At most this share of a transcript's words may be heard differently; `EXAM_AUDIO_MAX_DIFFERENCE` changes it. */
export const DEFAULT_MAX_DIFFERENCE = 0.05

const usage = 'pnpm exam:audio <folder> [--tasks <key>,<key>] | pnpm exam:audio <folder> --heard <file> …'

interface Surroundings {
  environment: Record<string, string | undefined>
  print: (text: string) => void
  /** Started only when there is something to make. */
  speech: () => SpeechTool
}

const percent = (share: number) => `${Math.round(share * 1000) / 10}%`

function maxDifference(environment: Surroundings['environment']): number {
  const given = environment.EXAM_AUDIO_MAX_DIFFERENCE?.trim()
  if (!given) return DEFAULT_MAX_DIFFERENCE
  const limit = Number(given)
  if (!(limit >= 0 && limit < 1)) throw new Error(`EXAM_AUDIO_MAX_DIFFERENCE must be a share between 0 and 1, such as 0.05, not "${given}"`)
  return limit
}

function formatReport(report: AudioReport, limit: number): string {
  const lines = [
    `Speech: ${report.model}. Checked with: ${report.transcriber}, at most ${percent(limit)} of the words different.`,
    `${report.made.length} listening tasks made, ${report.unchanged} unchanged, ${report.failed.length} files failed their check.`,
    ...(report.studyMade.length + report.studyUnchanged > 0 ? [`${report.studyMade.length} study letters read aloud, ${report.studyUnchanged} unchanged.`] : []),
  ]
  for (const { again, differences, file, missing, task } of report.failed) {
    const onceMore = again ? `. Once more with ${again.voices}: ${again.differences.join('; ')}` : ''
    lines.push(`  ${file} (${task}): ${missing.length > 0 ? `not heard exactly: ${missing.join(', ')}. ` : ''}${differences.join('; ')}${onceMore}`)
  }
  if (report.failed.length > 0) lines.push('A file that failed, also once more with other voices, is not imported. Listen to it, change the transcript, or raise the limit.')
  if (report.unfitting.length > 0) {
    lines.push('No voice fits, so these tasks have no audio:')
    for (const { ageGroup, gender, speaker, task } of report.unfitting) lines.push(`  ${task} ${speaker} (${ageGroup}, ${gender})`)
  }
  if (report.standIns.length > 0) {
    lines.push(`Speak with an adult voice: ${report.standIns.map(({ ageGroup, speaker, task, voice }) => `${task} ${speaker} (${ageGroup}): ${voice}`).join(', ')}`)
  }
  if (report.toHear.length > 0) lines.push('Listen to these, then run pnpm exam:audio <folder> --heard <file>:', ...report.toHear.map((file) => `  ${file}`))
  return lines.join('\n')
}

/** `pnpm exam:audio`; returns the exit code: 1 when a file failed its check or a task has no voice. */
export async function runAudioCommand(args: readonly string[], { environment, print, speech }: Surroundings): Promise<number> {
  const [folder, option, ...rest] = args
  if (!folder || folder.startsWith('--')) throw new Error(`Usage: ${usage}`)
  if (option === '--heard') {
    if (rest.length === 0) throw new Error(`Usage: ${usage}`)
    print(`Heard: ${markHeard(folder, rest).join(', ')}`)
    return 0
  }
  if ((option !== undefined && option !== '--tasks') || (option === '--tasks' && rest.length !== 1)) throw new Error(`Usage: ${usage}`)
  const limit = maxDifference(environment)
  const tool = speech()
  try {
    const report = await makeExamAudio(folder, { limit, only: option ? rest[0].split(',').filter(Boolean) : undefined, speech: tool })
    print(formatReport(report, limit))
    return report.failed.length > 0 || report.unfitting.length > 0 ? 1 : 0
  } finally {
    await tool.close()
  }
}
