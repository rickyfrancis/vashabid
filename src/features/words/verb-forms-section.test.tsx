import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, test } from 'vitest'

import enMessages from '../../../messages/en.json'
import { render, screen, within } from '@/test/render'
import { VerbFormsSection } from './verb-forms-section'
import type { WordDetailVerbViewModel } from './verb-view-model'

const gehen: WordDetailVerbViewModel = {
  ablaut: 'e – i – a',
  auxiliaries: ['sein'],
  auxiliaryNote: null,
  conjugation: [
    {
      rows: [
        { form: 'gehe', person: 'first-singular' },
        { form: 'gehst', person: 'second-singular' },
        { form: 'geht', person: 'third-singular' },
      ],
      tense: 'present',
    },
    { rows: [{ form: 'bin gegangen', person: 'first-singular' }], tense: 'perfect' },
    {
      rows: [
        { form: 'geh! / gehe!', person: 'second-singular' },
        { form: 'gehen Sie!', person: 'formal' },
      ],
      tense: 'imperative',
    },
  ],
  irregular: true,
  meaningPatterns: [
    { englishMeaning: 'to be approaching', pattern: 'with auf (+ accusative) ‘a specific time’' },
    { englishMeaning: null, pattern: 'with genitive and Weg' },
  ],
  objectCases: [],
  prepositions: [
    { grammaticalCase: 'accusative', preposition: 'in' },
    { grammaticalCase: null, preposition: 'hinter' },
  ],
  perfectExample: 'ist gegangen',
  presentChange: null,
  principalParts: { infinitive: 'gehen', partizip2: 'gegangen', praeteritum: 'ging', present3sg: 'geht' },
  reflexive: null,
  separablePrefix: null,
  strongClass: 7,
  transitivity: 'intransitive',
  verbType: 'strong',
}

const freuen: WordDetailVerbViewModel = {
  ...gehen,
  ablaut: null,
  auxiliaries: ['haben'],
  conjugation: [],
  irregular: false,
  meaningPatterns: [],
  objectCases: ['accusative'],
  prepositions: [
    { grammaticalCase: 'accusative', preposition: 'auf' },
    { grammaticalCase: 'accusative', preposition: 'über' },
  ],
  perfectExample: 'hat gefreut',
  principalParts: { infinitive: 'freuen', partizip2: 'gefreut', praeteritum: 'freute', present3sg: 'freut' },
  reflexive: { infinitive: 'sich freuen', pronoun: 'accusative', share: 0.67, use: 'often' },
  strongClass: null,
  transitivity: null,
  verbType: 'regular',
}

function renderVerb(verb: WordDetailVerbViewModel) {
  return render(
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <VerbFormsSection verb={verb} />
    </NextIntlClientProvider>,
  )
}

describe('VerbFormsSection', () => {
  test('shows the principal parts and the auxiliary of the perfect', () => {
    renderVerb(gehen)

    const parts = within(screen.getByTestId('verb-principal-parts'))
    expect(parts.getByText('Infinitive').nextSibling).toHaveTextContent('gehen')
    expect(parts.getByText('Present (er/sie/es)').nextSibling).toHaveTextContent('geht')
    expect(parts.getByText('Präteritum').nextSibling).toHaveTextContent('ging')
    expect(parts.getByText('Partizip II').nextSibling).toHaveTextContent('gegangen')
    expect(screen.getByTestId('verb-auxiliary')).toHaveTextContent('Perfect with sein: ist gegangen')
  })

  test('shows the verb type, ablaut and strong class', () => {
    renderVerb(gehen)

    const facts = within(screen.getByTestId('verb-type'))
    expect(facts.getByText('Irregular (strong)')).toBeInTheDocument()
    expect(facts.getByText('Ablaut: e – i – a')).toBeInTheDocument()
    expect(facts.getByText('Strong class 7')).toBeInTheDocument()
  })

  test('shows both auxiliaries with the note, and the imported Perfekt form as the example (wachsen)', () => {
    renderVerb({
      ...gehen,
      auxiliaries: ['sein', 'haben'],
      auxiliaryNote: 'usually sein for movement, haben with an object',
      perfectExample: 'ist gewachsen / hat gewachst',
      principalParts: {
        infinitive: 'wachsen',
        partizip2: 'gewachsen / gewachst',
        praeteritum: 'wuchs / wachste',
        present3sg: 'wächst',
      },
    })

    expect(screen.getByTestId('verb-auxiliary')).toHaveTextContent(
      'Perfect with sein or haben: ist gewachsen / hat gewachst',
    )
    expect(screen.getByTestId('verb-auxiliary')).not.toHaveTextContent('ist gewachsen / gewachst')
    expect(screen.getByTestId('verb-auxiliary')).toHaveTextContent(
      'usually sein for movement, haben with an object',
    )
  })

  test('without an imported Perfekt form the auxiliary stands alone', () => {
    renderVerb({ ...gehen, perfectExample: null })

    expect(screen.getByTestId('verb-auxiliary')).toHaveTextContent(/^Perfect with sein$/)
  })

  test('shows one conjugation table per tense or mood, with every person and alternatives kept', () => {
    renderVerb(gehen)

    const present = screen.getByRole('table', { name: 'Präsens' })
    expect(within(present).getAllByRole('row').map((row) => row.textContent)).toEqual([
      'ichgehe',
      'dugehst',
      'er/sie/esgeht',
    ])
    expect(screen.getByRole('table', { name: 'Perfekt' })).toHaveTextContent('bin gegangen')
    const imperative = screen.getByRole('table', { name: 'Imperativ' })
    expect(within(imperative).getAllByRole('row').map((row) => row.textContent)).toEqual([
      'dugeh! / gehe!',
      'Siegehen Sie!',
    ])
  })

  test('shows valency: transitivity, meaning patterns and prepositions with their case', () => {
    renderVerb(gehen)

    const valency = within(screen.getByTestId('verb-valency'))
    expect(valency.getByText('Intransitive')).toBeInTheDocument()
    expect(valency.getByText('with auf (+ accusative) ‘a specific time’')).toBeInTheDocument()
    expect(valency.getByText('to be approaching')).toBeInTheDocument()
    expect(valency.getByText('with genitive and Weg')).toBeInTheDocument()
    expect(valency.getByTestId('verb-prepositions')).toHaveTextContent('in + Akkusativ')
    expect(valency.getByTestId('verb-prepositions')).toHaveTextContent('hinter')
    expect(screen.queryByTestId('verb-reflexive')).not.toBeInTheDocument()
  })

  test('sich freuen: shows reflexive use with its measured share, the object case and the prepositions', () => {
    renderVerb(freuen)

    const reflexive = screen.getByTestId('verb-reflexive')
    expect(reflexive).toHaveTextContent('sich freuen')
    expect(reflexive).toHaveTextContent('Often reflexive: 67% of its uses')
    const valency = within(screen.getByTestId('verb-valency'))
    expect(valency.getByText('Takes an object in the')).toBeInTheDocument()
    expect(valency.getByText('Akkusativ')).toBeInTheDocument()
    expect(valency.getByTestId('verb-prepositions')).toHaveTextContent('auf + Akkusativ')
    expect(valency.getByTestId('verb-prepositions')).toHaveTextContent('über + Akkusativ')
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })

  test('a separable verb shows its prefix', () => {
    renderVerb({ ...gehen, separablePrefix: 'an' })

    expect(screen.getByTestId('verb-type')).toHaveTextContent('Separable prefix: an-')
  })
})
