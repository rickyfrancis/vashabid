import type { GenderRule } from '@payload-types'
import { describe, expect, test, vi } from 'vitest'

import { GenderRuleService } from './service'

function rule(overrides: Partial<GenderRule> = {}): GenderRule {
  return {
    article: 'die',
    createdAt: '2026-01-01T00:00:00.000Z',
    ending: '-ung',
    examples: 'die Ordnung, die Ahnung, die Wohnung',
    exceptionsExample: 'der Hornung',
    families: 1838,
    familyExceptions: 8,
    id: 1,
    lifecycleStatus: 'active',
    listedOnWikipedia: true,
    listWordExceptions: 0,
    listWords: 570,
    note: ' nouns from verbs: die Zeitung, die Wohnung ',
    nouns: 5332,
    reliability: 0.996,
    typeReliability: 0.998,
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

describe('gender rules overview', () => {
  test("lists Wörter's rules in the repository's order with reliability, exceptions and examples", async () => {
    const repository = {
      findAllPublished: vi.fn().mockResolvedValue([
        rule(),
        rule({
          article: 'das',
          ending: '-chen',
          examples: 'das Mädchen',
          exceptionsExample: null,
          id: 2,
          listedOnWikipedia: false,
          note: null,
        }),
      ]),
    }

    const page = await new GenderRuleService(repository).getOverviewPage()

    expect(page.rules).toEqual([
      {
        anchor: 'rule-ung',
        article: 'die',
        ending: '-ung',
        examples: ['die Ordnung', 'die Ahnung', 'die Wohnung'],
        exceptions: ['der Hornung'],
        families: 1838,
        familyExceptions: 8,
        listedOnWikipedia: true,
        listWordExceptions: 0,
        listWords: 570,
        note: 'nouns from verbs: die Zeitung, die Wohnung',
        nouns: 5332,
        reliability: 0.996,
        typeReliability: 0.998,
      },
      expect.objectContaining({
        anchor: 'rule-chen',
        article: 'das',
        ending: '-chen',
        examples: ['das Mädchen'],
        exceptions: [],
        listedOnWikipedia: false,
        note: null,
      }),
    ])
    expect(page.referenceUrl).toBe('https://en.wikipedia.org/wiki/Grammatical_gender_in_German')
  })

  test('adds the weaker endings with their share of our nouns (#280)', async () => {
    const repository = { findAllPublished: vi.fn().mockResolvedValue([rule()]) }

    const { tendencies } = await new GenderRuleService(repository).getOverviewPage()

    expect(tendencies).toHaveLength(10)
    expect(tendencies.find(({ ending }) => ending === '-er')).toMatchObject({ anchor: 'rule-er', article: 'der', listWords: 978 })
    expect(tendencies.find(({ ending }) => ending === '-er')?.reliability).toBeCloseTo(0.78, 2)
  })

  test('leaves out a malformed rule without an ending', async () => {
    const repository = { findAllPublished: vi.fn().mockResolvedValue([rule({ ending: ' ' })]) }

    expect((await new GenderRuleService(repository).getOverviewPage()).rules).toEqual([])
  })
})
