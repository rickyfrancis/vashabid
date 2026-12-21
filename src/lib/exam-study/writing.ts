import { examTopicKeys, examTopics } from '@/features/exam/parts'
import type { StudyLetter } from '@/features/exam/study-types'
import { askStructured, type Spent } from '@/lib/ai/offline'
import { patienceForTokens } from '@/lib/ai/patience'
import type { AiProvider, PreparedRequest } from '@/lib/ai/provider'
import { toProviderRequest } from '@/lib/ai/request'
import type { AiData } from '@/lib/ai/types'
import type { ExamPhraseFile } from '@/lib/exam-import/schema'
import { b1LetterText } from './assemble'
import { dropLinks, linkProblems, structureProblems } from './check'
import { phraseTableIds, type Draft, type Task } from './finish'
import { letterInstructions, situationsInstructions } from './instructions'
import { letterSchema, rewriteNote } from './schemas'
import type { StudyPlans } from './settings'
import { topicWords } from './study-folder'
import { registerShares, situationsSchema, type Candidate, type TaskText } from './situations'

/** One more request for a letter that the rules of the format refuse: the author is told what is wrong. */
export const RETRIES = 1

export function situationsRequest(provider: AiProvider, plans: StudyPlans, { count, taken }: { count: number; taken: readonly TaskText[] }): PreparedRequest {
  const data: AiData[] = [
    { name: 'count', text: String(count) },
    { name: 'registers', text: Object.entries(registerShares(count)).map(([register, number]) => `${register}: ${number}`).join('\n') },
    { name: 'topics', text: Object.entries(examTopics).map(([key, name]) => `${key}: ${name}`).join('\n') },
    { name: 'taken', text: taken.length > 0 ? taken.map(({ points, situation }) => `- ${situation} (points: ${points.join('; ')})`).join('\n') : '(none yet)' },
  ]
  return provider.prepare({ ...toProviderRequest({ data, instructions: situationsInstructions, purpose: 'explanation', schema: situationsSchema }), plan: plans.situations })
}

/** The task of a letter as the author gets it. */
export const taskText = ({ points, register, situation, topic, ...rest }: Candidate | (Task & { recipient?: string })) =>
  JSON.stringify({ points, recipient: 'recipient' in rest ? rest.recipient : undefined, register, situation, topic: `${topic} (${examTopics[topic]})` }, null, 2)

/** The most a request for a letter holds of an earlier try, so that the highest cost of a dry run is one. */
const MOST_PROBLEMS = 20
const LONGEST_PROBLEM = 400
const LONGEST_PREVIOUS = 4_000

/** What a request for a letter can hold at the most, for the highest cost of a dry run: problems and a letter of an earlier try. */
export const LARGEST_NOTES: Notes = { previous: 'x'.repeat(LONGEST_PREVIOUS), problems: Array.from({ length: MOST_PROBLEMS }, () => 'x'.repeat(LONGEST_PROBLEM)) }

/** The words of the topic that has the most, where a word list was given: the most the letter request can hold of them. */
export function largestWords(file: string | undefined): string[] {
  return examTopicKeys.map((topic) => topicWords(file, topic)).reduce<string[]>((most, words) => (words.length > most.length ? words : most), [])
}

export interface Notes {
  /** What was wrong with an earlier try, for the author. */
  problems?: readonly string[]
  /** The letter of that try, as text. */
  previous?: string
}

export function letterRequest(
  provider: AiProvider,
  plans: StudyPlans,
  { candidate, notes = {}, phrases, words }: { candidate: Candidate | Task; notes?: Notes; phrases: readonly ExamPhraseFile[]; words: readonly string[] },
): PreparedRequest {
  const register = candidate.register
  const fitting = phrases.filter((phrase) => (register === 'semi-formal' ? true : phrase.register === 'both' || phrase.register === register))
  const data: AiData[] = [
    { name: 'candidate', text: taskText(candidate) },
    { name: 'exam-phrases', text: fitting.length > 0 ? fitting.map(({ english, german, key, purpose, register }) => `${key} | ${purpose} | ${register} | ${german} | ${english}`).join('\n') : '(no phrases)' },
    ...(words.length > 0 ? [{ name: 'topic-words', text: words.join(', ') }] : []),
    ...(notes.problems && notes.problems.length > 0 ? [rewriteNote(notes.problems.slice(0, MOST_PROBLEMS).map((problem) => problem.slice(0, LONGEST_PROBLEM)))] : []),
    ...(notes.previous ? [{ name: 'previous-letter', text: notes.previous.slice(0, LONGEST_PREVIOUS) }] : []),
  ]
  return provider.prepare({ ...toProviderRequest({ data, instructions: letterInstructions, purpose: 'explanation', schema: letterSchema }), plan: plans.writing })
}

export interface Written {
  /** Links that were dropped, for the report. */
  dropped: string[]
  letter?: StudyLetter
  /** Why there is no letter. */
  unfit?: string[]
}

/**
 * The letter step for one task: asks, checks the letter against the rules of the format and the phrase links against the
 * exam phrases, asks once more with what is wrong, and then drops the links that are still wrong. A letter that still breaks a
 * rule of the format is not returned.
 */
export async function writeStudyLetter(
  provider: AiProvider,
  plans: StudyPlans,
  spent: Spent,
  { candidate, finish, notes, phrases, words }: { candidate: Candidate | Task; finish: (draft: Draft) => StudyLetter; notes?: Notes; phrases: readonly ExamPhraseFile[]; words: readonly string[] },
): Promise<Written> {
  const known = new Map(phrases.map((phrase) => [phrase.key, phrase]))
  let notesNow = notes
  let best: StudyLetter | undefined
  const tableDropped: string[] = []
  let problems: string[] = []
  let failure: string | undefined
  for (let attempt = 0; attempt <= RETRIES; attempt += 1) {
    const asked = await askStructured(() => letterRequest(provider, plans, { candidate, notes: notesNow, phrases, words }), letterSchema, spent, patienceForTokens(plans.writing.maxTokens))
    if (asked.kind !== 'answered') {
      failure = asked.kind
      break
    }
    const resolved = phraseTableIds(finish(asked.value))
    best = resolved.letter
    tableDropped.splice(0, tableDropped.length, ...resolved.dropped)
    const links = linkProblems(best, known)
    problems = [...structureProblems(best), ...links.map(({ message }) => message)]
    if (problems.length === 0) return { dropped: [...tableDropped], letter: best }
    notesNow = { previous: b1LetterText(best), problems: [...(notes?.problems ?? []), ...problems] }
  }
  if (!best) return { dropped: [], unfit: [`no answer (${failure})`] }
  const links = linkProblems(best, known)
  const letter = dropLinks(best, links)
  const structure = structureProblems(letter)
  const dropped = [...links.map(({ message }) => message), ...tableDropped]
  return structure.length > 0 ? { dropped, unfit: structure } : { dropped, letter }
}
