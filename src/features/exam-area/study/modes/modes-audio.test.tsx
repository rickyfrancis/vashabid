import { NextIntlClientProvider } from 'next-intl'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import type { StudyLetter, StudySentence } from '@/features/exam/study-types'
import { act, fireEvent, render, screen } from '@/test/render'
import enMessages from '../../../../../messages/en.json'
import { fixtureLetters, fixtureStudySource } from '../fixture'
import { LetterReader } from '../letter-reader'
import { ReadLetterButton, StudyAudio } from '../study-audio'

vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => <a href={String(href)} {...props}>{children}</a>,
}))
vi.mock('../study-actions', () => ({ practisePhrase: vi.fn(async () => 'due'), setStudied: vi.fn(async () => 'studied') }))

/** The fixture letter with a recording on every sentence. */
const spoken = (): StudyLetter => {
  const withAudio = (sentence: StudySentence): StudySentence => ({ ...sentence, audio: `${sentence.id}.mp3` })
  const [heating] = fixtureLetters
  return {
    ...heating,
    closing: heating.closing.map(withAudio),
    greeting: withAudio(heating.greeting),
    opening: heating.opening.map(withAudio),
    sections: heating.sections.map((section) => ({ ...section, a2: section.a2.map(withAudio), sentences: section.sentences.map(withAudio) })),
    signOff: withAudio(heating.signOff),
  }
}

const click = (element: HTMLElement) => act(async () => { fireEvent.click(element) })
const mode = (name: string) => click(screen.getByRole('radio', { name }))
const marked = () => document.querySelectorAll('[data-reading]').length

let pause: ReturnType<typeof vi.fn<() => void>>
beforeEach(() => {
  pause = vi.fn<() => void>()
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(async () => {})
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(pause)
  window.matchMedia = (() => ({ matches: false })) as unknown as typeof window.matchMedia
  Element.prototype.scrollIntoView = () => {}
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
})
afterEach(() => void vi.restoreAllMocks())

const show = async () => {
  const source = fixtureStudySource([spoken()])
  const view = (await source.letterView('heizung'))!
  return render(
    <NextIntlClientProvider locale="en" messages={enMessages} timeZone="UTC">
      <StudyAudio letter={view.letter}>
        <LetterReader account={7} letters={await source.letters()} studied={false} tools={<ReadLetterButton />} view={view} />
      </StudyAudio>
    </NextIntlClientProvider>,
  )
}

describe('the audio of a study letter and the modes (#196 with #197)', () => {
  test('reading the letter stops when the mode leaves Read, and its control is not left behind', async () => {
    await show()
    await click(screen.getByRole('button', { name: 'Read the letter' }))
    expect(screen.getAllByRole('button', { name: 'Stop' }).length).toBeGreaterThan(0)
    expect(marked()).toBe(1)
    pause.mockClear()

    await mode('Variants')
    expect(pause).toHaveBeenCalled()
    expect(marked()).toBe(0)

    await mode('Read')
    expect(screen.getByRole('button', { name: 'Read the letter' })).toBeVisible()
    expect(marked()).toBe(0)
  })

  test('a media key after leaving Read cannot start the sound again', async () => {
    await show()
    await click(screen.getByRole('button', { name: 'Read the letter' }))
    await mode('Assemble')
    pause.mockClear()
    // A headset or the lock screen sends "play" to the audio element: nobody here asked for it.
    await act(async () => { fireEvent.play(document.querySelector('audio')!) })
    expect(pause).toHaveBeenCalled()
    expect(marked()).toBe(0)
  })

  test('one sentence that plays stops too', async () => {
    await show()
    await click(screen.getAllByRole('button', { name: 'Listen to this sentence' })[0])
    pause.mockClear()
    await mode('Write')
    expect(pause).toHaveBeenCalled()
  })

  test('no sentence button, read control or reading mark shows in the other modes', async () => {
    await show()
    for (const name of ['Variants', 'Assemble', 'Write']) {
      await mode(name)
      expect(screen.queryAllByRole('button', { name: 'Listen to this sentence' }), name).toHaveLength(0)
      expect(screen.queryByRole('button', { name: 'Read the letter' }), name).toBeNull()
      expect(marked(), name).toBe(0)
    }
  })
})
