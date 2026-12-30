import { cleanup } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { renderToString } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { act, fireEvent, render, screen, within } from '@/test/render'
import enMessages from '../../../../../messages/en.json'
import type { SheetView } from '../types'
import { SheetScreen } from './sheet-screen'

const { correctSheet, refresh, setSheetLeftOut, setSheetLook, setSheetReason, signSheet } = vi.hoisted(() => ({ correctSheet: vi.fn(), refresh: vi.fn(), setSheetLeftOut: vi.fn(), setSheetLook: vi.fn(), setSheetReason: vi.fn(), signSheet: vi.fn() }))
vi.mock('../actions', () => ({ correctSheet, setSheetLeftOut, setSheetLook, setSheetReason, signSheet }))
vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => <a href={String(href)} {...props}>{children}</a>,
  useRouter: () => ({ refresh }),
}))

type Answering = Extract<SheetView, { state: 'answering' }>
type Checking = Extract<SheetView, { state: 'checking' }>
type Finished = Extract<SheetView, { state: 'finished' }>

const base = {
  header: { birthDate: '1992-06-28', centre: 'Musterprüfstelle', day: '2026-06-01', firstName: 'Maria', surname: 'Mustermann', town: 'Musterstadt' },
  id: 127,
  look: 'teal' as const,
  marks: { answeredAt: {}, answers: {} },
  number: '0000127',
  parts: ['hoeren-1' as const],
  signedAt: null,
  test: { address: 'https://www.youtube.com/watch?v=abcDEF12_-3', id: 5, name: 'Modelltest 3', prepared: false, source: 'youtube' as const, videoId: 'abcDEF12_-3' },
}
const answering: Answering = { ...base, hasKey: false, state: 'answering' }

/** What the page sent, and the server's answer: what it keeps is what was sent. */
let sent: { body: { answers: Record<string, { answer: unknown; at: number }>; asked?: number[]; end?: boolean }; url: string }[] = []

beforeEach(() => {
  sent = []
  vi.clearAllMocks()
  signSheet.mockResolvedValue(true)
  setSheetLook.mockResolvedValue(true)
  correctSheet.mockResolvedValue(true)
  setSheetLeftOut.mockResolvedValue(true)
  setSheetReason.mockResolvedValue(true)
  const kept: Record<string, { answer: unknown; at: number }> = {}
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body))
    sent.push({ body, url })
    Object.assign(kept, body.answers)
    const reply = body.end
      ? { kind: 'result', result: { state: url.endsWith('/check') ? 'finished' : 'checking' } }
      : { answeredAt: Object.fromEntries(Object.entries(kept).map(([key, { at }]) => [key, at])), answers: Object.fromEntries(Object.entries(kept).map(([key, { answer }]) => [key, answer])), kind: 'open', msLeft: null, now: Date.now() }
    return Response.json(reply)
  }))
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const screenOf = (view: SheetView) => (
  <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Europe/Berlin">
    <SheetScreen view={view} />
  </NextIntlClientProvider>
)

async function show(view: SheetView) {
  const page = render(screenOf(view))
  await act(async () => {})
  /** The page is loaded anew, as after `router.refresh`. */
  return async (next: SheetView) => {
    page.rerender(screenOf(next))
    await act(async () => {})
  }
}

const question = (number: number) => screen.getByRole('radiogroup', { name: new RegExp(`^Frage ${number}\\b`) })
const boxOf = (number: number, letter: string) => within(question(number)).getByRole('radio', { name: new RegExp(`^${letter}\\b`) })
const tap = (element: HTMLElement) => act(async () => void fireEvent.click(element))
const button = (name: RegExp | string) => screen.getByRole('button', { name })

describe('an answer sheet that is answered (#256)', () => {
  test('has the sheet’s head in German and the questions of the parts picked, by number', async () => {
    await show(answering)
    const paper = screen.getByRole('region', { name: 'Antwortbogen' })
    expect(paper).toHaveAttribute('lang', 'de')
    expect(within(paper).getByText('Deutsch-Test für Zuwanderer')).toBeInTheDocument()
    for (const text of ['Mustermann', 'Maria', '0000127', 'Musterprüfstelle', 'Musterstadt']) expect(within(paper).getAllByText(text).length).toBeGreaterThan(0)
    expect(within(paper).getAllByRole('radiogroup').map((group) => group.getAttribute('aria-label'))).toEqual(['Frage 1', 'Frage 2', 'Frage 3', 'Frage 4'])
    expect(within(question(1)).getAllByRole('radio')).toHaveLength(3)
    // Both areas on the sheet: one at a time, by its tab.
    expect(screen.queryByRole('button', { name: '2 Lesen' })).not.toBeInTheDocument()
  })

  test('says that a mark is not saved also while it can still be taken back', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('fetch', vi.fn(async () => {
      throw new TypeError('offline')
    }))
    await show(answering)

    await tap(boxOf(1, 'a'))
    await tap(boxOf(1, 'b'))
    expect(button('Undo')).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('Not saved yet. Keep this page open.')
  })

  test('crosses a box, fills the wrong one when the answer changes, and takes that back for five seconds', async () => {
    vi.useFakeTimers()
    await show(answering)

    await tap(boxOf(1, 'a'))
    expect(boxOf(1, 'a')).toHaveAttribute('aria-checked', 'true')
    expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument()

    await tap(boxOf(1, 'b'))
    expect(boxOf(1, 'b')).toHaveAttribute('aria-checked', 'true')
    expect(boxOf(1, 'a')).toHaveAccessibleName('a, ausgefüllt')
    expect(boxOf(1, 'a')).toHaveAttribute('aria-disabled', 'true')
    await tap(boxOf(1, 'a'))
    expect(boxOf(1, 'a')).toHaveAttribute('aria-checked', 'false')

    const announced = () => screen.getAllByRole('status').map((status) => status.textContent).filter((text) => text?.includes('Question 1'))
    expect(announced()).toEqual(['Question 1: a filled in, b crossed'])
    await tap(button('Undo'))
    expect(boxOf(1, 'a')).toHaveAttribute('aria-checked', 'true')
    expect(boxOf(1, 'a')).toHaveAccessibleName('a')
    expect(boxOf(1, 'b')).toHaveAttribute('aria-checked', 'false')

    // A tap on the crossed box fills it; after five seconds there is no way back.
    await tap(boxOf(1, 'a'))
    expect(boxOf(1, 'a')).toHaveAccessibleName('a, ausgefüllt')
    expect(announced()).toEqual(['Question 1: a filled in'])
    await act(async () => void vi.advanceTimersByTime(5000))
    expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument()
    expect(announced()).toEqual([])
  })

  test('moves between boxes with the arrow keys without marking any, and has one tab stop a question', async () => {
    await show(answering)
    expect(within(question(2)).getAllByRole('radio').map((radio) => radio.tabIndex)).toEqual([0, -1, -1])
    boxOf(2, 'a').focus()
    await act(async () => void fireEvent.keyDown(boxOf(2, 'a'), { key: 'ArrowRight' }))
    expect(boxOf(2, 'b')).toHaveFocus()
    await act(async () => void fireEvent.keyDown(boxOf(2, 'b'), { key: 'ArrowLeft' }))
    await act(async () => void fireEvent.keyDown(boxOf(2, 'a'), { key: 'ArrowLeft' }))
    expect(boxOf(2, 'c')).toHaveFocus()
    expect(within(question(2)).queryByRole('radio', { checked: true })).not.toBeInTheDocument()
  })

  test('saves every tap with its filled boxes and flag, and counts what is answered', async () => {
    vi.useFakeTimers()
    await show(answering)
    await tap(boxOf(3, 'a'))
    await tap(boxOf(3, 'c'))
    await tap(button('Frage 3 unsicher'))
    expect(button('Frage 3 unsicher')).toHaveAttribute('aria-pressed', 'true')
    expect(sent.at(-1)).toMatchObject({ body: { answers: {} }, url: expect.any(String) })
    expect(sent.filter(({ body }) => body.answers[3]).at(-1)).toMatchObject({ body: { answers: { 3: { answer: { answer: 'c', filled: ['a'], unsure: true } } } }, url: '/en/exams/dtz-b1/practise/sheets/127/answers' })
    // For five seconds the way back stands where the count does.
    await act(async () => void vi.advanceTimersByTime(5000))
    expect(screen.getByText('1 of 4 answered')).toBeInTheDocument()
    expect(screen.getByText('Saved')).toBeInTheDocument()
  })

  test('is signed by a tap on the line, which folds the head to one line', async () => {
    await show(answering)
    await tap(button('Unterschreiben'))
    expect(signSheet).toHaveBeenCalledWith(127)
    expect(screen.queryByText('Geburtsdatum:')).not.toBeInTheDocument()
    expect(screen.getByText('Mustermann, Maria')).toBeInTheDocument()
    expect(button('Ganzen Kopf zeigen')).toHaveFocus()
    await tap(button('Ganzen Kopf zeigen'))
    expect(screen.getByText('Geburtsdatum:')).toBeInTheDocument()
    expect(screen.getByText(/, Maria Mustermann$/)).toBeInTheDocument()
  })

  test.each([
    ['the server does not keep it', () => signSheet.mockResolvedValueOnce(false)],
    ['the connection is lost', () => signSheet.mockRejectedValueOnce(new TypeError('Failed to fetch'))],
  ])('says that the sheet is not signed and shows the line again, when %s', async (_, fails) => {
    fails()
    await show(answering)
    await tap(button('Unterschreiben'))
    expect(screen.getByRole('alert')).toHaveTextContent('The sheet is not signed. Tap the signature line again.')
    expect(button('Unterschreiben')).toHaveFocus()
    await tap(button('Unterschreiben'))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(button('Ganzen Kopf zeigen')).toHaveFocus()
  })

  test('changes its look and remembers it', async () => {
    await show(answering)
    await tap(button('Grey'))
    expect(screen.getByRole('region', { name: 'Antwortbogen' })).toHaveAttribute('data-look', 'grey')
    expect(setSheetLook).toHaveBeenCalledWith(127, 'grey')
  })

  test('asks before the hand-in, with the number of empty answers, then hands in', async () => {
    await show(answering)
    await tap(boxOf(1, 'a'))
    await tap(button('Hand in and check'))
    expect(screen.getByText(/After this you can’t change your answers/)).toHaveTextContent('3 questions have no answer.')
    await tap(button('No, go on'))
    expect(sent.some(({ body }) => body.end)).toBe(false)
    await tap(button('Hand in and check'))
    await tap(button('Yes, hand in'))
    expect(sent.at(-1)?.body.end).toBe(true)
    expect(refresh).toHaveBeenCalled()
  })

  test('takes no flag and no way back while the hand-in is on its way, so that nothing shown is left out of it', async () => {
    await show(answering)
    await tap(boxOf(1, 'a'))
    await tap(boxOf(1, 'b'))
    // The hand-in is never answered.
    vi.mocked(fetch).mockImplementation(() => new Promise<Response>(() => {}))
    await tap(button('Hand in and check'))
    await tap(button('Yes, hand in'))
    await tap(button('Frage 1 unsicher'))
    expect(button('Frage 1 unsicher')).toHaveAttribute('aria-pressed', 'false')
    await tap(button('Undo'))
    expect(boxOf(1, 'b')).toHaveAttribute('aria-checked', 'true')
    expect(boxOf(1, 'a')).toHaveAccessibleName('a, ausgefüllt')
  })

  test('says that part of the key is known, without saying that the learner has done the test: it may be a prepared one', async () => {
    await show({ ...answering, hasKey: true })
    expect(screen.getByText('Part of this test’s key is known already and scores itself.')).toBeInTheDocument()
  })

  test('leads to the test’s source in a new tab', async () => {
    await show(answering)
    const link = screen.getByRole('link', { name: /Open the test/ })
    expect(link).toHaveAttribute('href', base.test.address)
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
    expect(link).toHaveAttribute('target', '_blank')
  })
})

describe('the check of an answer sheet (#256)', () => {
  const marks = {
    answeredAt: { 10: 1, 11: 1, 12: 1 },
    answers: { 10: { answer: 'richtig', filled: [], unsure: false }, 11: { answer: 'b', filled: [], unsure: true }, 12: { answer: 'falsch', filled: [], unsure: false } },
  }
  const checking: Checking = { ...base, key: {}, marks, parts: ['hoeren-3'], said: { answeredAt: {}, answers: {} }, state: 'checking' }

  test('starts with everything right: a tap on the cross marks it wrong, then the right box can be chosen, both can be taken back', async () => {
    await show(checking)
    // Five empty ones are wrong already.
    expect(screen.getByText('5 wrong so far')).toBeInTheDocument()
    expect(boxOf(11, 'c')).toHaveAttribute('aria-disabled', 'true')

    await tap(boxOf(11, 'b'))
    expect(screen.getByText('6 wrong so far')).toBeInTheDocument()
    expect(question(11)).toHaveAccessibleName('Frage 11, falsch')
    await tap(boxOf(11, 'c'))
    expect(boxOf(11, 'c')).toHaveAccessibleName('c, richtige Antwort')
    expect(sent.at(-1)).toMatchObject({ body: { answers: { 11: { answer: { right: 'c', wrong: true } } } }, url: '/en/exams/dtz-b1/practise/sheets/127/check' })
    await tap(boxOf(11, 'c'))
    expect(boxOf(11, 'c')).toHaveAccessibleName('c')
    await tap(boxOf(11, 'b'))
    expect(screen.getByText('5 wrong so far')).toBeInTheDocument()
    expect(sent.at(-1)?.body.answers[11].answer).toBeNull()

    // Of richtig and falsch the other one follows by itself.
    await tap(boxOf(10, 'richtig'))
    expect(boxOf(10, 'falsch')).toHaveAccessibleName('falsch, richtige Antwort')
  })

  test('scores what the key knows by itself, and takes the right box of an empty question', async () => {
    await show({ ...checking, key: { 11: { right: 'a' }, 12: { right: 'falsch' }, 13: { wrong: ['a'] } } })
    expect(question(11)).toHaveAccessibleName('Frage 11, falsch')
    expect(boxOf(11, 'a')).toHaveAccessibleName('a, richtige Antwort')
    await tap(boxOf(11, 'b'))
    await tap(boxOf(12, 'falsch'))
    expect(screen.getByText('6 wrong so far')).toBeInTheDocument()
    expect(sent.filter(({ body }) => Object.keys(body.answers).length > 0)).toEqual([])
    await tap(boxOf(13, 'b'))
    expect(boxOf(13, 'b')).toHaveAccessibleName('b, richtige Antwort')
    expect(boxOf(13, 'a')).toHaveAttribute('aria-disabled', 'true')
  })

  test('says why some are marked already, where the key of the test knows of the sheet’s questions', async () => {
    const note = 'Answers this test’s key knows are scored already and can’t be changed. A red one is wrong.'
    await show(checking)
    expect(screen.queryByText(note)).not.toBeInTheDocument()
    cleanup()
    await show({ ...checking, key: { 11: { wrong: ['b'] } } })
    expect(screen.getByText(note)).toBeInTheDocument()
  })

  test('tells the server what it asked about, and starts afresh with what was said where the key has changed meanwhile', async () => {
    const reload = await show({ ...checking, key: { 11: { right: 'a' } } })
    await tap(boxOf(12, 'falsch'))
    vi.mocked(fetch).mockImplementationOnce(async (_, init) => {
      sent.push({ body: JSON.parse(String(init!.body)), url: '' })
      return Response.json({ kind: 'result', result: { state: 'checking' } })
    })
    await tap(button('Show my score'))
    const ends = () => sent.filter(({ body }) => body.end).map(({ body }) => body)
    expect(ends()).toMatchObject([{ asked: [10, 12], end: true }])
    expect(refresh).toHaveBeenCalled()

    await reload({ ...checking, key: { 11: { wrong: ['b'] } }, said: { answeredAt: { 12: 2 }, answers: { 12: { right: null, wrong: true } } } })
    expect(screen.getByRole('alert')).toHaveTextContent('The key of this test has changed. Look again, then show your score.')
    expect(screen.getByRole('alert')).toHaveFocus()
    expect(button('Show my score')).toBeEnabled()
    expect(question(12)).toHaveAccessibleName('Frage 12, falsch')
    // Question 11 shows what the key knows now.
    expect(boxOf(11, 'a')).toHaveAccessibleName('a')
    await tap(button('Show my score'))
    expect(ends()).toMatchObject([{ asked: [10, 12] }, { asked: [10, 12] }])
  })

  test('ends with the score when asked for it', async () => {
    await show(checking)
    await tap(button('Show my score'))
    expect(sent.at(-1)).toMatchObject({ body: { end: true }, url: '/en/exams/dtz-b1/practise/sheets/127/check' })
    expect(refresh).toHaveBeenCalled()
  })
})

describe('a finished answer sheet (#256)', () => {
  const finished: Finished = {
    ...base,
    allReasons: [],
    attemptNumber: 2,
    firstParts: [],
    leftOut: false,
    reasons: {},
    key: { 1: { right: 'a' }, 2: { right: 'c' } },
    marks: { answeredAt: { 1: 1, 2: 1, 3: 1 }, answers: { 1: { answer: 'a', filled: [], unsure: true }, 2: { answer: 'b', filled: [], unsure: false }, 3: { answer: 'c', filled: [], unsure: false } } },
    results: { 1: true, 2: false, 3: true, 4: false },
    said: {},
    score: { areas: [{ area: 'hoeren', right: 2, total: 4 }], level: null, right: 2, teile: [{ area: 'hoeren', right: 2, teil: 1, total: 4 }], total: 4 },
    state: 'finished',
  }

  test('shows points in all and per Teil against the B1 line, what was wrong, and the way to repeat', async () => {
    await show(finished)
    expect(screen.getByText('2 / 4')).toBeInTheDocument()
    expect(screen.getByText('50 % right. The B1 line is at 73 %.')).toBeInTheDocument()
    expect(screen.queryByText(/Hören and Lesen:/)).not.toBeInTheDocument()
    expect(screen.getByText('Attempt 2 of this test')).toBeInTheDocument()
    expect(screen.getByText('Question 2').closest('li')).toHaveTextContent('you: b · right: c')
    expect(screen.getByText('Question 4').closest('li')).toHaveTextContent('you: empty')
    expect(screen.getByText('Unsure, but right: 1.')).toBeInTheDocument()
    // Plain links, which load the start page with its own policy (#257).
    expect(screen.getByRole('link', { name: 'Do it again' })).toHaveAttribute('href', '/en/exams/dtz-b1/practise/sheets?again=127')
    expect(boxOf(1, 'b')).toHaveAttribute('aria-disabled', 'true')
  })

  test('says when a corrected key changed it, and offers no repeat of a test taken from the list (#261)', async () => {
    const reload = await show(finished)
    expect(screen.queryByText(/The key was corrected/)).not.toBeInTheDocument()
    // 23:30 UTC is already the next day in Germany.
    await reload({ ...finished, keyCorrectedAt: '2026-06-11T23:30:00.000Z', test: { ...finished.test, prepared: true, unlisted: true } })
    expect(screen.getByText('The key was corrected on June 12, 2026.')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Do it again' })).not.toBeInTheDocument()
  })

  test('has the level when all 45 were done', async () => {
    await show({ ...finished, score: { ...finished.score, level: 'below-A2', right: 2, total: 45 } })
    expect(screen.getByText('Hören and Lesen: below A2')).toBeInTheDocument()
  })

  test('lets the check be corrected', async () => {
    await show(finished)
    await tap(button('Correct the check'))
    await tap(boxOf(2, 'b'))
    await tap(boxOf(3, 'c'))
    await tap(boxOf(3, 'a'))
    await tap(button('Save corrections'))
    // With each, the right letter this page showed: the server takes back no other (#256).
    expect(correctSheet).toHaveBeenCalledWith(127, { 2: { right: null, showed: 'c', wrong: false }, 3: { right: 'a', showed: null, wrong: true } })
    expect(refresh).toHaveBeenCalled()
  })

  test('keeps the right letter when a cross is tapped off and on again in a correction', async () => {
    await show(finished)
    await tap(button('Correct the check'))
    await tap(boxOf(2, 'b'))
    await tap(boxOf(2, 'b'))
    expect(boxOf(2, 'c')).toHaveAccessibleName('c, richtige Antwort')
    await tap(button('Save corrections'))
    // Nothing was changed, so nothing is said: what the page shows may be older than the key.
    expect(correctSheet).toHaveBeenCalledWith(127, {})
  })

  test('rounds the share down, so that it does not seem to reach the B1 line', async () => {
    await show({ ...finished, score: { ...finished.score, right: 8, total: 11 } })
    expect(screen.getByText('72 % right. The B1 line is at 73 %.')).toBeInTheDocument()
  })
})

describe('a richtig or falsch question of a finished sheet (#261)', () => {
  const finished: Finished = {
    ...base,
    allReasons: [],
    attemptNumber: 1,
    firstParts: ['hoeren-3'],
    leftOut: false,
    reasons: {},
    key: {},
    marks: { answeredAt: { 10: 1, 12: 1 }, answers: { 10: { answer: 'richtig', filled: [], unsure: false }, 12: { answer: 'falsch', filled: [], unsure: false } } },
    parts: ['hoeren-3'],
    results: { 10: false, 12: false },
    // As `endCheck` keeps what the key decided: nothing confirmed, whatever was crossed.
    said: { 10: { right: null, wrong: true }, 12: { right: null, wrong: true } },
    score: { areas: [{ area: 'hoeren', right: 0, total: 8 }], level: null, right: 0, teile: [{ area: 'hoeren', right: 0, teil: 3, total: 8 }], total: 8 },
    state: 'finished',
    test: { ...base.test, prepared: true },
  }
  const line = (number: number) => screen.getByText(`Question ${number}`).closest('li')

  test('outlines no box, and names none, where the key has lost its entry', async () => {
    await show(finished)
    expect(within(screen.getByRole('region', { name: 'Antwortbogen' })).queryAllByRole('radio', { name: /richtige Antwort/ })).toEqual([])
    for (const number of [10, 12]) expect(line(number)).not.toHaveTextContent('right:')
  })

  test('outlines the other box where the key or the learner’s own word says so', async () => {
    await show({ ...finished, key: { 10: { right: 'falsch' } }, said: { 10: { right: null, wrong: true }, 12: { right: 'richtig', wrong: true } } })
    expect(boxOf(10, 'falsch')).toHaveAccessibleName('falsch, richtige Antwort')
    expect(boxOf(12, 'richtig')).toHaveAccessibleName('richtig, richtige Antwort')
    expect(line(10)).toHaveTextContent('right: falsch')
    expect(line(12)).toHaveTextContent('right: richtig')
  })

  test('lets the other box follow a change in the open correction, and not a cross tapped off and on again', async () => {
    await show({ ...finished, results: { 10: false, 12: true }, said: { 10: { right: null, wrong: true } } })
    await tap(button('Correct the check'))
    await tap(boxOf(10, 'richtig'))
    await tap(boxOf(10, 'richtig'))
    expect(boxOf(10, 'falsch')).toHaveAccessibleName('falsch')

    await tap(boxOf(12, 'falsch'))
    expect(boxOf(12, 'richtig')).toHaveAccessibleName('richtig, richtige Antwort')

    // Or the learner says it of the one the key has lost.
    await tap(boxOf(10, 'falsch'))
    expect(boxOf(10, 'falsch')).toHaveAccessibleName('falsch, richtige Antwort')
    await tap(button('Save corrections'))
    expect(correctSheet).toHaveBeenCalledWith(127, { 10: { right: 'falsch', showed: null, wrong: true }, 12: { right: null, showed: null, wrong: true } })
  })
})

describe('what a finished sheet’s score says about mistakes (#259)', () => {
  const finished: Finished = {
    ...base,
    parts: ['hoeren-1', 'lesen-4'],
    // Another sheet of the learner's has one trap and one guess.
    allReasons: [{ count: 2, reason: 'trap' }, { count: 1, reason: 'guessed' }],
    attemptNumber: 1,
    firstParts: ['hoeren-1', 'lesen-4'],
    key: { 2: { right: 'c' } },
    leftOut: false,
    marks: {
      answeredAt: { 1: 1, 2: 1, 3: 1, 37: 1 },
      answers: { 1: { answer: 'a', filled: [], unsure: true }, 2: { answer: 'b', filled: [], unsure: false }, 3: { answer: 'c', filled: [], unsure: true }, 37: { answer: 'richtig', filled: [], unsure: false } },
    },
    reasons: { 2: 'trap' },
    results: { 1: true, 2: false, 3: false, 4: false, 37: false, 38: false, 39: false },
    said: {},
    score: { areas: [{ area: 'hoeren', right: 1, total: 4 }, { area: 'lesen', right: 0, total: 3 }], level: null, right: 1, teile: [{ area: 'hoeren', right: 1, teil: 1, total: 4 }, { area: 'lesen', right: 0, teil: 4, total: 3 }], total: 7 },
    state: 'finished',
  }
  const why = (number: number) => screen.getByRole('group', { name: `Why was question ${number} wrong?` })
  const chip = (number: number, name: string) => within(why(number)).getByRole('button', { name })
  const counts = () => within(screen.getByRole('table', { name: 'How often each reason came up' })).getAllByRole('row').map((row) => row.textContent)

  test('says so where the first sheet of a test counts nowhere, its Teile having been done under another (#261)', async () => {
    await show({ ...finished, attemptNumber: 1, firstParts: [] })
    expect(screen.getByText('Repeat, not counted')).toBeInTheDocument()
    expect(screen.queryByText('Attempt 1 of this test')).not.toBeInTheDocument()
  })

  test('says which Teile count where only some were done before, and nothing of it once left out', async () => {
    await show({ ...finished, attemptNumber: 2, firstParts: ['lesen-4'] })
    const counted = () => screen.queryByText((_, element) => element?.tagName === 'P' && element.textContent!.startsWith('Counted:'))
    expect(counted()).toHaveTextContent('Counted: Lesen 4. The rest was done before.')
    expect(counted()!.querySelector('[lang="de"]')).toHaveTextContent('Lesen 4')
    expect(screen.queryByText('Attempt 2 of this test')).not.toBeInTheDocument()
    await tap(button('Leave this sheet out'))
    expect(counted()).not.toBeInTheDocument()
  })

  test('has one reason for each wrong answer to choose, and only a recording can be too fast', async () => {
    await show(finished)
    expect(within(why(2)).getAllByRole('button').map((each) => each.textContent)).toEqual(['Unknown word', 'Too fast', 'Fell for a trap', 'Misread', 'Guessed'])
    expect(within(why(37)).getAllByRole('button').map((each) => each.textContent)).toEqual(['Unknown word', 'Fell for a trap', 'Misread', 'Guessed'])
    expect(chip(2, 'Fell for a trap')).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByRole('group', { name: 'Why was question 1 wrong?' })).not.toBeInTheDocument()
  })

  test('saves a tap on a reason at once, takes it back on a second, and counts this sheet and all', async () => {
    await show(finished)
    expect(counts()).toEqual(['ReasonThis sheetAll sheets', 'Fell for a trap12', 'Guessed01'])

    await tap(chip(37, 'Guessed'))
    expect(setSheetReason).toHaveBeenLastCalledWith(127, 37, 'guessed')
    expect(chip(37, 'Guessed')).toHaveAttribute('aria-pressed', 'true')
    expect(counts()).toEqual(['ReasonThis sheetAll sheets', 'Fell for a trap12', 'Guessed12'])

    await tap(chip(2, 'Fell for a trap'))
    expect(setSheetReason).toHaveBeenLastCalledWith(127, 2, null)
    expect(chip(2, 'Fell for a trap')).toHaveAttribute('aria-pressed', 'false')
    expect(counts()).toEqual(['ReasonThis sheetAll sheets', 'Fell for a trap01', 'Guessed12'])
  })

  test('shows what is kept where a reason could not be saved, and says so', async () => {
    setSheetReason.mockResolvedValue(false)
    await show(finished)
    await tap(chip(2, 'Misread'))
    expect(chip(2, 'Misread')).toHaveAttribute('aria-pressed', 'false')
    expect(chip(2, 'Fell for a trap')).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('alert')).toHaveTextContent('That was not saved. Please try again.')
  })

  /** Saves that wait until the test says how each went. */
  function heldSaves(action: typeof setSheetReason) {
    const held: ((saved: boolean) => void)[] = []
    action.mockImplementation(() => new Promise<boolean>((resolve) => held.push(resolve)))
    return (at: number, saved: boolean) => act(async () => held[at]!(saved))
  }
  const pressed = (number: number) => within(why(number)).queryAllByRole('button', { pressed: true }).map((each) => each.textContent)

  test('shows what the server holds where one of two quick taps was not saved', async () => {
    const end = heldSaves(setSheetReason)
    await show(finished)
    // The first fails, the second is kept.
    await tap(chip(2, 'Misread'))
    await tap(chip(2, 'Guessed'))
    await end(0, false)
    expect(pressed(2)).toEqual(['Guessed'])
    await end(1, true)
    expect(pressed(2)).toEqual(['Guessed'])
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  test('goes back to what was kept where both of two quick taps failed, or the second alone', async () => {
    const end = heldSaves(setSheetReason)
    await show(finished)
    await tap(chip(2, 'Misread'))
    await tap(chip(2, 'Guessed'))
    await end(0, false)
    await end(1, false)
    expect(pressed(2)).toEqual(['Fell for a trap'])

    await tap(chip(2, 'Misread'))
    await tap(chip(2, 'Guessed'))
    await end(2, true)
    await end(3, false)
    expect(pressed(2)).toEqual(['Misread'])
    expect(screen.getByRole('alert')).toBeInTheDocument()
  })

  test('says that a reason was not saved under its own question, until it is tapped again', async () => {
    setSheetReason.mockResolvedValueOnce(false)
    await show(finished)
    await tap(chip(2, 'Misread'))
    const item = (number: number) => why(number).closest('li')!
    expect(within(item(2)).getByRole('alert')).toHaveTextContent('That was not saved. Please try again.')
    expect(within(item(37)).queryByRole('alert')).not.toBeInTheDocument()
    await tap(chip(2, 'Misread'))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  const notInColumn = () => screen.queryByText('Sheets left out are not in this column.')
  const leftOutLine = () => screen.queryByText('Left out: this sheet counts nowhere.')

  test('says under the reasons, of a sheet that is left out alone, that it is not in the column of all', async () => {
    await show(finished)
    expect(notInColumn()).not.toBeInTheDocument()
    await tap(button('Leave this sheet out'))
    expect(notInColumn()).toBeInTheDocument()
    await tap(button('Count it again'))
    expect(notInColumn()).not.toBeInTheDocument()
  })

  test('shows what a page that came anew holds, not an older tap of its own', async () => {
    const reload = await show(finished)
    await tap(chip(2, 'Misread'))
    await tap(button('Leave this sheet out'))
    // Since then another device picked another reason and counted the sheet again.
    await reload({ ...finished, leftOut: false, reasons: { 2: 'guessed' } })
    expect(pressed(2)).toEqual(['Guessed'])
    expect(button('Leave this sheet out')).toBeInTheDocument()
    expect(leftOutLine()).not.toBeInTheDocument()
  })

  test('keeps a tap that is still on its way over a page that came anew, and fails back to what that page holds', async () => {
    const end = heldSaves(setSheetReason)
    const reload = await show(finished)
    await tap(chip(2, 'Misread'))
    await reload({ ...finished, reasons: { 2: 'guessed' } })
    expect(pressed(2)).toEqual(['Misread'])
    await end(0, false)
    expect(pressed(2)).toEqual(['Guessed'])
  })

  test('says that it cannot tell where the answer to a save was lost, and loads the page anew', async () => {
    setSheetLeftOut.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    const reload = await show(finished)
    await tap(button('Leave this sheet out'))
    expect(screen.getByRole('alert')).toHaveTextContent('We could not tell if that was saved.')
    expect(refresh).toHaveBeenCalledTimes(1)
    // The server had taken it: the page that comes says so, and the message stays until the next tap.
    await reload({ ...finished, leftOut: true })
    expect(button('Count it again')).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('We could not tell if that was saved.')
    await tap(button('Count it again'))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  test('does not load anew where a save was refused', async () => {
    setSheetReason.mockResolvedValueOnce(false)
    await show(finished)
    await tap(chip(2, 'Misread'))
    expect(screen.getByRole('alert')).toHaveTextContent('That was not saved. Please try again.')
    expect(refresh).not.toHaveBeenCalled()
  })

  test('waits for the connection before it loads anew: without one the page would be lost', async () => {
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    setSheetReason.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    await show(finished)
    await tap(chip(2, 'Misread'))
    expect(screen.getByRole('alert')).toHaveTextContent('We could not tell if that was saved.')
    expect(refresh).not.toHaveBeenCalled()
    online.mockReturnValue(true)
    await act(async () => void window.dispatchEvent(new Event('online')))
    expect(refresh).toHaveBeenCalledTimes(1)
    online.mockRestore()
  })

  test('shows what the server holds after two quick taps on leaving out that both failed', async () => {
    const end = heldSaves(setSheetLeftOut)
    await show(finished)
    await tap(button('Leave this sheet out'))
    await tap(button('Count it again'))
    await end(0, false)
    await end(1, false)
    expect(button('Leave this sheet out')).toBeInTheDocument()
    expect(screen.queryByText('Left out: this sheet counts nowhere.')).not.toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('That was not saved. Please try again.')
  })

  test('lists what was right although unsure, and wrong although sure', async () => {
    const reload = await show(finished)
    expect(screen.getByText('Unsure, but right: 1.')).toBeInTheDocument()
    // 3 was flagged; 4, 38 and 39 are empty, which is not being sure.
    expect(screen.getByText('Sure, but wrong: 2, 37.')).toBeInTheDocument()

    // Where nothing was flagged, the list of wrong answers says it already.
    await reload({ ...finished, marks: { answeredAt: { 2: 1 }, answers: { 2: { answer: 'b', filled: [], unsure: false } } } })
    expect(screen.queryByText(/Sure, but wrong/)).not.toBeInTheDocument()
  })

  test('can be left out of the count, saying why one might, and taken back', async () => {
    await show(finished)
    expect(screen.getByText(/If this test was bad/)).toBeInTheDocument()

    await tap(button('Leave this sheet out'))
    expect(setSheetLeftOut).toHaveBeenLastCalledWith(127, true)
    expect(screen.getByText('Left out: this sheet counts nowhere.')).toHaveAttribute('role', 'status')
    // Nor among the reasons of all sheets.
    expect(counts()).toEqual(['ReasonThis sheetAll sheets', 'Fell for a trap11', 'Guessed01'])

    await tap(button('Count it again'))
    expect(setSheetLeftOut).toHaveBeenLastCalledWith(127, false)
    expect(screen.queryByText('Left out: this sheet counts nowhere.')).not.toBeInTheDocument()
    expect(counts()).toEqual(['ReasonThis sheetAll sheets', 'Fell for a trap12', 'Guessed01'])
  })

  test('takes over what a saved correction left of the reasons', async () => {
    const reload = await show(finished)
    await tap(chip(37, 'Guessed'))
    await tap(button('Correct the check'))
    await tap(button('Save corrections'))
    // The correction made 37 right, and the server dropped its reason.
    await reload({ ...finished, results: { ...finished.results, 37: true } })
    expect(screen.queryByRole('group', { name: 'Why was question 37 wrong?' })).not.toBeInTheDocument()
    expect(counts()).toEqual(['ReasonThis sheetAll sheets', 'Fell for a trap12', 'Guessed01'])
  })
})

describe('a new step of a sheet begins at its own heading (#256)', () => {
  const marks = { answeredAt: { 1: 1 }, answers: { 1: { answer: 'a', filled: [], unsure: false } } }
  const checking: Checking = { ...base, key: {}, marks, said: { answeredAt: {}, answers: {} }, state: 'checking' }
  const finished: Finished = {
    ...base,
    allReasons: [],
    attemptNumber: 1,
    firstParts: ['hoeren-1'],
    leftOut: false,
    reasons: {},
    key: { 1: { right: 'a' } },
    marks,
    results: { 1: true, 2: false, 3: false, 4: false },
    said: {},
    score: { areas: [{ area: 'hoeren', right: 1, total: 4 }], level: null, right: 1, teile: [{ area: 'hoeren', right: 1, teil: 1, total: 4 }], total: 4 },
    state: 'finished',
  }
  const heading = (name: string) => screen.getByRole('heading', { level: 2, name })
  const toTheTop = vi.fn()
  const intoView = vi.fn()

  beforeEach(() => {
    document.documentElement.scrollTo = toTheTop
    Element.prototype.scrollIntoView = intoView
  })
  afterEach(() => {
    delete (document.documentElement as { scrollTo?: unknown }).scrollTo
    delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView
  })

  /** The page is at this step's heading, at once: no gliding that the next render would cut short. */
  function beginsAt(name: string) {
    expect(heading(name)).toHaveFocus()
    expect(toTheTop).toHaveBeenLastCalledWith({ behavior: 'instant', top: 0 })
    expect(intoView).toHaveBeenLastCalledWith({ behavior: 'instant', block: 'nearest' })
  }

  test.each([['answered', answering], ['checked', checking], ['finished', finished]] as const)('but takes neither the focus nor the page when a sheet that is %s is opened', async (_, view) => {
    await show(view)
    expect(document.body).toHaveFocus()
    expect(toTheTop).not.toHaveBeenCalled()
  })

  test('at the check, the score, a correction, and back from it, saved or not', async () => {
    const reload = await show(answering)
    await reload(checking)
    beginsAt('Now compare with the solutions')
    await reload(finished)
    beginsAt('Your score')
    await tap(button('Correct the check'))
    beginsAt('Correct the check')
    await tap(button('Cancel'))
    beginsAt('Your score')
    await tap(button('Correct the check'))
    await tap(button('Save corrections'))
    beginsAt('Your score')
  })

  test('at the score, where a repeat scores itself at the hand-in', async () => {
    const reload = await show(answering)
    await reload(finished)
    beginsAt('Your score')
  })
})

describe('printing an answer sheet (#261)', () => {
  const view: Answering = {
    ...answering,
    parts: ['hoeren-1', 'lesen-4'],
    signedAt: '2026-06-01T10:00:00.000Z',
  }
  const printed = () => document.querySelector<HTMLElement>('body > .as-print-only')
  const print = () => act(async () => void window.dispatchEvent(new Event('beforeprint')))

  test('has only the paper, a page for each area, with the whole head and the marks as they are', async () => {
    await show(view)
    expect(printed()).toBeNull()
    expect(screen.queryByText('Geburtsdatum:')).not.toBeInTheDocument()

    // What is crossed now, not what the page was loaded with.
    await tap(boxOf(1, 'a'))
    await tap(boxOf(1, 'b'))
    await tap(boxOf(1, 'c'))
    await print()
    const pages = printed()!.querySelectorAll('.as-page')
    expect(pages).toHaveLength(2)
    expect(pages[0]).toHaveTextContent('Geburtsdatum:')
    expect(pages[0]).toHaveTextContent('1 Hören')
    expect(pages[1]).toHaveTextContent('2 Lesen')
    expect(printed()!.querySelector('[data-box="1-a"]')).toHaveAccessibleName('a, ausgefüllt')
    expect(printed()!.querySelector('[data-box="1-b"]')).toHaveAccessibleName('b, ausgefüllt')
    expect(printed()!.querySelector('[data-box="1-c"]')).toHaveAttribute('aria-checked', 'true')
    expect(printed()!.querySelector('[data-box="37-richtig"]')).not.toBeNull()
    expect(printed()!.querySelector('[aria-label="Unterschreiben"], .as-tabs, .as-link')).toBeNull()
  })

  test('is asked for from the sheet', async () => {
    const asked = vi.fn()
    vi.stubGlobal('print', asked)
    await show(view)
    await tap(button('Print'))
    expect(asked).toHaveBeenCalled()
  })
})

describe('the groups of a sheet’s page', () => {
  test('all have a name: the fieldsets that only disable are none', async () => {
    await show(answering)
    for (const group of screen.getAllByRole('group')) expect(group).toHaveAccessibleName()
  })
})

describe('before the page is ready (#257)', () => {
  /** The server's page, on which no script runs yet. */
  function served(view: SheetView) {
    const container = document.body.appendChild(document.createElement('div'))
    container.innerHTML = renderToString(screenOf(view))
    return container
  }

  test('takes no tap on the video, the boxes, the head or “Hand in”, and takes them all once it is', async () => {
    const container = served(answering)
    const controls = () => [button(/Play the video/), boxOf(1, 'a'), button('Frage 1 unsicher'), button('Unterschreiben'), button('Hand in and check'), button('Grey'), button('Print')]
    for (const control of controls()) expect(control).toBeDisabled()

    render(screenOf(answering), { container, hydrate: true })
    await act(async () => {})
    for (const control of controls()) expect(control).toBeEnabled()
  })
})

