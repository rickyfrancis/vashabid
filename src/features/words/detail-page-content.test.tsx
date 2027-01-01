import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, test, vi } from 'vitest'

import enMessages from '../../../messages/en.json'
import type { SupportMode } from '@/features/i18n/support-mode'
import {
  SupportModeProvider,
  useSupportMode,
} from '@/features/i18n/support-mode-provider'
import { fireEvent, render, screen, within } from '@/test/render'
import { WordDetailPageContent } from './detail-page-content'
import type { WordDetailPageViewModel } from './types'

vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => (
    <a href={String(href)} {...props}>
      {children}
    </a>
  ),
}))

const detail: WordDetailPageViewModel = {
  article: 'der',
  cefrEstimated: false,
  cefrLevel: 'A2',
  coverage: { spoken: 81.2, written: 61.5 },
  detailedWordTypes: [],
  grammar: [
    { cefrLevel: 'B1', name: 'Relativsätze', slug: 'relativsaetze' },
  ],
  examples: [
    {
      englishTranslation: 'I have an appointment tomorrow.',
      germanSentence: 'Ich habe morgen einen Termin.',
      id: 3,
      grammarTopics: [],
      segments: [{ text: 'Ich habe morgen einen Termin.' }],
      kind: 'learner-sentence',
      meaningNumber: null,
      recordingCredit: null,
      recordingUrl: null,
    },
  ],
  hiddenExamples: 0,
  newsSentences: [],
  frequency: { batch: 14, rank: 1323 },
  headword: 'Termin',
  dwdsUrl: null,
  lemma: 'Termin',
  moreCommonIn: null,
  usedIn: null,
  pronunciation: { commonsFileUrl: null, hyphenation: 'Ter·min', ipa: '/tɛʁˈmiːn/', recordingUrl: null },
  meanings: [],
  adjective: null,
  noun: {
    allArticles: ['der'],
    article: 'der',
    cases: [],
    gender: 'der',
    genderException: false,
    genderRule: null,
    genderTendency: null,
    genitive: null,
    pluralForm: 'die Termine',
    pluralIssue: null,
    pluralOnly: false,
    pluralPattern: null,
    singularOnly: false,
  },
  preposition: null,
  verb: null,
  usageLabels: [],
  scenarios: [
    {
      cefrLevel: 'A1',
      situationType: 'everyday',
      slug: 'im-cafe-bestellen',
      title: 'Im Café bestellen',
    },
  ],
  relatedWords: [
    {
      article: null,
      cefrLevel: 'A1',
      headword: 'arbeiten',
      slug: 'arbeiten',
      support: { bangla: 'কাজ করা', english: 'to work' },
      wordType: 'verb',
    },
  ],
  slug: 'der-termin',
  support: {
    bangla: {
      commonMistakes: ['আর্টিকেল বাদ দেবেন না।'],
      explanation: 'নির্দিষ্ট সময়ে দেখা করার জন্য ঠিক করা সময়।',
      meanings: ['অ্যাপয়েন্টমেন্ট'],
      pronunciationHints: ['শেষ অংশে দীর্ঘ “ই” ধ্বনি দিন।'],
    },
    english: {
      commonMistakes: ['Use einen Termin in the accusative.'],
      explanation: 'A scheduled time for a meeting or visit.',
      meanings: ['appointment'],
    },
  },
  topics: [{ name: 'Alltag', slug: 'alltag' }],
  topSynonyms: { antonyms: [], synonyms: [] },
  wordSynonyms: { antonyms: [], synonyms: [] },
  collocations: [],
  collocationsLessCertain: false,
  compounds: [],
  fixedPrepositions: [],
  wordFamily: [],
  wordParts: [],
  wordType: 'noun',
}

function ModeButton({ mode }: { mode: SupportMode }) {
  const { setSupportMode } = useSupportMode()
  return (
    <button onClick={() => setSupportMode(mode)} type="button">
      Set {mode}
    </button>
  )
}

function renderDetail(
  word: WordDetailPageViewModel = detail,
  initialMode: SupportMode = 'en',
  nextMode?: SupportMode,
) {
  return render(
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <SupportModeProvider initialMode={initialMode}>
        <WordDetailPageContent word={word} />
        {nextMode ? <ModeButton mode={nextMode} /> : null}
      </SupportModeProvider>
    </NextIntlClientProvider>,
  )
}

describe('WordDetailPageContent', () => {
  test('renders German identity, English learning content, and working links', () => {
    renderDetail()

    const article = screen.getByTestId('word-detail-der-termin')
    expect(within(article).getByRole('heading', { level: 1 })).toHaveTextContent(
      'derTermin',
    )
    expect(screen.getByText('/tɛʁˈmiːn/')).toHaveAttribute('lang', 'de')
    expect(screen.getByText('appointment')).toBeInTheDocument()
    expect(screen.queryByText('অ্যাপয়েন্টমেন্ট')).not.toBeInTheDocument()
    expect(screen.getByText('Ich habe morgen einen Termin.')).toHaveAttribute(
      'lang',
      'de',
    )
    expect(screen.getByText('die Termine')).toHaveAttribute('lang', 'de')
    expect(screen.getByText('Use einen Termin in the accusative.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Alltag' })).toHaveAttribute(
      'href',
      '/words?topic=alltag',
    )
    expect(screen.getByRole('link', { name: 'arbeiten' })).toHaveAttribute(
      'href',
      '/words/arbeiten',
    )
    expect(screen.getByText('No recording yet')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /audio/i })).not.toBeInTheDocument()
  })

  test('shows the rank, batch and CEFR level at a glance, marking an estimated level discreetly', () => {
    const { unmount } = renderDetail()

    const facts = screen.getByRole('heading', { name: 'At a glance' }).parentElement as HTMLElement
    expect(within(facts).getByText('Rank').nextSibling).toHaveTextContent('1323')
    expect(within(facts).getByText('Batch').nextSibling).toHaveTextContent('14')
    expect(screen.queryByTitle('Estimated CEFR level')).not.toBeInTheDocument()
    unmount()

    renderDetail({ ...detail, cefrEstimated: true })
    expect(screen.getByTitle('Estimated CEFR level')).toBeInTheDocument()
  })

  test('shows no rank or batch for a word written in Vashabid', () => {
    renderDetail({ ...detail, frequency: null })

    expect(screen.queryByText('Rank')).not.toBeInTheDocument()
    expect(screen.queryByText('Batch')).not.toBeInTheDocument()
  })

  test('shows a word without English terms with its identity and an empty meaning state', () => {
    renderDetail({
      ...detail,
      examples: [],
      support: {
        bangla: null,
        english: { commonMistakes: [], explanation: null, meanings: [] },
      },
    })

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('derTermin')
    expect(screen.getByText('No English meaning for this word yet.')).toBeInTheDocument()
    expect(screen.queryByRole('list', { name: 'Meanings' })).not.toBeInTheDocument()
  })

  test('switches to side-by-side support and Bangla-specific guidance', () => {
    renderDetail(detail, 'en', 'both')

    fireEvent.click(screen.getByRole('button', { name: 'Set both' }))

    expect(screen.getByText('appointment')).toBeInTheDocument()
    expect(
      screen.getByText('অ্যাপয়েন্টমেন্ট').closest('div[lang="bn"]'),
    ).not.toBeNull()
    expect(screen.getByText('আর্টিকেল বাদ দেবেন না।')).toBeInTheDocument()
    expect(screen.getByText('শেষ অংশে দীর্ঘ “ই” ধ্বনি দিন।')).toBeInTheDocument()
  })

  test('shows English and localized notices when requested Bangla is absent', () => {
    renderDetail(
      {
        ...detail,
        support: { ...detail.support, bangla: null },
      },
      'bn',
    )

    expect(screen.getByText('appointment')).toBeInTheDocument()
    expect(screen.getByText('I have an appointment tomorrow.')).toBeInTheDocument()
    expect(
      screen.getAllByText(
        'Bangla guidance is not available for this section, so English is shown instead.',
      ).length,
    ).toBeGreaterThanOrEqual(2)
    expect(screen.queryByText('অ্যাপয়েন্টমেন্ট')).not.toBeInTheDocument()
  })

  test('links out to the grammar patterns behind the word', () => {
    renderDetail(detail)

    const card = screen.getByTestId('word-grammar-relativsaetze')

    expect(
      within(card).getByRole('link', { name: 'Relativsätze' }),
    ).toHaveAttribute('href', '/grammar/relativsaetze')
    expect(within(card).getByText('B1')).toBeInTheDocument()
  })

  test('shows every usage label of the word in the glossary wording', () => {
    renderDetail({ ...detail, usageLabels: ['colloquial', 'regional-gdr'] })

    const labels = screen.getByRole('list', { name: 'Usage labels' })
    expect(
      within(labels)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['Colloquial', 'Regional (GDR)'])
    expect(screen.getByText('Usage')).toBeInTheDocument()
    expect(screen.getByText('Colloquial, Regional (GDR)')).toBeInTheDocument()
  })

  test('shows no usage labels or register for a neutral word', () => {
    renderDetail()

    expect(
      screen.queryByRole('list', { name: 'Usage labels' }),
    ).not.toBeInTheDocument()
    expect(screen.queryByText('Usage')).not.toBeInTheDocument()
    expect(screen.queryByText('Register')).not.toBeInTheDocument()
    expect(screen.queryByText('Neutral')).not.toBeInTheDocument()
  })

  test('shows no usefulness score', () => {
    renderDetail()

    expect(screen.queryByText('Usefulness')).not.toBeInTheDocument()
    expect(screen.queryByText(/out of 5/u)).not.toBeInTheDocument()
  })

  test('names everything the word is beside its main type, and nothing more where that says it all (#236)', () => {
    renderDetail()
    expect(screen.queryByText('In detail')).not.toBeInTheDocument()

    renderDetail({ ...detail, detailedWordTypes: ['subjunktion', 'praeposition'], wordType: 'preposition' })
    expect(screen.getByText('In detail').nextElementSibling).toHaveTextContent('Subordinating conjunction, Preposition')
  })

  test("shows the word's meanings with their synonyms", () => {
    renderDetail({
      ...detail,
      meanings: [
        {
          antonyms: [],
          definitionGerman: 'vereinbarter Zeitpunkt',
          englishGloss: null,
          englishTerms: ['appointment'],
          homograph: null,
          meaningId: 'aaaaaaaaaaaaaaa1',
          qualifier: null,
          synonyms: [{ flagged: false, slug: 'die-verabredung', term: 'Verabredung', usageLabels: [] }],
          topics: [],
          usageLabels: ['formal'],
        },
      ],
    })

    const meanings = screen.getByRole('list', { name: 'Dictionary meanings' })
    expect(within(meanings).getByText('vereinbarter Zeitpunkt')).toHaveAttribute('lang', 'de')
    expect(within(meanings).getByText('Formal')).toBeVisible()
    expect(within(meanings).getByRole('link', { name: 'Verabredung' })).toHaveAttribute(
      'href',
      '/words/die-verabredung',
    )
  })

  test('omits optional sections without crashing', () => {
    renderDetail({
      ...detail,
      examples: [],
      grammar: [],
      noun: null,
      pronunciation: { commonsFileUrl: null, hyphenation: null, ipa: null, recordingUrl: null },
      relatedWords: [],
      support: {
        bangla: null,
        english: { commonMistakes: [], explanation: null, meanings: ['word'] },
      },
      topics: [],
      wordType: 'verb',
    })

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Termin')
    expect(screen.queryByText('German examples')).not.toBeInTheDocument()
    expect(screen.queryByText('Common mistakes')).not.toBeInTheDocument()
    expect(screen.queryByText('Noun notes')).not.toBeInTheDocument()
    expect(screen.queryByText('Keep following the thread')).not.toBeInTheDocument()
    expect(
      screen.queryByText('Grammar behind this word'),
    ).not.toBeInTheDocument()
  })
})

describe('WordDetailPageContent scenario links', () => {
  test('links each scenario that teaches this word', () => {
    renderDetail()

    const card = screen.getByTestId('word-scenario-im-cafe-bestellen')

    expect(within(card).getByRole('link')).toHaveAttribute(
      'href',
      '/scenarios/im-cafe-bestellen',
    )
    expect(within(card).getByText('Everyday life')).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: 'Practise this word in context' }),
    ).toBeInTheDocument()
  })

  test('omits the section when no scenario uses this word', () => {
    renderDetail({ ...detail, scenarios: [] })

    expect(
      screen.queryByRole('heading', { name: 'Practise this word in context' }),
    ).not.toBeInTheDocument()
  })

  test('shows how the word changes: the forms sections of its part of speech', () => {
    renderDetail({
      ...detail,
      noun: {
        ...detail.noun!,
        cases: [{ grammaticalCase: 'dative', plural: 'den Terminen', singular: 'dem Termin' }],
      },
    })

    expect(screen.getByRole('heading', { name: 'How the noun changes' })).toBeInTheDocument()
    expect(screen.getByRole('table', { name: 'Cases' })).toHaveTextContent('dem Termin')
  })

  test('shows the verb section only for a verb: principal parts and the conjugation', () => {
    renderDetail({
      ...detail,
      article: null,
      headword: 'gehen',
      noun: null,
      verb: {
        ablaut: null,
        auxiliaries: ['sein'],
        auxiliaryNote: null,
        conjugation: [{ rows: [{ form: 'ging', person: 'first-singular' }], tense: 'preterite' }],
        irregular: true,
        meaningPatterns: [],
        objectCases: [],
        perfectExample: 'ist gegangen',
        prepositions: [],
        presentChange: null,
        principalParts: { infinitive: 'gehen', partizip2: 'gegangen', praeteritum: 'ging', present3sg: 'geht' },
        reflexive: null,
        separablePrefix: null,
        strongClass: null,
        transitivity: null,
        verbType: 'strong',
      },
      wordType: 'verb',
    })

    expect(screen.getByRole('heading', { name: 'How the verb works' })).toBeInTheDocument()
    expect(screen.getByRole('table', { name: 'Präteritum' })).toHaveTextContent('ging')
  })

  test('shows no verb section for a word that is not a verb', () => {
    renderDetail()

    expect(screen.queryByTestId('verb-forms')).not.toBeInTheDocument()
  })

  test('shows the fixed prepositions above the collocations (#25)', () => {
    renderDetail({
      ...detail,
      collocations: [
        {
          example: { englishTranslation: 'I am afraid.', germanSentence: 'Ich habe Angst.', link: null },
          grammaticalCase: null,
          partner: 'haben',
          pattern: 'verb-object',
          phrase: null,
          preposition: null,
          slug: 'haben',
        },
      ],
      fixedPrepositions: [
        { display: 'die Angst vor + Dat', english: 'fear of', example: null, grammaticalCase: 'dative', pattern: null, preposition: 'vor' },
      ],
    })

    const headings = screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent)
    expect(headings.indexOf('Fixed prepositions')).toBeGreaterThan(-1)
    expect(headings.indexOf('Fixed prepositions')).toBeLessThan(headings.indexOf('Collocations'))
  })
})

describe('WordDetailPageContent with a main phrase (#26)', () => {
  function renderWithMainPhrase(slug: null | string) {
    return render(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <SupportModeProvider initialMode="en">
          <WordDetailPageContent
            phrases={{
              mainPhrase: { english: 'to make an appointment', phrase: 'einen Termin machen', slug },
              phrases: [],
              total: 0,
              wordSlug: 'der-termin',
            }}
            word={detail}
          />
        </SupportModeProvider>
      </NextIntlClientProvider>,
    )
  }

  test('the main phrase is the H1, with its English, linked to its phrase page', () => {
    renderWithMainPhrase('einen-termin-machen')

    const [heading, ...others] = screen.getAllByRole('heading', { level: 1 })
    expect(others).toEqual([])
    expect(heading).toHaveTextContent(/^einen Termin machen$/)
    expect(heading).toHaveAttribute('lang', 'de')
    expect(within(heading).getByRole('link', { name: 'einen Termin machen' })).toHaveAttribute(
      'href',
      '/phrases/einen-termin-machen',
    )
    expect(screen.getByText('to make an appointment')).toHaveAttribute('lang', 'en')
  })

  test('the headword stays on the page as secondary information', () => {
    renderWithMainPhrase(null)

    const line = screen.getByTestId('word-main-phrase-headword')
    expect(line).toHaveTextContent('der Termin — mostly learnt in this phrase')
    expect(within(line).getByText('der Termin')).toHaveAttribute('lang', 'de')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/^einen Termin machen$/)
    expect(within(screen.getByRole('heading', { level: 1 })).queryByRole('link')).not.toBeInTheDocument()
  })
})

describe('WordDetailPageContent: recordings and outside links (#28)', () => {
  function renderWithRecording() {
    return render(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <SupportModeProvider initialMode="en">
          <WordDetailPageContent
            outsideLinks={[
              {
                kind: 'dictionary',
                links: [
                  {
                    licenseNote: 'Not open (free to view)',
                    name: 'DWDS',
                    note: null,
                    url: 'https://www.dwds.de/wb/Termin',
                  },
                ],
              },
            ]}
            word={{
              ...detail,
              pronunciation: {
                ...detail.pronunciation,
                commonsFileUrl: 'https://commons.wikimedia.org/wiki/File:De-Termin.ogg',
                recordingUrl: 'https://upload.wikimedia.org/wikipedia/commons/De-Termin.ogg.mp3',
              },
            }}
          />
        </SupportModeProvider>
      </NextIntlClientProvider>,
    )
  }

  test('plays the pronunciation recording and shows the IPA and hyphenation', () => {
    renderWithRecording()

    expect(screen.getByLabelText('Pronunciation of der Termin')).toHaveAttribute(
      'src',
      'https://upload.wikimedia.org/wikipedia/commons/De-Termin.ogg.mp3',
    )
    expect(screen.queryByText('No recording yet')).not.toBeInTheDocument()
    // Its author and license are on its Commons page (#54).
    expect(screen.getByRole('link', { name: /^Wikimedia Commons/ })).toHaveAttribute(
      'href',
      'https://commons.wikimedia.org/wiki/File:De-Termin.ogg',
    )
    expect(screen.getByTestId('word-ipa')).toHaveTextContent('/tɛʁˈmiːn/')
    expect(screen.getByTestId('word-hyphenation')).toHaveTextContent('Ter·min')
  })

  test('lists the outside links under "Look further"', () => {
    renderWithRecording()

    const section = screen.getByRole('region', { name: 'Look further' })
    expect(within(section).getByRole('link', { name: /DWDS/ })).toHaveAttribute(
      'href',
      'https://www.dwds.de/wb/Termin',
    )
  })
})
