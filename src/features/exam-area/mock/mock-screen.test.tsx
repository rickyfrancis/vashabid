import { NextIntlClientProvider } from 'next-intl'
import { renderToString } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { cleanup } from '@testing-library/react'

import { act, fireEvent, render, screen, within } from '@/test/render'
import bnMessages from '../../../../messages/bn.json'
import enMessages from '../../../../messages/en.json'
import { LanguageSwitcher } from '@/features/i18n/language-switcher'
import { ForgetHoeren, MockScreen } from './mock-screen'
import { MockPlayer } from './mock-player'
import type { MockSectionView } from './types'

const { leavePage, refresh, replace } = vi.hoisted(() => ({ leavePage: vi.fn(), refresh: vi.fn(), replace: vi.fn() }))
vi.mock('./leave-page', () => ({ leavePage }))
vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => <a href={String(href)} {...props}>{children}</a>,
  usePathname: () => '/exams/dtz-b1/mock/7',
  useRouter: () => ({ refresh, replace }),
}))
vi.mock('next/navigation', async (original) => ({ ...(await original<object>()), useSearchParams: () => new URLSearchParams() }))

type Hoeren = Extract<MockSectionView, { section: 'hoeren' }>
type Lesen = Extract<MockSectionView, { section: 'lesen' }>
type Schreiben = Extract<MockSectionView, { section: 'schreiben' }>

const form = { number: 99, title: 'Übungssatz 99' }
const hoeren: Hoeren = {
  answeredAt: {},
  answers: {},
  form,
  id: 7,
  msLeft: 25 * 60_000,
  played: [],
  run: [
    { answeringMs: 10_000, readingMs: 10_000, recordingMs: 20_000, task: 31 },
    { answeringMs: 10_000, readingMs: 10_000, recordingMs: 20_000, task: 32 },
  ],
  section: 'hoeren',
  tasks: [
    { example: null, id: 31, items: [{ index: 0, number: 1, options: ['Heute.', 'Morgen.', 'Nie.'], prompt: 'Wann ist das Fahrrad fertig?', type: 'choice' }], part: 'hoeren-1', situation: null, statements: [], texts: [] },
    { example: null, id: 32, items: [{ index: 0, number: 2, options: ['Um acht.', 'Um neun.', 'Um zehn.'], prompt: 'Wann fährt der Zug?', type: 'choice' }], part: 'hoeren-1', situation: null, statements: [], texts: [] },
  ],
}
const lesen: Lesen = {
  answeredAt: {},
  answers: { 21: 'b' },
  form,
  id: 7,
  msLeft: 45 * 60_000,
  section: 'lesen',
  tasks: [
    {
      example: null,
      id: 41,
      items: [{ index: 0, number: 21, options: ['Im Keller.', 'Im Hof.', 'Im Flur.'], prompt: 'Wo stehen die Fahrräder?', type: 'choice' }],
      part: 'lesen-3',
      situation: null,
      statements: [],
      texts: [{ heading: 'Hausordnung', pieces: [{ text: 'Fahrräder stehen im Hof.' }] }],
    },
  ],
}
const schreiben: Schreiben = {
  account: 5,
  form,
  id: 7,
  letter: null,
  letterTask: null,
  msLeft: 30 * 60_000,
  section: 'schreiben',
  tasks: [
    { id: 51, points: ['Grund', 'Termin'], situation: 'Sie können nicht zum Kurs kommen.', topic: 'arbeit' },
    { id: 52, points: ['Dank', 'Frage'], situation: 'Ihre Nachbarin hat Ihnen geholfen.', topic: 'wohnen' },
  ],
} as Schreiben

/** The server behind `fetch`. */
let told: Record<string, unknown>[]
let urls: string[]
let stored: { answeredAt: Record<string, number>; answers: Record<string, string> }
async function server(url: string, init: RequestInit = {}) {
  urls.push(url)
  if (/\/recording\/\d+$/.test(url)) return new Response(new Blob(['ID3 sound'], { type: 'audio/mpeg' }))
  if (!/^\/(?:en|bn)\/exams\/dtz-b1\/mock\/7\/answers$/.test(url)) throw new Error(`asked for ${url}`)
  const body = JSON.parse(String(init.body)) as Record<string, unknown>
  told.push(body)
  if (body.choose) return Response.json({ kind: body.choose === 99 ? 'failed' : 'chosen' })
  if (body.end) return Response.json({ kind: 'result', result: null })
  for (const [item, { answer, at }] of Object.entries((body.answers ?? {}) as Record<string, { answer: string; at: number }>)) {
    stored.answers[item] = answer
    stored.answeredAt[item] = at
  }
  return Response.json({ ...stored, kind: 'open', msLeft: 44 * 60_000, now: Date.now() })
}

const audio = { played: 0 }
beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-06-01T10:00:00Z'), toFake: ['setTimeout', 'setInterval', 'clearTimeout', 'clearInterval', 'Date'] })
  told = []
  urls = []
  stored = { answeredAt: {}, answers: { 21: 'b' } }
  refresh.mockReset()
  replace.mockReset()
  leavePage.mockReset()
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '')
  }
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open')
    this.dispatchEvent(new Event('close'))
  }
  vi.stubGlobal('fetch', vi.fn(server))
  URL.createObjectURL = vi.fn(() => 'blob:recording')
  URL.revokeObjectURL = vi.fn()
  audio.played = 0
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(async function (this: HTMLMediaElement) {
    audio.played += 1
    this.dispatchEvent(new Event('play'))
  })
  localStorage.clear()
  Element.prototype.scrollIntoView = function () {}
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const show = (view: MockSectionView, locale: 'bn' | 'en' = 'en') =>
  render(
    <NextIntlClientProvider locale={locale} messages={locale === 'en' ? enMessages : bnMessages} timeZone="UTC">
      {/* A link of the site, as the exam's navigation has (a plain one here: the test has no router). */}
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
      <a href="/en/exams/dtz-b1/practise">Practise</a>
      <LanguageSwitcher />
      <Screen look="grey" offer={{ kind: 'unavailable' } as never} view={view} />
    </NextIntlClientProvider>,
  )
const wait = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)))

/** The same attempt, in today's design and in the new one (#177): the same answers, saves, timing and results. */
let Screen = MockScreen
describe.each([['today', MockScreen], ['the new design', MockPlayer]] as const)('%s', (_design, screenOfDesign) => {
  beforeEach(() => {
    Screen = screenOfDesign
  })

  describe('a section of a mock exam (#151)', () => {
    test('shows where in the written exam the learner is, with the German names, and its clock', () => {
      show(lesen)
      expect(screen.getByRole('heading', { level: 1, name: 'Lesen' })).toBeInTheDocument()
      const steps = screen.getByRole('list', { name: 'Parts of the written exam' })
      expect(within(steps).getByText('Lesen')).toHaveAttribute('aria-current', 'step')
      expect(within(steps).getByText('Hören')).not.toHaveAttribute('aria-current')
      expect(screen.getByRole('timer', { name: 'Time left in Lesen' })).toHaveTextContent('45:00')
    })

    test('Lesen: what was saved is there, a change is sent, and nothing shows the right answer', async () => {
      show(lesen)
      expect(screen.getByRole('radio', { name: /Im Hof/ })).toBeChecked()
      fireEvent.click(screen.getByRole('radio', { name: /Im Flur/ }))
      await wait(5_000)
      expect(told).toContainEqual(expect.objectContaining({ section: 'lesen' }))
      expect(told.map(({ answers }) => JSON.stringify(answers)).join()).toContain('"c"')
      expect(screen.queryByText(/right answer/i)).toBeNull()
    })

    test('ending the section reads what follows from the server', async () => {
      show(lesen)
      fireEvent.click(screen.getByRole('button', { name: 'Hand in' }))
      // The new design's button is always under the thumb, so it asks once (#177).
      if (screen.queryByRole('button', { name: 'Keep working' })) {
        expect(told).not.toContainEqual(expect.objectContaining({ end: true }))
        fireEvent.click(screen.getByRole('button', { name: 'Hand in' }))
      }
      await wait(100)
      expect(told).toContainEqual(expect.objectContaining({ end: true, section: 'lesen' }))
      expect(refresh).toHaveBeenCalled()
    })

    test('Hören: time to read, then the recording plays once by itself (#170), and the server is told before it ends', async () => {
      show(hoeren)
      await wait(0)
      expect(screen.getByText('Recording 1 of 2')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Play' })).toBeNull()
      await wait(10_000)
      await wait(0)
      expect(screen.queryByRole('button', { name: /Play/ })).toBeNull()
      expect(audio.played).toBe(1)
      expect(told).toContainEqual(expect.objectContaining({ played: 31, section: 'hoeren' }))
      expect(screen.queryByRole('button', { name: /Pause/ })).toBeNull()
      // Kept in the browser until the site has it, then forgotten.
      expect(localStorage.getItem('vashabid-mock-played-7')).toBeNull()

      fireEvent(document.querySelector('audio') as HTMLAudioElement, new Event('ended'))
      await wait(10_000)
      expect(screen.getByText('Recording 2 of 2')).toBeInTheDocument()
    })

    test('Hören: a recording that began before a reload does not play again', async () => {
      localStorage.setItem('vashabid-mock-played-7', '[31]')
      show(hoeren)
      await wait(0)
      expect(screen.getByText('Recording 2 of 2')).toBeInTheDocument()
      expect(urls.some((url) => url.endsWith('/recording/31'))).toBe(false)
      // The page tells the server what it had not heard yet, and then forgets it.
      expect(told).toContainEqual(expect.objectContaining({ played: 31 }))
      expect(localStorage.getItem('vashabid-mock-played-7')).toBeNull()
    })

    /** Plays the first recording of Hören. */
    async function playFirst() {
      show(hoeren)
      // The recording starts by itself when the time to read is over (#170).
      await wait(10_000)
      await wait(0)
    }
    const unload = () => {
      const event = new Event('beforeunload', { cancelable: true })
      window.dispatchEvent(event)
      return event.defaultPrevented
    }
    const followLink = () => fireEvent.click(screen.getByRole('link', { name: 'Practise' }))

    test('Hören: while a recording plays, a link of the site asks first, and staying keeps the page (#166)', async () => {
      await playFirst()
      expect(followLink()).toBe(false)
      const dialog = screen.getByRole('dialog', { name: 'Leave while the recording plays?' })
      expect(dialog).toHaveTextContent('Recording 1 of 2 is playing. If you leave, it counts as played and does not play again.')
      expect(within(dialog).getByRole('button', { name: 'Stay' })).toHaveFocus()
      // Escape is staying.
      fireEvent(dialog, new Event('cancel', { cancelable: true }))
      ;(dialog as HTMLDialogElement).close()
      await wait(0)
      expect(screen.queryByRole('dialog')).toBeNull()
      expect(leavePage).not.toHaveBeenCalled()

      followLink()
      fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Leave' }))
      expect(leavePage).toHaveBeenCalledWith(new URL('/en/exams/dtz-b1/practise', location.href).href)
    })

    test('Hören: the browser asks before the page goes only while a recording plays (#166)', async () => {
      show(hoeren)
      await wait(1_000)
      expect(unload()).toBe(false)
      expect(followLink()).toBe(true)
      await wait(9_000)
      await wait(0)
      expect(unload()).toBe(true)
      fireEvent(document.querySelector('audio') as HTMLAudioElement, new Event('ended'))
      await wait(0)
      expect(unload()).toBe(false)
      expect(followLink()).toBe(true)
      expect(screen.queryByRole('dialog')).toBeNull()
    })

    test('Hören: back on the page, it says which recording played while the learner was away (#166)', async () => {
      await playFirst()
      cleanup()
      // Away while it played: the page went before the recording ended.
      show({ ...hoeren, played: [31] })
      await wait(0)
      expect(screen.getByText('Recording 1 of 2 played while you were away. It counts as played and does not play again.')).toBeInTheDocument()
      expect(screen.getByText('Recording 2 of 2')).toBeInTheDocument()
      cleanup()
      // Said once.
      show({ ...hoeren, played: [31] })
      await wait(0)
      expect(screen.queryByText(/while you were away/)).toBeNull()
    })

    test('Hören: a recording heard to its end is not said to have played while away (#166)', async () => {
      await playFirst()
      fireEvent(document.querySelector('audio') as HTMLAudioElement, new Event('ended'))
      await wait(0)
      cleanup()
      show({ ...hoeren, played: [31] })
      await wait(0)
      expect(screen.queryByText(/while you were away/)).toBeNull()
    })

    test('Hören: changing the language while a recording plays asks first, as it leaves the page (#166)', async () => {
      await playFirst()
      fireEvent.change(screen.getByRole('combobox', { name: 'Interface language' }), { target: { value: 'bn' } })
      const dialog = screen.getByRole('dialog', { name: 'Leave while the recording plays?' })
      expect(replace).not.toHaveBeenCalled()
      expect(screen.getByRole('combobox', { name: 'Interface language' })).toHaveValue('en')
      vi.spyOn(history, 'back').mockImplementation(() => window.dispatchEvent(new PopStateEvent('popstate', { state: null })))
      fireEvent.click(within(dialog).getByRole('button', { name: 'Leave' }))
      expect(replace).toHaveBeenCalledWith('/exams/dtz-b1/mock/7', { locale: 'bn' })
    })

    test('Hören: before a recording, the language changes at once (#166)', async () => {
      show(hoeren)
      // Still reading: nothing plays yet.
      await wait(1_000)
      fireEvent.change(screen.getByRole('combobox', { name: 'Interface language' }), { target: { value: 'bn' } })
      expect(replace).toHaveBeenCalledWith('/exams/dtz-b1/mock/7', { locale: 'bn' })
      expect(screen.queryByRole('dialog')).toBeNull()
    })

    /** As many entries as the tab's history holds, the guard's own included. */
    const entries = (length: number) => vi.spyOn(history, 'length', 'get').mockReturnValue(length)

    test('Hören: Back while a recording plays asks; Leave goes back, however long the page before takes (#166)', async () => {
      entries(3)
      await playFirst()
      // Back goes to another document, which takes its time: nothing happens here meanwhile.
      const back = vi.spyOn(history, 'back').mockImplementation(() => {})
      window.dispatchEvent(new PopStateEvent('popstate', { state: null }))
      fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Leave' }))
      expect(back).toHaveBeenCalledTimes(1)
      await wait(10_000)
      expect(leavePage).not.toHaveBeenCalled()
    })

    test('Hören: where the page is the first of the tab, Leave after Back goes to the exam overview (#166)', async () => {
      entries(2)
      await playFirst()
      const back = vi.spyOn(history, 'back').mockImplementation(() => {})
      window.dispatchEvent(new PopStateEvent('popstate', { state: null }))
      fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Leave' }))
      expect(back).not.toHaveBeenCalled()
      expect(leavePage).toHaveBeenCalledWith('/en/exams/dtz-b1')
    })

    test('Hören: Leave by a change of language takes the entry that catches Back away first (#166)', async () => {
      await playFirst()
      const back = vi.spyOn(history, 'back').mockImplementation(() => {
        expect(replace).not.toHaveBeenCalled()
        window.dispatchEvent(new PopStateEvent('popstate', { state: null }))
      })
      fireEvent.change(screen.getByRole('combobox', { name: 'Interface language' }), { target: { value: 'bn' } })
      fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Leave' }))
      expect(back).toHaveBeenCalledTimes(1)
      expect(replace).toHaveBeenCalledWith('/exams/dtz-b1/mock/7', { locale: 'bn' })
      // Leaving, the page does not ask again for that Back.
      expect(screen.queryByRole('dialog')).toBeNull()
    })

    test('Hören: going to another address while a recording plays is not undone (#166)', async () => {
      await playFirst()
      const back = vi.spyOn(history, 'back').mockImplementation(() => {})
      const here = location.href
      try {
        // As a redirect of the router does.
        history.pushState(history.state, '', '/en/exams/dtz-b1/mock')
        cleanup()
        expect(back).not.toHaveBeenCalled()
      } finally {
        history.replaceState(null, '', here)
      }
    })

    test('Hören: the entry that catches Back goes when the recording stops here, also after the router replaced its state (#166)', async () => {
      await playFirst()
      const back = vi.spyOn(history, 'back').mockImplementation(() => {})
      // As `router.refresh()` does when Hören ends.
      history.replaceState({}, '')
      cleanup()
      // It goes once it is certain that nothing else on the page wants the guard (#178).
      await wait(0)
      expect(back).toHaveBeenCalledTimes(1)
    })

    test('Hören: a recording that ends while Back asks leaves no entry behind (#166)', async () => {
      await playFirst()
      const push = vi.spyOn(history, 'pushState')
      const back = vi.spyOn(history, 'back').mockImplementation(() => {})
      window.dispatchEvent(new PopStateEvent('popstate', { state: null }))
      expect(screen.getByRole('dialog')).toBeInTheDocument()
      fireEvent(document.querySelector('audio') as HTMLAudioElement, new Event('ended'))
      await wait(0)
      expect(screen.queryByRole('dialog')).toBeNull()
      expect(push).not.toHaveBeenCalled()
      // Back already took the entry away.
      expect(back).not.toHaveBeenCalled()
    })

    test('after Hören, the page forgets what it kept of it, also which recording played while away (#166)', async () => {
      localStorage.setItem('vashabid-mock-away-7', '31')
      localStorage.setItem('vashabid-mock-played-7', '[31]')
      show(lesen)
      await wait(0)
      expect(localStorage.getItem('vashabid-mock-away-7')).toBeNull()
      expect(localStorage.getItem('vashabid-mock-played-7')).toBeNull()

      localStorage.setItem('vashabid-mock-away-8', '31')
      render(<ForgetHoeren mock={8} />)
      expect(localStorage.getItem('vashabid-mock-away-8')).toBeNull()
    })

    test('Schreiben: task A and task B, and the choice is sent', async () => {
      show(schreiben)
      expect(screen.getByRole('region', { name: 'Task A' })).toHaveTextContent('Sie können nicht zum Kurs kommen.')
      fireEvent.click(screen.getByRole('button', { name: 'Write task B' }))
      await wait(0)
      expect(told).toEqual([{ answers: {}, choose: 52, section: 'schreiben' }])
      expect(refresh).toHaveBeenCalled()
      expect(screen.queryByRole('alert')).toBeNull()
    })

    test('Schreiben: a choice the server did not take is said, and the tasks can be chosen again', async () => {
      show({ ...schreiben, tasks: [{ ...schreiben.tasks[0], id: 99 }, schreiben.tasks[1]] })
      fireEvent.click(screen.getByRole('button', { name: 'Write task A' }))
      await wait(0)
      expect(screen.getByRole('alert')).toHaveTextContent('That did not work. Please try again.')
      expect(screen.getByRole('button', { name: 'Write task A' })).toBeEnabled()
    })

    test('in Bangla, the sections keep their German names', () => {
      show(schreiben, 'bn')
      expect(screen.getByRole('heading', { level: 1, name: 'Schreiben' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'টাস্ক A লিখুন' })).toBeInTheDocument()
      expect(screen.getByRole('timer')).toHaveAccessibleName('Schreiben-এ বাকি সময়')
    })
  })
})

/** The answer sheet beside the tasks (#261): another view of the same answers, only as an option. */
describe.each([['today', MockScreen], ['the new design', MockPlayer]] as const)('the answer sheet of a mock exam, %s', (_design, screenOfDesign) => {
  beforeEach(() => {
    Screen = screenOfDesign
  })
  const onSheet = () => screen.getByRole('switch', { name: 'Answer sheet' })
  const paper = () => screen.getByRole('region', { name: 'Antwortbogen' })
  const box = (number: number, letter: string) => within(within(paper()).getByRole('radiogroup', { name: `Frage ${number}` })).getByRole('radio', { name: letter })
  const sent = () => told.flatMap(({ answers }) => Object.entries(answers as Record<string, { answer: null | string }>).map(([item, { answer }]) => `${item}:${answer}`))

  test('its switch takes no tap before the page is ready', async () => {
    const container = document.body.appendChild(document.createElement('div'))
    const page = (
      <NextIntlClientProvider locale="en" messages={enMessages} timeZone="UTC">
        <Screen look="grey" offer={{ kind: 'unavailable' } as never} view={lesen} />
      </NextIntlClientProvider>
    )
    container.innerHTML = renderToString(page)
    expect(onSheet()).toBeDisabled()
    render(page, { container, hydrate: true })
    await act(async () => {})
    expect(onSheet()).toBeEnabled()
  })

  test('is not there until it is asked for', () => {
    show(lesen)
    expect(onSheet()).not.toBeChecked()
    expect(screen.queryByRole('region', { name: 'Antwortbogen' })).not.toBeInTheDocument()
  })

  test('has the items of the open section alone, with what is answered, in the look of the profile', () => {
    show(lesen)
    fireEvent.click(onSheet())
    expect(paper()).toHaveAttribute('data-look', 'grey')
    expect(within(paper()).getAllByRole('radiogroup').map((each) => each.getAttribute('aria-label'))).toEqual(['Frage 21'])
    expect(box(21, 'b')).toBeChecked()
    expect(within(paper()).queryByRole('button', { name: '2 Lesen' })).not.toBeInTheDocument()
  })

  test('a mark on the sheet is the answer of the task, saved as one is, and the other way round', async () => {
    show(lesen)
    fireEvent.click(onSheet())
    fireEvent.click(box(21, 'c'))
    await wait(5_000)
    expect(sent()).toContain('21:c')
    expect(screen.getByRole('radio', { name: /Im Flur/ })).toBeChecked()
    expect(told.at(-1)).toMatchObject({ section: 'lesen' })

    fireEvent.click(screen.getByRole('radio', { name: /Im Keller/ }))
    expect(box(21, 'a')).toBeChecked()
    fireEvent.click(box(21, 'a'))
    await wait(5_000)
    expect(sent().at(-1)).toBe('21:null')
    expect(screen.getByRole('radio', { name: /Im Keller/ })).not.toBeChecked()
  })

  test('on a narrow screen one of the two is shown, and both stay on the page', () => {
    show(hoeren)
    fireEvent.click(onSheet())
    const view = screen.getByRole('group', { name: 'View' })
    expect(within(view).getByRole('button', { name: 'Answer sheet' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(within(view).getByRole('button', { name: 'Tasks' }))
    expect(within(view).getByRole('button', { name: 'Tasks' })).toHaveAttribute('aria-pressed', 'true')
    expect(paper()).toBeInTheDocument()
    expect(screen.getAllByRole('radio', { name: /Morgen\./ })).toHaveLength(1)
    expect(screen.getByRole('region', { name: 'Recordings' })).toBeInTheDocument()
  })

  test('Schreiben has no sheet', () => {
    show(schreiben)
    expect(screen.queryByRole('switch', { name: 'Answer sheet' })).not.toBeInTheDocument()
  })
})
