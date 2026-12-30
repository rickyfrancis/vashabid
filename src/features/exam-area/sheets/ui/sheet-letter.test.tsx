import { NextIntlClientProvider } from 'next-intl'
import { renderToString } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { act, fireEvent, render, screen, within } from '@/test/render'
import bnMessages from '../../../../../messages/bn.json'
import enMessages from '../../../../../messages/en.json'
import { letterBackup } from '../../writing/letter-backup'
import type { LetterView } from '../../writing/types'
import type { SheetView, SheetWriting } from '../types'
import { SheetScreen } from './sheet-screen'

const { beginSheetClock, chooseSheetTask, refresh, setSheetLook, signSheet } = vi.hoisted(() => ({
  beginSheetClock: vi.fn(),
  chooseSheetTask: vi.fn(),
  refresh: vi.fn(),
  setSheetLook: vi.fn(),
  signSheet: vi.fn(),
}))
vi.mock('../actions', () => ({ beginSheetClock, chooseSheetTask, correctSheet: vi.fn(), setSheetLeftOut: vi.fn(async () => true), setSheetLook, setSheetReason: vi.fn(async () => true), signSheet }))
vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => <a href={String(href)} {...props}>{children}</a>,
  useRouter: () => ({ refresh }),
}))

const taskA = { points: ['Warum Sie schreiben', 'Seit wann', 'Was Sie vorschlagen', 'Wann Sie Zeit haben'], situation: 'Ihre Heizung ist kaputt.' }
const taskB = { points: ['Ihre Bitte', 'Der Grund', 'Wie lange', 'Ihr Dank'], situation: 'Sie können nicht zum Kurs kommen.' }
const letter: LetterView = {
  failure: null,
  grade: null,
  handwriting: null,
  id: 41,
  personPoints: null,
  plan: { closing: '', greeting: '', points: ['', '', '', ''] },
  practice: [],
  revision: 'r0',
  savedAt: 0,
  state: 'draft',
  text: '',
  version: 1,
}
const writing: SheetWriting = { account: 7, chosen: null, letter, offer: { kind: 'unavailable' }, tasks: [taskA, taskB], topics: [] }

const base = {
  header: { birthDate: '', centre: '', day: '2026-06-01', firstName: 'Maria', surname: 'Mustermann', town: '' },
  id: 127,
  look: 'teal' as const,
  marks: { answeredAt: {}, answers: {} },
  number: '0000127',
  parts: [] as [],
  signedAt: null,
  test: { address: 'Musterbuch', id: 5, name: 'Modelltest 1', prepared: false, source: 'book' as const, videoId: null },
  writing,
}
type Answering = Extract<SheetView, { state: 'answering' }>
type Finished = Extract<SheetView, { state: 'finished' }>
const answering: Answering = { ...base, hasKey: false, state: 'answering' }
const finished = (changed: Partial<LetterView>, more: Partial<SheetWriting> = {}): Finished => ({
  ...base,
  allReasons: [],
  attemptNumber: 1,
  firstParts: [],
  key: {},
  leftOut: false,
  reasons: {},
  results: {},
  said: {},
  score: { areas: [], level: null, right: 0, teile: [], total: 0 },
  state: 'finished',
  writing: { ...writing, chosen: 'a', letter: { ...letter, state: 'done', text: 'Sehr geehrte Damen und Herren', ...changed }, ...more },
})
const grade = {
  corrections: [],
  criteria: (['task', 'communication', 'correctness', 'vocabulary'] as const).map((criterion) => ({ criterion, level: 'B1' as const, points: 4, quotes: [], reason: null })),
  level: 'B1' as const,
  max: 20,
  points: 16,
  zero: null,
}

interface Sent {
  body: { answers?: Record<string, unknown>; end?: boolean; sent?: { letter: { text: string }; revision: string }; what?: string }
  url: string
}
let sent: Sent[] = []
let letterReply: (body: Sent['body']) => unknown
/** What the server says is left of each clock. */
let clocks: Record<string, null | number> | undefined

beforeEach(() => {
  sent = []
  clocks = undefined
  // The page's requests take the language from its address.
  window.history.replaceState(null, '', '/en/exams/dtz-b1/practise/sheets/127')
  vi.clearAllMocks()
  localStorage.clear()
  beginSheetClock.mockResolvedValue({ lesen: null, schreiben: 30 * 60_000 })
  chooseSheetTask.mockResolvedValue(true)
  setSheetLook.mockResolvedValue(true)
  letterReply = (body) => (body.what === 'save' ? { kind: 'saved' } : { first: letter, second: null })
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body)) as Sent['body']
    sent.push({ body, url })
    if (url.endsWith('/letter')) return Response.json(await letterReply(body))
    if (body.end) return Response.json({ kind: 'result', result: { state: 'finished' } })
    return Response.json({ answeredAt: {}, answers: {}, clocks, kind: 'open', msLeft: null, now: Date.now() })
  }))
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

async function show(view: SheetView) {
  render(
    <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Europe/Berlin">
      <SheetScreen view={view} />
    </NextIntlClientProvider>,
  )
  await act(async () => {})
}
const tap = (element: HTMLElement) => act(async () => void fireEvent.click(element))
const button = (name: RegExp | string) => screen.getByRole('button', { name })
const lines = () => screen.getByRole('textbox', { name: 'Brief' })
const type = (text: string) => act(async () => void fireEvent.change(lines(), { target: { value: text } }))
const wait = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)))
const ends = () => sent.filter(({ body }) => body.end)
const saves = () => sent.filter(({ body }) => body.what === 'save')
const written = 'Sehr geehrte Damen und Herren, die Heizung ist seit Montag kaputt und es ist sehr kalt in meiner Wohnung. Bitte schicken Sie bald jemanden.'

describe('Schreiben on an answer sheet (#260)', () => {
  test('is the sheet’s page with the pasted tasks, the box A or B and the lines, in German', async () => {
    await show(answering)
    expect(screen.getByRole('region', { name: 'Aufgabe A' })).toHaveTextContent(taskA.situation)
    expect(screen.getByRole('region', { name: 'Aufgabe B' })).toHaveTextContent('Ihr Dank')
    const paper = screen.getByRole('region', { name: 'Antwortbogen' })
    expect(within(paper).getByText('3 Schreiben')).toBeInTheDocument()
    expect(within(paper).getByRole('radiogroup', { name: 'Welche Aufgabe haben Sie bearbeitet?' })).toBeInTheDocument()
    expect(within(paper).getByRole('textbox', { name: 'Brief' })).toHaveAttribute('lang', 'de')
    // Nothing of Hören or Lesen: no tabs.
    expect(screen.queryByRole('button', { name: '1 Hören' })).not.toBeInTheDocument()
  })

  test('has a page of its own beside the other areas, and keeps what is typed across them', async () => {
    await show({ ...answering, parts: ['hoeren-1'] })
    expect(screen.queryByRole('textbox', { name: 'Brief' })).not.toBeInTheDocument()
    await tap(button('3 Schreiben'))
    await type('Hallo')
    await tap(button('1 Hören'))
    await tap(button('3 Schreiben'))
    expect(lines()).toHaveValue('Hallo')
  })

  test('saves the letter as it is typed, and crosses A or B', async () => {
    vi.useFakeTimers()
    await show(answering)
    await type(written)
    await wait(2_000)
    expect(saves().at(-1)).toMatchObject({ body: { sent: { letter: { text: written } } }, url: '/en/exams/dtz-b1/practise/sheets/127/letter' })
    await tap(screen.getByRole('radio', { name: 'B' }))
    expect(chooseSheetTask).toHaveBeenCalledWith(127, 'b')
    expect(screen.getByRole('radio', { name: 'B' })).toHaveAttribute('aria-checked', 'true')
  })

  test('is not handed in before a box is crossed where there are two tasks', async () => {
    await show(answering)
    await type(written)
    await tap(button('Hand in'))
    expect(screen.getByRole('alert')).toHaveTextContent('First cross A or B on the Schreiben page')
    expect(ends()).toEqual([])
    await tap(screen.getByRole('radio', { name: 'A' }))
    await tap(button('Hand in'))
    await tap(button('Yes, hand in'))
    // The letter is saved first.
    expect(sent.findIndex(({ body }) => body.what === 'save')).toBeLessThan(sent.findIndex(({ body }) => body.end))
    expect(ends()).toHaveLength(1)
  })

  test('is handed in only once the server has the box', async () => {
    let answer: (isKept: boolean) => void = () => {}
    chooseSheetTask.mockReturnValue(new Promise<boolean>((resolve) => (answer = resolve)))
    await show(answering)
    await type(written)
    await tap(screen.getByRole('radio', { name: 'B' }))
    await tap(button('Hand in'))
    await tap(button('Yes, hand in'))
    expect(ends()).toEqual([])
    await act(async () => answer(true))
    expect(ends()).toHaveLength(1)
  })

  test('is not handed in while the letter is not saved', async () => {
    letterReply = (body) => {
      if (body.what === 'save') throw new TypeError('offline')
      return { first: letter, second: null }
    }
    await show({ ...answering, writing: { ...writing, tasks: [taskA] } })
    await type(written)
    await tap(button('Hand in'))
    await tap(button('Yes, hand in'))
    expect(ends()).toEqual([])
    expect(screen.getAllByRole('alert').map((alert) => alert.textContent).join()).toContain('not saved yet')
  })
})

describe('the exam clock on an answer sheet (#260)', () => {
  const timed: Answering = { ...answering, clocks: { lesen: null }, parts: ['lesen-1'], writing: undefined }

  test('is started by the learner, part by part', async () => {
    beginSheetClock.mockResolvedValue({ lesen: 45 * 60_000 })
    await show(timed)
    expect(screen.queryByRole('timer')).not.toBeInTheDocument()
    await tap(button('Start the clock: Lesen, 45 minutes'))
    expect(beginSheetClock).toHaveBeenCalledWith(127, 'lesen')
    expect(screen.getByRole('timer', { name: 'Lesen: time left' })).toHaveTextContent('45:00')
  })

  test('says once when 5 minutes are left and when the time is up, and then locks the part alone', async () => {
    vi.useFakeTimers()
    clocks = { lesen: 5 * 60_000 + 1_000, schreiben: 6 * 60_000 }
    await show({ ...answering, clocks, parts: ['hoeren-1', 'lesen-1'] })
    // A server says less with every reply; this one says nothing more.
    clocks = undefined
    const said = () => screen.getAllByRole('status').map((status) => status.textContent).join(' ')
    expect(said()).not.toContain('5 minutes left')
    await wait(2_000)
    expect(said()).toContain('Lesen: 5 minutes left.')
    await wait(5 * 60_000)
    expect(screen.getByText('Lesen: the time is up. Its boxes are locked.')).toBeInTheDocument()
    await tap(button('2 Lesen'))
    const boxes = within(screen.getByRole('radiogroup', { name: /^Frage 21\b/ })).getAllByRole('radio')
    for (const box of boxes) expect(box).toHaveAttribute('aria-disabled', 'true')
    await tap(boxes[0])
    expect(boxes[0]).toHaveAttribute('aria-checked', 'false')
    await tap(button('1 Hören'))
    const heard = within(screen.getByRole('radiogroup', { name: /^Frage 1\b/ })).getAllByRole('radio')[0]
    await tap(heard)
    expect(heard).toHaveAttribute('aria-checked', 'true')
    await wait(60_000)
    expect(screen.getByText('Schreiben: the time is up. Your letter stays as it is.')).toBeInTheDocument()
    await tap(button('3 Schreiben'))
    expect(lines()).toHaveAttribute('readonly')
  })
})

describe('a finished answer sheet with Schreiben (#260)', () => {
  test('has Schreiben’s points of 20 and its own level, with no Hören or Lesen score to add them to', async () => {
    await show(finished({ grade }))
    expect(screen.getByText('Schreiben: 16 of 20 points')).toBeInTheDocument()
    expect(screen.getByText('Schreiben level: B1')).toBeInTheDocument()
    expect(screen.getByText('A practice estimate by an AI.')).toBeInTheDocument()
    expect(screen.queryByText(/% right/)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Correct the check' })).not.toBeInTheDocument()
    expect(lines()).toHaveValue('Sehr geehrte Damen und Herren')
    expect(lines()).toHaveAttribute('readonly')
  })

  test('lets a person’s points stand before the AI’s, and says what each is', async () => {
    const personPoints = { ai: 16, criteria: [], level: 'A2' as const, points: 9, role: 'teacher' as const }
    await show(finished({ grade, personPoints }))
    expect(screen.getByText('Schreiben: 9 of 20 points')).toBeInTheDocument()
    expect(screen.getByText('Entered by hand. Rated by: Teacher')).toBeInTheDocument()
    expect(screen.getByText('The AI’s estimate: 16 of 20 points.')).toBeInTheDocument()
  })

  test('says why there is no grade, without a word of a model letter or a second version', async () => {
    await show(finished({ failure: 'not-available', state: 'failed' }))
    expect(screen.getByText('Schreiben: no grade yet. See under the sheet.')).toBeInTheDocument()
    expect(screen.getByText('There is no AI here at the moment. Ask for a grade later, or enter a person’s points.')).toBeInTheDocument()
    expect(screen.getByText('Enter a person\'s points', { exact: false })).toBeInTheDocument()
  })

  test('asks for the grade while it is on its way, and shows it when it is there', async () => {
    vi.useFakeTimers()
    letterReply = () => ({ first: { ...letter, grade, state: 'done', text: 'x' }, second: null, topics: [] })
    await show(finished({ state: 'waiting' }))
    expect(screen.getByText('Schreiben: the grade is on its way.')).toBeInTheDocument()
    await wait(6_000)
    expect(screen.getByText('Schreiben: 16 of 20 points')).toBeInTheDocument()
  })
})

const emptyPlan = { closing: '', greeting: '', points: ['', '', '', ''] }
const oneTask: Answering = { ...answering, writing: { ...writing, tasks: [taskA] } }
const older: LetterView = { ...letter, savedAt: 1, state: 'waiting', text: 'Sehr geehrte Damen und Herren,' }
const unsent = () => screen.queryByRole('region', { name: 'A text that was not handed in' })
const handInTwice = async () => {
  await tap(button('Hand in'))
  await tap(button('Yes, hand in'))
}
const alerts = () => screen.queryAllByRole('alert').map((alert) => alert.textContent).join(' ')

describe('words of a sheet’s letter that did not reach it (#260)', () => {
  test.each([
    ['the time of Schreiben was over', 'waiting' as const],
    ['another device handed the sheet in', 'done' as const],
  ])('are shown to be copied at once where %s, and the hand-in does not pass over them', async (_why, state) => {
    let isReached = false
    letterReply = (body) => {
      if (body.what === 'save') {
        if (!isReached) throw new TypeError('offline')
        return { kind: 'closed' }
      }
      return { first: isReached ? { ...older, state } : letter, second: null }
    }
    vi.useFakeTimers()
    await show(oneTask)
    await type(written)
    await wait(2_000)
    expect(saves()).toHaveLength(1)
    expect(unsent()).not.toBeInTheDocument()
    isReached = true
    await wait(6_000)
    expect(unsent()).toHaveTextContent(written)
    expect(within(unsent()!).getByRole('button', { name: 'Copy' })).toBeInTheDocument()
    expect(lines()).toHaveValue(older.text)
    expect(screen.queryByText('Until then your text stays in this browser.')).not.toBeInTheDocument()
    await handInTwice()
    expect(ends()).toEqual([])
    expect(alerts()).toContain('Not everything you typed is on the sheet')
    await tap(button('Yes, hand in'))
    expect(ends()).toHaveLength(1)
  })

  test('are not claimed where only the answer to the last save was lost', async () => {
    let isReached = false
    letterReply = (body) => {
      if (body.what === 'save') {
        if (!isReached) throw new TypeError('lost')
        return { kind: 'closed' }
      }
      return { first: isReached ? { ...older, text: written } : letter, second: null }
    }
    vi.useFakeTimers()
    await show(oneTask)
    await type(written)
    await wait(2_000)
    isReached = true
    await wait(6_000)
    expect(lines()).toHaveAttribute('readonly')
    expect(unsent()).not.toBeInTheDocument()
    await handInTwice()
    expect(ends()).toHaveLength(1)
  })

  test('are shown also where this page had taken them over from the one before, and typed nothing itself (#260 review 2)', async () => {
    letterBackup.keep({ account: 7, id: 41, window: '00000000000000aa' }, { base: 'r0', builtOn: {}, letter: { plan: emptyPlan, text: written }, revision: '00000000000000aa-1', task: 0 })
    let isReached = false
    letterReply = (body) => {
      if (body.what === 'save') {
        if (!isReached) throw new TypeError('offline')
        return { kind: 'closed' }
      }
      return { first: isReached ? older : letter, second: null }
    }
    vi.useFakeTimers()
    await show(oneTask)
    expect(lines()).toHaveValue(written)
    isReached = true
    await wait(6_000)
    expect(lines()).toHaveValue(older.text)
    expect(unsent()).toHaveTextContent(written)
    expect(unsent()).toHaveTextContent('it is not the text on the sheet')
    await handInTwice()
    expect(ends()).toEqual([])
    expect(alerts()).toContain('Not everything you typed is on the sheet')
  })

  const handedIn = { ...writing, chosen: 'a' as const, letter: older, tasks: [taskA] }
  test.each<[string, SheetView]>([
    ['answered', oneTask],
    ['checked', { ...base, key: {}, said: {}, state: 'checking', writing: handedIn } as unknown as SheetView],
    ['finished', finished({ state: 'waiting', text: older.text }, { tasks: [taskA] })],
  ])('are still there after a reload of the %s sheet', async (_state, view) => {
    letterBackup.keep({ account: 7, id: 41, window: '00000000000000aa' }, { base: 'r0', builtOn: {}, letter: { plan: emptyPlan, text: written }, revision: '00000000000000aa-1', task: 0 })
    letterReply = () => ({ first: older, second: null })
    await show(view)
    expect(unsent()).toHaveTextContent(written)
  })
})

describe('the box A or B (#260)', () => {
  test('that could not be saved does not hold up the hand-in of the box that stands', async () => {
    chooseSheetTask.mockImplementation(async (_id, choice) => choice === 'a')
    await show(answering)
    await type(written)
    await tap(screen.getByRole('radio', { name: 'A' }))
    await tap(screen.getByRole('radio', { name: 'B' }))
    expect(alerts()).toContain('Your choice was not saved')
    expect(screen.getByRole('radio', { name: 'A' })).toHaveAttribute('aria-checked', 'true')
    await handInTwice()
    expect(ends()).toHaveLength(1)
  })

  test('that fails while the hand-in waits for it is said, and the next hand-in goes through', async () => {
    let answer: (isKept: boolean) => void = () => {}
    chooseSheetTask.mockImplementationOnce(async () => true).mockReturnValueOnce(new Promise<boolean>((resolve) => (answer = resolve)))
    await show(answering)
    await type(written)
    await tap(screen.getByRole('radio', { name: 'A' }))
    await tap(screen.getByRole('radio', { name: 'B' }))
    await handInTwice()
    await act(async () => answer(false))
    expect(ends()).toEqual([])
    expect(alerts()).toContain('Your choice was not saved')
    await tap(button('Yes, hand in'))
    expect(ends()).toHaveLength(1)
  })

  test('that fails twice in a row leaves the box the server has', async () => {
    const answers: ((isKept: boolean) => void)[] = []
    chooseSheetTask.mockImplementation(() => new Promise<boolean>((resolve) => answers.push(resolve)))
    await show(answering)
    await tap(screen.getByRole('radio', { name: 'A' }))
    await tap(screen.getByRole('radio', { name: 'B' }))
    await act(async () => answers.forEach((answer) => answer(false)))
    for (const name of ['A', 'B']) expect(screen.getByRole('radio', { name })).toHaveAttribute('aria-checked', 'false')
  })

  test('tapped while the letter is read again is not undone by that older answer', async () => {
    chooseSheetTask.mockResolvedValue(true)
    let isRefused = false
    let answer = () => {}
    letterReply = (body) => {
      if (body.what === 'save') {
        isRefused = true
        return { kind: 'other-copy' }
      }
      const read = { chosen: 'a', first: letter, second: null }
      return isRefused ? new Promise((resolve) => (answer = () => resolve(read))) : read
    }
    vi.useFakeTimers()
    await show(answering)
    await type(written)
    await wait(2_000)
    await tap(screen.getByRole('radio', { name: 'B' }))
    await act(async () => answer())
    expect(screen.getByRole('radio', { name: 'B' })).toHaveAttribute('aria-checked', 'true')
  })

  test('is taken over from the server, also the one another device crossed meanwhile', async () => {
    let chosen = 'b'
    letterReply = (body) => (body.what === 'save' ? { kind: 'saved' } : { chosen, first: letter, second: null })
    await show(answering)
    expect(screen.getByRole('radio', { name: 'B' })).toHaveAttribute('aria-checked', 'true')
    await type(written)
    chosen = 'a'
    await handInTwice()
    expect(ends()).toEqual([])
    expect(screen.getByRole('radio', { name: 'A' })).toHaveAttribute('aria-checked', 'true')
    expect(alerts()).toContain('Another device crossed the other box')
    await tap(button('Yes, hand in'))
    expect(ends()).toHaveLength(1)
  })

  test('missing where the server says so: the page built anew says why nothing was handed in', async () => {
    vi.mocked(fetch).mockImplementation(async (url, init) => {
      const body = JSON.parse(String((init as RequestInit).body)) as Sent['body']
      if (String(url).endsWith('/letter')) return Response.json(body.what === 'save' ? { kind: 'saved' } : { first: letter, second: null })
      return Response.json(body.end ? { kind: 'result', result: { state: 'choose' } } : { answeredAt: {}, answers: {}, kind: 'open', msLeft: null, now: Date.now() })
    })
    await show(answering)
    await handInTwice()
    expect(alerts()).toContain('First cross A or B on the Schreiben page')
  })
})

describe('the clocks in the dock (#260)', () => {
  const view: Answering = { ...answering, clocks: { lesen: null, schreiben: null }, parts: ['hoeren-1', 'lesen-1'] }
  const starts = () => screen.queryAllByRole('button', { name: /^Start the clock/ }).map((each) => each.textContent)

  test('are offered each on its own page, and a running one stays on every page', async () => {
    beginSheetClock.mockResolvedValue({ lesen: 45 * 60_000, schreiben: null })
    clocks = view.clocks
    await show(view)
    expect(starts()).toEqual([])
    await tap(button('3 Schreiben'))
    expect(starts()).toEqual(['Start the clock: Schreiben, 30 minutes'])
    await tap(button('2 Lesen'))
    expect(starts()).toEqual(['Start the clock: Lesen, 45 minutes'])
    await tap(button(/^Start the clock: Lesen/))
    await tap(button('1 Hören'))
    expect(screen.getByRole('timer', { name: 'Lesen: time left' })).toBeInTheDocument()
    expect(starts()).toEqual([])
  })

  /** How often the words were put on the page, which is when they are read out. */
  function counting(words: string) {
    let times = 0
    let isThere = false
    new MutationObserver(() => {
      const is = Boolean(document.body.textContent?.includes(words))
      if (is && !isThere) times += 1
      isThere = is
    }).observe(document.body, { characterData: true, childList: true, subtree: true })
    return () => times
  }

  test('say 5 minutes and the end once, however the pages are turned, and nothing of a time that was short already', async () => {
    vi.useFakeTimers()
    clocks = { lesen: 5 * 60_000 + 1_000, schreiben: 60_000 }
    await show({ ...view, clocks })
    clocks = undefined
    const five = counting('Lesen: 5 minutes left.')
    const over = counting('Lesen: the time is up.')
    const short = counting('Schreiben: 5 minutes left.')
    await wait(2_000)
    for (const page of ['2 Lesen', '1 Hören', '3 Schreiben']) await tap(button(page))
    await wait(5 * 60_000)
    for (const page of ['2 Lesen', '1 Hören', '3 Schreiben']) await tap(button(page))
    expect([five(), over(), short()]).toEqual([1, 1, 0])
  })
})

describe('the head on the page of Schreiben (#260)', () => {
  test('folds once the sheet is signed, as on the first page, and unfolds the same way', async () => {
    await show({ ...answering, parts: ['hoeren-1'], signedAt: '2026-06-01T10:00:00.000Z' })
    await tap(button('3 Schreiben'))
    expect(screen.queryByText('Testbogennummer:')).not.toBeInTheDocument()
    await tap(button('Ganzen Kopf zeigen'))
    expect(screen.getByText('Testbogennummer:')).toBeInTheDocument()
  })

  test('of a sheet with Schreiben alone can be signed, and folds', async () => {
    signSheet.mockResolvedValue(true)
    await show(answering)
    await tap(button('Unterschreiben'))
    expect(signSheet).toHaveBeenCalledWith(127)
    expect(screen.queryByText('Testbogennummer:')).not.toBeInTheDocument()
  })
})

describe('the folded head where no name was typed (#260 review 2)', () => {
  test('joins only what is there', async () => {
    await show({ ...answering, header: { ...base.header, firstName: '', surname: '' }, parts: ['hoeren-1'], signedAt: '2026-06-01T10:00:00.000Z' })
    expect(button('Ganzen Kopf zeigen').previousElementSibling?.textContent).toBe('Nr. 0000127 · 01.06.2026')
  })
})

describe('points that the learner entered, in Bangla (#260 review 2)', () => {
  test('are said to be entered by them, not to be written by hand', async () => {
    const personPoints = { ai: null, criteria: grade.criteria.map(({ criterion }) => ({ ai: null, criterion, difference: null, note: '', points: 3 })), level: 'A2' as const, points: 12, role: 'teacher' as const }
    render(
      <NextIntlClientProvider locale="bn" messages={bnMessages} timeZone="Europe/Berlin">
        <SheetScreen view={finished({ personPoints })} />
      </NextIntlClientProvider>,
    )
    await act(async () => {})
    expect(document.body).toHaveTextContent('পয়েন্টগুলো আপনি নিজে লিখেছেন।')
    expect(document.body).not.toHaveTextContent('হাতে লেখা হয়েছে')
  })
})

describe('points a person gave a letter that no AI read (#260 review 3)', () => {
  const tooShort = { ...grade, level: 'below-A2' as const, points: 0, zero: 'too-short' as const }
  const personPoints = { ai: null, criteria: grade.criteria.map(({ criterion }) => ({ ai: null, criterion, difference: null, note: '', points: 3 })), level: 'A2' as const, points: 12, role: 'teacher' as const }

  test('stand with no estimate of an AI', async () => {
    await show(finished({ grade: tooShort, personPoints, text: '' }))
    expect(screen.getByText('Schreiben: 12 of 20 points')).toBeInTheDocument()
    expect(screen.queryByText(/The AI’s estimate/)).not.toBeInTheDocument()
  })

  test('has the page ask the server what counts, once they are saved', async () => {
    const fetched = vi.mocked(fetch).getMockImplementation()!
    vi.mocked(fetch).mockImplementation(async (url, init) =>
      String(url).endsWith('/writing/requests') ? Response.json({ kind: 'saved', view: { first: { ...letter, grade: tooShort, personPoints, state: 'done' }, second: null, topics: [] } }) : fetched(url, init))
    await show(finished({ grade: tooShort, text: '' }))
    for (const points of screen.getAllByRole('combobox', { name: /^Points for/ })) fireEvent.change(points, { target: { value: '3' } })
    fireEvent.click(screen.getByRole('radio', { name: 'Teacher' }))
    expect(refresh).not.toHaveBeenCalled()
    await tap(button('Save the points'))
    expect(refresh).toHaveBeenCalledOnce()
  })
})

describe('under a finished sheet’s letter (#260)', () => {
  test('nothing can be given to a person while no task is chosen', async () => {
    await show(finished({ failure: 'no-consent', state: 'failed' }, { chosen: null }))
    expect(screen.queryByText('Give it to a person')).not.toBeInTheDocument()
    expect(screen.getByText('Enter a person\'s points', { exact: false })).toBeInTheDocument()
  })

  test('the card that asks for consent speaks of no photos: a sheet has none', async () => {
    await show(finished({ failure: 'no-consent', state: 'failed' }, { offer: { kind: 'ask', provider: 'fake' } }))
    const card = screen.getByRole('region', { name: 'May an AI grade your letter?' })
    expect(card).toHaveTextContent('What is sent: your letter and the task.')
    expect(card).not.toHaveTextContent('photo')
  })
})

describe('what counted of a finished sheet with Schreiben (#259, #260)', () => {
  const graded: Partial<LetterView> = { grade: { corrections: [], criteria: [], level: 'B1', points: 16, zero: null } as never, state: 'done' }
  const sheet = (more: Partial<Finished>, changed: Partial<LetterView> = graded) =>
    ({ ...finished(changed), attemptNumber: 2, firstParts: [], parts: ['hoeren-1'], score: { areas: [], level: null, right: 3, teile: [], total: 4 }, ...more }) as Finished
  const counted = () => screen.queryByText(/^Counted:/)?.textContent ?? null
  const attempt = () => screen.queryByText('Attempt 2 of this test')

  test.each<[string, Partial<Finished>, string]>([
    ['the letter is a first try beside repeats', { schreibenFirst: true }, 'Counted: Schreiben. The rest was done before.'],
    ['the letter alone is a repeat', { firstParts: ['hoeren-1'], schreibenFirst: false }, 'Counted: Hören 1. The rest was done before.'],
  ])('is named where %s', async (_when, more, words) => {
    await show(sheet(more))
    expect(counted()).toBe(words)
    expect(attempt()).not.toBeInTheDocument()
  })

  test('is nothing where all of it was done before, which the number of the attempt says', async () => {
    await show(sheet({ schreibenFirst: false }))
    expect(counted()).toBeNull()
    expect(attempt()).toBeInTheDocument()
  })

  test.each<[string, Partial<LetterView>]>([
    ['has no grade', { failure: 'no-consent', state: 'failed' }],
    ['was too short to be read', { grade: { corrections: [], criteria: [], level: 'below-A2', points: 0, zero: 'too-short' } as never, state: 'done' }],
  ])('is not claimed for a first letter that %s', async (_how, changed) => {
    await show(sheet({ schreibenFirst: true }, changed))
    expect(counted()).toBeNull()
    expect(attempt()).not.toBeInTheDocument()
  })

  test('is not spoken of where all is a first try', async () => {
    await show(sheet({ firstParts: ['hoeren-1'], schreibenFirst: true }))
    expect(counted()).toBeNull()
    expect(attempt()).not.toBeInTheDocument()
  })
})

describe('Schreiben before the page is ready (#257, #260)', () => {
  test('takes no tap and no typing on the lines, the boxes A and B or the clock', async () => {
    const view: Answering = { ...answering, clocks: { schreiben: null } }
    const screenOf = () => (
      <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Europe/Berlin">
        <SheetScreen view={view} />
      </NextIntlClientProvider>
    )
    const container = document.body.appendChild(document.createElement('div'))
    container.innerHTML = renderToString(screenOf())
    expect(lines()).toBeDisabled()
    expect(screen.getByRole('radio', { name: 'A' })).toBeDisabled()
    expect(button(/^Start the clock: Schreiben/)).toBeDisabled()
    render(screenOf(), { container, hydrate: true })
    await act(async () => {})
    expect(lines()).toBeEnabled()
    expect(button(/^Start the clock: Schreiben/)).toBeEnabled()
  })
})

describe('Schreiben on paper (#260, #261)', () => {
  /** As the browser says it before it takes its picture of the page. */
  const print = () => act(async () => void window.dispatchEvent(new Event('beforeprint')))
  const printedPage = () => document.querySelector<HTMLElement>('.as-print-only [data-page="schreiben"]')!

  test('has the crossed box and the text on lines of its own, and no task, clock or grade', async () => {
    const stands = { ...letter, text: written }
    letterReply = () => ({ first: stands, second: null })
    await show({ ...answering, clocks: { schreiben: null }, writing: { ...writing, chosen: 'b', letter: stands } })
    await print()
    expect(printedPage().querySelector('.as-written')).toHaveTextContent(written)
    expect(printedPage().querySelector('textarea')).toBeNull()
    expect([...printedPage().querySelectorAll('[role="radio"]')].map((box) => box.getAttribute('aria-checked'))).toEqual(['false', 'true'])
    expect(printedPage().closest('.as-print-only')).not.toHaveTextContent(taskA.situation)
    expect(printedPage().closest('.as-print-only')!.querySelector('button.ui-btn')).toBeNull()
  })

  test('of a finished sheet has what was written', async () => {
    await show(finished({}))
    await print()
    expect(printedPage().querySelector('.as-written')).toHaveTextContent('Sehr geehrte Damen und Herren')
    expect(printedPage().closest('.as-print-only')).not.toHaveTextContent('points')
  })
})
