import { difference } from './difference'
import type { BetterSentence } from './grade'
import type { StoredRecording } from './repository'
import type { SaidAgainView } from './types'

/** The better sentences of a grade, each with what the learner said when they said it again: never graded again. */
export function saidAgainViews(better: readonly BetterSentence[], recordings: readonly StoredRecording[]): SaidAgainView[] {
  return better.map((sentence, index) => {
    const said = recordings.find((each) => each.kind === 'again' && each.index === index)
    const heard = said?.transcription === 'done' ? (said.heardText ?? '') : null
    return {
      ...sentence,
      difference: heard === null ? [] : difference(sentence.better, heard),
      failure: said?.transcription === 'failed' ? said.failure : null,
      recording: said?.id ?? null,
      said: heard,
      transcription: said?.transcription ?? null,
    }
  })
}
