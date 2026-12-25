import { NextIntlClientProvider } from 'next-intl'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { act, fireEvent, render, screen, within } from '@/test/render'
import bnMessages from '../../../../messages/bn.json'
import enMessages from '../../../../messages/en.json'
import { checkDictation } from './check'
import { DictationList } from './dictation-list'
import { describeBothDesigns, inDesign, isPlayer } from '@/test/designs'
import { DictationScreen } from './dictation-screen'
import type { DictationTask, DictationView } from './types'

vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => <a href={String(href)} {...props}>{children}</a>,
}))

const SENTENCE = 'Sie können es am Donnerstag ab 10 Uhr holen.'
const view: DictationView = {
  id: 4,
  part: 'hoeren-1',
  sentences: [
    { checked: null, index: 0, number: 1, seconds: 3.2 },
    // The sentence between failed its check: the page counts on, the place stays.
    { checked: null, index: 2, number: 2, seconds: 2.1 },
  ],
  topic: 'einkaufen',
}

let checks: { given: string; sentence: number }[]
let reply: () => Promise<Response>
async function server(url: string, init: RequestInit = {}) {
  if (/\/exams\/dtz-b1\/practise\/dictation\/4\/clip\/\d$/.test(url)) return new Response(new Blob(['ID3 clip']))
  if (!/^\/(?:en|bn)\/exams\/dtz-b1\/practise\/dictation\/4\/check$/.test(url)) throw new Error(`asked for ${url}`)
  const sent = JSON.parse(String(init.body)) as { given: string; sentence: number }
  checks.push(sent)
  return reply()
}
const checkedReply = (given: string) => Response.json({ checked: { ...checkDictation(SENTENCE, given), given, sentence: SENTENCE }, kind: 'checked' })

beforeEach(() => {
  checks = []
  reply = async () => checkedReply(checks.at(-1)!.given)
  vi.stubGlobal('fetch', vi.fn(server))
  URL.createObjectURL = vi.fn(() => 'blob:clip')
  URL.revokeObjectURL = vi.fn()
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const show = (shown: DictationView = view, locale: 'bn' | 'en' = 'en') =>
  render(
    <NextIntlClientProvider locale={locale} messages={locale === 'en' ? enMessages : bnMessages} timeZone="UTC">
      {inDesign(<DictationScreen view={shown} />)}
    </NextIntlClientProvider>,
  )
const settle = () => act(async () => void (await new Promise((resolve) => setTimeout(resolve, 0))))
const first = () => screen.getByRole('region', { name: 'Sentence 1' })

describeBothDesigns('dictation (#146)', () => {
  test('each sentence has its clip to play as often as one likes, also slower, and no words of it before checking', async () => {
    show()
    await settle()
    expect(within(first()).getByRole('button', { name: 'Play' })).toBeInTheDocument()
    expect(within(first()).getByRole('button', { name: 'Slower' })).toBeInTheDocument()
    expect(screen.getAllByRole('region', { name: /^Sentence/ })).toHaveLength(2)
    expect(document.body.textContent).not.toContain('Donnerstag')
    const field = within(first()).getByRole('textbox', { name: 'What you hear' })
    expect(field).toHaveAttribute('lang', 'de')
    expect(field).toHaveAttribute('spellcheck', 'false')
  })

  test('checking shows the sentence, and word by word what was right, wrong, or only a hint', async () => {
    show()
    await settle()
    fireEvent.change(within(first()).getByRole('textbox'), { target: { value: 'sie können es am Donnerstag ab 11 Uhr holen' } })
    fireEvent.click(within(first()).getByRole('button', { name: 'Check' }))
    await settle()

    expect(checks).toEqual([{ given: 'sie können es am Donnerstag ab 11 Uhr holen', sentence: 0 }])
    expect(within(first()).getByText('Not quite')).toBeInTheDocument()
    expect(within(first()).getByText(SENTENCE)).toBeInTheDocument()
    const words = within(within(first()).getByRole('list', { name: 'Word by word' })).getAllByRole('listitem')
    expect(words.map((word) => word.textContent)).toContain('elf: wrong, it is zehn')
    expect(words.map((word) => word.textContent)).toContain('sie: right, capital or small letter')
    // What was written stays, to change it and check again.
    expect(within(first()).getByRole('textbox')).toHaveValue('sie können es am Donnerstag ab 11 Uhr holen')
  })

  test('a noun without its capital letter is marked as a mistake and says how it is written (#166)', async () => {
    show()
    await settle()
    fireEvent.change(within(first()).getByRole('textbox'), { target: { value: 'Sie können es am donnerstag ab 10 Uhr holen' } })
    fireEvent.click(within(first()).getByRole('button', { name: 'Check' }))
    await settle()

    expect(within(first()).getByText('Not quite')).toBeInTheDocument()
    const words = within(within(first()).getByRole('list', { name: 'Word by word' })).getAllByRole('listitem')
    expect(words.map((word) => word.textContent)).toContain('donnerstag: capital letter: Donnerstag')
  })

  test('a right sentence is called so; digits and words count alike', async () => {
    show()
    await settle()
    fireEvent.change(within(first()).getByRole('textbox'), { target: { value: 'Sie können es am Donnerstag ab zehn Uhr holen.' } })
    fireEvent.click(within(first()).getByRole('button', { name: 'Check' }))
    await settle()
    expect(within(first()).getByText('Right')).toBeInTheDocument()
  })

  test('when the check does not work, what was written stays and it can be tried again', async () => {
    reply = async () => {
      throw new TypeError('offline')
    }
    show()
    await settle()
    fireEvent.change(within(first()).getByRole('textbox'), { target: { value: 'ab 10 Uhr' } })
    fireEvent.click(within(first()).getByRole('button', { name: 'Check' }))
    await settle()
    expect(within(first()).getByRole('alert')).toHaveTextContent('That did not work. What you wrote is still here. Please try again.')
    expect(within(first()).getByRole('textbox')).toHaveValue('ab 10 Uhr')
  })

  test("a sentence is counted on the page, and named by its place to the server", async () => {
    show()
    await settle()
    const second = screen.getByRole('region', { name: 'Sentence 2' })
    fireEvent.change(within(second).getByRole('textbox'), { target: { value: 'Gleis 5' } })
    fireEvent.click(within(second).getByRole('button', { name: 'Check' }))
    await settle()
    expect(checks).toEqual([{ given: 'Gleis 5', sentence: 2 }])
    expect(vi.mocked(fetch).mock.calls.map(([url]) => String(url))).toContain('/en/exams/dtz-b1/practise/dictation/4/clip/2')
  })

  test('a sentence checked before shows how it was', () => {
    const given = 'Sie können es am Donnerstag ab 10 Uhr holen'
    show({ ...view, sentences: [{ checked: { ...checkDictation(SENTENCE, given), given, sentence: SENTENCE }, index: 0, number: 1, seconds: 3.2 }, view.sentences[1]] })
    expect(within(first()).getByText('Right')).toBeInTheDocument()
    expect(within(first()).getByRole('textbox')).toHaveValue(given)
  })

  test('in Bangla, the sentence stays German', async () => {
    show(view, 'bn')
    await settle()
    expect(screen.getAllByRole('region').length).toBeGreaterThan(1)
    expect(document.body.textContent).not.toMatch(/ExamDictation\./)
  })
})

describeBothDesigns('the player around dictation', () => {
  test('the bar says how many sentences are checked; the title stands below the bar', async () => {
    const { container } = show()
    await settle()
    expect(container.querySelector('.ds-pl') !== null).toBe(isPlayer())
    if (!isPlayer()) return void expect(screen.getByRole('heading', { level: 1, name: /Dictation/ })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: /Dictation/ })).toBeInTheDocument()
    fireEvent.change(within(first()).getByRole('textbox'), { target: { value: 'ab 10 Uhr' } })
    fireEvent.click(within(first()).getByRole('button', { name: 'Check' }))
    await settle()
    expect(screen.getByRole('progressbar', { name: '1 of 2 sentences checked' })).toHaveAttribute('aria-valuenow', '1')
  })
})

describe('the list of dictations (#146)', () => {
  const tasks: DictationTask[] = [{ id: 4, part: 'hoeren-1', right: 1, sentences: 2, topic: 'einkaufen' }]
  const list = (shown: DictationTask[], locale: 'bn' | 'en' = 'en') =>
    render(
      <NextIntlClientProvider locale={locale} messages={locale === 'en' ? enMessages : bnMessages} timeZone="UTC">
        <DictationList tasks={shown} />
      </NextIntlClientProvider>,
    )

  test('holds every checked task of Hören 1 and 2, with how many sentences were right', () => {
    list(tasks)
    const link = screen.getByRole('link', { name: /Hören Teil 1/ })
    expect(link).toHaveAttribute('href', '/exams/dtz-b1/practise/dictation/4')
    expect(link).toHaveTextContent('1 of 2 sentences right')
  })

  test.each([
    ['en', /^Nothing for dictation yet/],
    ['bn', /^শ্রুতলিপির জন্য এখনো কিছু নেই/],
  ] as const)('without one it says how to get one (%s)', (locale, text) => {
    list([], locale)
    expect(screen.getByText(text)).toBeInTheDocument()
  })
})
