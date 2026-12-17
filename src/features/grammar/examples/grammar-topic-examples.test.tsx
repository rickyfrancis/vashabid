import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, test, vi } from 'vitest'

import bnMessages from '../../../../messages/bn.json'
import enMessages from '../../../../messages/en.json'
import { SupportModeProvider } from '@/features/i18n/support-mode-provider'
import { richTextParagraphs } from '@/lib/payload/fields'
import { render, screen, within } from '@/test/render'
import { GrammarDetailPageContent } from '../detail-page-content'
import type { GrammarDetailPageViewModel } from '../types'

vi.mock('@/features/i18n/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => (
    <a href={String(href)} {...props}>
      {children}
    </a>
  ),
}))

const nounGender: GrammarDetailPageViewModel = {
  category: 'Nouns',
  cefrLevel: 'A1',
  englishTitle: 'Noun gender',
  examples: [],
  exerciseSets: [],
  firstBatch: 1,
  grammarPath: null,
  grammarExamples: [
    {
      englishTranslation: "Who's that girl?",
      germanSentence: 'Wer ist das Mädchen da?',
      id: 68,
      segments: [{ text: 'Wer ist das Mädchen da?' }],
      recordingCredit: {
        license: 'CC BY-NC 4.0',
        licenseUrl: 'https://creativecommons.org/licenses/by-nc/4.0/',
        speaker: 'gretelen',
        speakerUrl: 'https://tatoeba.org/en/user/profile/gretelen',
      },
      recordingUrl: 'https://tatoeba.org/audio/download/68679',
    },
    {
      englishTranslation: null,
      germanSentence: 'Hast du die Familie Jackson gekannt?',
      id: 69,
      recordingCredit: null,
      recordingUrl: null,
      segments: [{ text: 'Hast du die Familie Jackson gekannt?' }],
    },
  ],
  hiddenGrammarExamples: 0,
  links: [],
  name: 'Das Genus',
  order: 1,
  prerequisites: [],
  relatedWords: [],
  scenarios: [],
  sentenceShare: null,
  slug: 'noun-gender',
  summary: 'Every German noun is masculine, feminine or neuter.',
  support: { bangla: null, english: { commonMistakes: [], explanations: [{ credit: null, text: richTextParagraphs('Every noun has a gender.') }] } },
  topics: [],
}

function renderTopic(topic: GrammarDetailPageViewModel, locale: 'bn' | 'en' = 'en') {
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === 'en' ? enMessages : bnMessages} timeZone="UTC">
      <SupportModeProvider initialMode="en">
        <GrammarDetailPageContent topic={topic} />
      </SupportModeProvider>
    </NextIntlClientProvider>,
  )
}

describe('grammar topic page: examples', () => {
  test("lists the topic's example sentences in order, German marked as German, with translation and recording", () => {
    const { container } = renderTopic(nounGender)

    const section = screen.getByRole('region', { name: 'Examples' })
    const items = within(section).getAllByRole('listitem')
    expect(items.map((item) => item.querySelector('[lang="de"]')?.textContent)).toEqual([
      'Wer ist das Mädchen da?',
      'Hast du die Familie Jackson gekannt?',
    ])
    expect(within(items[0]).getByText('Wer ist das Mädchen da?')).toHaveAttribute('lang', 'de')
    expect(within(items[0]).getByText("Who's that girl?")).toHaveAttribute('lang', 'en')
    const audio = within(items[0]).getByLabelText('Recording of “Wer ist das Mädchen da?”')
    expect(audio).toHaveAttribute('src', 'https://tatoeba.org/audio/download/68679')
    expect(audio).toHaveAttribute('preload', 'none')
    // Next to the player, its credit (#54).
    expect(within(items[0]).getByRole('link', { name: /^gretelen/ })).toHaveAttribute(
      'href',
      'https://tatoeba.org/en/user/profile/gretelen',
    )
    expect(within(items[0]).getByRole('link', { name: /^CC BY-NC 4\.0/ })).toHaveAttribute(
      'href',
      'https://creativecommons.org/licenses/by-nc/4.0/',
    )
    expect(container.querySelectorAll('audio')).toHaveLength(1)
    expect(screen.getAllByTestId('recording-credit')).toHaveLength(1)
    // And the way to shadow it (#87).
    const shadow = within(section).getAllByRole('link', { name: /^Shadow/ })
    expect(shadow.map((link) => link.getAttribute('href'))).toEqual(['/en/shadowing?sentence=example-68'])
    expect(shadow[0]).toHaveAccessibleName('Shadow “Wer ist das Mädchen da?”')
  })

  test('a topic without examples has no examples section', () => {
    renderTopic({ ...nounGender, grammarExamples: [] })

    expect(screen.queryByRole('region', { name: 'Examples' })).not.toBeInTheDocument()
  })

  test('the Bangla UI names the section in Bangla', () => {
    renderTopic(nounGender, 'bn')

    expect(screen.getByRole('region', { name: bnMessages.GrammarExamples.title })).toBeInTheDocument()
  })
})
