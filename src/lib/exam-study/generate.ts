import { askStructured, newSpent, OverBudget } from '@/lib/ai/offline'
import { patienceForTokens } from '@/lib/ai/patience'
import type { AiProvider } from '@/lib/ai/provider'
import { countWords } from '@/features/exam-area/writing/letter'
import { b1LetterText } from './assemble'
import { allSentences } from './check'
import { brief, count, dollars, usage } from './format'
import { finishLetter, type Task } from './finish'
import type { StudyPlans } from './settings'
import { chooseCandidates, situationsSchema, type Candidate } from './situations'
import { keepAudio, readFolder, topicWords, writeLetter } from './study-folder'
import { LARGEST_NOTES, largestWords, letterRequest, RETRIES, situationsRequest, writeStudyLetter } from './writing'

/** Every answer may need asking for twice, as on the site, and every letter once more with what was wrong. */
const ANSWERS = 2
/** More are asked for than are wanted: some repeat a task. */
const extra = (count: number) => Math.max(2, Math.ceil(count / 2))

export interface Options {
  confirmed: boolean
  count: number
  maxUsd: number
  only?: string
  words?: string
}

export interface Surroundings {
  plans: StudyPlans
  print: (text: string) => void
  provider: AiProvider
}

/** A task of the right size, to say the highest cost of a letter before any task exists. */
const stand_in: Candidate = {
  points: ['Grund für Ihr Schreiben', 'Wann Sie Zeit haben', 'Was Sie brauchen', 'Eine Frage'],
  recipient: 'Frau Berger',
  register: 'formal',
  situation: 'Sie haben nächste Woche einen Termin bei Ihrer Hausärztin, Frau Dr. Arnold. Sie müssen ihn verschieben. Schreiben Sie an die Ärztin.',
  topic: 'gesundheit',
}

/** `pnpm exam:study:generate`: situations, then a study letter for each, written into the `study` folder of the bundle. */
export async function generate(folderPath: string, options: Options, { plans, print, provider }: Surroundings): Promise<number> {
  const folder = readFolder(folderPath)
  if (folder.problems.length > 0) {
    print(folder.problems.join('\n'))
    return 1
  }
  const stored = options.only ? folder.letters.find(({ key }) => key === options.only) : undefined
  if (options.only && !stored) {
    print(`There is no study letter "${options.only}" in ${folderPath}/study.`)
    return 1
  }

  const asked = options.count + extra(options.count)
  const letters = stored ? 1 : options.count
  const taken = [...folder.tasks, ...folder.letters.map(({ points, situation }) => ({ points, situation }))]
  const situations = stored ? 0 : situationsRequest(provider, plans, { count: asked, taken }).maxCostUsd * ANSWERS
  // The letter request with the most it can hold: all the words of a topic, the problems and the letter of an earlier try.
  const perLetter = letterRequest(provider, plans, { candidate: stored ?? stand_in, notes: LARGEST_NOTES, phrases: folder.phrases, words: largestWords(options.words) }).maxCostUsd
  const lettersUsd = letters * perLetter * ANSWERS * (1 + RETRIES)
  if (!stored) print(`Situations: 1 request, at most ${dollars(situations)} (asked once more if the answer does not fit the form).`)
  print(`Letters: ${count(letters, 'letter')}, at most ${count(letters * ANSWERS * (1 + RETRIES), 'request')} and ${dollars(lettersUsd)}.`)
  print(`Together at most ${dollars(situations + lettersUsd)}; --max-usd stops before a request that could pass ${dollars(options.maxUsd)}.`)
  if (situations + lettersUsd > options.maxUsd) print(`Warning: the highest cost (${dollars(situations + lettersUsd)}) is above --max-usd ${dollars(options.maxUsd)}: the command may stop before it is done.`)
  for (const warning of folder.warnings) print(`Warning: ${warning}`)
  if (!options.confirmed) {
    print('Nothing was sent. The same command with --yes sends the tasks to the AI provider and costs money.')
    return 0
  }

  const spent = newSpent(options.maxUsd)
  let code = 0
  try {
    const keys = folder.letters.map(({ key }) => key)
    if (stored) {
      const task: Task = { points: stored.points, register: stored.register, situation: stored.situation, title: stored.title, topic: stored.topic }
      const others = keys.filter((key) => key !== stored.key)
      code = await write(task, (draft) => keepAudio(stored, { ...finishLetter(draft, task, { existingKeys: others, order: stored.order }), key: stored.key }), `study/${stored.key}.json`)
    } else {
      const candidates = await invent(asked)
      if (candidates === undefined) return 1
      const taken = [...folder.tasks, ...folder.letters.map(({ points, situation }) => ({ points, situation }))]
      const chosen = chooseCandidates(candidates, { count: options.count, taken })
      for (const { reason, situation } of chosen.dropped) print(`Left out: "${brief(situation)}" (${reason})`)
      if (chosen.kept.length < options.count) print(`Only ${count(chosen.kept.length, 'situation')} of ${options.count} are new: run the command again for more.`)
      let order = Math.max(0, ...folder.letters.map((letter) => letter.order))
      for (const candidate of chosen.kept) {
        order += 1
        const at = order
        const task = (title: string): Task => ({ points: candidate.points as Task['points'], register: candidate.register, situation: candidate.situation, title, topic: candidate.topic })
        const result = await write(candidate, (draft) => finishLetter(draft, task(draft.title), { existingKeys: keys, order: at }), undefined, keys)
        if (result !== 0) code = result
      }
    }
  } catch (error) {
    if (!(error instanceof OverBudget)) throw error
    print(error.message)
    code = 1
  } finally {
    print(usage(spent))
  }
  return code

  async function invent(askedFor: number): Promise<Candidate[] | undefined> {
    const taken = [...folder.tasks, ...folder.letters.map(({ points, situation }) => ({ points, situation }))]
    const answer = await askStructured(() => situationsRequest(provider, plans, { count: askedFor, taken }), situationsSchema, spent, patienceForTokens(plans.situations.maxTokens))
    if (answer.kind === 'answered') return answer.value.candidates
    print(`No situations: the AI provider gave no usable answer (${answer.kind}).`)
    return undefined
  }

  async function write(candidate: Candidate | Task, finish: Parameters<typeof writeStudyLetter>[3]['finish'], name?: string, keys?: string[]): Promise<number> {
    const result = await writeStudyLetter(provider, plans, spent, { candidate, finish, phrases: folder.phrases, words: topicWords(options.words, candidate.topic) })
    if (!result.letter) {
      print(`Not written: "${brief(candidate.situation)}": ${(result.unfit ?? []).join('; ')}`)
      return 1
    }
    writeLetter(folder.directory, result.letter)
    keys?.push(result.letter.key)
    for (const link of result.dropped) print(`Dropped a phrase ${link.startsWith('phrase table') ? 'table entry' : 'link'} of ${result.letter.key} (${link})`)
    print(`Written ${name ?? `study/${result.letter.key}.json`}: ${countWords(b1LetterText(result.letter))} words, ${count(allSentences(result.letter).length, 'sentence')}.`)
    return 0
  }
}
