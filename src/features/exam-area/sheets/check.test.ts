import { describe, expect, test } from 'vitest'

import { withChanges, type KeptAnswers } from '../item-tasks/rules'
import { asksOf, attemptNumberFor, cleanStatement, correctCheck, endCheck, judge, regrade, resultsOf, scoreOf, shownOf, standingSaid, verdictOf, type AnswerKey, type Said, type SheetAnswers, type Statement } from './check'
import { statementsOf } from './stored'
import { questionsOf } from './table'

const right = (letter: null | string = null) => ({ right: letter, wrong: false })
const wrong = (letter: null | string = null) => ({ right: letter, wrong: true })

/** A check ended by a page that was opened with this key: it asked what the key leaves open. */
const checkedNow = (parts: Parameters<typeof asksOf>[0], answers: SheetAnswers, key: AnswerKey, said: Said) => endCheck(parts, answers, key, said, asksOf(parts, answers, key))!

describe('judging an answer by the key', () => {
  test('counts an empty answer as wrong, whatever the key knows', () => {
    expect(judge(null, undefined)).toBe('wrong')
    expect(judge(null, { right: 'a' })).toBe('wrong')
  })

  test('scores by a known right letter', () => {
    expect([judge('a', { right: 'a' }), judge('b', { right: 'a' })]).toEqual(['right', 'wrong'])
  })

  test('takes an answer known to be wrong for wrong, and asks about every other', () => {
    expect(judge('b', { wrong: ['b'] })).toBe('wrong')
    expect(judge('c', { wrong: ['b'] })).toBe('ask')
    expect(judge('c', undefined)).toBe('ask')
  })

  test('shows an asked answer as right until the learner says otherwise', () => {
    expect(verdictOf('c', undefined)).toEqual({ asked: true, right: null, wrong: false })
    expect(verdictOf('c', undefined, wrong('a'))).toEqual({ asked: true, right: 'a', wrong: true })
    expect(verdictOf('b', { right: 'c' })).toEqual({ asked: false, right: 'c', wrong: true })
    expect(verdictOf(null, undefined)).toEqual({ asked: false, right: null, wrong: true })
    // What is wrong can still be given its right letter.
    expect(verdictOf(null, undefined, wrong('b'))).toEqual({ asked: false, right: 'b', wrong: true })
    expect(verdictOf('a', { wrong: ['a'] }, wrong('b'))).toEqual({ asked: false, right: 'b', wrong: true })
  })
})

describe('a check that ends', () => {
  const parts = ['hoeren-1'] as const
  const answers = { 1: 'a', 2: 'b', 3: 'c' }

  test('makes an answer left as right the key, and a right letter given the key', () => {
    const { key, said } = checkedNow(parts, answers, {}, { 2: wrong('c') })
    expect(key).toEqual({ 1: { right: 'a' }, 2: { right: 'c' }, 3: { right: 'c' } })
    // Also what was only left standing is kept, so that another sheet's correction can not change what this one said.
    expect(said).toEqual({ 1: right(), 2: wrong('c'), 3: right() })
  })

  test('keeps an answer marked wrong without the right letter as known wrong', () => {
    const { key } = checkedNow(parts, answers, {}, { 2: wrong(), 4: wrong() })
    expect(key).toEqual({ 1: { right: 'a' }, 2: { wrong: ['b'] }, 3: { right: 'c' } })
  })

  test('learns the right letter of an empty answer when it is given', () => {
    expect(checkedNow(parts, answers, {}, { 4: wrong('a') }).key[4]).toEqual({ right: 'a' })
  })

  test('adds up the letters known to be wrong, without guessing the third', () => {
    const { key } = checkedNow(parts, { 2: 'c' }, { 2: { wrong: ['b'] } }, { 2: wrong() })
    expect(key[2]).toEqual({ wrong: ['b', 'c'] })
  })

  test('knows that the other of richtig and falsch is right', () => {
    expect(checkedNow(['hoeren-3'], { 10: 'richtig' }, {}, { 10: wrong() }).key[10]).toEqual({ right: 'falsch' })
  })

  test('keeps with a richtig or falsch answer said to be wrong that the other is right, for where no key holds it', () => {
    const parts = ['hoeren-3'] as const
    const checked = endCheck(parts, { 10: 'richtig' }, {}, { 10: wrong() }, [10])!
    expect(checked.said[10]).toEqual(wrong('falsch'))
    expect(checked.key).toEqual({ 10: { right: 'falsch' } })

    // In a correction too; what a correction writes into the key is as before.
    const corrected = correctCheck(parts, { 10: 'richtig' }, {}, {}, { 10: { ...wrong(), showed: null } })
    expect(corrected).toEqual({ key: { 10: { right: 'falsch' } }, said: { 10: wrong('falsch') } })
  })

  test('asks nothing about what the key decides, and leaves it as it is', () => {
    const before: AnswerKey = { 1: { right: 'b' }, 2: { wrong: ['b'] } }
    const { key, said } = checkedNow(parts, answers, before, {})
    expect(key).toEqual({ 1: { right: 'b' }, 2: { wrong: ['b'] }, 3: { right: 'c' } })
    // Nothing is confirmed of what the key decides: once it no longer does, the answer is not right.
    expect(said).toEqual({ 1: wrong(), 2: wrong(), 3: right() })
  })

  test('takes no statement about a question that is not on the sheet, or that the key decides', () => {
    const { key, said } = checkedNow(parts, answers, { 1: { right: 'b' } }, { 1: right(), 5: wrong('a') })
    expect(key[1]).toEqual({ right: 'b' })
    expect(key[5]).toBeUndefined()
    expect(said[1]).toEqual(wrong())
    expect(said[5]).toBeUndefined()
  })
})

describe('the results of a sheet', () => {
  const parts = ['hoeren-1'] as const
  const answers = { 1: 'a', 2: 'b', 3: 'c' }

  test('follow the key, then what the learner said on this sheet; empty is wrong', () => {
    expect(resultsOf(parts, answers, { 1: { right: 'c' }, 2: { wrong: ['b'] } }, { 3: wrong() })).toEqual({ 1: false, 2: false, 3: false, 4: false })
    expect(resultsOf(parts, answers, { 1: { right: 'a' } }, { 1: wrong() })).toEqual({ 1: true, 2: true, 3: true, 4: false })
  })

  test('of only the parts of the sheet', () => {
    expect(Object.keys(resultsOf(['lesen-4'], {}, {}, {}))).toEqual(['37', '38', '39'])
  })
})

describe('a finished check that is corrected', () => {
  const parts = ['hoeren-1'] as const
  const answers = { 1: 'a', 2: 'b', 3: 'c' }
  const finished = checkedNow(parts, answers, {}, { 2: wrong('a'), 4: wrong('b') })

  test('rewrites the key where the learner says something else now', () => {
    const { key, said } = correctCheck(parts, answers, finished.key, finished.said, { 1: wrong('c'), 2: right() })
    expect(key).toEqual({ 1: { right: 'c' }, 2: { right: 'b' }, 3: { right: 'c' }, 4: { right: 'b' } })
    expect(said).toMatchObject({ 1: wrong('c'), 2: right() })
  })

  test('forgets a right letter that is taken back, keeping what is known to be wrong', () => {
    const { key } = correctCheck(parts, answers, finished.key, finished.said, { 1: wrong(), 2: wrong(), 4: wrong() })
    expect(key).toEqual({ 1: { wrong: ['a'] }, 2: { wrong: ['b'] }, 3: { right: 'c' } })
  })

  test('changes nothing where the learner says what is shown', () => {
    const { key } = correctCheck(parts, answers, finished.key, finished.said, { 1: right(), 2: wrong('a'), 3: right() })
    expect(key).toEqual(finished.key)
  })

  test('can change what a known key decided on a repeat', () => {
    const { key } = correctCheck(parts, { 1: 'b' }, { 1: { right: 'a' } }, {}, { 1: right() })
    expect(key[1]).toEqual({ right: 'b' })
  })
})

/** The same numbers from 0 to 1 for the same seed (mulberry32). */
function randomOf(seed: number) {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}

/** The sheets of one test, each statement, check and correction settled as the repository does it. */
function sheetsOfOneTest(parts: Parameters<typeof resultsOf>[0]) {
  let key: AnswerKey = {}
  let time = 0
  const sheets: { answers: SheetAnswers; isFinished: boolean; said: KeptAnswers<null | Statement> }[] = []
  const saidOf = (at: number) => statementsOf(sheets[at]!.said.answers)
  const settle = (at: number, settled: { key: AnswerKey; said: Said }) => {
    key = settled.key
    sheets[at]!.said = { answeredAt: sheets[at]!.said.answeredAt, answers: settled.said }
    sheets[at]!.isFinished = true
    for (const sheet of sheets) sheet.said = sheet.isFinished ? { ...sheet.said, answers: regrade(parts, sheet.answers, key, statementsOf(sheet.said.answers)).said } : standingSaid(sheet.answers, key, sheet.said)
  }
  /** The numbers a page of this check that is opened now asks about. */
  const asks = (at: number): number[] => asksOf(parts, sheets[at]!.answers, key)
  const api = {
    /** A new sheet, handed in: its check is open. Returns which one it is. */
    begin(answers: SheetAnswers) {
      sheets.push({ answers, isFinished: false, said: { answeredAt: {}, answers: {} } })
      return sheets.length - 1
    },
    /** Statements made in an open check. */
    say(at: number, statements: Record<string, null | Statement>) {
      time += 1
      const { answers, said } = sheets[at]!
      sheets[at]!.said = standingSaid(answers, key, withChanges(said, Object.fromEntries(Object.entries(statements).map(([number, answer]) => [number, { answer, at: time }]))))
    },
    asks,
    /** Ends the check of a page that asked these. False: the key has changed, and nothing is settled. */
    finish(at: number, asked: readonly number[] = asks(at)) {
      const settled = endCheck(parts, sheets[at]!.answers, key, saidOf(at), asked)
      if (settled) settle(at, settled)
      return settled !== null
    },
    isFinished: (at: number) => sheets[at]!.isFinished,
    /** The statements of a sheet as they are stored, those taken back too. */
    stored: (at: number) => sheets[at]!.said.answers,
    /** A new sheet, checked in one go. */
    check(answers: SheetAnswers, said: Said = {}) {
      const at = api.begin(answers)
      api.say(at, said)
      api.finish(at)
      return at
    },
    /** A correction, from a page that showed this where one is given, as the page says with each statement. */
    correct(at: number, sent: Said, page?: Said) {
      const statements = page ? Object.fromEntries(Object.entries(sent).map(([number, statement]) => [number, { ...statement, showed: page[number]!.right }])) : sent
      settle(at, correctCheck(parts, sheets[at]!.answers, key, saidOf(at), statements))
    },
    key: () => key,
    results: (at: number) => resultsOf(parts, sheets[at]!.answers, key, saidOf(at)),
    said: saidOf,
    /** By number, what the page of a sheet shows of each question. */
    shown(at: number) {
      const results = api.results(at)
      return Object.fromEntries(questionsOf(parts).map(({ number }) => [number, shownOf(sheets[at]!.answers[number], results[number]!, key[number], saidOf(at)[number])]))
    },
  }
  return api
}

describe('a point of one sheet, when another is corrected', () => {
  test('is not given for an answer that the key alone had called wrong', () => {
    const sheets = sheetsOfOneTest(['hoeren-1'])
    const first = sheets.check({ 1: 'a' })
    const second = sheets.check({ 1: 'b' })
    sheets.correct(first, { 1: wrong() })
    expect(sheets.results(second)[1]).toBe(false)
  })

  test('is not given for a letter that had been marked wrong, once the key forgets the mark', () => {
    const sheets = sheetsOfOneTest(['hoeren-1'])
    const first = sheets.check({ 1: 'a' }, { 1: wrong() })
    const second = sheets.check({ 1: 'a' })
    const third = sheets.check({ 1: 'b' })
    sheets.correct(third, { 1: wrong() })
    expect([sheets.results(first)[1], sheets.results(second)[1]]).toEqual([false, false])
  })

  test.each([['a wrong answer', { 1: 'a' }], ['an empty answer', {}]])('is not kept by the key alone, when a right letter given for %s is taken back', (_, answers) => {
    const sheets = sheetsOfOneTest(['hoeren-1'])
    const first = sheets.check(answers, { 1: wrong('c') })
    const second = sheets.check({ 1: 'c' })
    expect(sheets.results(second)[1]).toBe(true)
    sheets.correct(first, { 1: wrong() })
    expect(sheets.results(second)[1]).toBe(false)
  })

  test('stays where the learner had confirmed the answer on that sheet and it was not marked wrong', () => {
    const sheets = sheetsOfOneTest(['hoeren-1'])
    const first = sheets.check({ 1: 'a' })
    const second = sheets.check({ 1: 'b' })
    // The right letter is taken off the second sheet: the key knows only that b is wrong.
    sheets.correct(second, { 1: wrong() })
    expect(sheets.results(first)[1]).toBe(true)
  })

  test('does not come back to a sheet that had confirmed a letter marked wrong since', () => {
    const sheets = sheetsOfOneTest(['hoeren-1'])
    const first = sheets.check({ 1: 'a' })
    const second = sheets.check({ 1: 'a' })
    sheets.correct(second, { 1: wrong() })
    expect(sheets.results(first)[1]).toBe(false)
    // The third makes b the right letter and takes that back: the key has forgotten that a was wrong.
    const third = sheets.check({ 1: 'b' })
    sheets.correct(third, { 1: wrong() })
    expect(sheets.results(first)[1]).toBe(false)
  })

})

describe('a check that was left open while the key moved on', () => {
  const sheetWith = () => {
    const sheets = sheetsOfOneTest(['hoeren-1'])
    const open = sheets.begin({ 1: 'a' })
    sheets.say(open, { 1: wrong('b') })
    const other = sheets.check({ 1: 'b' })
    // What the open check named as right is marked wrong, later.
    sheets.correct(other, { 1: wrong() })
    return { open, other, sheets }
  }

  test('does not take back a later “that was wrong” with the letter it named before', () => {
    const { open, other, sheets } = sheetWith()
    expect(sheets.shown(open)[1]).toBeDefined()
    sheets.finish(open)
    expect(sheets.key()[1]).toEqual({ wrong: ['a', 'b'] })
    expect(sheets.results(other)[1]).toBe(false)
  })

  test('does not bring that letter back once the key has forgotten the mark', () => {
    const { open, other, sheets } = sheetWith()
    const third = sheets.check({ 1: 'c' })
    sheets.correct(third, { 1: wrong() })
    sheets.finish(open)
    expect(sheets.key()[1]).not.toEqual({ right: 'b' })
    expect(sheets.results(other)[1]).toBe(false)
    expect(sheets.said(open)[1]).toEqual(wrong())
  })
})

describe('a check page that shows an older key', () => {
  test('settles nothing when another question is open by now', () => {
    const sheets = sheetsOfOneTest(['hoeren-1'])
    const first = sheets.check({ 1: 'a' })
    const second = sheets.begin({ 1: 'b' })
    // Its page shows b as wrong, with a as the right box: nothing to ask.
    const asked = sheets.asks(second)
    sheets.correct(first, { 1: wrong() })
    expect(sheets.finish(second, asked)).toBe(false)
    expect([sheets.isFinished(second), sheets.key()[1]]).toEqual([false, { wrong: ['a'] }])
    // Shown afresh, it asks.
    expect(sheets.finish(second)).toBe(true)
  })

  test('counts what it asked and left right as said, where the key has settled it so since', () => {
    const sheets = sheetsOfOneTest(['hoeren-1'])
    const second = sheets.begin({ 1: 'a' })
    const asked = sheets.asks(second)
    const first = sheets.check({ 1: 'b' }, { 1: wrong('a') })
    expect(sheets.finish(second, asked)).toBe(true)
    // The right letter is taken off the first sheet again: the second had confirmed its own.
    sheets.correct(first, { 1: wrong() })
    expect(sheets.results(second)[1]).toBe(true)
  })

  test('does not count as said what contradicts the key since: marked wrong, where the letter is the right one now', () => {
    const sheets = sheetsOfOneTest(['hoeren-1'])
    const second = sheets.begin({ 1: 'a' })
    sheets.say(second, { 1: wrong() })
    const asked = sheets.asks(second)
    const first = sheets.check({ 1: 'b' }, { 1: wrong('a') })
    expect(sheets.finish(second, asked)).toBe(true)
    expect(sheets.results(second)[1]).toBe(true)
    sheets.correct(first, { 1: wrong() })
    expect([sheets.results(second)[1], sheets.key()[1]]).toEqual([false, { wrong: ['b'] }])
  })

  test('does not count as said what contradicts the key since: left right, where another letter is right now', () => {
    const sheets = sheetsOfOneTest(['hoeren-1'])
    const second = sheets.begin({ 1: 'a' })
    const asked = sheets.asks(second)
    sheets.check({ 1: 'b' })
    expect(sheets.finish(second, asked)).toBe(true)
    expect([sheets.results(second)[1], sheets.key()[1], sheets.said(second)[1]]).toEqual([false, { right: 'b' }, wrong()])
  })
})

/**
 * Sheets of one test, done at random: checks that begin and end apart, several open at once, pages that show an older
 * key, and corrections in between. What the learner has said is kept here by itself, and after every step: no point that
 * nobody confirmed, no right letter shown that was marked wrong, and no key entry that the latest word contradicts or has
 * forgotten: what was said of a letter stays until a later statement about that question changes it.
 */
describe('over random sheets, checks and corrections of one test', () => {
  const numbers = [1, 10] as const
  const lettersOf = (number: number) => (number === 10 ? ['richtig', 'falsch'] : ['a', 'b', 'c'])
  /** What the key says of a letter; null where it says nothing. */
  const byKey = (number: number, letter: string, key: AnswerKey): boolean | null => {
    const entry = key[number]
    return !entry ? null : 'right' in entry ? entry.right === letter : entry.wrong.includes(letter) ? false : null
  }
  const keyRight = (entry: AnswerKey[string] | undefined) => (entry && 'right' in entry ? entry.right : null)
  /** Of richtig and falsch, to call the answer wrong is to name the other: the sheet keeps it as a letter it named. */
  const otherNamed = (number: number, answer: null | string) => (number === 10 && answer ? lettersOf(number).find((each) => each !== answer)! : null)

  test('holds', { timeout: 60_000 }, () => {
    const seen = { confirmedByAnOlderPage: 0, correctionsFromAnOlderPage: 0, ended: 0, sentBack: 0 }
    for (let seed = 1; seed <= 8000; seed += 1) {
      const random = randomOf(seed)
      const pick = <T,>(of: readonly T[]) => of[Math.floor(random() * of.length)]!
      const sheets = sheetsOfOneTest(['hoeren-1', 'hoeren-3'])

      const model: { answers: SheetAnswers; confirmed: Set<number>; named: Record<number, string>; drafts: Record<number, { at: number; statement: null | Statement }> }[] = []
      /** Check pages, as they were loaded or last answered by the server. */
      const checkPages: { asked: number[]; key: AnswerKey; said: Record<string, null | Statement>; sheet: number }[] = []
      /** Result pages, as they were loaded. */
      const resultPages: { key: AnswerKey; sheet: number; shown: Record<string, Statement> }[] = []
      /** The latest word on each letter that the key has learned from, by when it was said. */
      const words = new Map<string, { at: number; isRight: boolean }>()
      /** The right letter of a question is withdrawn: what followed from it, and from the question before it, goes. */
      const forget = (number: number) => {
        for (const letter of lettersOf(number)) words.delete(`${number} ${letter}`)
      }
      const word = (number: number, letter: string, isRight: boolean, at: number) => {
        // The letter that was right is called wrong: the others were wrong only because it was right.
        if (!isRight && number !== 10 && words.get(`${number} ${letter}`)?.isRight && words.get(`${number} ${letter}`)!.at <= at) forget(number)
        const set = (each: string, value: boolean) => {
          if ((words.get(`${number} ${each}`)?.at ?? 0) <= at) words.set(`${number} ${each}`, { at, isRight: value })
        }
        set(letter, isRight)
        // One letter is right, so the others are not. Of richtig and falsch the other one follows.
        for (const other of lettersOf(number).filter((each) => each !== letter)) if (isRight || number === 10) set(other, !isRight)
      }
      const history: string[] = []

      for (let step = 1; step <= 24; step += 1) {
        const open = model.flatMap((_, at) => (sheets.isFinished(at) ? [] : [at]))
        const finished = model.flatMap((_, at) => (sheets.isFinished(at) ? [at] : []))
        const move = pick(['begin', 'begin', 'open', 'open', 'tap', 'end', 'look', 'correct', 'correct', 'correct', 'look'] as const)

        if (move === 'begin' && open.length < 3) {
          const answers: SheetAnswers = Object.fromEntries(numbers.map((number) => [number, pick([null, ...lettersOf(number)])]))
          const sheet = sheets.begin(answers)
          model.push({ answers, confirmed: new Set(), drafts: {}, named: {} })
          history.push(`begin ${sheet} ${JSON.stringify(answers)}`)
        } else if (move === 'open' && open.length > 0) {
          const sheet = pick(open)
          checkPages.push({ asked: sheets.asks(sheet), key: sheets.key(), said: { ...sheets.stored(sheet) }, sheet })
          history.push(`open the check of ${sheet}`)
        } else if (move === 'tap' && checkPages.some((page) => !sheets.isFinished(page.sheet))) {
          const page = pick(checkPages.filter((each) => !sheets.isFinished(each.sheet)))
          const number = pick(numbers)
          const { answers, drafts } = model[page.sheet]!
          const answer = answers[number] ?? null
          const entry = page.key[number]
          const verdict = verdictOf(answer, entry, page.said[number] ?? undefined)
          const taps: (null | Statement)[] = []
          if (verdict.asked) taps.push(verdict.wrong ? null : wrong())
          // The right box: not where the key has it, nor for richtig and falsch where it follows from the answer.
          if (verdict.wrong && keyRight(entry) === null && !(number === 10 && answer)) {
            const excluded = entry && 'wrong' in entry ? entry.wrong : []
            for (const letter of lettersOf(number)) if (letter !== answer && !excluded.includes(letter)) taps.push(wrong(letter))
          }
          if (taps.length === 0) continue
          const statement = pick(taps)
          history.push(`tap on ${page.sheet}: ${number} ${JSON.stringify(statement)}`)
          sheets.say(page.sheet, { [number]: statement })
          drafts[number] = { at: step, statement }
          page.said = { ...sheets.stored(page.sheet) }
        } else if (move === 'end' && checkPages.some((page) => !sheets.isFinished(page.sheet))) {
          const page = pick(checkPages.filter((each) => !sheets.isFinished(each.sheet)))
          const sheet = model[page.sheet]!
          const before = sheets.key()
          const isSentBack = sheets.asks(page.sheet).some((number) => !page.asked.includes(number))
          history.push(`end the check of ${page.sheet} (page asked ${page.asked.join(' ')})`)
          expect(sheets.finish(page.sheet, page.asked), history.join('\n')).toBe(!isSentBack)
          if (isSentBack) seen.sentBack += 1
          else {
            seen.ended += 1
            for (const number of numbers) {
              const answer = sheet.answers[number] ?? null
              const draft = sheet.drafts[number]
              const statement = draft?.statement ?? null
              const isAsked = page.asked.includes(number)
              if (answer && isAsked && !statement?.wrong && byKey(number, answer, before) !== false) {
                sheet.confirmed.add(number)
                word(number, answer, true, step)
                if (byKey(number, answer, before) === true) seen.confirmedByAnOlderPage += 1
              }
              if (answer && isAsked && statement?.wrong && byKey(number, answer, before) !== true) word(number, answer, false, step)
              if (statement?.wrong && statement.right && keyRight(before[number]) === null) {
                sheet.named[number] = statement.right
                word(number, statement.right, true, draft!.at)
              }
              if (statement?.wrong && keyRight(before[number]) === null && otherNamed(number, answer)) sheet.named[number] = otherNamed(number, answer)!
            }
          }
        } else if (move === 'look' && finished.length > 0) {
          const sheet = pick(finished)
          resultPages.push({ key: sheets.key(), sheet, shown: sheets.shown(sheet) })
          history.push(`look at ${sheet}`)
        } else if (move === 'correct' && resultPages.length > 0) {
          const page = pick(resultPages)
          const sheet = model[page.sheet]!
          const sent: Said = {}
          for (const number of numbers.filter(() => random() < 0.7)) {
            const answer = sheet.answers[number] ?? null
            const was = page.shown[number]!
            let now = was
            for (let tap = pick([1, 1, 2]); tap > 0; tap -= 1) {
              const taps: Statement[] = []
              if (answer) taps.push(now.wrong ? right() : wrong(was.right))
              if (now.wrong && !(number === 10 && answer)) for (const letter of lettersOf(number)) if (letter !== answer) taps.push(wrong(now.right === letter ? null : letter))
              if (taps.length > 0) now = pick(taps)
            }
            // The page sends only what differs from what it showed.
            if (now.wrong !== was.wrong || now.right !== was.right) sent[number] = now
          }
          const current = sheets.shown(page.sheet)
          const before = sheets.key()
          if (JSON.stringify(page.key) !== JSON.stringify(sheets.key())) seen.correctionsFromAnOlderPage += 1
          history.push(`correct ${page.sheet} ${JSON.stringify(sent)}`)
          sheets.correct(page.sheet, sent, page.shown)
          for (const number of numbers) {
            const statement = sent[number]
            if (!statement || (statement.wrong === current[number]!.wrong && (!statement.wrong || statement.right === current[number]!.right))) continue
            const answer = sheet.answers[number] ?? null
            // The right letter is taken off: the one the page showed, where the key still has it.
            const takenOff = statement.wrong && !statement.right ? page.shown[number]!.right : null
            if (takenOff && keyRight(before[number]) === takenOff) forget(number)
            delete sheet.named[number]
            if (!statement.wrong) sheet.confirmed.add(number)
            else sheet.confirmed.delete(number)
            // The page had its cross already, so taking off a letter that the key has since replaced says nothing new.
            const isOlder = takenOff !== null && keyRight(before[number]) !== null && keyRight(before[number]) !== takenOff
            if (answer && !isOlder) word(number, answer, !statement.wrong, step)
            if (statement.right) {
              sheet.named[number] = statement.right
              word(number, statement.right, true, step)
            } else if (statement.wrong && otherNamed(number, answer)) sheet.named[number] = otherNamed(number, answer)!
          }
        } else continue

        const key = sheets.key()
        const told = (what: string) => `seed ${seed}: ${what}, after:\n${history.join('\n')}\nkey ${JSON.stringify(key)}`
        model.forEach((sheet, at) => {
          for (const number of numbers) {
            const answer = sheet.answers[number] ?? null
            // What the key calls wrong is gone for good: the confirmation, and a letter named as right.
            if (answer && byKey(number, answer, key) === false) sheet.confirmed.delete(number)
            if (sheet.named[number] && byKey(number, sheet.named[number], key) === false) delete sheet.named[number]
            const draft = sheet.drafts[number]
            if (draft?.statement?.right && byKey(number, draft.statement.right, key) === false) draft.statement = wrong()

            if (!sheets.isFinished(at)) {
              expect(sheets.stored(at)[number]?.right ?? null, told(`named in the open check of ${at}, ${number}`)).toBe(draft?.statement?.right ?? null)
              continue
            }
            const result = sheets.results(at)[number]
            expect(result, told(`point of sheet ${at}, ${number}`)).toBe(answer ? (byKey(number, answer, key) ?? sheet.confirmed.has(number)) : false)
            if (result) continue
            const known = keyRight(key[number]) ?? sheet.named[number] ?? null
            expect(sheets.shown(at)[number]!.right, told(`right letter shown on sheet ${at}, ${number}`)).toBe(known === answer ? null : known)
          }
        })
        for (const number of numbers) {
          for (const letter of lettersOf(number)) {
            const said = words.get(`${number} ${letter}`)
            if (said) expect(byKey(number, letter, key), told(`the key on ${number} ${letter}, said ${said.isRight ? 'right' : 'wrong'}`)).toBe(said.isRight)
          }
        }
      }
    }
    // The cases this is here for did happen.
    for (const [what, count] of Object.entries(seen)) expect(count, what).toBeGreaterThan(40)
  })
})

describe('a correction from a result page that is older than the key (#256)', () => {
  /** 1a left as right on a page that stays open, and the test's right letter corrected to b on another sheet since. */
  function changedSince(first: Said = {}) {
    const sheets = sheetsOfOneTest(['hoeren-1'])
    const older = sheets.check({ 1: 'a' }, first)
    const page = sheets.shown(older)
    const second = sheets.check({ 1: 'b' })
    sheets.correct(second, { 1: right() })
    const third = sheets.check({ 1: 'b' })
    return { older, page, second, sheets, third }
  }

  test('does not take from the key a right letter that the page never showed', () => {
    const { older, page, second, sheets, third } = changedSince()
    sheets.correct(older, { 1: wrong() }, page)
    expect(sheets.key()[1]).toEqual({ right: 'b' })
    expect([sheets.results(older)[1], sheets.results(second)[1], sheets.results(third)[1]]).toEqual([false, true, true])
    // Nobody said b on this sheet, and it keeps none.
    expect(sheets.said(older)[1]).toEqual(wrong())
  })

  test('takes back the letter the page showed, and no other', () => {
    const { older, page, sheets, third } = changedSince({ 1: wrong('c') })
    expect(page[1]).toEqual(wrong('c'))
    sheets.correct(older, { 1: wrong() }, page)
    expect([sheets.key()[1], sheets.results(third)[1]]).toEqual([{ right: 'b' }, true])
  })

  test('does not make the answer wrong when the letter taken off has been replaced by the answer itself', () => {
    const sheets = sheetsOfOneTest(['hoeren-1'])
    const older = sheets.check({ 1: 'a' }, { 1: wrong('b') })
    const page = sheets.shown(older)
    const second = sheets.check({ 1: 'a' })
    sheets.correct(second, { 1: right() })
    // The old page still has its cross and b as the right letter; b is taken off there.
    sheets.correct(older, { 1: wrong() }, page)
    expect(sheets.key()[1]).toEqual({ right: 'a' })
    expect([sheets.results(older)[1], sheets.results(second)[1]]).toEqual([true, true])
  })

  test('still takes back the letter the page showed where the key has it', () => {
    const { older, sheets, third } = changedSince()
    // A page opened now shows b, and b is taken off on it.
    const page = sheets.shown(older)
    expect(page[1]).toEqual(wrong('b'))
    sheets.correct(older, { 1: wrong() }, page)
    expect([sheets.key()[1], sheets.results(third)[1]]).toEqual([{ wrong: ['a'] }, false])
  })
})

describe('a finished question, as it is shown', () => {
  test('has no right letter that was said on the sheet and has been marked wrong since', () => {
    const sheets = sheetsOfOneTest(['hoeren-1'])
    const first = sheets.check({ 1: 'a' }, { 1: wrong('b') })
    const second = sheets.check({ 1: 'b' })
    sheets.correct(second, { 1: wrong() })
    expect(sheets.shown(first)[1]).toEqual(wrong())
  })

  test('does not get that letter back once the key forgets the mark', () => {
    const sheets = sheetsOfOneTest(['hoeren-1'])
    const first = sheets.check({ 1: 'a' }, { 1: wrong('b') })
    const second = sheets.check({ 1: 'b' })
    sheets.correct(second, { 1: wrong() })
    const third = sheets.check({ 1: 'c' })
    sheets.correct(third, { 1: wrong() })
    expect(sheets.shown(first)[1]).toEqual(wrong())
  })
})

describe('a statement as the browser sends it', () => {
  test('has a flag, and a letter of the question or none', () => {
    expect(cleanStatement(1, { right: 'c', wrong: true })).toEqual(wrong('c'))
    expect(cleanStatement(1, { right: null, wrong: false })).toEqual(right())
    // A right answer is not also another letter.
    expect(cleanStatement(1, { right: 'c', wrong: false })).toEqual(right())
    for (const sent of [{ right: 'd', wrong: true }, { right: 'a' }, { wrong: 'yes', right: null }, null, 'wrong']) expect(cleanStatement(1, sent)).toBeNull()
    expect(cleanStatement(46, right())).toBeNull()
  })
})

describe('the score', () => {
  const allRight = (parts: Parameters<typeof resultsOf>[0]) => Object.fromEntries(questionsOf(parts).map(({ number }) => [number, true]))

  test('counts each Teil, each area and all, without a level for a part of the exam', () => {
    const results = { ...allRight(['hoeren-1', 'hoeren-2', 'lesen-1']), 2: false, 7: false }
    expect(scoreOf(['hoeren-1', 'hoeren-2', 'lesen-1'], results)).toEqual({
      areas: [{ area: 'hoeren', right: 7, total: 9 }, { area: 'lesen', right: 5, total: 5 }],
      level: null,
      right: 12,
      teile: [{ area: 'hoeren', right: 3, teil: 1, total: 4 }, { area: 'hoeren', right: 4, teil: 2, total: 5 }, { area: 'lesen', right: 5, teil: 1, total: 5 }],
      total: 14,
    })
  })

  test('has the level of the exam only when all 45 were done', () => {
    const parts = ['hoeren-1', 'hoeren-2', 'hoeren-3', 'hoeren-4', 'lesen-1', 'lesen-2', 'lesen-3', 'lesen-4', 'lesen-5'] as const
    const at = (points: number) => scoreOf(parts, Object.fromEntries(questionsOf(parts).map(({ number }) => [number, number <= points]))).level
    expect([at(19), at(20), at(32), at(33), at(45)]).toEqual(['below-A2', 'A2', 'A2', 'B1', 'B1'])
    expect(scoreOf(parts.slice(0, 8), allRight(parts.slice(0, 8))).level).toBeNull()
  })
})

describe('the number of an attempt', () => {
  test('is 1 where no earlier finished sheet of the test shares a Teil', () => {
    expect(attemptNumberFor(['hoeren-1'], [])).toBe(1)
    expect(attemptNumberFor(['lesen-1'], [{ attemptNumber: 1, parts: ['hoeren-1', 'hoeren-2'] }])).toBe(1)
  })

  test('is one more than the highest among those that do', () => {
    const earlier = [
      { attemptNumber: 3, parts: ['lesen-1' as const] },
      { attemptNumber: 2, parts: ['hoeren-1' as const] },
      { attemptNumber: 7, parts: ['lesen-5' as const] },
    ]
    expect(attemptNumberFor(['hoeren-1', 'lesen-1'], earlier)).toBe(4)
  })
})
