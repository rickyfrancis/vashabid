import { redirect } from 'next/navigation'
import { NextIntlClientProvider } from 'next-intl'
import { Component, type ReactNode } from 'react'
import { renderToString } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { act, fireEvent, render, screen, within } from '@/test/render'
import enMessages from '../../../../../messages/en.json'
import { letterBackup } from '../../writing/letter-backup'
import type { SheetStartPage } from '../types'
import { StartScreen, type Repeat } from './start-screen'

const { discardSheet, refresh, startSheet, townAt, videoTitleOf } = vi.hoisted(() => ({ discardSheet: vi.fn(), refresh: vi.fn(), startSheet: vi.fn(), townAt: vi.fn(), videoTitleOf: vi.fn() }))
vi.mock('../actions', () => ({ discardSheet, startSheet, townAt, videoTitleOf }))
vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => <a href={String(href)} {...props}>{children}</a>,
  useRouter: () => ({ refresh }),
}))

const youtube = { address: 'https://www.youtube.com/watch?v=abcDEF12_-3', id: 5, name: 'Modelltest 3', prepared: false, source: 'youtube' as const, videoId: 'abcDEF12_-3' }
const book = { address: 'Musterbuch', id: 6, name: 'Test 4', prepared: false, source: 'book' as const, videoId: null }
const empty: SheetStartPage = { details: { birthDate: '', centre: '', firstName: '', surname: '', town: '' }, open: [], tests: [] }
const full: SheetStartPage = {
  details: { birthDate: '1992-06-28', centre: 'Musterprüfstelle', firstName: 'Maria', surname: 'Mustermann', town: 'Musterstadt' },
  open: [{ handedIn: false, id: 12, parts: ['lesen-1'], test: book }, { handedIn: true, id: 11, parts: ['hoeren-1'], test: youtube }],
  tests: [{ last: { day: '2026-06-03', parts: ['hoeren-1', 'hoeren-2'], right: 7, sheet: 10, total: 9 }, test: youtube }],
}

beforeEach(() => {
  vi.clearAllMocks()
  startSheet.mockResolvedValue({ kind: 'failed' })
  discardSheet.mockResolvedValue(true)
  videoTitleOf.mockResolvedValue(null)
})

const screenOf = (page: SheetStartPage, again?: Repeat) => (
  <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Europe/Berlin">
    <StartScreen again={again} page={page} />
  </NextIntlClientProvider>
)

async function show(page: SheetStartPage, again?: Repeat) {
  render(screenOf(page, again))
  await act(async () => {})
}

/** The server's page, on which `beforeReady` types and ticks while no script runs yet; then the page comes to life. */
async function showLate(beforeReady: () => void, page: SheetStartPage = empty, again?: Repeat) {
  const container = document.body.appendChild(document.createElement('div'))
  container.innerHTML = renderToString(screenOf(page, again))
  beforeReady()
  render(screenOf(page, again), { container, hydrate: true })
  await act(async () => {})
}

const field = (label: string) => screen.getByLabelText<HTMLInputElement>(label)
const tickBox = (area: string, name: RegExp | string) => within(screen.getByRole('group', { name: area })).getByRole<HTMLInputElement>('checkbox', { name })

const tap = (element: HTMLElement) => act(async () => void fireEvent.click(element))
const type = (label: string, value: string) => act(async () => void fireEvent.change(screen.getByLabelText(label), { target: { value } }))
const parts = (area: string) => screen.getByRole('group', { name: area })

describe('beginning an answer sheet (#256)', () => {
  test('takes a link or book, the test’s name, the parts and the head', async () => {
    await show(empty)
    await type('Link or name of the book', 'https://youtu.be/abcDEF12_-3')
    await type('Name of the test', 'Modelltest 3')
    await tap(within(parts('Hören')).getByRole('checkbox', { name: 'All of Hören' }))
    await tap(within(parts('Lesen')).getByRole('checkbox', { name: /^Teil 2/ }))
    await type('Name', 'Mustermann')
    await type('Town', 'Musterstadt')
    await tap(screen.getByRole('button', { name: 'Start' }))
    expect(startSheet).toHaveBeenCalledWith(
      { birthDate: '', centre: '', entry: 'https://youtu.be/abcDEF12_-3', firstName: '', name: 'Modelltest 3', parts: ['hoeren-1', 'hoeren-2', 'hoeren-3', 'hoeren-4', 'lesen-2'], surname: 'Mustermann', town: 'Musterstadt' },
      'en',
    )
  })

  test('goes to the sheet of a video by loading its page, so that the player may be loaded there (#257)', async () => {
    const assign = vi.fn()
    vi.stubGlobal('location', { assign, origin: 'http://localhost', reload: vi.fn() })
    startSheet.mockResolvedValue({ href: '/en/exams/dtz-b1/practise/sheets/12', kind: 'video' })
    await show(empty)
    await tap(screen.getByRole('button', { name: 'Start' }))
    expect(assign).toHaveBeenCalledWith('/en/exams/dtz-b1/practise/sheets/12')
    expect(screen.getByRole('button', { name: 'Starting…' })).toBeDisabled()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    vi.unstubAllGlobals()
  })

  test('loads itself again when it was reached from a page that may not ask for the location (#257)', async () => {
    const reload = vi.fn()
    vi.spyOn(performance, 'getEntriesByType').mockReturnValue([{ name: 'http://localhost/en/exams/dtz-b1/practise' } as PerformanceEntry])
    vi.stubGlobal('location', { origin: 'http://localhost', reload })
    await show(empty)
    expect(reload).toHaveBeenCalled()
    vi.unstubAllGlobals()
  })

  test('says what is wrong, field by field', async () => {
    startSheet.mockResolvedValue({ errors: { entry: true, name: true, parts: true }, kind: 'invalid' })
    await show(empty)
    await tap(screen.getByRole('button', { name: 'Start' }))
    expect(screen.getByLabelText('Link or name of the book')).toHaveAccessibleDescription(/Enter a web link or the name of a book/)
    expect(screen.getByLabelText('Link or name of the book')).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByText('Enter the name of the test, 120 characters at most.')).toBeInTheDocument()
    expect(screen.getByText('Choose at least one part.')).toBeInTheDocument()
  })

  test('takes the focus to the first field with a mistake, far below as the button may be, and announces it', async () => {
    startSheet.mockResolvedValue({ errors: { name: true, parts: true, town: true }, kind: 'invalid' })
    await show(empty)
    await tap(screen.getByRole('button', { name: 'Start' }))
    expect(screen.getByLabelText('Name of the test')).toHaveFocus()
    expect(screen.getAllByRole('alert').map((alert) => alert.textContent)).toEqual(['Enter the name of the test, 120 characters at most.', 'Choose at least one part.', expect.any(String)])
  })

  test('takes the focus to the parts where they are the first mistake', async () => {
    startSheet.mockResolvedValue({ errors: { parts: true, town: true }, kind: 'invalid' })
    await show(empty)
    await tap(screen.getByRole('button', { name: 'Start' }))
    const all = within(parts('Hören')).getByRole('checkbox', { name: 'All of Hören' })
    expect(all).toHaveFocus()
    expect(all).toHaveAttribute('aria-invalid', 'true')
    expect(all).toHaveAccessibleDescription('Choose at least one part.')
  })

  test('opens the folded head for a mistake in it, with the focus there', async () => {
    startSheet.mockResolvedValue({ errors: { surname: true }, kind: 'invalid' })
    await show({ ...full, tests: [] })
    await tap(screen.getByRole('button', { name: 'Start' }))
    expect(screen.getByLabelText('Name')).toHaveFocus()
  })

  test('keeps what was typed when the connection is lost, and says that it did not work', async () => {
    startSheet.mockRejectedValue(new TypeError('Failed to fetch'))
    await show(empty)
    await type('Name of the test', 'Modelltest 3')
    await tap(screen.getByRole('button', { name: 'Start' }))
    expect(screen.getByRole('alert')).toHaveTextContent('That did not work. Please try again.')
    expect(screen.getByLabelText('Name of the test')).toHaveValue('Modelltest 3')
  })

  test('lets the way to the new sheet through, which arrives as a rejection', async () => {
    const thrown: unknown[] = []
    class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
      state = { failed: false }
      static getDerivedStateFromError = () => ({ failed: true })
      componentDidCatch(error: unknown) {
        thrown.push(error)
      }
      render() {
        return this.state.failed ? null : this.props.children
      }
    }
    let way: unknown
    try {
      redirect('/exams/dtz-b1/practise/sheets/12')
    } catch (error) {
      way = error
    }
    startSheet.mockRejectedValue(way)
    vi.spyOn(console, 'error').mockImplementation(() => {})
    render(
      <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Europe/Berlin">
        <Boundary><StartScreen page={empty} /></Boundary>
      </NextIntlClientProvider>,
    )
    await tap(screen.getByRole('button', { name: 'Start' }))
    expect(thrown).toEqual([way])
    vi.mocked(console.error).mockRestore()
  })

  test('repeats a test done before with its parts, without typing it again', async () => {
    await show(full)
    await tap(screen.getByRole('button', { name: 'Do it again: Modelltest 3' }))
    expect(screen.queryByLabelText('Link or name of the book')).not.toBeInTheDocument()
    expect(within(parts('Hören')).getByRole('checkbox', { name: /^Teil 1/ })).toBeChecked()
    expect(within(parts('Hören')).getByRole('checkbox', { name: /^Teil 3/ })).not.toBeChecked()
    await tap(screen.getByRole('button', { name: 'Start' }))
    expect(startSheet).toHaveBeenCalledWith({ ...full.details, parts: ['hoeren-1', 'hoeren-2'], test: 5 }, 'en')
    await tap(screen.getByRole('button', { name: 'Choose another test' }))
    expect(screen.getByLabelText('Link or name of the book')).toBeInTheDocument()
  })

  test('opens with the test of a finished sheet chosen, when its result asked to do it again', async () => {
    await show(full, { parts: ['hoeren-1'], test: youtube })
    expect(screen.getByRole('heading', { name: 'Do “Modelltest 3” again' })).toBeInTheDocument()
  })

  test('lists the last result of each test, and leads to it', async () => {
    await show(full)
    expect(screen.getByText('Last time: 7 of 9 right, on June 3, 2026')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'See the result: Modelltest 3' })).toHaveAttribute('href', '/en/exams/dtz-b1/practise/sheets/10')
  })

  test('offers the open sheets to go on with, and throws one away only after a question', async () => {
    await show(full)
    // Plain links, which load the sheet with its own policy, so that a video can play there (#257).
    expect(screen.getByRole('link', { name: 'Go on: Test 4' })).toHaveAttribute('href', '/en/exams/dtz-b1/practise/sheets/12')
    expect(screen.getByRole('link', { name: 'Check it: Modelltest 3' })).toHaveAttribute('href', '/en/exams/dtz-b1/practise/sheets/11')
    await tap(screen.getByRole('button', { name: 'Throw away: Test 4' }))
    expect(discardSheet).not.toHaveBeenCalled()
    expect(screen.getByText('Throw this sheet away? Its answers are lost.')).toHaveFocus()
    await tap(screen.getByRole('button', { name: 'No, keep it' }))
    expect(screen.getByRole('button', { name: 'Throw away: Test 4' })).toHaveFocus()
    await tap(screen.getByRole('button', { name: 'Throw away: Test 4' }))
    await tap(screen.getByRole('button', { name: 'Yes, throw it away' }))
    expect(discardSheet).toHaveBeenCalledWith(12)
    expect(refresh).toHaveBeenCalled()
  })

  test('takes what this browser kept of a thrown sheet’s letter with it (#260 review 3)', async () => {
    const text = { base: 'r0', builtOn: {}, letter: { plan: { closing: '', greeting: '', points: ['', '', '', ''] }, text: 'Sehr geehrte Damen und Herren' }, task: 0 }
    for (const [account, id] of [[7, 41], [7, 42], [8, 41]]) letterBackup.keep({ account, id, window: 'a'.repeat(16) }, { ...text, revision: `${'a'.repeat(16)}-1` })
    discardSheet.mockResolvedValue({ account: 7, letter: 41 })
    await show(full)
    await tap(screen.getByRole('button', { name: 'Throw away: Test 4' }))
    await tap(screen.getByRole('button', { name: 'Yes, throw it away' }))
    expect([letterBackup.find(7, { id: 41 }), letterBackup.find(7, { id: 42 }), letterBackup.find(8, { id: 41 })].map(({ length }) => length)).toEqual([0, 1, 1])
    expect(refresh).toHaveBeenCalled()
  })
})

describe('the name of a test on YouTube (#257)', () => {
  const link = 'Link or name of the book'
  const name = () => screen.getByLabelText('Name of the test')
  const hint = 'Taken from the video’s title. You can change it.'

  test('is suggested from the video’s title, once for a video', async () => {
    videoTitleOf.mockResolvedValue('<b>Hören</b> 3')
    await show(empty)
    await type(link, 'https://youtu.be/abcDEF12_-3')
    expect(videoTitleOf).toHaveBeenCalledExactlyOnceWith('abcDEF12_-3')
    // Plain text, whatever stands in it.
    expect(name()).toHaveValue('<b>Hören</b> 3')
    expect(name()).toHaveAccessibleDescription(new RegExp(hint))
    await type(link, 'https://youtu.be/abcDEF12_-3?t=4')
    expect(videoTitleOf).toHaveBeenCalledTimes(1)
  })

  test('is not asked for a link to another site or a book', async () => {
    await show(empty)
    await type(link, 'https://example.com/test')
    await type(link, 'Musterbuch')
    await type(link, 'https://youtu.be/abc')
    expect(videoTitleOf).not.toHaveBeenCalled()
  })

  test('never takes the place of a name that was typed, before the answer or while it was on its way', async () => {
    let answer: (title: string) => void = () => {}
    videoTitleOf.mockReturnValue(new Promise<string>((resolve) => (answer = resolve)))
    await show(empty)
    await type(link, 'https://youtu.be/abcDEF12_-3')
    await type('Name of the test', 'My own')
    await act(async () => answer('Hören 3'))
    expect(name()).toHaveValue('My own')
    expect(screen.queryByText(hint)).not.toBeInTheDocument()

    videoTitleOf.mockClear()
    await type(link, 'https://youtu.be/XYZ_xyz-123')
    expect(name()).toHaveValue('My own')
  })

  test('follows the link: another video has another name, and what is no video has none of it', async () => {
    videoTitleOf.mockImplementation(async (id: string) => (id === 'abcDEF12_-3' ? 'Hören 3' : 'Hören 4'))
    await show(empty)
    await type(link, 'https://youtu.be/abcDEF12_-3')
    await type(link, 'https://youtu.be/XYZ_xyz-123')
    expect(name()).toHaveValue('Hören 4')
    await type(link, 'Musterbuch')
    expect(name()).toHaveValue('')
    expect(screen.queryByText(hint)).not.toBeInTheDocument()
  })

  test('drops the answer about a link that is not there any more', async () => {
    let answer: (title: string) => void = () => {}
    videoTitleOf.mockReturnValueOnce(new Promise<string>((resolve) => (answer = resolve)))
    await show(empty)
    await type(link, 'https://youtu.be/abcDEF12_-3')
    await type(link, 'Musterbuch')
    await act(async () => answer('Hören 3'))
    expect(name()).toHaveValue('')
  })

  test('is left to type where there is no answer', async () => {
    videoTitleOf.mockRejectedValue(new TypeError('Failed to fetch'))
    await show(empty)
    await type(link, 'https://youtu.be/abcDEF12_-3')
    expect(name()).toHaveValue('')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

describe('the town from the location (#257)', () => {
  const use = () => screen.getByRole('button', { name: 'Use my location' })
  const town = () => screen.getByLabelText('Town')
  const said = () => screen.getByRole('status', { name: 'Location' })
  let found: PositionCallback
  let failed: PositionErrorCallback
  const getCurrentPosition = vi.fn((success: PositionCallback, error?: PositionErrorCallback | null) => {
    found = success
    failed = error!
  })
  const at = (latitude: number, longitude: number) => act(async () => found({ coords: { latitude, longitude } } as GeolocationPosition))
  const refused = (code: number) => act(async () => failed({ code, PERMISSION_DENIED: 1 } as GeolocationPositionError))

  beforeEach(() => {
    townAt.mockResolvedValue('Berlin')
    vi.stubGlobal('navigator', { geolocation: { getCurrentPosition } })
  })
  afterEach(() => vi.unstubAllGlobals())

  test('is asked for only at the tap, sent with two places, and put into the field', async () => {
    await show(empty)
    expect(getCurrentPosition).not.toHaveBeenCalled()
    await tap(use())
    expect(getCurrentPosition).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: 'Looking for your town…' })).toHaveAttribute('aria-disabled', 'true')
    await tap(screen.getByRole('button', { name: 'Looking for your town…' }))
    expect(getCurrentPosition).toHaveBeenCalledTimes(1)
    await at(52.481234, 13.435678)
    expect(townAt).toHaveBeenCalledExactlyOnceWith(52.48, 13.44)
    expect(town()).toHaveValue('Berlin')
    expect(use()).not.toHaveAttribute('aria-disabled')
    expect(said()).toHaveTextContent('')
  })

  test.each([
    ['declined', () => refused(1), 'Your location is not allowed here. Type your town.'],
    ['not found by the device', () => refused(2), 'Your location could not be found. Type your town.'],
    ['too slow', () => refused(3), 'Your location could not be found. Type your town.'],
  ])('leaves the town to type when the location is %s', async (_case, answer, message) => {
    await show(empty)
    await type('Town', 'Muster')
    await tap(use())
    await answer()
    expect(said()).toHaveTextContent(message)
    expect(town()).toHaveValue('Muster')
    expect(townAt).not.toHaveBeenCalled()
    expect(use()).not.toHaveAttribute('aria-disabled')
  })

  test('says so where no town is near, and where the server can’t be reached', async () => {
    await show(empty)
    townAt.mockResolvedValue(null)
    await tap(use())
    await at(54.6, 6.2)
    expect(said()).toHaveTextContent('No town near you was found. Type your town.')
    townAt.mockRejectedValue(new TypeError('Failed to fetch'))
    await tap(use())
    await at(52.48, 13.44)
    expect(said()).toHaveTextContent('Your location could not be found. Type your town.')
  })

  test('keeps what was typed while the location was looked for', async () => {
    await show(empty)
    await tap(use())
    await type('Town', 'Selbst getippt')
    await at(52.48, 13.44)
    expect(town()).toHaveValue('Selbst getippt')
  })

  test('says that it can’t on a device that has no location', async () => {
    vi.stubGlobal('navigator', {})
    await show(empty)
    await tap(use())
    expect(said()).toHaveTextContent('Your location could not be found. Type your town.')
  })
})

describe('what is typed or ticked before the page is ready (#257)', () => {
  test('is taken over: the link, the name, the head and the ticks', async () => {
    await showLate(() => {
      field('Link or name of the book').value = 'Musterbuch'
      field('Name of the test').value = 'Test 4'
      field('Name').value = 'Mustermann'
      field('First name').value = 'Maria'
      field('Date of birth').value = '1992-06-28'
      field('Town').value = 'Musterstadt'
      tickBox('Hören', /^Teil 1/).checked = true
      tickBox('Lesen', 'All of Lesen').checked = true
    })
    expect(field('Link or name of the book')).toHaveValue('Musterbuch')
    expect(tickBox('Lesen', /^Teil 3/)).toBeChecked()
    await tap(screen.getByRole('button', { name: 'Start' }))
    expect(startSheet).toHaveBeenCalledWith(
      { birthDate: '1992-06-28', centre: '', entry: 'Musterbuch', firstName: 'Maria', name: 'Test 4', parts: ['hoeren-1', 'lesen-1', 'lesen-2', 'lesen-3', 'lesen-4', 'lesen-5'], surname: 'Mustermann', town: 'Musterstadt' },
      'en',
    )
  })

  test('has a video’s title asked for, and put where no name stands', async () => {
    videoTitleOf.mockResolvedValue('Hörübung 3')
    await showLate(() => {
      field('Link or name of the book').value = 'https://youtu.be/abcDEF12_-3'
    })
    expect(videoTitleOf).toHaveBeenCalledWith('abcDEF12_-3')
    expect(field('Name of the test')).toHaveValue('Hörübung 3')
  })

  test('keeps a name typed by then, over the video’s title', async () => {
    videoTitleOf.mockResolvedValue('Hörübung 3')
    await showLate(() => {
      field('Link or name of the book').value = 'https://youtu.be/abcDEF12_-3'
      field('Name of the test').value = 'Mein Test'
    })
    expect(field('Name of the test')).toHaveValue('Mein Test')
  })

  test('takes a tick away again from a test that is done again', async () => {
    await showLate(() => {
      tickBox('Hören', /^Teil 2/).checked = false
    }, full, { parts: ['hoeren-1', 'hoeren-2'], test: youtube })
    await tap(screen.getByRole('button', { name: 'Start' }))
    expect(startSheet).toHaveBeenCalledWith(expect.objectContaining({ parts: ['hoeren-1'], test: 5 }), 'en')
  })

  test('keeps a Teil that stays ticked when “All of” its area was unticked too', async () => {
    await showLate(() => {
      tickBox('Hören', 'All of Hören').checked = false
      for (const teil of [/^Teil 2/, /^Teil 3/, /^Teil 4/]) tickBox('Hören', teil).checked = false
    }, full, { parts: ['hoeren-1', 'hoeren-2', 'hoeren-3', 'hoeren-4', 'lesen-1'], test: youtube })
    await tap(screen.getByRole('button', { name: 'Start' }))
    expect(startSheet).toHaveBeenCalledWith(expect.objectContaining({ parts: ['hoeren-1', 'lesen-1'] }), 'en')
  })

  test('takes boxes the browser has put back as they stand', async () => {
    // As after a reload of a repeat of all of Hören with Teil 2 unticked: React had unticked “All of” with it.
    await showLate(() => {
      tickBox('Hören', 'All of Hören').checked = false
      tickBox('Hören', /^Teil 2/).checked = false
    }, full, { parts: ['hoeren-1', 'hoeren-2', 'hoeren-3', 'hoeren-4'], test: youtube })
    await tap(screen.getByRole('button', { name: 'Start' }))
    expect(startSheet).toHaveBeenCalledWith(expect.objectContaining({ parts: ['hoeren-1', 'hoeren-3', 'hoeren-4'] }), 'en')
  })
})

describe('a test an admin prepared (#261)', () => {
  const prepared = { ...youtube, id: 20, name: 'Prepared 1', prepared: true }
  const page: SheetStartPage = { ...full, open: [], prepared: [{ parts: ['hoeren-1', 'lesen-1'], test: prepared }], tests: [] }

  test('is on the start page with its parts, and one tap begins it', async () => {
    await show(page)
    const list = screen.getByRole('region', { name: 'Prepared tests' })
    expect(within(list).getByText('Hören 1 · Lesen 1')).toBeInTheDocument()
    await tap(within(list).getByRole('button', { name: 'Begin: Prepared 1' }))
    expect(startSheet).toHaveBeenCalledWith({ ...full.details, parts: ['hoeren-1', 'lesen-1'], test: 20 }, 'en')
    expect(within(list).getByRole('alert')).toHaveTextContent('That did not work. Please try again.')
  })

  const many = (count: number): SheetStartPage => ({ ...page, prepared: Array.from({ length: count }, (_, at) => ({ parts: ['hoeren-1' as const], test: { ...prepared, id: 20 + at, name: `Prepared ${at + 1}` } })) })
  const begins = () => screen.queryAllByRole('button', { name: /^Begin: / })

  test('shows three, and the others at one button, so that “New sheet” is not far down', async () => {
    await show(many(5))
    expect(begins().map((each) => each.getAttribute('aria-label'))).toEqual(['Begin: Prepared 1', 'Begin: Prepared 2', 'Begin: Prepared 3'])
    await tap(screen.getByRole('button', { name: 'Show all (5)' }))
    expect(begins()).toHaveLength(5)
    expect(screen.queryByRole('button', { name: /^Show all/ })).not.toBeInTheDocument()
  })

  test('has no such button where there are three', async () => {
    await show(many(3))
    expect(begins()).toHaveLength(3)
    expect(screen.queryByRole('button', { name: /^Show all/ })).not.toBeInTheDocument()
  })

  test('loads the sheet of a video as a page of its own, as the form does', async () => {
    const assign = vi.fn()
    vi.stubGlobal('location', { assign, origin: 'http://localhost', reload: vi.fn() })
    startSheet.mockResolvedValue({ href: '/en/exams/dtz-b1/practise/sheets/12', kind: 'video' })
    await show(page)
    await tap(screen.getByRole('button', { name: 'Begin: Prepared 1' }))
    expect(assign).toHaveBeenCalledWith('/en/exams/dtz-b1/practise/sheets/12')
    vi.unstubAllGlobals()
  })

  test('is offered to whoever enters its link, however that is written, with the parts that are ticked', async () => {
    await show(page)
    const form = screen.getByRole('region', { name: 'New sheet' })
    expect(within(form).queryByRole('button', { name: 'Take the prepared test' })).not.toBeInTheDocument()
    await type('Link or name of the book', 'youtu.be/abcDEF12_-3')
    expect(within(form).getByText('This test is prepared already: “Prepared 1”.')).toBeInTheDocument()
    await tap(within(within(form).getByRole('group', { name: 'Hören' })).getByRole('checkbox', { name: /^Teil 2/ }))
    await tap(within(form).getByRole('button', { name: 'Take the prepared test' }))
    expect(startSheet).toHaveBeenCalledWith({ ...full.details, parts: ['hoeren-2'], test: 20 }, 'en')
  })

  test('taken from the list is not offered to be done again', async () => {
    const tests = [{ last: { day: '2026-06-03', parts: ['hoeren-1' as const], right: 3, sheet: 10, total: 4 }, test: { ...prepared, unlisted: true as const } }]
    await show({ ...full, open: [], tests }, { parts: ['hoeren-1'], test: { ...prepared, unlisted: true } })
    expect(screen.queryByRole('button', { name: 'Do it again: Prepared 1' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'See the result: Prepared 1' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'New sheet' })).toBeInTheDocument()
  })
})

describe('an empty sheet to print (#261)', () => {
  const printed = () => document.querySelector<HTMLElement>('body > .as-print-only')

  test('has all 45 questions, or the parts that are ticked, with the head as it is filled in and no number or day', async () => {
    const asked = vi.fn()
    vi.stubGlobal('print', asked)
    await show({ ...full, open: [], tests: [] })
    expect(printed()).toBeNull()

    await tap(screen.getByRole('button', { name: 'Print an empty sheet' }))
    expect(asked).toHaveBeenCalledTimes(1)
    expect(printed()!.querySelectorAll('[role="radiogroup"]')).toHaveLength(45)
    expect(printed()!.querySelectorAll('.as-page')).toHaveLength(2)
    expect(printed()!.querySelector('[aria-checked="true"]')).toBeNull()
    expect(printed()).toHaveTextContent('Mustermann')
    expect(printed()).toHaveTextContent('Musterstadt')

    await tap(tickBox('Hören', /^Teil 1/))
    await tap(screen.getByRole('button', { name: 'Print an empty sheet' }))
    expect(printed()!.querySelectorAll('[role="radiogroup"]')).toHaveLength(4)
    expect(printed()!.querySelectorAll('.as-page')).toHaveLength(1)
    vi.unstubAllGlobals()
  })
})

describe('“Start” before the page is ready (#257)', () => {
  test('nor do the one tap of a prepared test, the way to the others and the empty sheet to print (#261)', async () => {
    const page: SheetStartPage = { ...empty, prepared: [1, 2, 3, 4].map((at) => ({ parts: ['hoeren-1' as const], test: { ...youtube, id: 20 + at, name: `Prepared ${at}`, prepared: true } })) }
    const container = document.body.appendChild(document.createElement('div'))
    container.innerHTML = renderToString(screenOf(page))
    const controls = () => [screen.getByRole('button', { name: 'Begin: Prepared 1' }), screen.getByRole('button', { name: 'Show all (4)' }), screen.getByRole('button', { name: 'Print an empty sheet' })]
    for (const control of controls()) expect(control).toBeDisabled()
    render(screenOf(page), { container, hydrate: true })
    await act(async () => {})
    for (const control of controls()) expect(control).toBeEnabled()
  })

  test('does nothing, so that nothing typed is lost with a page loaded anew, and works once it is', async () => {
    const container = document.body.appendChild(document.createElement('div'))
    container.innerHTML = renderToString(screenOf(empty))
    expect(screen.getByRole('button', { name: 'Start' })).toBeDisabled()
    render(screenOf(empty), { container, hydrate: true })
    await act(async () => {})
    expect(screen.getByRole('button', { name: 'Start' })).toBeEnabled()
  })
})

