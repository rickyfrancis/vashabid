import { NextIntlClientProvider } from 'next-intl'
import { beforeEach, describe, expect, test, vi } from 'vitest'

import { act, fireEvent, render, screen, within } from '@/test/render'
import bnMessages from '../../../../messages/bn.json'
import enMessages from '../../../../messages/en.json'
import { fixtureStudySource } from './fixture'
import { LetterReader } from './letter-reader'
import { StudyAudio } from './study-audio'
import { practisePhrase, setStudied } from './study-actions'

vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => <a href={String(href)} {...props}>{children}</a>,
}))
vi.mock('./study-actions', () => ({ practisePhrase: vi.fn(async () => 'due'), setStudied: vi.fn(async (_key: string, studied: boolean) => (studied ? 'studied' : 'unstudied')) }))

const source = fixtureStudySource()
const click = (element: HTMLElement) => act(async () => { fireEvent.click(element) })
const user = { click }
const show = async (locale: 'bn' | 'en' = 'en', studied = false, key = 'heizung') => {
  const view = (await source.letterView(key))!
  const letters = await source.letters()
  return { user, ...render(
    <NextIntlClientProvider locale={locale} messages={locale === 'en' ? enMessages : bnMessages} timeZone="UTC">
      <LetterReader account={7} letters={letters} studied={studied} view={view} />
    </NextIntlClientProvider>,
  ) }
}

beforeEach(() => {
  // jsdom has no modal <dialog>.
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open') }
  delete document.documentElement.dataset.studyView
  localStorage.clear()
})

describe('a study letter (#195)', () => {
  test('is read point by point by default: the task, a block for greeting and opening, a block for each point, a block for the closing', async () => {
    await show()
    expect(screen.getByText(/Seit drei Tagen funktioniert die Heizung nicht/)).toBeVisible()
    expect(screen.getByRole('radio', { name: 'Point by point' })).toBeChecked()
    expect(screen.getByRole('heading', { name: 'Greeting and opening' })).toBeVisible()
    expect(screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent)).toEqual([
      'Greeting and opening',
      'Point 1 · Beschreiben Sie das Problem.',
      'Point 2 · Sagen Sie, seit wann es so ist.',
      'Point 3 · Fragen Sie nach einem Termin für die Reparatur.',
      'Point 4 · Sagen Sie, bis wann Sie eine Antwort brauchen.',
      'Closing',
    ])
    expect(screen.getByText('Sehr geehrte Damen und Herren,')).toBeVisible()
    expect(screen.getByText('Mit freundlichen Grüßen')).toBeVisible()
  })

  test('switches to the full letter, keeps the choice on the device and shows it again', async () => {
    const { user, unmount } = await show()
    await user.click(screen.getByRole('radio', { name: 'Full letter' }))
    expect(document.documentElement.dataset.studyView).toBe('full')
    expect(localStorage.getItem('study-view')).toBe('full')
    expect(screen.getByRole('radio', { name: 'Full letter' })).toBeChecked()
    unmount()

    await show()
    expect(screen.getByRole('radio', { name: 'Full letter' })).toBeChecked()
    await (await show()).user.click(screen.getAllByRole('radio', { name: 'Point by point' })[1])
    expect(localStorage.getItem('study-view')).toBe('points')
  })

  test("a point's badge highlights its sentences until it is tapped again", async () => {
    const { container, user } = await show()
    const badge = screen.getAllByRole('button', { name: 'Highlight point 2' })[0]
    expect(badge).toHaveAttribute('aria-pressed', 'false')

    await user.click(badge)
    expect(container.querySelector('[data-highlight]')).toHaveAttribute('data-highlight', '2')
    expect(screen.getAllByRole('button', { name: 'Highlight point 2' }).every((each) => each.getAttribute('aria-pressed') === 'true')).toBe(true)

    await user.click(screen.getAllByRole('button', { name: 'Highlight point 3' })[0])
    expect(container.querySelector('[data-highlight]')).toHaveAttribute('data-highlight', '3')
    await user.click(screen.getAllByRole('button', { name: 'Highlight point 3' })[0])
    expect(container.querySelector('.study-letter')).not.toHaveAttribute('data-highlight')
  })

  test('shows both versions of each point and why the B1 version is better, in English and German', async () => {
    await show()
    const second = screen.getByRole('group', { name: 'A2 against B1 for point 2' })
    expect(within(second).getByText('Seit Montag ist es so.')).toBeVisible()
    expect(within(second).getByText('Das Problem besteht schon seit drei Tagen.')).toBeVisible()
    expect(within(second).getByText('The time is given in a full sentence.')).toBeVisible()
    expect(within(second).getByText('Die Zeit steht in einem ganzen Satz.')).toBeVisible()
    expect(within(second).queryByText('সময়', { exact: false })).toBeNull()
  })

  test('shows the Bangla reason, marked as AI translation, in the Bangla interface', async () => {
    await show('bn')
    const second = screen.getByRole('group', { name: 'পয়েন্ট 2: A2 ও B1 পাশাপাশি' })
    expect(within(second).getByText('পূর্ণ বাক্যে সময় বলা হয়েছে।')).toBeVisible()
    expect(within(second).getByText('AI অনুবাদ')).toBeVisible()
    expect(within(second).queryByText('The time is given in a full sentence.')).toBeNull()
  })

  test('hides translations until asked: a switch for the whole letter, a tap for one sentence', async () => {
    const { user } = await show()
    expect(screen.queryByText('The heating is broken.', { exact: false })).toBeNull()
    expect(screen.queryByText('That is why it is very cold in the flat.')).toBeNull()

    await user.click(screen.getByRole('button', { name: 'Translation of this sentence', description: /Deshalb ist es/ }))
    expect(screen.getByText('That is why it is very cold in the flat.')).toBeVisible()
    expect(screen.queryByText('The problem has existed for three days now.')).toBeNull()

    await user.click(screen.getByRole('switch', { name: 'English' }))
    expect(screen.getByText('The problem has existed for three days now.')).toBeVisible()
    expect(screen.queryByText('সমস্যাটি তিন দিন ধরে আছে।')).toBeNull()

    await user.click(screen.getByRole('switch', { name: 'Bangla' }))
    expect(screen.getByText('সমস্যাটি তিন দিন ধরে আছে।')).toBeVisible()
    expect(screen.getAllByText('AI translation').length).toBeGreaterThan(0)

    await user.click(screen.getByRole('switch', { name: 'English' }))
    expect(screen.queryByText('The problem has existed for three days now.')).toBeNull()
  })

  test('shows the Bangla switch first, and a tapped sentence in Bangla, in the Bangla interface', async () => {
    const { user } = await show('bn')
    const switches = screen.getAllByRole('switch').map((each) => each.getAttribute('aria-labelledby'))
    expect(document.getElementById(switches[0]!)).toHaveTextContent('বাংলা')
    await user.click(screen.getAllByRole('button', { name: 'এই বাক্যের অনুবাদ' })[3])
    expect(screen.getByText('তাই ফ্ল্যাটে খুব ঠান্ডা।')).toBeVisible()
  })

  test('marks exam phrases in the sentences; a tap opens a sheet that can put the phrase card into today\'s review', async () => {
    const { user } = await show()
    await user.click(screen.getByRole('button', { name: 'Könnten Sie mir bitte' }))
    const sheet = screen.getByRole('dialog', { name: 'Könnten Sie mir bitte …' })
    expect(within(sheet).getByText('Ask for information')).toBeVisible()
    expect(within(sheet).getByText('Formal (Sie)')).toBeVisible()
    expect(within(sheet).getByText('Could you please …')).toBeVisible()
    expect(within(sheet).getByText('Könnten Sie mir bitte die Adresse sagen?')).toBeVisible()

    await user.click(within(sheet).getByRole('button', { name: 'Practise this phrase' }))
    expect(practisePhrase).toHaveBeenCalledWith('heizung', 'koennten-sie')
    expect(await within(sheet).findByText('Done. This phrase is in today\'s review.')).toBeVisible()
  })

  test('says so when the phrase could not be put into review', async () => {
    vi.mocked(practisePhrase).mockResolvedValueOnce('error')
    const { user } = await show()
    await user.click(screen.getByRole('button', { name: 'Könnten Sie mir bitte' }))
    await user.click(screen.getByRole('button', { name: 'Practise this phrase' }))
    expect(await screen.findByText('That did not work. Try again.')).toBeVisible()
  })

  test('lists the phrases the letter uses and why it is B1 per criterion', async () => {
    await show()
    const table = screen.getByRole('table', { name: 'Phrases in this letter' })
    // The box the table scrolls in on a narrow screen takes the keyboard (#242).
    expect(screen.getByRole('region', { name: 'Phrases in this letter Purpose' })).toHaveAttribute('tabindex', '0')
    expect(within(table).getAllByRole('row').map((row) => row.textContent)).toEqual([
      'PurposeSentence',
      'Begin a letterich schreibe Ihnen, weil die Heizung in meiner Wohnung nicht funktioniert.',
      'Ask for informationKönnten Sie mir bitte einen Termin für die Reparatur nennen?',
    ])
    expect(screen.getByRole('heading', { name: 'Why this letter is B1' })).toBeVisible()
    expect(screen.getByText('All four points are answered.')).toBeVisible()
    expect(screen.getByText('Der Brief ist höflich und klar.')).toBeVisible()
  })

  test('is marked as studied, and the mark is undone, with the server asked each time', async () => {
    const { user } = await show()
    await user.click(screen.getByRole('button', { name: 'Mark as studied' }))
    expect(setStudied).toHaveBeenCalledWith('heizung', true)
    const undo = await screen.findByRole('button', { name: 'Studied. Tap to undo.' })
    expect(undo).toHaveAttribute('aria-pressed', 'true')
    await user.click(undo)
    expect(setStudied).toHaveBeenLastCalledWith('heizung', false)
    expect(await screen.findByRole('button', { name: 'Mark as studied' })).toBeVisible()
  })

  test('keeps the old state and says so when the mark did not save', async () => {
    vi.mocked(setStudied).mockResolvedValueOnce('error')
    const { user } = await show()
    await user.click(screen.getByRole('button', { name: 'Mark as studied' }))
    expect(await screen.findByText('That did not save. Try again.')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Mark as studied' })).toBeVisible()
  })

  test('has previous and next with the place in the set', async () => {
    await show('en', false, 'kurs')
    const pager = screen.getByRole('navigation', { name: 'Letters, 2 of 3' })
    expect(within(pager).getByRole('link', { name: /Previous/ })).toHaveAttribute('href', '/exams/dtz-b1/practise/learning/writing/letters/heizung')
    expect(within(pager).getByRole('link', { name: /Next/ })).toHaveAttribute('href', '/exams/dtz-b1/practise/learning/writing/letters/einladung')
    expect(within(pager).getByText('2 / 3')).toBeVisible()
  })

  test('has no previous at the first letter and no next at the last', async () => {
    await show('en', false, 'heizung')
    expect(screen.queryByRole('link', { name: /Previous/ })).toBeNull()
    expect(screen.getByRole('link', { name: /Next/ })).toBeVisible()
  })
})

describe('round 1 of the review (#195)', () => {
  test('shows the remembered view after an in-app navigation, where no script in the page has run', async () => {
    localStorage.setItem('study-view', 'full')
    await show()
    expect(document.documentElement.dataset.studyView).toBe('full')
    expect(screen.getByRole('radio', { name: 'Full letter' })).toBeChecked()
  })

  test('says the mark did not save when the request fails, as offline', async () => {
    vi.mocked(setStudied).mockRejectedValueOnce(new TypeError('offline'))
    const { user } = await show()
    await user.click(screen.getByRole('button', { name: 'Mark as studied' }))
    expect(await screen.findByText('That did not save. Try again.')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Mark as studied' })).toBeVisible()
  })

  test('says the phrase did not work when the request fails', async () => {
    vi.mocked(practisePhrase).mockRejectedValueOnce(new TypeError('offline'))
    const { user } = await show()
    await user.click(screen.getByRole('button', { name: 'Könnten Sie mir bitte' }))
    await user.click(screen.getByRole('button', { name: 'Practise this phrase' }))
    expect(await screen.findByText('That did not work. Try again.')).toBeVisible()
  })

  test('says that the kind of phrase is switched off, with the way to the settings', async () => {
    vi.mocked(practisePhrase).mockResolvedValueOnce('off')
    const { user } = await show()
    await user.click(screen.getByRole('button', { name: 'Könnten Sie mir bitte' }))
    await user.click(screen.getByRole('button', { name: 'Practise this phrase' }))
    expect(await screen.findByText('This kind of phrase is switched off in your review settings.')).toBeVisible()
    expect(screen.getByRole('link', { name: 'Review settings' })).toHaveAttribute('href', '/settings#phrase-cards')
  })

  test('has one close button on the phrase sheet', async () => {
    const { user } = await show()
    await user.click(screen.getByRole('button', { name: 'Könnten Sie mir bitte' }))
    expect(within(screen.getByRole('dialog')).getAllByRole('button', { name: 'Close' })).toHaveLength(1)
  })
})

describe('round 2 of the review (#195)', () => {
  test('asks to sign in again, with a way back to this letter, when the session has ended', async () => {
    vi.mocked(setStudied).mockResolvedValueOnce('signedOut')
    const { user } = await show()
    await user.click(screen.getByRole('button', { name: 'Mark as studied' }))
    expect(await screen.findByText('Your session ended.')).toBeVisible()
    expect(screen.getByRole('link', { name: 'Sign in again' })).toHaveAttribute('href', '/en/login?next=%2Fen%2Fexams%2Fdtz-b1%2Fpractise%2Flearning%2Fwriting%2Fletters%2Fheizung')
    expect(screen.getByRole('button', { name: 'Mark as studied' })).toBeVisible()
  })

  test('asks the same in the phrase sheet', async () => {
    vi.mocked(practisePhrase).mockResolvedValueOnce('signedOut')
    const { user } = await show()
    await user.click(screen.getByRole('button', { name: 'Könnten Sie mir bitte' }))
    await user.click(screen.getByRole('button', { name: 'Practise this phrase' }))
    expect(await screen.findByRole('link', { name: 'Sign in again' })).toBeVisible()
  })

  test('announces a mark that did not save in a polite live region', async () => {
    vi.mocked(setStudied).mockResolvedValueOnce('error')
    const { user } = await show()
    await user.click(screen.getByRole('button', { name: 'Mark as studied' }))
    const notice = await screen.findByText('That did not save. Try again.')
    expect(notice.closest('[aria-live="polite"]')).not.toBeNull()
  })

  test('names the audio button of every sentence of an A2 version by its sentence', async () => {
    const view = (await source.letterView('heizung'))!
    const a2 = view.letter.sections.flatMap((section) => section.a2)
    for (const sentence of a2) sentence.audio = `${sentence.id}.mp3`
    render(
      <NextIntlClientProvider locale="en" messages={enMessages} timeZone="UTC">
        <StudyAudio letter={view.letter}>
          <LetterReader account={7} letters={await source.letters()} studied={false} view={view} />
        </StudyAudio>
      </NextIntlClientProvider>,
    )

    const buttons = screen.getAllByRole('button', { name: 'Listen to this sentence' })
    expect(buttons).toHaveLength(a2.length)
    const described = buttons.map((button) => document.getElementById(button.getAttribute('aria-describedby')!)?.textContent)
    expect(described).toEqual(a2.map(({ german }) => german))
    expect(new Set(buttons.map((button) => button.getAttribute('aria-describedby'))).size).toBe(a2.length)
  })
})

describe('a colour for each section (#205)', () => {
  /** The section an element takes its colour from: 1 greeting and opening, 2 to 5 the points, 6 closing and sign-off. */
  const section = (element: Element) => element.closest('[data-section]')?.getAttribute('data-section')

  test("each of the task's points carries its point's colour, with the number on the mark", async () => {
    await show()
    const points = screen.getAllByRole('listitem')
    expect(points.map(section)).toEqual(['2', '3', '4', '5'])
    expect(points.map((point) => point.querySelector('.study-mark')?.textContent)).toEqual(['1', '2', '3', '4'])
    // The style sheet takes the list's own numbers away: a screen reader gets the number in words, and the list its role.
    const spoken = (point: Element) => [...point.childNodes].filter((node) => !(node instanceof Element && node.getAttribute('aria-hidden') === 'true')).map((node) => node.textContent).join(' ')
    expect(points.map(spoken)).toEqual([
      'Point 1 Beschreiben Sie das Problem.',
      'Point 2 Sagen Sie, seit wann es so ist.',
      'Point 3 Fragen Sie nach einem Termin für die Reparatur.',
      'Point 4 Sagen Sie, bis wann Sie eine Antwort brauchen.',
    ])
    expect(screen.getByRole('list')).toHaveAttribute('role', 'list')
    expect(within(points[0]).getByText('Point 1')).toHaveAttribute('lang', 'en')
  })

  test('each block of the letter has its colour, and so has every sentence in it, for the full letter', async () => {
    const { container } = await show()
    const blocks = [...container.querySelectorAll('.study-block')]
    expect(blocks.map(section)).toEqual(['1', '2', '3', '4', '5', '6'])
    for (const block of blocks) {
      const sentences = [...block.querySelectorAll('.study-sentence, .study-signature')]
      expect(sentences.length).toBeGreaterThan(0)
      for (const sentence of sentences) expect(section(sentence)).toBe(section(block))
    }
  })

  test("a point's badge, its number buttons and its A2/B1 contrast take the point's colour", async () => {
    await show()
    const heading = screen.getByRole('heading', { level: 3, name: /^Point 2/ })
    const chip = within(heading).getByText('Point 2')
    expect(chip).toHaveClass('study-point-chip')
    expect(section(chip)).toBe('3')
    for (const badge of screen.getAllByRole('button', { name: 'Highlight point 2' })) expect(section(badge)).toBe('3')
    expect(section(screen.getByRole('group', { name: 'A2 against B1 for point 2' }))).toBe('3')
  })
})

describe('round 1 of the review (#205)', () => {
  test('all six sections head their block with a chip', async () => {
    await show()
    const chips = screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.querySelector('.study-point-chip')?.textContent)
    expect(chips).toEqual(['Greeting and opening', 'Point 1', 'Point 2', 'Point 3', 'Point 4', 'Closing'])
  })

  test('a linked phrase is inline text, so that its comma stays with it, and opens by Enter and by Space', async () => {
    await show()
    const phrase = () => screen.getByRole('button', { name: 'Könnten Sie mir bitte' })
    expect(phrase().tagName).toBe('SPAN')
    expect(phrase()).toHaveAttribute('tabindex', '0')
    for (const key of ['Enter', ' ']) {
      await act(async () => { fireEvent.keyDown(phrase(), { key }) })
      expect(screen.getByRole('dialog', { name: 'Könnten Sie mir bitte …' })).toBeInTheDocument()
      // The phrase opens its sheet, not the translation of its sentence.
      expect(screen.queryByText('Could you please give me an appointment', { exact: false })).toBeNull()
      await click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Close' }))
    }
  })
})

describe('round 2 of the review (#205)', () => {
  test('selecting words in a phrase does not press it: they can be copied', async () => {
    await show()
    const phrase = screen.getByRole('button', { name: 'Könnten Sie mir bitte' })
    window.getSelection()!.selectAllChildren(phrase)
    await click(phrase)
    expect(screen.queryByRole('dialog')).toBeNull()
    window.getSelection()!.removeAllRanges()
    await click(phrase)
    expect(screen.getByRole('dialog', { name: 'Könnten Sie mir bitte …' })).toBeInTheDocument()
  })
})
