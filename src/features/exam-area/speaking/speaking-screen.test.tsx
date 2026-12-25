import { NextIntlClientProvider } from 'next-intl'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

import { SESSION_ENDED } from '@/lib/private-installation/session-ended'
import { describeBothDesigns, inDesign, isPlayer } from '@/test/designs'
import { act, fireEvent, render, screen, within } from '@/test/render'
import bnMessages from '../../../../messages/bn.json'
import enMessages from '../../../../messages/en.json'
import type { SpeakingPart } from './run'
import { SpeakingScreen } from './speaking-screen'
import type { SpeakingTaskView } from './types'

const { actions } = vi.hoisted(() => ({ actions: { finishSpeakingTask: vi.fn(), showPossibleAnswers: vi.fn() } }))
vi.mock('./actions', () => actions)
vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => (
    <a href={String(href)} {...props}>
      {children}
    </a>
  ),
}))

const examiner = { '1A': ['Stellen Sie sich bitte vor.'], '1B': ['Was gefällt Ihnen daran?'], '2A': ['Was sehen Sie?'], '2B': ['Wo kaufen Sie ein?'], '3': ['Machen Sie einen Plan.'] }
const tasks: Record<SpeakingPart, SpeakingTaskView> = {
  'sprechen-1': { examiner, id: 11, part: 'sprechen-1', photo: null, points: ['Name', 'Wohnort'], situation: null, topic: 'person' },
  'sprechen-2': {
    examiner, id: 12, part: 'sprechen-2', points: [], situation: null, topic: 'einkaufen',
    photo: { alt: 'Ein Marktstand.', credit: { attribution: 'Jemand', licenseName: 'CC0 1.0', licenseUrl: null, sourceUrl: null }, height: 300, src: '/api/media/file/markt.png', width: 400 },
  },
  'sprechen-3': { examiner, id: 13, part: 'sprechen-3', photo: null, points: ['Wann?', 'Wer hilft?'], situation: 'Sie planen ein Fest.', topic: 'wohnen' },
}

function show(part: SpeakingPart = 'sprechen-1', locale: 'bn' | 'en' = 'en', nextTaskId: null | number = 21) {
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === 'en' ? enMessages : bnMessages} timeZone="UTC">
      {inDesign(<SpeakingScreen nextTaskId={nextTaskId} task={tasks[part]} />)}
    </NextIntlClientProvider>,
  )
}
/** Two people at one device don't tap twice within half a second; what comes of it when they do has its own test. */
const press = (name: string) => {
  act(() => void vi.advanceTimersByTime(500))
  fireEvent.click(screen.getByRole('button', { name }))
}
const settle = () => act(async () => void (await vi.advanceTimersByTimeAsync(0)))
const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms))
const scrolledTo: Element[] = []
const clock = () => screen.getByRole('timer').textContent

beforeEach(() => {
  scrolledTo.length = 0
  Element.prototype.scrollIntoView = function () {
    scrolledTo.push(this)
  }
  vi.useFakeTimers({ now: new Date('2026-06-01T10:00:00Z') })
  actions.finishSpeakingTask.mockReset().mockResolvedValue(true)
  actions.showPossibleAnswers.mockReset().mockResolvedValue(['Ich heiße Elif.'])
})
afterEach(() => void vi.useRealTimers())

describeBothDesigns('speaking practice for two (#136)', () => {
  test('Teil 1 and 2 can be practised alone too, on a page that loads its own leave to record (#149)', () => {
    for (const part of ['sprechen-1', 'sprechen-2'] as const) {
      const { unmount } = show(part)
      const link = screen.getByRole('link', { name: 'Practise alone with recordings' })
      expect(link).toHaveAttribute('href', `/en/exams/dtz-b1/practise/speaking/${tasks[part].id}/record`)
      unmount()
    }
    show('sprechen-3')
    expect(screen.queryByRole('link', { name: 'Practise alone with recordings' })).toBeNull()
  })

  test('Teil 3 can be practised with an AI partner instead, on the page that may record (#155)', () => {
    show('sprechen-3')
    expect(screen.getByRole('link', { name: 'Practise with an AI partner' })).toHaveAttribute('href', `/en/exams/dtz-b1/practise/speaking/${tasks['sprechen-3'].id}/record`)
  })

  test('two people choose who is A and B, and each step says who speaks, who examines, what and how long', () => {
    show()
    fireEvent.change(screen.getByLabelText('Name of A'), { target: { value: 'Mina' } })
    fireEvent.change(screen.getByLabelText('Name of B'), { target: { value: 'Omar' } })
    press('Swap A and B')
    press('Begin')

    expect(screen.getByText('Step 1 of 4')).toBeVisible()
    expect(screen.getByRole('heading', { name: 'Omar speaks' })).toBeVisible()
    expect(screen.getByText('Mina is the examiner and reads aloud:')).toBeVisible()
    expect(screen.getByText('Stellen Sie sich bitte vor.').closest('[lang=de]')).not.toBeNull()
    expect(screen.getByText(/^Introduce yourself\./)).toBeVisible()
    expect(within(screen.getByRole('region', { name: 'Task sheet' })).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['Name', 'Wohnort'])
    expect(clock()).toBe('1:00')

    press('Next')
    expect(screen.getByText('Was gefällt Ihnen daran?')).toBeVisible()
    press('Next')
    expect(screen.getByRole('heading', { name: 'Mina speaks' })).toBeVisible()
    expect(screen.getByText('Omar is the examiner and reads aloud:')).toBeVisible()
  })

  test('without names they are A and B', () => {
    show()
    press('Begin')
    expect(screen.getByRole('heading', { name: 'A speaks' })).toBeVisible()
  })

  test('part 2 shows the photo with its credit, part 3 the situation and one conversation', () => {
    show('sprechen-2').unmount()
    const photo = show('sprechen-2')
    press('Begin')
    expect(screen.getByRole('img', { name: 'Ein Marktstand.' })).toBeVisible()
    expect(screen.getByText(/CC0 1\.0/)).toBeVisible()
    photo.unmount()

    show('sprechen-3')
    press('Begin')
    expect(screen.getByRole('heading', { name: 'A and B talk with each other' })).toBeVisible()
    expect(screen.getByText('Sie planen ein Fest.')).toBeVisible()
    expect(clock()).toBe('6:00')
  })

  test('the time runs from when it is started, stops in a pause, and says when it is over', () => {
    show()
    press('Begin')
    wait(5_000)
    expect(clock()).toBe('1:00')

    press('Start the time')
    wait(15_000)
    expect(clock()).toBe('0:45')
    press('Pause')
    wait(60_000)
    expect(clock()).toBe('0:45')
    press('Go on')
    wait(45_000)
    expect(clock()).toBe('0:00')
    expect(screen.getByRole('status')).toHaveTextContent('Time is up.')
    // Nobody is cut off: the step stays until they go on.
    expect(screen.getByText('Step 1 of 4')).toBeVisible()
  })

  test('a phone that was locked shows the right time when it is looked at again', () => {
    show()
    press('Begin')
    press('Start the time')
    // No timer fired while it was locked.
    vi.setSystemTime(Date.now() + 40_000)
    act(() => void document.dispatchEvent(new Event('visibilitychange')))
    expect(clock()).toBe('0:20')
  })

  test('one can go back a step', () => {
    show()
    press('Begin')
    press('Next')
    press('Back')
    expect(screen.getByText('Step 1 of 4')).toBeVisible()
  })

  /** The heading that has the focus, in view: what a screen reader says, and what both see. */
  const arrivedAt = () => {
    const heading = document.activeElement as HTMLElement
    expect(scrolledTo.some((element) => element.contains(heading))).toBe(true)
    return heading
  }

  test('each new step is in view and has the focus, so that a screen reader says it', async () => {
    show()
    expect(document.body).toHaveFocus()
    press('Begin')
    expect(arrivedAt()).toBe(screen.getByRole('heading', { name: 'A speaks' }))
    expect(arrivedAt()).toHaveAccessibleDescription('Step 1 of 4')
    scrolledTo.length = 0
    press('Next')
    expect(arrivedAt()).toHaveAccessibleDescription('Step 2 of 4')
    scrolledTo.length = 0
    press('Back')
    expect(arrivedAt()).toHaveAccessibleDescription('Step 1 of 4')

    scrolledTo.length = 0
    press('Show possible answers')
    await settle()
    expect(arrivedAt()).toBe(screen.getByRole('heading', { name: 'Possible answers' }))
    press('Hide possible answers')
    expect(screen.getByRole('button', { name: 'Show possible answers' })).toHaveFocus()

    press('Next')
    press('Next')
    press('Next')
    scrolledTo.length = 0
    press('Finish')
    await settle()
    expect(arrivedAt()).toBe(screen.getByRole('heading', { name: 'Done!' }))
    scrolledTo.length = 0
    press('Again, with A and B swapped')
    expect(arrivedAt()).toBe(screen.getByRole('heading', { name: 'Who is A, and who is B?' }))
  })

  test('that the time is up stands with the buttons, which are always in view', () => {
    show()
    press('Begin')
    press('Start the time')
    wait(60_000)
    const said = screen.getByRole('status')
    expect(said).toHaveTextContent('Time is up.')
    expect(said.closest('.sticky, .ds-pl-answerbar')).toContainElement(screen.getByRole('button', { name: 'Next' }))
  })

  test('a step is brought into view again once the browser has settled, and then left alone', () => {
    show()
    press('Begin')
    press('Next')
    const arrived = screen.getByRole('heading', { name: 'A speaks' }).parentElement
    scrolledTo.length = 0
    wait(100)
    expect(scrolledTo.length).toBeGreaterThan(0)
    expect(scrolledTo.every((element) => element === arrived)).toBe(true)
    scrolledTo.length = 0
    wait(2000)
    expect(scrolledTo).toEqual([])
  })

  test('the finished screen takes no tap in its first half second either', async () => {
    show()
    for (const name of ['Begin', 'Next', 'Next', 'Next', 'Finish']) press(name)
    await settle()
    const ways = () => [
      screen.getByRole('link', { name: 'Next task' }),
      screen.getByRole('button', { name: 'Again, with A and B swapped' }),
      screen.getByRole('button', { name: 'Back' }),
      screen.getByRole('link', { name: 'Back to Practise' }),
    ]
    // It can be heard and waited for, not only noticed.
    for (const way of ways()) expect(way).toHaveAttribute('aria-disabled', 'true')
    const again = screen.getByRole('button', { name: 'Again, with A and B swapped' })
    fireEvent.click(again)
    // A link that is not followed says so by preventing the browser's own way.
    expect(fireEvent.click(screen.getByRole('link', { name: 'Back to Practise' }))).toBe(false)
    expect(screen.getByRole('heading', { name: 'Done!' })).toBeVisible()
    wait(500)
    for (const way of ways()) expect(way).not.toHaveAttribute('aria-disabled', 'true')
    press('Again, with A and B swapped')
    expect(screen.getByRole('heading', { name: 'Who is A, and who is B?' })).toBeVisible()
  })

  test('a double tap goes one step on, and never finishes the task', async () => {
    show()
    press('Begin')
    press('Next')
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(screen.getByText('Step 2 of 4')).toBeVisible()
    press('Next')
    press('Next')
    fireEvent.click(screen.getByRole('button', { name: 'Finish' }))
    await settle()
    expect(screen.getByText('Step 4 of 4')).toBeVisible()
    expect(actions.finishSpeakingTask).not.toHaveBeenCalled()
  })

  test('somebody who finished too early goes back', async () => {
    show()
    await finish()
    press('Back')
    expect(screen.getByText('Step 4 of 4')).toBeVisible()
  })

  test('labels of the interface are not marked as German', () => {
    show('sprechen-2')
    press('Begin')
    expect(screen.getByRole('region', { name: 'Task sheet' }).closest('[lang=de]')).toBeNull()
    expect(screen.getByText(/CC0 1\.0/).closest('[lang=de]')).toBeNull()
    expect(screen.getByRole('img', { name: 'Ein Marktstand.' })).toHaveAttribute('lang', 'de')
  })

  test('possible answers come only when somebody asks, and are gone in the next step', async () => {
    show()
    press('Begin')
    expect(actions.showPossibleAnswers).not.toHaveBeenCalled()

    press('Show possible answers')
    await settle()
    expect(actions.showPossibleAnswers).toHaveBeenCalledExactlyOnceWith(11, '1A')
    expect(screen.getByText('Ich heiße Elif.').closest('[lang=de]')).not.toBeNull()

    press('Next')
    expect(screen.queryByText('Ich heiße Elif.')).toBeNull()
    expect(screen.getByRole('button', { name: 'Show possible answers' })).toBeVisible()
  })

  test('answers that arrive after the step was left do not show in the next one', async () => {
    let arrive: (lines: string[]) => void = () => {}
    actions.showPossibleAnswers.mockReturnValue(new Promise((resolve) => (arrive = resolve)))
    show()
    press('Begin')
    press('Show possible answers')
    press('Next')
    arrive(['Ich heiße Elif.'])
    await settle()
    expect(screen.queryByText('Ich heiße Elif.')).toBeNull()
  })

  async function finish() {
    press('Begin')
    press('Next')
    press('Next')
    press('Next')
    press('Finish')
    await settle()
  }

  test('finishing keeps only that the task was done, and leads on', async () => {
    show()
    fireEvent.change(screen.getByLabelText('Name of A'), { target: { value: 'Mina' } })
    await finish()

    expect(actions.finishSpeakingTask).toHaveBeenCalledExactlyOnceWith(11)
    expect(screen.getByText('It is noted as done for today.')).toBeVisible()
    expect(screen.getByRole('link', { name: 'Next task' })).toHaveAttribute('href', '/exams/dtz-b1/practise/speaking/21')
    expect(screen.getByRole('link', { name: 'Back to Practise' })).toHaveAttribute('href', '/exams/dtz-b1/practise')

    press('Again, with A and B swapped')
    expect(screen.getByLabelText('Name of B')).toHaveValue('Mina')
  })

  test.each([
    ['could not be kept', () => Promise.resolve(false), 'It could not be noted as done. Please try again.'],
    ['was lost on the way', () => Promise.reject(new Error('Failed to fetch')), 'It could not be noted as done. Please try again.'],
    ['came without a session', () => Promise.reject(new Error(SESSION_ENDED)), /^You are not signed in any more\./],
  ])('a finish that %s can be tried again', async (_what, answer, message) => {
    actions.finishSpeakingTask.mockImplementationOnce(answer)
    show()
    await finish()
    expect(screen.getByText(message)).toBeVisible()

    press('Try again')
    await settle()
    expect(screen.getByText('It is noted as done for today.')).toBeVisible()
  })

  test('it can be left at any time, and the last task leads to no next one', async () => {
    show('sprechen-1', 'en', null)
    expect(screen.getByRole('link', { name: 'Leave' })).toHaveAttribute('href', '/exams/dtz-b1/practise')
    await finish()
    expect(screen.queryByRole('link', { name: 'Next task' })).toBeNull()
  })

  test('the interface is in Bangla, the task stays German', () => {
    show('sprechen-1', 'bn')
    press('শুরু করুন')
    expect(screen.getByRole('heading', { name: 'A কথা বলবেন' })).toBeVisible()
    expect(screen.getByText('Stellen Sie sich bitte vor.')).toBeVisible()
  })
})

describeBothDesigns('the screen of the device', () => {
  const release = vi.fn(async () => {})
  const request = vi.fn(async () => ({ release }))
  const withWakeLock = (value: unknown) => Object.defineProperty(navigator, 'wakeLock', { configurable: true, value })
  afterEach(() => {
    Reflect.deleteProperty(navigator, 'wakeLock')
    request.mockClear()
    release.mockClear()
  })

  test('stays on during the steps, again after the page was hidden, and is let go afterwards', async () => {
    withWakeLock({ request })
    const { unmount } = show()
    await settle()
    expect(request).not.toHaveBeenCalled()

    press('Begin')
    await settle()
    expect(request).toHaveBeenCalledTimes(1)
    // The browser lets go of it when the page is hidden.
    act(() => void document.dispatchEvent(new Event('visibilitychange')))
    await settle()
    expect(request).toHaveBeenCalledTimes(2)

    unmount()
    await settle()
    expect(release).toHaveBeenCalled()
  })

  test('nothing depends on it', async () => {
    withWakeLock({ request: async () => Promise.reject(new Error('low battery')) })
    show()
    press('Begin')
    await settle()
    expect(screen.getByRole('heading', { name: 'A speaks' })).toBeVisible()
  })
})

describeBothDesigns('the player around the task for two', () => {
  test('the bar says how far one is and whether the practice is kept; the page has no second way out', async () => {
    const { container } = show('sprechen-1')
    expect(container.querySelector('.ds-pl') !== null).toBe(isPlayer())
    expect(screen.getAllByRole('link', { name: 'Leave' })).toHaveLength(1)
    press('Begin')
    if (!isPlayer()) return void expect(screen.queryByRole('progressbar')).toBeNull()
    expect(screen.getByRole('progressbar', { name: /^Step 1 of/ })).toHaveAttribute('aria-valuenow', '1')
    expect(container.querySelector('.ds-pl-answerbar')).toContainElement(screen.getByRole('button', { name: 'Start the time' }))
  })
})

describeBothDesigns('a finish of the task that is not kept (#178)', () => {
  const spoken = () => screen.queryAllByRole('status').map(({ textContent }) => textContent).filter(Boolean)

  test('is announced once', async () => {
    actions.finishSpeakingTask.mockRejectedValue(new Error('Failed to fetch'))
    show()
    for (const name of ['Begin', 'Next', 'Next', 'Next', 'Finish']) press(name)
    await settle()
    expect(spoken()).toEqual([isPlayer() ? 'Not sent yet' : 'It could not be noted as done. Please try again.'])
    expect(screen.getByText('It could not be noted as done. Please try again.')).toBeVisible()
  })
})
