import { NextIntlClientProvider } from 'next-intl'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import type { StudyLetter, StudySentence } from '@/features/exam/study-types'
import { act, fireEvent, render, screen } from '@/test/render'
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
      <SentenceAudioButton id={id} />
    </span>
  )
}

/** As the study letter page places the parts: the button above the letter, one beside every sentence. */
function Page({ letter }: { letter: StudyLetter }) {
  return (
    <StudyAudio letter={letter}>
      <ReadLetterButton />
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
let reducedMotion: boolean

const player = () => document.querySelector('audio')!
const click = (element: HTMLElement) => act(async () => void fireEvent.click(element))
const ended = () => act(async () => void fireEvent.ended(player()))
const listen = (id: string) => click(screen.getByTestId(id).querySelector('button')!)
const read = () => click(screen.getByRole('button', { name: 'Read the letter' }))
const beingRead = () => [...document.querySelectorAll('[data-reading]')].map((element) => element.getAttribute('data-testid'))
const sound = (id: string) => `/en/exam/practise/writing/study/heizung/audio/${id}`

beforeEach(() => {
  played = []
  scrolled = []
  reducedMotion = false
  pause = vi.fn<() => void>()
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(async function (this: HTMLMediaElement) {
    played.push(this.getAttribute('src')!)
  })
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(pause)
  window.matchMedia = ((query: string) => ({ matches: reducedMotion && query.includes('reduce') })) as unknown as typeof window.matchMedia
  Element.prototype.scrollIntoView = function (this: Element) {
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
    await click(screen.getByRole('button', { name: 'Stop' }))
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

  test('scrolls the sentence being read into view, but not with reduced motion', async () => {
    const page = show()
    await read()
    await ended()
    expect(scrolled).toEqual(['greeting', 'opening-1'])
    page.unmount()

    scrolled = []
    reducedMotion = true
    show()
    await read()
    await ended()
    expect(scrolled).toEqual([])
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

  test('says when a recording cannot be played, and stops', async () => {
    show()
    await read()
    await act(async () => void fireEvent.error(player()))
    expect(screen.getByRole('alert').textContent).toBe('The audio could not be played. Try again.')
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

    loaded('https://example.org/en/exam/practise/writing/study/heizung')
    show().unmount()
    expect(reload).not.toHaveBeenCalled()

    loaded('https://example.org/en/exam/practise/writing/study')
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
})
