import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, test, vi } from 'vitest'

import bnMessages from '../../../messages/bn.json'
import enMessages from '../../../messages/en.json'
import { SignupProvider } from '@/features/auth/signup-link'
import type { SupportMode } from '@/features/i18n/support-mode'
import { SupportModeProvider } from '@/features/i18n/support-mode-provider'
import { richTextParagraphs } from '@/lib/payload/fields'
import { act, fireEvent, render, screen, within } from '@/test/render'
import { GrammarDetailPageContent } from './detail-page-content'
import type { GrammarDetailPageViewModel } from './types'

const { recordExerciseResult, setGrammarTopicDone, submitFeedback } = vi.hoisted(() => ({
  recordExerciseResult: vi.fn(async () => 'kept'),
  setGrammarTopicDone: vi.fn(),
  submitFeedback: vi.fn(),
}))
vi.mock('@/features/learning/grammar-path-actions', () => ({ recordExerciseResult, setGrammarTopicDone }))
vi.mock('@/features/feedback/actions', () => ({ submitFeedback }))

vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => (
    <a href={String(href)} {...props}>
      {children}
    </a>
  ),
}))

const cell = (text: string, headerState = 0) => ({
  backgroundColor: null,
  children: [
    {
      children: [{ detail: 0, format: 0, mode: 'normal', style: '', text, type: 'text', version: 1 }],
      direction: null,
      format: '',
      indent: 0,
      textFormat: 0,
      type: 'paragraph',
      version: 1,
    },
  ],
  colSpan: 1,
  direction: null,
  format: '',
  headerState,
  indent: 0,
  rowSpan: 1,
  type: 'tablecell',
  version: 1,
})
const row = (...cells: ReturnType<typeof cell>[]) => ({
  children: cells,
  direction: null,
  format: '',
  indent: 0,
  type: 'tablerow',
  version: 1,
})
/** An explanation as the Wörter import converts it: a table of endings. */
const richTextWithTable = {
  root: {
    children: [
      {
        children: [row(cell('', 1), cell('haben', 1)), row(cell('ich', 0), cell('habe gemacht', 0))],
        direction: null,
        format: '',
        indent: 0,
        type: 'table',
        version: 1,
      },
    ],
    direction: null,
    format: '',
    indent: 0,
    type: 'root',
    version: 1,
  },
} as unknown as GrammarDetailPageViewModel['support']['english']['explanations'][number]['text']

const topic = (
  overrides: Partial<GrammarDetailPageViewModel> = {},
): GrammarDetailPageViewModel => ({
  category: 'Verbs: past',
  cefrLevel: 'A2',
  englishTitle: 'Perfekt with haben',
  examples: [
    {
      germanSentence: 'Ich bin nach Berlin gereist.',
      support: {
        bangla: 'গতিবাচক, তাই sein।',
        english: 'reisen expresses movement.',
      },
    },
  ],
  exerciseSets: [],
  firstBatch: 4,
  grammarPath: null,
  grammarExamples: [],
  hiddenGrammarExamples: 0,
  links: [{ title: 'Das Perfekt', url: 'https://example.org/perfekt' }],
  name: 'Perfekt mit haben und sein',
  order: 24,
  prerequisites: [
    { cefrLevel: 'A1', englishTitle: 'sein and haben', slug: 'sein-haben' },
    { cefrLevel: 'A1', englishTitle: 'The verb in second position', slug: 'verb-second' },
  ],
  relatedWords: [
    {
      article: null,
      cefrLevel: 'A1',
      headword: 'reisen',
      slug: 'reisen',
      support: { bangla: null, english: 'to travel' },
      wordType: 'verb',
    },
  ],
  scenarios: [
    {
      cefrLevel: 'A2',
      situationType: 'travel',
      slug: 'am-bahnhof-fragen',
      title: 'Am Bahnhof fragen',
    },
  ],
  sentenceShare: 6.5,
  slug: 'perfekt-mit-haben-und-sein',
  summary: 'The Perfekt is haben or sein plus the past participle.',
  support: {
    bangla: {
      commonMistakes: ['ভুল সহায়ক ক্রিয়া।'],
      explanations: [{ credit: null, text: richTextParagraphs('বাংলা ব্যাখ্যা এখানে।') }],
    },
    english: {
      commonMistakes: ['Using haben with verbs of movement.'],
      explanations: [
        {
          credit: {
            license: 'CC BY 4.0',
            title: 'Das Perfekt – The perfect tense',
            url: 'https://boisestate.pressbooks.pub/grammardeutschimblickgerm101/chapter/das-perfekt/',
          },
          text: richTextParagraphs('The Perfekt combines haben or sein.'),
        },
        { credit: null, text: richTextWithTable },
      ],
    },
  },
  topics: [{ name: 'Grammatik', slug: 'grammatik' }],
  ...overrides,
})

function renderDetail(
  value: GrammarDetailPageViewModel,
  supportMode: SupportMode = 'en',
  keepsResults = false,
) {
  return render(
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <SupportModeProvider initialMode={supportMode}>
        <GrammarDetailPageContent keepsResults={keepsResults} topic={value} />
      </SupportModeProvider>
    </NextIntlClientProvider>,
  )
}

describe('GrammarDetailPageContent', () => {
  test('presents the English title, the German title and the summary', () => {
    renderDetail(topic())

    expect(screen.getByRole('heading', { level: 1, name: 'Perfekt with haben' })).toBeInTheDocument()
    expect(screen.getByText('Perfekt mit haben und sein')).toHaveAttribute('lang', 'de')
    expect(screen.getByText('The Perfekt is haben or sein plus the past participle.')).toBeInTheDocument()
  })

  test('renders every explanation as rich text, tables as real tables', () => {
    renderDetail(topic())

    expect(screen.getByText('The Perfekt combines haben or sein.')).toBeInTheDocument()
    const table = screen.getByRole('table')
    expect(within(table).getByText('habe gemacht')).toBeInTheDocument()
    expect(within(table).getAllByRole('row')).toHaveLength(2)
    // A wide table scrolls in a box a keyboard reaches, named by the heading and the language (#242).
    expect(screen.getByRole('region', { name: 'Explanation English' })).toHaveAttribute('tabindex', '0')
  })

  test('links the topics it builds on to their pages', () => {
    renderDetail(topic())

    const prerequisites = screen.getByRole('region', { name: 'Builds on' })
    expect(within(prerequisites).getByRole('link', { name: /sein and haben/ })).toHaveAttribute(
      'href',
      '/grammar/sein-haben',
    )
    expect(within(prerequisites).getByRole('link', { name: /The verb in second position/ })).toHaveAttribute(
      'href',
      '/grammar/verb-second',
    )
  })

  test('says when a topic builds on no other topic', () => {
    renderDetail(topic({ prerequisites: [] }))

    expect(screen.getByText('A starting point: builds on no other topic')).toBeInTheDocument()
  })

  test("shows the learning order, the category and Wörter's measured figures at a glance", () => {
    renderDetail(topic())

    const facts = screen.getByRole('heading', { name: 'At a glance' }).parentElement as HTMLElement
    expect(within(facts).getByText('Topic 24')).toBeInTheDocument()
    expect(within(facts).getByText('Verbs: past')).toBeInTheDocument()
    expect(within(facts).getByText('Batch 4')).toBeInTheDocument()
    expect(within(facts).getByText('6.5% of sentences')).toBeInTheDocument()
  })

  test('opens the outside links in a new tab', () => {
    renderDetail(topic())

    expect(screen.getByRole('link', { name: 'Das Perfekt' })).toMatchObject({
      href: 'https://example.org/perfekt',
      rel: 'noopener noreferrer',
      target: '_blank',
    })
  })

  test('shows only English in English support mode', () => {
    renderDetail(topic(), 'en')

    expect(
      screen.getByText('The Perfekt combines haben or sein.'),
    ).toBeInTheDocument()
    expect(screen.queryByText('বাংলা ব্যাখ্যা এখানে।')).not.toBeInTheDocument()
  })

  test('shows only Bangla in Bangla support mode when it is approved', () => {
    renderDetail(topic(), 'bn')

    expect(screen.getByText('বাংলা ব্যাখ্যা এখানে।')).toBeInTheDocument()
    expect(
      screen.queryByText('The Perfekt combines haben or sein.'),
    ).not.toBeInTheDocument()
  })

  test('credits an explanation from an outside source right under its text, and one of our own not at all', () => {
    renderDetail(topic())

    const [credit, ...others] = screen.getAllByTestId('explanation-credit')
    expect(others).toEqual([])
    expect(credit).toHaveTextContent('Adapted from: Das Perfekt – The perfect tense')
    expect(credit).toHaveTextContent('License: CC BY 4.0')
    expect(credit.parentElement).toHaveTextContent(/^The Perfekt combines haben or sein\.Adapted from/)
  })

  test('shows both explanations side by side in combined mode', () => {
    renderDetail(topic(), 'both')

    expect(
      screen.getByText('The Perfekt combines haben or sein.'),
    ).toBeInTheDocument()
    expect(screen.getByText('বাংলা ব্যাখ্যা এখানে।')).toBeInTheDocument()
  })

  test('explains the English fallback when Bangla is unavailable', () => {
    renderDetail(topic({ support: { ...topic().support, bangla: null } }), 'bn')

    expect(
      screen.getByText('The Perfekt combines haben or sein.'),
    ).toBeInTheDocument()
    expect(
      screen.getAllByRole('note').some((note) =>
        note.textContent?.includes('Bangla guidance is not available'),
      ),
    ).toBe(true)
  })

  test('numbers examples and shows aligned learner support', () => {
    renderDetail(topic(), 'both')

    expect(screen.getByText('Ich bin nach Berlin gereist.')).toHaveAttribute(
      'lang',
      'de',
    )
    expect(screen.getByText('reisen expresses movement.')).toBeInTheDocument()
    expect(screen.getByText('গতিবাচক, তাই sein।')).toBeInTheDocument()
  })

  test('links related words to their word pages', () => {
    renderDetail(topic())

    const card = screen.getByTestId('grammar-related-word-reisen')

    expect(within(card).getByRole('link', { name: 'reisen' })).toHaveAttribute(
      'href',
      '/words/reisen',
    )
  })

  test('omits optional sections instead of rendering empty shells', () => {
    renderDetail(
      topic({
        examples: [],
        relatedWords: [],
        support: {
          bangla: null,
          english: {
            commonMistakes: [],
            explanations: [{ credit: null, text: richTextParagraphs('Only an explanation.') }],
          },
        },
        links: [],
        topics: [],
      }),
    )

    expect(
      screen.queryByRole('heading', { name: 'German examples' }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('heading', { name: 'Common mistakes' }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('heading', {
        name: 'Vocabulary that shows this pattern',
      }),
    ).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Read more' })).not.toBeInTheDocument()
  })

  test('never renders Bangla the view model withheld', () => {
    const withheld = topic({
      examples: [
        {
          germanSentence: 'Ich fange an.',
          support: { bangla: null, english: 'The prefix detaches.' },
        },
      ],
      support: { ...topic().support, bangla: null },
    })

    const { container } = renderDetail(withheld, 'both')

    expect(container.textContent).not.toContain('বাংলা ব্যাখ্যা এখানে।')
    expect(container.textContent).not.toContain('ভুল সহায়ক ক্রিয়া।')
    expect(container.textContent).not.toContain('গতিবাচক, তাই sein।')
  })

  test('offers a way back to the grammar index', () => {
    renderDetail(topic())

    expect(
      screen.getByRole('link', { name: 'Back to grammar index' }),
    ).toHaveAttribute('href', '/grammar')
  })
})

describe('GrammarDetailPageContent exercises', () => {
  test('a topic with exercises offers them in the player', () => {
    renderDetail(
      topic({
        exerciseSets: [
          {
            exercises: [
              {
                answers: [{ accepted: ['habe'] }],
                cefrLevel: null,
                credit: null,
                exerciseType: 'fill-in',
                grading: 'exact',
                hint: null,
                id: 7,
                instructions: 'Fill in haben or sein.',
                options: [],
                prompt: 'Ich ___ gegessen.',
              },
            ],
            set: 'vcp_01_01_fib',
          },
        ],
      }),
    )

    const section = screen.getByRole('region', { name: 'Exercises' })
    // A topic link of a mistake card or an exam item comes here (#147).
    expect(section).toHaveAttribute('id', 'exercises')
    expect(within(section).getByText('Fill in haben or sein.')).toBeInTheDocument()
    expect(within(section).getByRole('textbox', { name: 'Blank 1' })).toBeInTheDocument()
  })

  test('a topic without exercises has no player', () => {
    renderDetail(topic())

    expect(screen.queryByRole('region', { name: 'Exercises' })).not.toBeInTheDocument()
  })
})

describe('GrammarDetailPageContent scenario links', () => {
  test('links each scenario that practises this pattern', () => {
    renderDetail(topic())

    const card = screen.getByTestId('grammar-scenario-am-bahnhof-fragen')

    expect(within(card).getByRole('link')).toHaveAttribute(
      'href',
      '/scenarios/am-bahnhof-fragen',
    )
    expect(within(card).getByText('Travel')).toBeInTheDocument()
    expect(
      screen.getByRole('heading', {
        name: 'Conversations that use this pattern',
      }),
    ).toBeInTheDocument()
  })

  test('omits the section when no scenario uses this pattern', () => {
    renderDetail(topic({ scenarios: [] }))

    expect(
      screen.queryByRole('heading', {
        name: 'Conversations that use this pattern',
      }),
    ).not.toBeInTheDocument()
  })

  test("keeps a learner's exercise results, and shows each exercise's last result", () => {
    renderDetail(
      topic({ exerciseSets: [{ exercises: [fillIn], set: 'vcp_01_01_fib' }], grammarPath: pathOf({ lastResults: { 7: 'wrong' } }) }),
      'en',
      true,
    )

    expect(screen.getByText('Last time: not right')).toBeInTheDocument()
    fireEvent.change(screen.getByRole('textbox', { name: 'Blank 1' }), { target: { value: 'habe' } })
    fireEvent.click(screen.getByRole('button', { name: 'Check' }))

    expect(recordExerciseResult).toHaveBeenCalledWith(expect.objectContaining({ exerciseId: 7, given: { blanks: ['habe'] } }))
    expect(screen.queryByText(/not kept without an account/)).not.toBeInTheDocument()
  })

  test("says a visitor's results are not kept, and keeps none", () => {
    recordExerciseResult.mockClear()
    renderDetail(topic({ exerciseSets: [{ exercises: [fillIn], set: 'vcp_01_01_fib' }] }))

    expect(screen.getByText(/not kept without an account/)).toBeInTheDocument()
    fireEvent.change(screen.getByRole('textbox', { name: 'Blank 1' }), { target: { value: 'habe' } })
    fireEvent.click(screen.getByRole('button', { name: 'Check' }))
    expect(recordExerciseResult).not.toHaveBeenCalled()
  })

  test.each([
    ['en', enMessages, /sign up/i],
    ['bn', bnMessages, /সাইন আপ/],
  ] as const)('tells a visitor to sign up for that only where they can (%s)', (locale, messages, words) => {
    for (const open of [true, false]) {
      const { container, unmount } = render(
        <NextIntlClientProvider locale={locale} messages={messages}>
          <SignupProvider open={open}>
            <SupportModeProvider initialMode="en">
              <GrammarDetailPageContent topic={topic({ exerciseSets: [{ exercises: [fillIn], set: 'vcp_01_01_fib' }] })} />
            </SupportModeProvider>
          </SignupProvider>
        </NextIntlClientProvider>,
      )
      expect([open, words.test(container.textContent ?? '')]).toEqual([open, open])
      unmount()
    }
  })

  test('shows how the learner stands on the topic with the grammar path on, and nothing in the plain view', () => {
    const { unmount } = renderDetail(topic({ grammarPath: pathOf() }), 'en', true)
    expect(screen.getByRole('region', { name: 'Your grammar path' })).toHaveTextContent('Ready')
    unmount()

    renderDetail(topic(), 'en', true)
    expect(screen.queryByRole('region', { name: 'Your grammar path' })).not.toBeInTheDocument()
  })
})

const fillIn = {
  answers: [{ accepted: ['habe'] }],
  cefrLevel: null,
  credit: null,
  exerciseType: 'fill-in' as const,
  grading: 'exact' as const,
  hint: null,
  id: 7,
  instructions: null,
  options: [],
  prompt: 'Ich ___ gegessen.',
}

function pathOf(overrides: Partial<NonNullable<GrammarDetailPageViewModel['grammarPath']>> = {}) {
  return {
    doneByExercises: false,
    lastResults: {},
    mark: 'ready' as const,
    markedDone: false,
    progress: { answered: 0, exactGraded: 1, exactRight: 0, exercises: 1 },
    ready: true,
    ...overrides,
  }
}

describe('GrammarDetailPageContent when an answer is not saved', () => {
  const withExercise = () => topic({ exerciseSets: [{ exercises: [fillIn], set: 'vcp_01_01_fib' }], grammarPath: pathOf() })

  async function answer() {
    fireEvent.change(screen.getByRole('textbox', { name: 'Blank 1' }), { target: { value: 'habe' } })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Check' }))
    })
  }

  test('says so, and saving again keeps it', async () => {
    recordExerciseResult.mockReset()
    recordExerciseResult.mockResolvedValueOnce('error').mockResolvedValueOnce('kept')
    renderDetail(withExercise(), 'en', true)

    await answer()
    expect(screen.getByTestId('exercise-results-unsaved')).toHaveTextContent("Your last answer wasn't saved.")

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save again' }))
    })
    expect(recordExerciseResult).toHaveBeenCalledTimes(2)
    expect(recordExerciseResult).toHaveBeenLastCalledWith(
      expect.objectContaining({ exerciseId: 7, given: { blanks: ['habe'] } }),
    )
    expect(screen.queryByTestId('exercise-results-unsaved')).not.toBeInTheDocument()
  })

  test('never saves again an answer a newer one to the same exercise has replaced', async () => {
    recordExerciseResult.mockReset()
    let keepNewer: (outcome: string) => void = () => {}
    recordExerciseResult
      .mockResolvedValueOnce('error')
      .mockImplementationOnce(() => new Promise((resolve) => (keepNewer = resolve)))
    renderDetail(withExercise(), 'en', true)

    // An older answer does not save; a newer one to the same exercise is on its way.
    fireEvent.change(screen.getByRole('textbox', { name: 'Blank 1' }), { target: { value: 'hast' } })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Check' }))
    })
    expect(screen.getByTestId('exercise-results-unsaved')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await answer()

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save again' }))
    })
    expect(recordExerciseResult).toHaveBeenCalledTimes(2)
    expect(recordExerciseResult).toHaveBeenLastCalledWith(expect.objectContaining({ given: { blanks: ['habe'] } }))

    await act(async () => keepNewer('kept'))
    expect(screen.queryByTestId('exercise-results-unsaved')).not.toBeInTheDocument()
  })

  test('sends each answer with one attempt id, the same when it is saved again; a new answer gets a new one', async () => {
    recordExerciseResult.mockReset()
    recordExerciseResult.mockResolvedValueOnce('error').mockResolvedValue('kept')
    renderDetail(withExercise(), 'en', true)

    await answer()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save again' }))
    })
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await answer()

    const sent = (recordExerciseResult.mock.calls as unknown as [{ attemptId: string }][]).map(([call]) => call.attemptId)
    expect(sent).toHaveLength(3)
    expect(sent[0]).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
    expect(sent[1]).toBe(sent[0])
    expect(sent[2]).not.toBe(sent[0])
  })

  test('says, for good, when the server refuses an answer, without saving it again', async () => {
    recordExerciseResult.mockReset()
    recordExerciseResult.mockResolvedValueOnce('invalid')
    renderDetail(withExercise(), 'en', true)

    await answer()
    expect(screen.getByTestId('exercise-results-refused')).toHaveTextContent(
      "Your last answer couldn't be kept: the exercise may have changed. Reload the page to answer it again.",
    )
    expect(screen.queryByRole('button', { name: 'Save again' })).not.toBeInTheDocument()
    expect(recordExerciseResult).toHaveBeenCalledTimes(1)
  })

  test('says so when the save fails on the way', async () => {
    recordExerciseResult.mockReset()
    recordExerciseResult.mockRejectedValueOnce(new Error('offline'))
    renderDetail(withExercise(), 'en', true)

    await answer()
    expect(screen.getByTestId('exercise-results-unsaved')).toHaveTextContent("Your last answer wasn't saved.")
    expect(screen.getByRole('button', { name: 'Save again' })).toBeInTheDocument()
  })

  test('a report sent after the session has ended keeps what was typed, and the answers on the page', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    recordExerciseResult.mockReset()
    recordExerciseResult.mockResolvedValue('kept')
    submitFeedback.mockReset()
    submitFeedback.mockRejectedValueOnce(new Error('session-ended')).mockResolvedValueOnce({ status: 'success' })
    renderDetail(withExercise(), 'en', true)
    await answer()

    fireEvent.change(screen.getByRole('textbox', { name: 'What went wrong?' }), { target: { value: 'The second example has a typo.' } })
    await act(async () => fireEvent.submit(screen.getByTestId('feedback-form')))
    const refused = await screen.findByTestId('session-ended-here')
    expect(refused).toHaveTextContent('Your session has ended, so this was not saved.')
    expect(screen.getByRole('link', { name: /^Sign in/ })).toHaveAttribute('target', '_blank')
    expect(screen.getByRole('textbox', { name: 'What went wrong?' })).toHaveValue('The second example has a typo.')
    expect(screen.getByRole('textbox', { name: 'Blank 1' })).toHaveValue('habe')

    await act(async () => fireEvent.submit(screen.getByTestId('feedback-form')))
    expect(Object.fromEntries(submitFeedback.mock.lastCall![1] as FormData)).toMatchObject({ message: 'The second example has a typo.' })
    expect(await screen.findByTestId('feedback-success')).toBeInTheDocument()
  })

  test.each([
    ['marking the topic done', setGrammarTopicDone, () => fireEvent.click(screen.getByRole('button', { name: 'Mark as done' }))],
  ])('%s after the session has ended leaves the answers on the page', async (_what, action, submit) => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    recordExerciseResult.mockReset()
    recordExerciseResult.mockRejectedValueOnce(new Error('session-ended')).mockResolvedValueOnce('kept')
    action.mockRejectedValueOnce(new Error('session-ended'))
    renderDetail(withExercise(), 'en', true)
    await answer()

    await act(async () => submit())
    const refused = await screen.findByTestId('session-ended-here')
    expect(refused).toHaveTextContent('Your session has ended, so this was not saved.')

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save again' }))
    })
    expect(recordExerciseResult).toHaveBeenLastCalledWith(expect.objectContaining({ given: { blanks: ['habe'] } }))
    expect(screen.queryByTestId('exercise-results-unsaved')).toBeNull()
    fireEvent.click(within(refused.parentElement!).getByRole('button', { name: 'Try again' }))
    expect(screen.queryByTestId('session-ended-here')).toBeNull()
  })

  test.each([
    ['the action', () => recordExerciseResult.mockResolvedValueOnce('visitor')],
    ['a site for members only', () => recordExerciseResult.mockRejectedValueOnce(new Error('session-ended'))],
  ])('asks a learner whose session ended to sign in, then save again, when %s says so', async (_who, refuse) => {
    recordExerciseResult.mockReset()
    refuse()
    renderDetail(withExercise(), 'en', true)

    await answer()
    const unsaved = screen.getByTestId('exercise-results-unsaved')
    expect(unsaved).toHaveTextContent('You seem to be signed out')
    expect(within(unsaved).getByRole('link', { name: /Sign in/ })).toHaveAttribute('href', '/login')
    expect(within(unsaved).getByRole('button', { name: 'Save again' })).toBeInTheDocument()
  })

  test('in Bangla', async () => {
    recordExerciseResult.mockReset()
    recordExerciseResult.mockResolvedValueOnce('error')
    render(
      <NextIntlClientProvider locale="bn" messages={bnMessages}>
        <SupportModeProvider initialMode="en">
          <GrammarDetailPageContent keepsResults topic={withExercise()} />
        </SupportModeProvider>
      </NextIntlClientProvider>,
    )

    fireEvent.change(screen.getByRole('textbox', { name: 'ফাঁকা ঘর ১' }), { target: { value: 'habe' } })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'মিলিয়ে দেখুন' }))
    })
    expect(screen.getByTestId('exercise-results-unsaved')).toHaveTextContent('আপনার শেষ উত্তরটি সংরক্ষণ হয়নি।')
    expect(screen.getByRole('button', { name: 'আবার সংরক্ষণ করুন' })).toBeInTheDocument()
  })
})
