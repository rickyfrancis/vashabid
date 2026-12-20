import { NextIntlClientProvider } from 'next-intl'
import { beforeEach, expect, test, vi } from 'vitest'

import { describeBothDesigns, inDesign, isPlayer } from '@/test/designs'
import { act, fireEvent, render, screen, within } from '@/test/render'
import bnMessages from '../../../../messages/bn.json'
import enMessages from '../../../../messages/en.json'
import { QuickCheck } from './quick-check'

const { actions } = vi.hoisted(() => ({
  actions: { finishQuickCheck: vi.fn(), nextQuickCheckGroup: vi.fn(), quickCheckQuestions: vi.fn(), setExamPath: vi.fn() },
}))
vi.mock('./actions', () => actions)
vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => (
    <a href={String(href)} {...props}>
      {children}
    </a>
  ),
}))

const group = {
  next: { id: 3, rank: 30 },
  words: [
    { headword: 'die Miete', id: 1 },
    { headword: 'wohnen', id: 2 },
    { headword: 'der Vermieter', id: 3 },
  ],
}

const show = (locale: 'bn' | 'en' = 'en') =>
  render(
    <NextIntlClientProvider locale={locale} messages={locale === 'en' ? enMessages : bnMessages} timeZone="UTC">
      {inDesign(<QuickCheck from="wohnen" group={group} />)}
    </NextIntlClientProvider>,
  )

// jsdom scrolls nowhere.
HTMLElement.prototype.scrollIntoView = () => {}

beforeEach(() => {
  for (const action of Object.values(actions)) action.mockReset()
})

const twoQuestions = {
  kind: 'questions',
  questions: [
    { headword: 'die Miete', language: 'en', options: ['rent', 'key', 'floor'], wordId: 1 },
    { headword: 'wohnen', language: 'en', options: ['to pay', 'to live', 'to move'], wordId: 2 },
  ],
  token: 'token-1',
}

describeBothDesigns('the quick check (#145)', () => {
  test('each word is a checkbox named by the German word, which can be ticked and unticked before going on', () => {
    show()
    const words = within(screen.getByRole('group', { name: 'Tick the words you already know' }))
    const miete = words.getByRole('checkbox', { name: 'die Miete' })
    expect(miete.closest('[lang="de"]') ?? miete.parentElement?.querySelector('[lang="de"]')).not.toBeNull()

    fireEvent.click(miete)
    fireEvent.click(words.getByRole('checkbox', { name: 'wohnen' }))
    fireEvent.click(miete)

    expect(miete).not.toBeChecked()
    expect(words.getByRole('checkbox', { name: 'wohnen' })).toBeChecked()
    expect(actions.quickCheckQuestions).not.toHaveBeenCalled()
  })

  test('asks the ticked words, takes back the tick of a wrong answer and announces it in the one status region', async () => {
    actions.quickCheckQuestions.mockResolvedValue(twoQuestions)
    actions.finishQuickCheck.mockResolvedValue({ kind: 'done', outcome: { known: 2, takenBack: [{ headword: 'wohnen', id: 2 }] } })
    show()
    // There from the start and empty, so that what it says later is read out.
    const status = screen.getByRole('status')
    expect(status).toBeEmptyDOMElement()
    for (const name of ['die Miete', 'wohnen', 'der Vermieter']) fireEvent.click(screen.getByRole('checkbox', { name }))

    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Go on' })))
    expect(actions.quickCheckQuestions).toHaveBeenCalledWith([1, 2, 3], 'en')
    expect(screen.getByRole('heading', { name: /Question 1 of 2/ })).toHaveFocus()
    expect(screen.getByText('die Miete', { selector: '[lang="de"]' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'rent' })).toHaveAttribute('lang', 'en')
    fireEvent.click(screen.getByRole('button', { name: 'rent' }))
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'to pay' })))

    expect(actions.finishQuickCheck).toHaveBeenCalledWith({
      answers: [
        { choice: 'rent', wordId: 1 },
        { choice: 'to pay', wordId: 2 },
      ],
      ticked: [1, 2, 3],
      token: 'token-1',
    })
    expect(screen.getByRole('heading', { name: '2 words are now known words.' })).toHaveFocus()
    expect(screen.getByRole('status')).toBe(status)
    expect(status).toHaveTextContent('Not quite: the tick on wohnen was taken back.')
    expect(within(status).getByText('wohnen')).toHaveAttribute('lang', 'de')
  })

  test('options in Bangla say so', async () => {
    actions.quickCheckQuestions.mockResolvedValue({
      kind: 'questions',
      questions: [{ headword: 'die Miete', language: 'bn', options: ['ভাড়া', 'চাবি', 'তলা'], wordId: 1 }],
      token: 'token-bn',
    })
    show('bn')
    fireEvent.click(screen.getByRole('checkbox', { name: 'die Miete' }))
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'এগিয়ে যান' })))
    expect(actions.quickCheckQuestions).toHaveBeenCalledWith([1], 'bn')
    expect(screen.getByRole('button', { name: 'ভাড়া' })).toHaveAttribute('lang', 'bn')
  })

  test('goes on to the next group from the last word shown, and with nothing ticked asks nothing', async () => {
    actions.quickCheckQuestions.mockResolvedValue({ kind: 'questions', questions: [], token: 'token-0' })
    actions.finishQuickCheck.mockResolvedValue({ kind: 'done', outcome: { known: 0, takenBack: [] } })
    actions.nextQuickCheckGroup.mockResolvedValue({ group: { next: null, words: [{ headword: 'der Schlüssel', id: 9 }] }, kind: 'group' })
    show()

    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Go on' })))
    expect(actions.finishQuickCheck).toHaveBeenCalledWith({ answers: [], ticked: [], token: 'token-0' })
    expect(screen.getByRole('heading', { name: 'No word became a known word.' })).toHaveFocus()

    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Next 20 words' })))
    expect(actions.nextQuickCheckGroup).toHaveBeenCalledWith('wohnen', { id: 3, rank: 30 })
    expect(screen.getByRole('checkbox', { name: 'der Schlüssel' })).toBeVisible()
  })

  test('a double tap sends one request', async () => {
    let answer: (value: unknown) => void = () => {}
    actions.quickCheckQuestions.mockReturnValue(new Promise((resolve) => (answer = resolve)))
    actions.finishQuickCheck.mockReturnValue(new Promise(() => {}))
    show()
    fireEvent.click(screen.getByRole('checkbox', { name: 'wohnen' }))

    const goOn = screen.getByRole('button', { name: 'Go on' })
    act(() => {
      fireEvent.click(goOn)
      fireEvent.click(goOn)
    })
    expect(actions.quickCheckQuestions).toHaveBeenCalledTimes(1)

    await act(async () => answer({ kind: 'questions', questions: [twoQuestions.questions[1]], token: 'token-2' }))
    const right = screen.getByRole('button', { name: 'to live' })
    act(() => {
      fireEvent.click(right)
      fireEvent.click(right)
    })
    expect(actions.finishQuickCheck).toHaveBeenCalledTimes(1)
  })

  test('a group the server can no longer check is started again, not asked again', async () => {
    actions.quickCheckQuestions.mockResolvedValue(twoQuestions)
    actions.finishQuickCheck.mockResolvedValue({ kind: 'invalid' })
    actions.nextQuickCheckGroup.mockResolvedValue({ group, kind: 'group' })
    show()
    fireEvent.click(screen.getByRole('checkbox', { name: 'die Miete' }))
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Go on' })))
    fireEvent.click(screen.getByRole('button', { name: 'rent' }))
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'to live' })))

    expect(screen.queryByRole('heading', { name: /Question/ })).toBeNull()
    expect(screen.getByText(/Please start again/)).toBeVisible()
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Start again' })))
    expect(actions.nextQuickCheckGroup).toHaveBeenCalledWith('wohnen', null)
    expect(screen.getByRole('checkbox', { name: 'die Miete' })).not.toBeChecked()
    expect(screen.getByRole('heading', { name: /Group 1/ })).toHaveFocus()
  })

  test('a failed request keeps the ticks and can be sent again', async () => {
    actions.quickCheckQuestions.mockResolvedValueOnce({ kind: 'error' }).mockResolvedValueOnce({ kind: 'questions', questions: [], token: 'token-3' })
    actions.finishQuickCheck.mockResolvedValue({ kind: 'done', outcome: { known: 1, takenBack: [] } })
    show()
    fireEvent.click(screen.getByRole('checkbox', { name: 'wohnen' }))

    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Go on' })))
    expect(screen.getByRole('alert')).toHaveTextContent('That did not work. Your ticks are still here: please try again.')
    expect(screen.getByRole('checkbox', { name: 'wohnen' })).toBeChecked()

    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Go on' })))
    expect(actions.finishQuickCheck).toHaveBeenCalledWith({ answers: [], ticked: [2], token: 'token-3' })
    expect(screen.getByRole('heading', { name: '1 word is now a known word.' })).toBeVisible()
  })

  test('speaks Bangla in the interface, German words stay German', () => {
    show('bn')
    expect(screen.getByRole('checkbox', { name: 'die Miete' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'এগিয়ে যান' })).toBeVisible()
  })
})

describeBothDesigns('the player around the quick check', () => {
  test('in the player the bar says which question it is, and going on stands in the answer bar', async () => {
    actions.quickCheckQuestions.mockResolvedValue(twoQuestions)
    show()
    expect(document.querySelector('.ds-pl') !== null).toBe(isPlayer())
    fireEvent.click(screen.getByRole('checkbox', { name: 'die Miete' }))
    if (isPlayer()) expect(document.querySelector('.ds-pl-answerbar')).toContainElement(screen.getByRole('button', { name: 'Go on' }))
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Go on' })))
    expect(screen.queryByRole('progressbar', { name: /Question 1 of 2/ })?.getAttribute('aria-valuenow') ?? null).toBe(isPlayer() ? '1' : null)
  })
})
