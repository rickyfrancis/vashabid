import { NextIntlClientProvider } from 'next-intl'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import type { StudyLetter, StudySentence } from '@/features/exam/study-types'
import { act, fireEvent, render, screen, within } from '@/test/render'
import bnMessages from '../../../../messages/bn.json'
import enMessages from '../../../../messages/en.json'
import { ReadLetterButton, SentenceAudioButton, StudyAudio, useReadingMark } from './study-audio'

const sentence = (id: string, audio = true): StudySentence => ({ audio: audio ? `${id}.mp3` : undefined, bangla: 'x', english: 'x', german: `Satz ${id}.`, id })

const letterWith = (silent: string[] = []): StudyLetter => {
  const of = (id: string) => sentence(id, !silent.includes(id) && !silent.includes('all'))
  return {
    closing: [of('closing-1')],
    greeting: of('greeting'),
    key: 'heizung',
    opening: [of('opening-1')],
    sections: [1, 2].map((point) => ({ a2: [of(`p${point}-a2-1`)], point, sentences: [of(`p${point}-1`)] })),
    signOff: of('sign-off'),
  } as unknown as StudyLetter
}

/** The order "Read the letter" reads in. */
const LETTER = ['greeting', 'opening-1', 'p1-1', 'p2-1', 'closing-1', 'sign-off']

function Line({ sentence: { german, id } }: { sentence: StudySentence }) {
  return (
    <span data-testid={id} {...useReadingMark(id)}>
      {german}
      <SentenceAudioButton describedBy={id === 'p1-a2-1' ? 'a2-text' : undefined} id={id} />
    </span>
  )
}

/** As the study letter page places the parts: the button above the letter, one beside every sentence. */
function Page({ letter }: { letter: StudyLetter }) {
  return (
    <StudyAudio letter={letter}>
      <div data-testid="tools">
        <ReadLetterButton />
      </div>
      {[letter.greeting, ...letter.opening, ...letter.sections.flatMap((section) => [...section.sentences, ...section.a2]), ...letter.closing, letter.signOff].map((each) => (
        <Line key={each.id} sentence={each} />
      ))}
    </StudyAudio>
  )
}

const show = (letter = letterWith(), locale: 'bn' | 'en' = 'en') =>
  render(
    <NextIntlClientProvider locale={locale} messages={locale === 'en' ? enMessages : bnMessages} timeZone="UTC">
      <Page letter={letter} />
    </NextIntlClientProvider>,
  )

/** The addresses played, in order. */
let played: string[]
let pause: ReturnType<typeof vi.fn<() => void>>
let scrolled: string[]
let behaviours: unknown[]
let nodes: Element[]
let reducedMotion: boolean

const player = () => document.querySelector('audio')!
const click = (element: HTMLElement) => act(async () => void fireEvent.click(element))
const ended = () => act(async () => void fireEvent.ended(player()))
const listen = (id: string) => click(screen.getByTestId(id).querySelector('button')!)
const read = () => click(screen.getByRole('button', { name: 'Read the letter' }))
const beingRead = () => [...document.querySelectorAll('[data-reading]')].map((element) => element.getAttribute('data-testid'))
const sound = (id: string) => `/en/exams/dtz-b1/practise/learning/writing/letters/heizung/audio/${id}`

beforeEach(() => {
  played = []
  scrolled = []
  behaviours = []
  nodes = []
  reducedMotion = false
  pause = vi.fn<() => void>()
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(async function (this: HTMLMediaElement) {
    played.push(this.getAttribute('src')!)
  })
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(pause)
  window.matchMedia = ((query: string) => ({ matches: reducedMotion && query.includes('reduce') })) as unknown as typeof window.matchMedia
  Element.prototype.scrollIntoView = function (this: Element, options?: boolean | ScrollIntoViewOptions) {
    nodes.push(this)
    behaviours.push((options as ScrollIntoViewOptions)?.behavior)
    scrolled.push(this.getAttribute('data-testid')!)
  }
})
afterEach(() => void vi.restoreAllMocks())

describe('listening to a study letter (#197)', () => {
  test('every sentence has a button that plays it, A2 too, on the one audio element', async () => {
    show()
    expect(screen.getAllByRole('button', { name: 'Listen to this sentence' })).toHaveLength(8)
    await listen('p1-1')
    await listen('p1-a2-1')
    expect(played).toEqual([sound('p1-1'), sound('p1-a2-1')])
    expect(document.querySelectorAll('audio')).toHaveLength(1)
    // One sentence is not the letter: nothing is marked as being read, and nothing follows it.
    expect(beingRead()).toEqual([])
    await ended()
    expect(played).toHaveLength(2)
  })

  test('reads the letter from greeting to sign-off, without the A2 sentences, marking the sentence being read', async () => {
    show()
    await read()
    for (const id of LETTER) {
      expect(beingRead()).toEqual([id])
      expect(played.at(-1)).toBe(sound(id))
      await ended()
    }
    expect(played).toEqual(LETTER.map(sound))
    expect(beingRead()).toEqual([])
    expect(screen.getByRole('button', { name: 'Read the letter' })).toBeDefined()
  })

  test('stops reading with the stop button, with Escape, and when a single sentence is asked for', async () => {
    show()
    await read()
    pause.mockClear()
    await click(within(screen.getByTestId('tools')).getByRole('button', { name: 'Stop' }))
    expect(pause).toHaveBeenCalled()
    expect(beingRead()).toEqual([])

    await read()
    pause.mockClear()
    await act(async () => void fireEvent.keyDown(document.body, { key: 'Escape' }))
    expect(pause).toHaveBeenCalled()
    expect(beingRead()).toEqual([])
    await ended()
    expect(played).toHaveLength(2)

    await read()
    await listen('closing-1')
    expect(beingRead()).toEqual([])
    await ended()
    expect(played.at(-1)).toBe(sound('closing-1'))
  })

  test('leaves Escape to an open dialog', async () => {
    show()
    const dialog = document.body.appendChild(document.createElement('dialog'))
    await read()
    await act(async () => void fireEvent.keyDown(dialog, { key: 'Escape' }))
    expect(beingRead()).toEqual(['greeting'])
    dialog.remove()
  })

  test('scrolls the sentence being read into view, smoothly, and at once with reduced motion', async () => {
    const page = show()
    await read()
    await ended()
    expect(scrolled).toEqual(['greeting', 'opening-1'])
    expect(behaviours).toEqual(['smooth', 'smooth'])
    page.unmount()

    scrolled = []
    behaviours = []
    reducedMotion = true
    show()
    await read()
    await ended()
    // Following the voice is not motion the learner can do without: it only jumps.
    expect(scrolled).toEqual(['greeting', 'opening-1'])
    expect(behaviours).toEqual(['auto', 'auto'])
  })

  test('stops when the page is left', async () => {
    const page = show()
    await read()
    pause.mockClear()
    page.unmount()
    expect(pause).toHaveBeenCalled()
  })

  test('a sentence without a recording has no button, and the letter is read past it', async () => {
    show(letterWith(['opening-1', 'p2-a2-1']))
    expect(screen.getAllByRole('button', { name: 'Listen to this sentence' })).toHaveLength(6)
    expect(screen.getByTestId('opening-1').querySelector('button')).toBeNull()
    await read()
    await ended()
    expect(beingRead()).toEqual(['p1-1'])
  })

  test('a letter without any recording shows nothing to play', () => {
    show(letterWith(['all']))
    expect(screen.queryByRole('button')).toBeNull()
    expect(document.querySelector('audio')).toBeNull()
  })

  test('says when a recording cannot be played, beside "Read the letter" where the learner looks, and stops', async () => {
    show()
    await read()
    await act(async () => void fireEvent.error(player()))
    expect(screen.getByRole('alert').textContent).toBe('The audio could not be played. Try again.')
    expect(within(screen.getByTestId('tools')).getByRole('alert')).toBe(screen.getByRole('alert'))
    expect(beingRead()).toEqual([])

    vi.mocked(HTMLMediaElement.prototype.play).mockRejectedValueOnce(new DOMException('no', 'NotAllowedError'))
    await listen('greeting')
    expect(screen.getByRole('alert')).toBeDefined()
    await listen('greeting')
    expect(screen.queryByRole('alert')).toBeNull()
  })

  test('has its buttons in Bangla in the Bangla interface', () => {
    show(letterWith(), 'bn')
    expect(screen.getByRole('button', { name: 'চিঠিটি পড়ে শোনান' })).toBeDefined()
    expect(screen.getAllByRole('button', { name: 'এই বাক্যটি শুনুন' })).toHaveLength(8)
  })

  test('loads the page again when it was reached from one that may not play the site’s audio (#146)', () => {
    const reload = vi.fn<() => void>()
    vi.spyOn(window, 'location', 'get').mockReturnValue({ ...window.location, reload })
    const loaded = (name: string) => vi.spyOn(performance, 'getEntriesByType').mockReturnValue([{ name }] as never)

    loaded('https://example.org/en/exams/dtz-b1/practise/learning/writing/letters/heizung')
    show().unmount()
    expect(reload).not.toHaveBeenCalled()

    loaded('https://example.org/en/exams/dtz-b1/practise/learning/writing')
    show(letterWith(['all'])).unmount()
    expect(reload).not.toHaveBeenCalled()
    // Offline the page can't be loaded again, and reading it goes on.
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    show().unmount()
    expect(reload).not.toHaveBeenCalled()
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true)
    show().unmount()
    expect(reload).toHaveBeenCalledTimes(1)
  })

  test('brings the notice of a failure into view, wherever on the page the learner was', async () => {
    show()
    await listen('p1-1')
    nodes = []
    await act(async () => void fireEvent.error(player()))
    const notice = screen.getByRole('alert')
    expect(nodes.some((node) => node === notice || node.contains(notice))).toBe(true)
  })

  test('a letter where only the A2 sentences are recorded still has a place for the notice', async () => {
    show(letterWith(['greeting', 'opening-1', 'p1-1', 'p2-1', 'closing-1', 'sign-off']))
    expect(screen.queryByRole('button', { name: 'Read the letter' })).toBeNull()
    await listen('p1-a2-1')
    await act(async () => void fireEvent.error(player()))
    expect(within(screen.getByTestId('tools')).getByRole('alert')).toBeDefined()
  })

  test('the button of the sentence that plays stops it, by touch too, and says so', async () => {
    show()
    await listen('p1-1')
    const button = screen.getByTestId('p1-1').querySelector('button')!
    expect(button.getAttribute('aria-label')).toBe('Stop')
    expect(button.querySelector('svg')).not.toBeNull()
    pause.mockClear()
    await click(button)
    expect(pause).toHaveBeenCalled()
    expect(button.getAttribute('aria-label')).toBe('Listen to this sentence')
    expect(played).toEqual([sound('p1-1')])
    // The others did not change while it played.
    await listen('p1-1')
    expect(screen.getAllByRole('button', { name: 'Listen to this sentence' })).toHaveLength(7)
  })

  test('a recording that fails after another sentence was asked for does not stop that one', async () => {
    show()
    let reject = (_: Error) => {}
    vi.mocked(HTMLMediaElement.prototype.play).mockImplementationOnce(() => new Promise<void>((_, no) => (reject = no)))
    await listen('greeting')
    await listen('p1-1')
    await act(async () => reject(new DOMException('late', 'NotSupportedError')))
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByTestId('p1-1').querySelector('button')!.getAttribute('aria-label')).toBe('Stop')
  })

  test('a pause from outside, as by a headset or a call, ends the reading, also while the clip is still loading; the end of a clip does not', async () => {
    show()
    await read()
    const element = player()
    Object.defineProperty(element, 'ended', { configurable: true, value: true })
    await act(async () => void fireEvent.pause(element))
    expect(beingRead()).toEqual(['greeting'])

    Object.defineProperty(element, 'ended', { configurable: true, value: false })
    Object.defineProperty(element, 'readyState', { configurable: true, value: 0 })
    await act(async () => void fireEvent.pause(element))
    expect(beingRead()).toEqual([])
    expect(screen.getByRole('button', { name: 'Read the letter' })).toBeDefined()
  })

  test('what a media key starts again after such a pause is stopped: nothing plays unmarked and without a Stop button', async () => {
    show()
    await read()
    await act(async () => void fireEvent.pause(player()))
    pause.mockClear()
    await act(async () => void fireEvent.play(player()))
    expect(pause).toHaveBeenCalled()
    expect(beingRead()).toEqual([])

    // Asked for by a button, playing is as it was.
    await listen('greeting')
    pause.mockClear()
    await act(async () => void fireEvent.play(player()))
    expect(pause).not.toHaveBeenCalled()
  })

  test('marks the sentence being read for assistive technology, and not a sentence played alone', async () => {
    show()
    await read()
    expect(screen.getByTestId('greeting').getAttribute('aria-current')).toBe('true')
    expect(screen.getByTestId('opening-1').getAttribute('aria-current')).toBeNull()
    await ended()
    expect(screen.getByTestId('greeting').getAttribute('aria-current')).toBeNull()
  })

  test('does not load the page again when it was loaded at this very address', () => {
    const reload = vi.fn<() => void>()
    vi.spyOn(window, 'location', 'get').mockReturnValue({ ...window.location, pathname: '/en/exams/dtz-b1/practise/learning/writing/letters/beispiel%2Dheizung', reload })
    vi.spyOn(performance, 'getEntriesByType').mockReturnValue([{ name: 'https://example.org/en/exams/dtz-b1/practise/learning/writing/letters/beispiel%2Dheizung' }] as never)
    show().unmount()
    expect(reload).not.toHaveBeenCalled()
  })
})
