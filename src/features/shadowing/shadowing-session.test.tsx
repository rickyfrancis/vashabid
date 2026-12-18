import { NextIntlClientProvider } from 'next-intl'
import { StrictMode } from 'react'
import { renderToString } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { SupportModeProvider } from '@/features/i18n/support-mode-provider'
import { act, fireEvent, render, screen, waitFor, within } from '@/test/render'
import bnMessages from '../../../messages/bn.json'
import enMessages from '../../../messages/en.json'
import { FakeAudio } from './test-support'
import type { ShadowingSentence, ShadowingSentences } from './types'

const actions = vi.hoisted(() => ({ keepShadowedSentence: vi.fn(), moreShadowingSentences: vi.fn(), rateShadowedSentence: vi.fn() }))
vi.mock('./shadowing-actions', () => actions)
vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => (
    <a href={String(href)} {...props}>
      {children}
    </a>
  ),
}))

const { ShadowingSession } = await import('./shadowing-session')

let audio: FakeAudio

const sentence = (id: number, germanSentence: string): ShadowingSentence => ({
  germanSentence,
  recordingCredit: { license: 'CC BY-NC 4.0', licenseUrl: null, speaker: `speaker ${id}`, speakerUrl: null },
  recordingUrl: `https://tatoeba.org/audio/download/${id}`,
  ref: `example-${id}`,
  translation: { bangla: null, english: `${germanSentence} (en)` },
})
const two: ShadowingSentences = { more: false, sentences: [sentence(1, 'Ich bin müde.'), sentence(2, 'Es regnet.')] }

function page({ initial = two, locale = 'en', signedIn = true }: { initial?: ShadowingSentences; locale?: 'bn' | 'en'; signedIn?: boolean } = {}) {
  return (
    <NextIntlClientProvider locale={locale} messages={locale === 'en' ? enMessages : bnMessages} timeZone="UTC">
      <SupportModeProvider initialMode={locale} persist={async () => {}}>
        <input aria-label="Some field" />
        <ShadowingSession initial={initial} signedIn={signedIn} />
      </SupportModeProvider>
    </NextIntlClientProvider>
  )
}

const open = (options?: Parameters<typeof page>[0]) => render(page(options))

const button = (name: RegExp | string) => screen.getByRole('button', { name })
const click = (name: RegExp | string) => fireEvent.click(button(name))
const press = (key: string, options: object = {}) => fireEvent.keyDown(document.activeElement ?? document.body, { key, ...options })
const said = () => screen.getByTestId('shadowing-status').textContent
/** The recording plays to its end: short, so the pause is. */
const recordingEnds = () => act(() => audio.end(0.01))

async function shadowOne() {
  recordingEnds()
  await waitFor(() => expect(said()).toMatch(/Step 3/))
  recordingEnds()
  await screen.findByRole('group', { name: 'How was it?' }).catch(() => screen.findByText('You have shadowed this sentence.'))
}

beforeEach(() => {
  vi.clearAllMocks()
  actions.keepShadowedSentence.mockResolvedValue({ record: 31 })
  actions.rateShadowedSentence.mockResolvedValue({ record: 31 })
  vi.stubGlobal(
    'Audio',
    vi.fn(function () {
      audio = new FakeAudio()
      return audio
    }),
  )
})
afterEach(() => vi.unstubAllGlobals())

describe('a shadowing session', () => {
  test('can be started as soon as the page can answer the click, and not before', () => {
    const sentByTheServer = document.createElement('div')
    sentByTheServer.innerHTML = renderToString(page())
    const sent = within(sentByTheServer).getByRole('button', { name: 'Start shadowing' })
    expect(sent).toBeDisabled()

    open()
    expect(screen.getByRole('button', { name: 'Start shadowing' })).toBeEnabled()
  })

  test('begins with a button, and takes a sentence through its four steps', async () => {
    open()
    expect(screen.queryByText('Ich bin müde.')).toBeNull()
    click('Start shadowing')

    expect(said()).toBe('Sentence 1 of 2. Step 1 of 4: Listen. Listen to the sentence.')
    expect(screen.getByText('Ich bin müde.')).toHaveAttribute('lang', 'de')
    expect(screen.getByText('speaker 1')).toBeInTheDocument()
    recordingEnds()
    expect(said()).toContain('Step 2 of 4: Repeat. Your turn: say the sentence.')
    await waitFor(() => expect(said()).toContain('Step 3 of 4: Speak along.'))

    recordingEnds()
    expect(said()).toContain('Step 4 of 4: Repeat from memory.')
    expect(screen.queryByText('Ich bin müde.')).toBeNull()
    expect(screen.getByText('The text is hidden: say the sentence from memory.')).toBeInTheDocument()

    // Finished: the text is back, and it waits for the learner.
    expect(await screen.findByText('Ich bin müde.')).toBeInTheDocument()
    expect(actions.keepShadowedSentence.mock.calls).toEqual([[{ rating: null, ref: 'example-1' }]])
    click('Next sentence')
    expect(said()).toContain('Sentence 2 of 2. Step 1 of 4')
  })

  test('is done entirely by keyboard, in a Bangla keyboard layout too', async () => {
    open()
    const start = button('Start shadowing')
    start.focus()
    fireEvent.click(start)
    const region = screen.getByRole('region', { name: 'Shadowing session' })
    expect(region).toHaveFocus()

    press('2')
    expect(button('0.85×')).toHaveAttribute('aria-pressed', 'true')
    expect(audio.playbackRate).toBe(0.85)
    press('ম', { code: 'Digit3' })
    expect(audio.playbackRate).toBe(0.75)
    press('1')
    press('l')
    expect(button('Loop')).toHaveAttribute('aria-pressed', 'true')
    press('ল', { code: 'KeyL' })
    expect(button('Loop')).toHaveAttribute('aria-pressed', 'false')
    press('r')
    expect(audio.plays).toHaveLength(2)
    press('t')
    expect(screen.getByText('Ich bin müde. (en)')).toBeInTheDocument()

    press('n')
    expect(said()).toContain('Step 1')
    recordingEnds()
    press('n')
    expect(said()).toContain('Step 3')
    press('s')
    expect(said()).toContain('Sentence 2 of 2. Step 1')
    expect(region).toHaveFocus()
    // The translation was asked for the sentence before.
    expect(screen.queryByText('Es regnet. (en)')).toBeNull()
  })

  test('has no shortcut while the learner types, holds a key down or uses one of the browser', () => {
    open()
    click('Start shadowing')
    const field = screen.getByRole('textbox', { name: 'Some field' })
    field.focus()
    press('s')
    expect(said()).toContain('Sentence 1')

    field.blur()
    press('s', { ctrlKey: true })
    press('s', { altKey: true })
    press('s', { metaKey: true })
    press('s', { repeat: true })
    expect(said()).toContain('Sentence 1')
    press('s')
    expect(said()).toContain('Sentence 2')
  })

  test('next is there but waits until the recording has played', () => {
    open()
    click('Start shadowing')
    expect(button('Next step')).toHaveAttribute('aria-disabled', 'true')
    recordingEnds()
    expect(button('Next step')).not.toHaveAttribute('aria-disabled', 'true')
  })

  test('a recording that fails is left out with a message', () => {
    open()
    click('Start shadowing')
    act(() => audio.fail())
    expect(screen.getByRole('alert')).toHaveTextContent('A recording could not be loaded, so its sentence was left out.')
    expect(said()).toContain('Sentence 2 of 2')
    act(() => audio.fail())
    expect(screen.getByRole('heading', { name: 'Session finished' })).toHaveFocus()
    expect(screen.getByText(/2 sentences were left out/)).toBeInTheDocument()
    expect(screen.getByText('You shadowed 0 of 2 sentences.')).toBeInTheDocument()
  })

  test('works without a microphone, and says so when the learner wants to record', async () => {
    open()
    click('Start shadowing')
    act(() => audio.end(60))
    press('m')
    expect(await screen.findByText(/No microphone is available here/)).toBeInTheDocument()
    expect(said()).toContain('Your turn')
  })
})

describe('what is kept', () => {
  test('is the rating the learner gives, in the record of the sentence', async () => {
    open()
    click('Start shadowing')
    await shadowOne()
    const rating = screen.getByRole('group', { name: 'How was it?' })
    fireEvent.click(within(rating).getByRole('button', { name: 'Hard' }))
    expect(within(rating).getByRole('button', { name: 'Hard' })).toHaveAttribute('aria-pressed', 'true')
    await waitFor(() => expect(actions.rateShadowedSentence.mock.calls).toEqual([[{ rating: 'hard', record: 31 }]]))
    expect(actions.keepShadowedSentence).toHaveBeenCalledTimes(1)
  })

  test('is tried again when it could not be saved', async () => {
    actions.keepShadowedSentence.mockResolvedValueOnce('error').mockRejectedValueOnce(new Error('offline'))
    open()
    click('Start shadowing')
    await shadowOne()
    expect(await screen.findByText('1 sentence could not be saved to your progress.')).toBeInTheDocument()
    click('Hard')
    await waitFor(() => expect(actions.keepShadowedSentence).toHaveBeenCalledTimes(2))
    click('Try again')
    expect(actions.keepShadowedSentence).toHaveBeenLastCalledWith({ rating: 'hard', ref: 'example-1' })
    await waitFor(() => expect(screen.queryByText(/could not be saved/)).toBeNull())
  })

  test('is nothing of a visitor: told before, and not asked for a rating', async () => {
    open({ signedIn: false })
    expect(screen.getByText(/Without an account/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login')
    click('Start shadowing')
    await shadowOne()
    expect(screen.queryByRole('group', { name: 'How was it?' })).toBeNull()
    expect(actions.keepShadowedSentence).not.toHaveBeenCalled()
  })

  test('asks a learner whose session has ended to sign in', async () => {
    actions.keepShadowedSentence.mockResolvedValue('visitor')
    open()
    click('Start shadowing')
    await shadowOne()
    expect(await screen.findByText(/Your session has ended/)).toBeInTheDocument()
    // In a tab of its own: what is not saved yet is on this page.
    expect(screen.getByRole('link', { name: /Sign in/ })).toHaveAttribute('target', '_blank')

    actions.keepShadowedSentence.mockResolvedValue({ record: 1 })
    click('Try again')
    await waitFor(() => expect(screen.queryByText(/Your session has ended/)).toBeNull())
  }, 10_000)
})

describe('after the last sentence', () => {
  async function finished(initial: ShadowingSentences) {
    const view = open({ initial })
    click('Start shadowing')
    await shadowOne()
    click('Finish')
    return view
  }
  const one = { more: true, sentences: [sentence(1, 'Ich bin müde.')] }

  test('the learner can go on with more', async () => {
    actions.moreShadowingSentences.mockResolvedValue({ more: false, sentences: [sentence(5, 'Na los!')] })
    await finished(one)
    expect(screen.getByText('You shadowed 1 of 1 sentence.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'See your progress' })).toHaveAttribute('href', '/progress')

    click('Shadow more sentences')
    expect(await screen.findByText('Na los!')).toBeInTheDocument()
    expect(actions.moreShadowingSentences).toHaveBeenCalledWith(['example-1'])
    expect(audio.plays.at(-1)?.src).toBe('https://tatoeba.org/audio/download/5')
    expect(screen.getByRole('region', { name: 'Shadowing session' })).toHaveFocus()

    press('s')
    expect(screen.getByText('There are no more recorded sentences for you right now.')).toBeInTheDocument()
  })

  describe('and leaves before more have arrived', () => {
    const more = { more: false, sentences: [sentence(5, 'Na los!')] }

    /** At the summary, with more asked for; returns the server's late answer. */
    async function askedForMore() {
      let answer: (next: ShadowingSentences) => void = () => {}
      actions.moreShadowingSentences.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)))
      const view = await finished(one)
      click('Shadow more sentences')
      return { answer: () => act(async () => answer(more)), plays: audio.plays.length, view }
    }

    test('for another page: they start nothing there', async () => {
      const { answer, plays, view } = await askedForMore()
      view.unmount()
      await answer()
      expect(audio.plays).toHaveLength(plays)
    })

    test('and comes back to the page as it was: they start nothing by themselves, but can be asked for again', async () => {
      const { answer, plays } = await askedForMore()
      fireEvent(window, new Event('pagehide'))
      fireEvent(window, new Event('pageshow'))
      await answer()
      expect(audio.plays).toHaveLength(plays)

      actions.moreShadowingSentences.mockResolvedValueOnce(more)
      click('Shadow more sentences')
      expect(await screen.findByText('Na los!')).toBeInTheDocument()
      expect(actions.moreShadowingSentences).toHaveBeenLastCalledWith(['example-1'])
      expect(audio.plays).toHaveLength(plays + 1)
    })
  })

  test('works when React runs its effects twice, as in development', async () => {
    actions.moreShadowingSentences.mockResolvedValue({ more: false, sentences: [sentence(5, 'Na los!')] })
    render(<StrictMode>{page({ initial: one })}</StrictMode>)
    click('Start shadowing')
    press('s')
    click('Shadow more sentences')
    expect(await screen.findByText('Na los!')).toBeInTheDocument()
    expect(audio.plays.at(-1)?.src).toBe('https://tatoeba.org/audio/download/5')
  })

  test('hears when more could not be loaded because the session has ended, and can sign in in a new tab and try again', async () => {
    actions.moreShadowingSentences.mockRejectedValue(new Error('session-ended'))
    await finished(one)
    click('Shadow more sentences')
    expect(await screen.findByText('You are not signed in any more. Sign in again in another tab, then load more sentences here.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /^Sign in/ })).toHaveAttribute('target', '_blank')
    expect(button('Shadow more sentences')).toBeEnabled()
  })

  test('hears when more could not be loaded, and can try again', async () => {
    actions.moreShadowingSentences.mockResolvedValue(null)
    await finished(one)
    click('Shadow more sentences')
    expect(await screen.findByText('More sentences could not be loaded. Try again.')).toBeInTheDocument()
    expect(button('Shadow more sentences')).toBeEnabled()
  })
})

test('speaks Bangla, with the English translation marked as standing in', () => {
  open({ locale: 'bn' })
  click('শ্যাডোয়িং শুরু করুন')
  expect(said()).toBe('২টির মধ্যে ১ নম্বর বাক্য। ৪টির মধ্যে ১ নম্বর ধাপ: শুনুন। বাক্যটি শুনুন।')
  press('t')
  expect(screen.getByText('Ich bin müde. (en)')).toHaveAttribute('lang', 'en')
  expect(screen.getByText(bnMessages.LearnerSupport.fallbackNotice)).toBeInTheDocument()
})
